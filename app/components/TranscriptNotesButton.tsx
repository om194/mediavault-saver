"use client";

import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, Clipboard, Download, FileText, LoaderCircle, X } from "lucide-react";
import { createPortal } from "react-dom";
import { useEffect, useState } from "react";
import type { MediaInfo, SubtitleTrack } from "@/app/types";

type Props = { media: MediaInfo };
type ExtractState = "loading" | "ready" | "empty" | "error";

function decodeCaptionText(value: string): string {
  const document = new DOMParser().parseFromString(value, "text/html");
  return document.body.textContent ?? value;
}

function formatCaptionParagraphs(lines: string[]): string {
  const paragraphs: string[] = [];
  let paragraph = "";
  for (const line of lines) {
    const next = paragraph ? `${paragraph} ${line}` : line;
    if (paragraph && next.length > 420) {
      paragraphs.push(paragraph);
      paragraph = line;
    } else {
      paragraph = next;
    }
  }
  if (paragraph) paragraphs.push(paragraph);
  return paragraphs.join("\n\n");
}

function parseCaptionText(source: string, extension: string): string {
  const normalizedExtension = extension.toLowerCase().replace(/^\./, "");
  const trimmedSource = source.replace(/^\uFEFF/, "").trim();

  if (normalizedExtension === "json3" || trimmedSource.startsWith("{")) {
    try {
      const payload: unknown = JSON.parse(trimmedSource);
      if (typeof payload === "object" && payload !== null && "events" in payload && Array.isArray(payload.events)) {
        const lines = payload.events.flatMap((event: unknown) => {
          if (typeof event !== "object" || event === null || !("segs" in event) || !Array.isArray(event.segs)) return [];
          const text = event.segs
            .flatMap((segment: unknown) => typeof segment === "object" && segment !== null && "utf8" in segment && typeof segment.utf8 === "string" ? [segment.utf8] : [])
            .join("")
            .trim();
          return text ? [text] : [];
        });
        if (lines.length) return formatCaptionParagraphs(lines);
      }
    } catch {
      if (normalizedExtension === "json3") return "";
    }
  }

  if (normalizedExtension === "ttml" || normalizedExtension === "xml" || trimmedSource.startsWith("<?xml")) {
    const document = new DOMParser().parseFromString(trimmedSource, "application/xml");
    if (!document.querySelector("parsererror")) {
      const lines = Array.from(document.getElementsByTagNameNS("*", "p"))
        .map((paragraph) => paragraph.textContent?.trim() ?? "")
        .filter(Boolean);
      if (lines.length) return formatCaptionParagraphs(lines);
    }
  }

  const lines = trimmedSource
    .split(/\r?\n/)
    .filter((line) => {
      const value = line.trim();
      return value
        && !/^WEBVTT(?:\s|$)/i.test(value)
        && !/^(?:NOTE|STYLE|REGION)(?:\s|$)/i.test(value)
        && !/^\d+$/.test(value)
        && !/^(?:Kind|Language):/i.test(value)
        && !/\d{1,2}:\d{2}(?::\d{2})?[.,]\d{3}\s+-->/.test(value);
    })
    .map((line) => line.replace(/<[^>]*>/g, "").replace(/\{\\an\d+\}/g, "").trim())
    .filter(Boolean);
  const decodedLines = decodeCaptionText(lines.join("\n"))
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  return formatCaptionParagraphs(decodedLines);
}

function captionPriority(track: SubtitleTrack): number {
  const language = track.language.toLowerCase();
  return language === "en" || language.startsWith("en-") ? 0 : 1;
}

