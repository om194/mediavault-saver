"use client";

import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, Check, Clipboard, Download, LoaderCircle, Sparkles, X } from "lucide-react";
import { createPortal } from "react-dom";
import { useEffect, useRef, useState } from "react";
import type { MediaInfo, SubtitleTrack } from "@/app/types";

type Props = { media: MediaInfo };
type SummaryResult = { points: string[]; source: string };

const STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "but", "by", "for", "from", "has", "have", "he", "her", "his",
  "i", "in", "into", "is", "it", "its", "of", "on", "or", "our", "she", "that", "the", "their", "they",
  "this", "to", "was", "we", "were", "will", "with", "you", "your",
  "और", "का", "की", "के", "को", "में", "से", "है", "हैं", "था", "थी", "थे", "यह", "वह", "जो", "पर",
  "एक", "लिए", "द्वारा", "भी", "तो", "ने", "और", "या", "कि", "कर", "इस", "उस", "अपनी", "अपने",
]);

function decodeEntities(value: string): string {
  const document = new DOMParser().parseFromString(value, "text/html");
  return document.body.textContent ?? value;
}

function parseCaption(source: string, extension: string): string {
  const text = source.replace(/^\uFEFF/, "").trim();
  const ext = extension.toLowerCase().replace(/^\./, "");

  if (ext === "json3" || text.startsWith("{")) {
    try {
      const payload: unknown = JSON.parse(text);
      if (typeof payload === "object" && payload !== null && "events" in payload && Array.isArray(payload.events)) {
        return payload.events.flatMap((event: unknown) => {
          if (typeof event !== "object" || event === null || !("segs" in event) || !Array.isArray(event.segs)) return [];
          const value = event.segs
            .flatMap((segment: unknown) => typeof segment === "object" && segment !== null && "utf8" in segment && typeof segment.utf8 === "string" ? [segment.utf8] : [])
            .join("").trim();
          return value ? [value] : [];
        }).join(" ");
      }
    } catch {
      if (ext === "json3") return "";
    }
  }

  if (ext === "ttml" || ext === "xml" || text.startsWith("<?xml")) {
    const document = new DOMParser().parseFromString(text, "application/xml");
    if (!document.querySelector("parsererror")) {
      const paragraphs = Array.from(document.getElementsByTagNameNS("*", "p"))
        .map((paragraph) => paragraph.textContent?.trim() ?? "")
        .filter(Boolean);
      if (paragraphs.length) return paragraphs.join(" ");
    }
  }

  const lines = text.split(/\r?\n/).filter((line) => {
    const value = line.trim();
    return value
      && !/^WEBVTT(?:\s|$)/i.test(value)
      && !/^(?:NOTE|STYLE|REGION|Kind|Language):/i.test(value)
      && !/^\d+$/.test(value)
      && !/\d{1,2}:\d{2}(?::\d{2})?[.,]\d{3}\s+-->/.test(value);
  }).map((line) => line.replace(/<[^>]*>/g, "").replace(/\{\\an\d+\}/g, "").trim()).filter(Boolean);
  return decodeEntities(lines.join(" "));
}

function captionPriority(track: SubtitleTrack): number {
  const language = `${track.language} ${track.name}`.toLowerCase();
  if (/^(?:en(?:glish)?)(?:[-_\s]|$)/i.test(language) || /\benglish\b/.test(language)) return 0;
  if (/^(?:hi|hin|hindi)(?:[-_\s]|$)/i.test(language) || /\bhindi\b/.test(language)) return 1;
  return 2;
}

function splitIntoUnits(text: string): string[] {
  return text
    .replace(/\r/g, "\n")
    .split(/(?<=[.!?।॥])\s+|\n+|(?<=;)\s+/u)
    .flatMap((sentence) => sentence.split(/(?<=,)\s+(?=\S)/u))
    .map((sentence) => sentence.replace(/\s+/g, " ").trim())
    .filter((sentence) => sentence.length >= 24);
}

function summarize(text: string): string[] {
  const units = splitIntoUnits(text);
  const uniqueUnits = units.filter((unit, index) =>
    units.findIndex((other) => other.toLocaleLowerCase() === unit.toLocaleLowerCase()) === index,
  );
  if (!uniqueUnits.length) return [];

  const documentFrequency = new Map<string, number>();
  const tokensByUnit = uniqueUnits.map((unit) => {
    const tokens = unit.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
    const relevant = tokens.filter((token) => !STOP_WORDS.has(token) && token.length > 1);
    for (const token of new Set(relevant)) documentFrequency.set(token, (documentFrequency.get(token) ?? 0) + 1);
    return relevant;
  });
  const ranked = uniqueUnits.map((unit, index) => {
    const tokens = tokensByUnit[index];
    const termScore = tokens.reduce((score, token) => score + Math.log(1 + uniqueUnits.length / (documentFrequency.get(token) ?? 1)), 0);
    const lengthBonus = Math.min(unit.length, 180) / 180;
    const positionBonus = index === 0 ? 0.12 : 0;
    return { unit, index, score: termScore / Math.sqrt(Math.max(tokens.length, 1)) + lengthBonus + positionBonus };
  });
  return ranked
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, 5)
    .sort((a, b) => a.index - b.index)
    .map(({ unit }) => unit);
}

