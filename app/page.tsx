"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, Check, CircleHelp, Download, FileAudio2, FileVideo2, X } from "lucide-react";
import { apiUrl, downloadMedia, responseError } from "@/app/lib/api";
import BottomNav from "@/app/components/BottomNav";
import HistoryDrawer from "@/app/components/HistoryDrawer";
import LinkInputCard from "@/app/components/LinkInputCard";
import MediaPreviewCard from "@/app/components/MediaPreviewCard";
import MiniPlayerModal from "@/app/components/MiniPlayerModal";
import Navbar from "@/app/components/Navbar";
import type { HistoryItem, MediaInfo, MediaMode } from "@/app/types";

const HISTORY_KEY = "snapsave-history-v1";

export default function Home() {
  const [sharedUrl, setSharedUrl] = useState("");
  const [batchMode, setBatchMode] = useState(false);
  const [batchCount, setBatchCount] = useState(1);
  const [selectedItems, setSelectedItems] = useState<number[]>([0]);
  const [media, setMedia] = useState<MediaInfo | null>(null);
  const [mediaItems, setMediaItems] = useState<MediaInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [format, setFormat] = useState<MediaMode>("video");
  const [quality, setQuality] = useState("1080p");
  const [trimEnabled, setTrimEnabled] = useState(false);
  const [trimStart, setTrimStart] = useState("00:00");
  const [trimEnd, setTrimEnd] = useState("00:45");
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [playerItem, setPlayerItem] = useState<HistoryItem | null>(null);
  const [progress, setProgress] = useState<number | null>(0);
  const [downloadSpeed, setDownloadSpeed] = useState("");
  const [downloadEta, setDownloadEta] = useState("");
  const [downloading, setDownloading] = useState(false);
  const [toastMessage, setToastMessage] = useState("");
  const [toastType, setToastType] = useState<"success" | "error">("success");
  const [activeTab, setActiveTab] = useState("home");
  const [fetchError, setFetchError] = useState("");
  const downloadController = useRef<AbortController | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(HISTORY_KEY);
      if (saved) setHistory(JSON.parse(saved) as HistoryItem[]);
    } catch {
      localStorage.removeItem(HISTORY_KEY);
    }

    const params = new URLSearchParams(window.location.search);
    const shared = params.get("url") || params.get("text") || "";
    const sharedLink = shared.match(/https?:\/\/\S+/)?.[0] || shared;
    if (sharedLink) {
      setSharedUrl(sharedLink);
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, []);

  useEffect(() => () => {
    downloadController.current?.abort();
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setHistoryOpen(false);
        setPlayerItem(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const notify = useCallback((message: string, type: "success" | "error" = "success") => {
    setToastMessage(message);
    setToastType(type);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMessage(""), 3400);
  }, []);

  async function fetchMedia(urls: string[]) {
    if (!urls.length) {
      notify("Paste a media link to get started.", "error");
      return;
    }
    if (urls.length > 10) {
      notify("Batch mode supports up to 10 links at a time.", "error");
      return;
    }
    setLoading(true);
    setFetchError("");
    setMedia(null);
    setMediaItems([]);
    try {
      const responses = await Promise.all(urls.map(async (url) => {
        const response = await fetch(apiUrl("/api/fetch"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url }),
        });
        if (!response.ok) throw await responseError(response);
        return await response.json() as { items: MediaInfo[]; is_playlist: boolean };
      }));
      const allItems = responses.flatMap((response) => response.items).slice(0, 50);
      if (!allItems.length) throw new Error("No downloadable media was found for this link.");
      const firstMedia = allItems[0];
      setMedia(firstMedia);
      setMediaItems(allItems);
      setBatchCount(allItems.length);
      setSelectedItems(allItems.map((_, index) => index));
      const initialMode: MediaMode = firstMedia.formats.video.length ? "video" : "audio";
      setFormat(initialMode);
      setQuality(firstMedia.formats[initialMode][0]?.format_id ?? "");
      setTrimEnabled(false);
      setTrimStart("00:00");
      setTrimEnd(firstMedia.duration);
      if (allItems.length > 1 || urls.length > 1) notify(`${allItems.length} media item${allItems.length === 1 ? "" : "s"} ready to save.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Something went wrong fetching this link.";
      setFetchError(message);
      notify(message, "error");
    } finally {
      setLoading(false);
    }
  }

  async function startDownload() {
    if (!media || !mediaItems.length || !selectedItems.length || downloading) return;
    const controller = new AbortController();
    downloadController.current = controller;
    const selectedMedia = selectedItems.map((index) => mediaItems[index]).filter((item): item is MediaInfo => Boolean(item));
    setDownloading(true);
    setProgress(0);
    setDownloadSpeed("");
    setDownloadEta("");
    let completed = 0;
    let lastLoaded = 0;
    let lastSample = Date.now();
    try {
      for (let index = 0; index < selectedMedia.length; index += 1) {
        const item = selectedMedia[index];
        const itemFormats = item.formats[format];
        const chosen = itemFormats.find((entry) => entry.format_id === quality)
          ?? itemFormats.find((entry) => entry.label === media.formats[format].find((entry) => entry.format_id === quality)?.label)
          ?? itemFormats[0];
        if (!chosen) throw new Error(`No ${format} format is available for “${item.title}”.`);

        const downloadedFile = await downloadMedia({
          url: item.url,
          format_id: chosen.format_id,
          audio_only: format === "audio",
          ...(trimEnabled ? { start_time: trimStart, end_time: trimEnd } : {}),
        }, controller.signal, (percent, loaded, total) => {
          setProgress(percent === null ? null : Math.floor((index * 100 + percent) / selectedMedia.length));
          const now = Date.now();
          const elapsed = (now - lastSample) / 1000;
          if (elapsed >= 0.8) {
            const speed = (loaded - lastLoaded) / elapsed;
            setDownloadSpeed(speed > 0 ? `${(speed / 1_000_000).toFixed(1)} MB/s` : "");
            setDownloadEta(total && speed > 0 ? `${Math.ceil((total - loaded) / speed)}s left` : "");
            lastLoaded = loaded;
            lastSample = now;
          }
        });
        const savedItem: HistoryItem = {
          id: crypto.randomUUID(),
          title: item.title,
          creator: item.creator,
          platform: item.platform,
          thumbnail: item.thumbnail,
          format: format === "video" ? "MP4" : "MP3",
          quality: chosen.label,
          createdAt: new Date().toISOString(),
          duration: item.duration,
          ...(downloadedFile.localUri ? { localUri: downloadedFile.localUri } : {}),
        };
        setHistory((previous) => {
          const next = [savedItem, ...previous].slice(0, 40);
          try {
            localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
          } catch {
            notify("The file was saved, but this device could not store your history.", "error");
          }
          return next;
        });
        completed += 1;
        lastLoaded = 0;
        lastSample = Date.now();
        setProgress(Math.floor((completed * 100) / selectedMedia.length));
      }

      notify(`${completed} file${completed === 1 ? "" : "s"} saved successfully.`);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        notify("Download cancelled.");
      } else {
        notify(error instanceof Error ? error.message : "Download could not start.", "error");
      }
    } finally {
      downloadController.current = null;
      setDownloading(false);
    }
  }

  function navigate(tab: string) {
    setActiveTab(tab);
    if (tab === "downloads") {
      setHistoryOpen(true);
      return;
    }
    if (tab === "batch") {
      setBatchMode(true);
      document.getElementById("link-input")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (tab === "settings") {
      notify("Settings are coming soon.");
      return;
    }
    setBatchMode(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function clearHistory() {
    setHistory([]);
    localStorage.removeItem(HISTORY_KEY);
    setPlayerItem(null);
    notify("Your saved list has been cleared.");
  }

  return (
    <main className="app-shell">
      <Navbar downloads={history.length} onHistory={() => setHistoryOpen(true)} />
      <div className="main-content">
        <div className="welcome-strip">
          <div className="welcome-avatar"><span>✦</span></div>
          <p>Little moments, <strong>kept forever.</strong></p>
          <span className="welcome-sparkle">✧</span>
        </div>

        <div id="link-input">
          <LinkInputCard
            initialUrl={sharedUrl}
            mode={batchMode}
            loading={loading}
            onModeChange={setBatchMode}
            onFetch={fetchMedia}
          />
        </div>

        {loading && (
          <div className="skeleton-card" aria-label="Loading media preview">
            <div className="skeleton-image shimmer" />
            <div className="skeleton-lines"><i className="shimmer" /><i className="shimmer" /><i className="shimmer" /></div>
          </div>
        )}

        <AnimatePresence>
          {fetchError && !loading && (
            <motion.div className="inline-error" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
              <AlertCircle size={16} /><span>{fetchError}</span><button aria-label="Dismiss error" onClick={() => setFetchError("")}><X size={15} /></button>
            </motion.div>
          )}
        </AnimatePresence>

        {media && !loading && (
          <MediaPreviewCard
            media={media}
            mode={format}
            quality={quality}
            batchCount={batchCount}
            selected={selectedItems}
            onModeChange={(next) => {
              setFormat(next);
              setQuality(media.formats[next][0]?.format_id ?? "");
            }}
            onQualityChange={setQuality}
            onSelectedChange={setSelectedItems}
            onDownload={startDownload}
            onHint={(message) => notify(message)}
            onTrimChange={(range) => {
              setTrimEnabled(range.enabled);
              setTrimStart(range.start);
              setTrimEnd(range.end || media.duration);
            }}
            trimStart={trimStart}
            trimEnd={trimEnd}
          />
        )}

        {downloading && (
          <motion.section className="progress-card" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} aria-live="polite">
            <div className="progress-head"><span className="progress-icon"><Download size={16} /></span><span><strong>Saving to your library</strong><small>Streaming from the media server…</small></span><strong className="progress-percent">{progress === null ? "…" : `${progress}%`}</strong></div>
            <div className="progress-track"><motion.i animate={{ width: `${progress ?? 35}%` }} transition={{ duration: 0.2 }} /></div>
            <div className="progress-foot"><span>{downloadSpeed || "Receiving media"}{downloadEta ? ` · ${downloadEta}` : ""}</span><button onClick={() => downloadController.current?.abort()}>Cancel</button></div>
          </motion.section>
        )}

        <section className="trust-row"><span><span className="trust-icon"><Check size={12} /></span>Private by design</span><span><span className="trust-icon"><CircleHelp size={12} /></span>Just paste a link</span><span><span className="trust-icon"><FileVideo2 size={12} /></span>Ready for your library</span></section>

        <div className="footnote"><span><FileAudio2 size={13} /> A little more room for what you love.</span><span>Made for moments worth keeping <span className="footnote-heart">♥</span></span></div>
      </div>

      <BottomNav active={activeTab} onNavigate={navigate} saves={history.length} />
      <HistoryDrawer open={historyOpen} items={history} onClose={() => setHistoryOpen(false)} onClear={clearHistory} onPlay={setPlayerItem} />
      <MiniPlayerModal item={playerItem} onClose={() => setPlayerItem(null)} />

      <AnimatePresence>
        {toastMessage && (
          <motion.div className={`toast ${toastType}`} role="status" initial={{ opacity: 0, y: 14, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8 }}>
            <span>{toastType === "success" ? <Check size={15} /> : <AlertCircle size={15} />}</span>
            <p>{toastMessage}</p>
            <button onClick={() => setToastMessage("")} aria-label="Dismiss notification"><X size={14} /></button>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}