export default function TranscriptNotesButton({ media }: Props) {
  const [notesOpen, setNotesOpen] = useState(false);
  const [extractState, setExtractState] = useState<ExtractState>("empty");
  const [extractedText, setExtractedText] = useState("");
  const [captionLabel, setCaptionLabel] = useState("");
  const [extractMessage, setExtractMessage] = useState("");
  const [copyMessage, setCopyMessage] = useState("");
  const [portalReady, setPortalReady] = useState(false);

  useEffect(() => setPortalReady(true), []);

  useEffect(() => {
    if (!notesOpen) return;
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setNotesOpen(false);
    }
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [notesOpen]);

  useEffect(() => {
    if (!copyMessage) return;
    const timer = window.setTimeout(() => setCopyMessage(""), 1800);
    return () => window.clearTimeout(timer);
  }, [copyMessage]);

  async function extractNotes() {
    setNotesOpen(true);
    setExtractedText("");
    setCaptionLabel("");
    setCopyMessage("");
    setExtractMessage("");
    const tracks = [...(media.subtitles ?? [])].sort((a, b) => captionPriority(a) - captionPriority(b));
    if (!tracks.length) {
      setExtractState("empty");
      setExtractMessage("No transcript or captions are available for this link.");
      return;
    }

    setExtractState("loading");
    let hadFetchError = false;
    for (const track of tracks) {
      try {
        const url = new URL(track.url);
        if (url.protocol !== "https:") continue;
        const response = await fetch(url.toString(), { mode: "cors" });
        if (!response.ok) {
          hadFetchError = true;
          continue;
        }
        const source = await response.text();
        if (/^\s*(?:<!doctype\s+html|<html\b)/i.test(source)) {
          hadFetchError = true;
          continue;
        }
        const text = parseCaptionText(source, track.ext);
        if (!text) continue;
        setExtractedText(text);
        setCaptionLabel(track.name || track.language || track.ext.toUpperCase());
        setExtractState("ready");
        return;
      } catch {
        hadFetchError = true;
      }
    }

    setExtractState(hadFetchError ? "error" : "empty");
    setExtractMessage(hadFetchError
      ? "We couldn't access captions for this link. Try the Get subtitles option or choose another source."
      : "No readable transcript or captions are available for this link.");
  }

  async function copyAllText() {
    try {
      await navigator.clipboard.writeText(extractedText);
      setCopyMessage("Copied!");
    } catch {
      setCopyMessage("Clipboard access is unavailable in this browser.");
    }
  }

  function downloadText() {
    const blob = new Blob([extractedText], { type: "text/plain;charset=utf-8" });
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = `${media.title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").trim() || "notes"}-notes.txt`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }

  return (
    <>
      <button type="button" onClick={extractNotes}><FileText size={14} /> Extract Notes / Script</button>
      {portalReady && createPortal(
        <AnimatePresence>
          {notesOpen && (
            <motion.div
              className="notes-modal-backdrop"
              role="presentation"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) setNotesOpen(false);
              }}
            >
              <motion.section
                className="notes-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="notes-modal-title"
                initial={{ opacity: 0, y: 16, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 12, scale: 0.98 }}
                transition={{ duration: 0.18 }}
              >
                <header className="notes-modal-header">
                  <span className="notes-modal-icon"><FileText size={19} /></span>
                  <div><h2 id="notes-modal-title">Smart Audio-to-Text</h2><p>{media.title}</p></div>
                  <button type="button" className="notes-modal-close" onClick={() => setNotesOpen(false)} aria-label="Close notes"><X size={18} /></button>
                </header>
                {extractState === "loading" ? (
                  <div className="notes-modal-message" role="status"><LoaderCircle className="spin" size={20} /><span>Extracting transcript from available captions…</span></div>
                ) : extractState === "ready" ? (
                  <>
                    <div className="notes-modal-meta">{captionLabel} · Transcript / captions</div>
                    <div className="notes-modal-text" tabIndex={0}>{extractedText}</div>
                    <div className="notes-modal-footer">
                      <span className="notes-copy-status" role="status">{copyMessage}</span>
                      <button type="button" className="notes-secondary-button" onClick={copyAllText}><Clipboard size={15} /> Copy All Text</button>
                      <button type="button" className="notes-primary-button" onClick={downloadText}><Download size={15} /> Download .TXT</button>
                    </div>
                  </>
                ) : (
                  <div className={`notes-modal-message ${extractState === "error" ? "error" : ""}`} role={extractState === "error" ? "alert" : "status"}>
                    {extractState === "error" ? <AlertCircle size={20} /> : <FileText size={20} />}
                    <span>{extractMessage}</span>
                  </div>
                )}
              </motion.section>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
}