async function loadSummary(media: MediaInfo, signal: AbortSignal): Promise<SummaryResult> {
  const tracks = [...(media.subtitles ?? [])].sort((a, b) => captionPriority(a) - captionPriority(b));
  for (const track of tracks) {
    try {
      const subtitleUrl = new URL(track.url);
      if (subtitleUrl.protocol !== "https:") continue;
      const response = await fetch(subtitleUrl.toString(), { mode: "cors", signal });
      if (!response.ok) continue;
      const source = await response.text();
      if (/^\s*(?:<!doctype\s+html|<html\b)/i.test(source)) continue;
      const transcript = parseCaption(source, track.ext).slice(0, 100_000);
      const points = summarize(transcript);
      if (points.length >= 5) return { points, source: `Transcript · ${track.name || track.language || track.ext.toUpperCase()}` };

      const fallbackText = [transcript, media.description, media.title].filter(Boolean).join("\n");
      const fallbackPoints = summarize(fallbackText);
      if (fallbackPoints.length) {
        return { points: fallbackPoints, source: transcript ? "Transcript and video description" : "Video description" };
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") throw error;
    }
  }

  const metadataText = [media.description, media.title].filter(Boolean).join("\n");
  const points = summarize(metadataText);
  if (points.length) return { points, source: media.description ? "Video description" : "Video title" };
  return { points: [], source: "" };
}

export default function VideoSummaryButton({ media }: Props) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [points, setPoints] = useState<string[]>([]);
  const [sourceLabel, setSourceLabel] = useState("");
  const [message, setMessage] = useState("");
  const [copyMessage, setCopyMessage] = useState("");
  const [portalReady, setPortalReady] = useState(false);
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => setPortalReady(true), []);

  useEffect(() => () => controllerRef.current?.abort(), []);

  useEffect(() => {
    if (!open) return;
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") closeModal();
    }
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [open]);

  useEffect(() => {
    if (!copyMessage) return;
    const timer = window.setTimeout(() => setCopyMessage(""), 1800);
    return () => window.clearTimeout(timer);
  }, [copyMessage]);

  function closeModal() {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setOpen(false);
    setLoading(false);
  }

  async function createSummary() {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setOpen(true);
    setLoading(true);
    setPoints([]);
    setSourceLabel("");
    setMessage("");
    setCopyMessage("");
    try {
      const result = await loadSummary(media, controller.signal);
      if (controller.signal.aborted) return;
      setPoints(result.points);
      setSourceLabel(result.source);
      if (!result.points.length) {
        setMessage("No readable transcript or video description is available to summarize for this link.");
      } else if (result.points.length < 5) {
        setMessage(`Only ${result.points.length} distinct key point${result.points.length === 1 ? "" : "s"} could be found, so the summary avoids adding unsupported details.`);
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setMessage("The summary could not be generated. Please try again or use the available subtitles.");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  async function copySummary() {
    try {
      await navigator.clipboard.writeText(points.map((point, index) => `${index + 1}. ${point}`).join("\n"));
      setCopyMessage("Copied!");
    } catch {
      setCopyMessage("Clipboard access is unavailable in this browser.");
    }
  }

  function downloadSummary() {
    if (!points.length) return;
    const summaryText = `${media.title}\n${sourceLabel}\n\n${points.map((point, index) => `${index + 1}. ${point}`).join("\n")}`;
    const objectUrl = URL.createObjectURL(new Blob([summaryText], { type: "text/plain;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = `${media.title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").trim() || "video"}-summary.txt`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }

  return (
    <>
      <button type="button" className="video-summary-trigger" onClick={() => void createSummary()}><Sparkles size={14} /> Summarize (5 Points)</button>
      {portalReady && createPortal(
        <AnimatePresence>
          {open && (
            <motion.div
              className="summary-modal-backdrop"
              role="presentation"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) closeModal();
              }}
            >
              <motion.section
                className="summary-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="summary-modal-title"
                initial={{ opacity: 0, y: 14, scale: .98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 10, scale: .98 }}
                transition={{ duration: .18 }}
              >
                <header className="summary-modal-header">
                  <span className="summary-modal-icon"><Sparkles size={19} /></span>
                  <div><h2 id="summary-modal-title">5-Point Key Takeaways</h2><p>{media.title}</p></div>
                  <button type="button" className="notes-modal-close" onClick={closeModal} aria-label="Close summary"><X size={17} /></button>
                </header>
                {sourceLabel && <p className="summary-modal-source">Summary source: {sourceLabel}</p>}
                <div className="summary-modal-content" aria-live="polite">
                  {loading ? (
                    <p className="summary-modal-state"><LoaderCircle className="spin" size={18} />Reading captions and preparing key points…</p>
                  ) : points.length ? (
                    <ol>{points.map((point, index) => <li key={`${index}-${point}`}>{point}</li>)}</ol>
                  ) : (
                    <p className="summary-modal-state"><AlertCircle size={18} />{message}</p>
                  )}
                  {!loading && points.length > 0 && message && <p className="summary-modal-note">{message}</p>}
                </div>
                <footer className="summary-modal-footer">
                  <span className="summary-copy-message" role="status">{copyMessage === "Copied!" && <Check size={13} />}{copyMessage}</span>
                  <button type="button" onClick={() => void copySummary()} disabled={!points.length}><Clipboard size={15} />Copy Summary</button>
                  <button type="button" onClick={downloadSummary} disabled={!points.length}><Download size={15} />Download Summary .TXT</button>
                </footer>
              </motion.section>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
}
