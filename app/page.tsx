"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, MotionConfig } from "framer-motion";
import { AlertCircle, Check, CircleHelp, Download, FileAudio2, FileVideo2, X } from "lucide-react";
import { apiFetch, downloadMedia, responseError } from "@/app/lib/api";
import { deleteAudioBlob, saveAudioBlob } from "@/app/lib/audioStorage";
import usePrefersReducedMotion from "@/app/lib/usePrefersReducedMotion";
import AppSplash from "@/app/components/AppSplash";
import AnimatedNumber from "@/app/components/AnimatedNumber";
import BottomNav from "@/app/components/BottomNav";
import DownloadPage from "@/app/components/DownloadPage";
import DownloadsPage from "@/app/components/DownloadsPage";
import HistoryDrawer from "@/app/components/HistoryDrawer";
import LinkInputCard from "@/app/components/LinkInputCard";
import HomeShowcase, { HomeHero } from "@/app/components/HomeShowcase";
import MediaPreviewCard from "@/app/components/MediaPreviewCard";
import MiniPlayerModal from "@/app/components/MiniPlayerModal";
import Navbar from "@/app/components/Navbar";
import ProfilePage from "@/app/components/ProfilePage";
import PremiumPage from "@/app/components/PremiumPage";
import PrivateVaultPage from "@/app/components/PrivateVaultPage";
import SettingsPage from "@/app/components/SettingsPage";
import Toast, { type ToastType } from "@/app/components/Toast";
import { useAudioPlayer } from "@/app/components/AudioPlayerProvider";
import type { HistoryItem, MediaInfo, MediaMode } from "@/app/types";

const HISTORY_KEY = "snapsave-history-v1";
const FAVORITES_KEY = "snapsave-favorites-v1";
const VAULT_ITEMS_KEY = "snapsave-vault-items-v1";
type DownloadStage = "idle" | "preparing" | "downloading" | "processing" | "completed" | "error";

function persistHistory(items: HistoryItem[]) {
  localStorage.setItem(HISTORY_KEY, JSON.stringify(items.map((item) => {
    const savedItem = { ...item };
    Reflect.deleteProperty(savedItem, "playbackUrl");
    return savedItem;
  })));
}

export default function Home() {
  const [sharedUrl, setSharedUrl] = useState("");
  const [downloadUrl, setDownloadUrl] = useState("");
  const [batchMode, setBatchMode] = useState(false);
  const [batchCount, setBatchCount] = useState(1);
  const [selectedItems, setSelectedItems] = useState<number[]>([0]);
  const [media, setMedia] = useState<MediaInfo | null>(null);
  const [mediaItems, setMediaItems] = useState<MediaInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [format, setFormat] = useState<MediaMode>("video");
  const [videoOnly, setVideoOnly] = useState(false);
  const [quality, setQuality] = useState("1080p");
  const [trimEnabled, setTrimEnabled] = useState(false);
  const [trimStart, setTrimStart] = useState("00:00");
  const [trimEnd, setTrimEnd] = useState("00:45");
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [vaultIds, setVaultIds] = useState<string[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [playerItem, setPlayerItem] = useState<HistoryItem | null>(null);
  const [progress, setProgress] = useState<number | null>(0);
  const [downloadSpeed, setDownloadSpeed] = useState("");
  const [downloadEta, setDownloadEta] = useState("");
  const [downloading, setDownloading] = useState(false);
  const [toast, setToast] = useState<{ id: number; message: string; type: ToastType } | null>(null);
  const [activeTab, setActiveTab] = useState("home");
  const [libraryTab, setLibraryTab] = useState<"history" | "favorites">("history");
  const [fetchError, setFetchError] = useState("");
  const [downloadStage, setDownloadStage] = useState<DownloadStage>("idle");
  const [downloadError, setDownloadError] = useState("");
  const [splashVisible, setSplashVisible] = useState(true);
  const downloadController = useRef<AbortController | null>(null);
  const toastId = useRef(0);
  const prefersReducedMotion = usePrefersReducedMotion();
  const { playAudio } = useAudioPlayer();
  const libraryHistory = history.filter((item) => !vaultIds.includes(item.id));
  const vaultItems = history.filter((item) => vaultIds.includes(item.id));

  useEffect(() => {
    try {
      const saved = localStorage.getItem(HISTORY_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Array<HistoryItem & { url?: string; originalUrl?: string; playbackUrl?: string }>;
        const migrated = parsed.map((item) => ({
          ...item,
          ...(!item.sourceUrl && (item.url || item.originalUrl)
            ? { sourceUrl: item.url || item.originalUrl }
            : {}),
        }));
        setHistory(migrated);
        if (parsed.some((item) => "playbackUrl" in item || item.url || item.originalUrl)) {
          try {
            persistHistory(migrated);
          } catch {
            notify("Your history loaded, but temporary playback links could not be removed from local storage.", "error");
          }
        }
      }
    } catch {
      localStorage.removeItem(HISTORY_KEY);
    }
    try {
      const savedFavorites = localStorage.getItem(FAVORITES_KEY);
      if (savedFavorites) {
        const favoriteIds = JSON.parse(savedFavorites) as string[];
        const savedHistory = localStorage.getItem(HISTORY_KEY);
        const existingIds = new Set(savedHistory ? (JSON.parse(savedHistory) as HistoryItem[]).map((item) => item.id) : []);
        const validFavorites = favoriteIds.filter((id) => existingIds.has(id));
        setFavorites(validFavorites);
        localStorage.setItem(FAVORITES_KEY, JSON.stringify(validFavorites));
      }
    } catch {
      localStorage.removeItem(FAVORITES_KEY);
    }
    try {
      const savedVaultIds = localStorage.getItem(VAULT_ITEMS_KEY);
      if (savedVaultIds) {
        const parsedIds: unknown = JSON.parse(savedVaultIds);
        if (!Array.isArray(parsedIds) || !parsedIds.every((id): id is string => typeof id === "string")) {
          throw new Error("Invalid Vault item list");
        }
        setVaultIds(parsedIds);
      }
    } catch {
      localStorage.removeItem(VAULT_ITEMS_KEY);
    }

    const params = new URLSearchParams(window.location.search);
    const shared = params.get("url") || params.get("text") || "";
    const sharedLink = shared.match(/https?:\/\/\S+/)?.[0] || shared;
    if (sharedLink) {
      setSharedUrl(sharedLink);
      setDownloadUrl(sharedLink);
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(
      () => setSplashVisible(false),
      prefersReducedMotion ? 100 : 1450,
    );
    return () => window.clearTimeout(timer);
  }, [prefersReducedMotion]);

  useEffect(() => () => {
    downloadController.current?.abort();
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

  const notify = useCallback((message: string, type: ToastType = "success") => {
    setToast({ id: ++toastId.current, message, type });
  }, []);
  const dismissToast = useCallback(() => setToast(null), []);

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
    setVideoOnly(false);
    setDownloadUrl(urls.join("\n"));
    setFetchError("");
    setDownloadStage("idle");
    setDownloadError("");
    setMedia(null);
    setMediaItems([]);
    try {
      const responses = await Promise.all(urls.map(async (url) => {
        const response = await apiFetch("/api/fetch", {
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
    setDownloadStage("preparing");
    setDownloadError("");
    setProgress(0);
    setDownloadSpeed("");
    setDownloadEta("");
    let completed = 0;
    let lastLoaded = 0;
    let lastSample = Date.now();
    try {
      for (let index = 0; index < selectedMedia.length; index += 1) {
        const item = selectedMedia[index];
        const itemFormats = videoOnly ? item.formats.video_only ?? [] : item.formats[format];
        const selectedFormats = videoOnly ? media.formats.video_only ?? [] : media.formats[format];
        const selectedLabel = selectedFormats.find((entry) => entry.format_id === quality)?.label;
        const chosen = itemFormats.find((entry) => entry.format_id === quality)
          ?? itemFormats.find((entry) => entry.label === selectedLabel)
          ?? itemFormats[0];
        if (!chosen) throw new Error(`No ${format} format is available for “${item.title}”.`);

        const id = crypto.randomUUID();
        const downloadedFile = await downloadMedia({
          url: item.url,
          format_id: chosen.format_id,
          audio_only: format === "audio",
          video_only: videoOnly,
          ...(trimEnabled ? { start_time: trimStart, end_time: trimEnd } : {}),
        }, controller.signal, (percent, loaded, total) => {
          if (percent === 100) setDownloadStage("processing");
          else if (loaded > 0) setDownloadStage("downloading");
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
          id,
          title: item.title,
          creator: item.creator,
          platform: item.platform,
          thumbnail: item.thumbnail,
          format: format === "video" ? "MP4" : "MP3",
          quality: chosen.label,
          filename: downloadedFile.filename,
          createdAt: new Date().toISOString(),
          duration: item.duration,
          bytes: downloadedFile.bytes,
          sourceUrl: item.url,
          ...(downloadedFile.localUri ? { localUri: downloadedFile.localUri } : {}),
          ...(format === "audio" ? { audioFormatId: chosen.format_id } : {}),
        };
        if (downloadedFile.audioBlob) {
          try {
            await saveAudioBlob(id, downloadedFile.audioBlob);
          } catch {
            notify("The audio was downloaded, but could not be cached for offline playback.", "error");
          }
        }
        setHistory((previous) => {
          const next = [savedItem, ...previous].slice(0, 40);
          try {
            persistHistory(next);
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

      setDownloadStage("completed");
      notify(`${completed} file${completed === 1 ? "" : "s"} saved successfully.`);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        setDownloadStage("error");
        setDownloadError("Download cancelled.");
        notify("Download cancelled.");
      } else {
        const message = error instanceof Error ? error.message : "Download could not start.";
        setDownloadStage("error");
        setDownloadError(message);
        notify(message, "error");
      }
    } finally {
      downloadController.current = null;
      setDownloading(false);
    }
  }

  function navigate(tab: string) {
    setActiveTab(tab);
    if (tab === "downloads") {
      setHistoryOpen(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (tab === "profile") {
      setHistoryOpen(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (tab === "settings") {
      setHistoryOpen(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (tab === "premium") {
      setHistoryOpen(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (tab === "download") {
      setHistoryOpen(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (tab === "batch") {
      setBatchMode(true);
      document.getElementById("link-input")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setBatchMode(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function openLibrary(tab: "history" | "favorites") {
    setLibraryTab(tab);
    navigate("downloads");
  }

  function clearHistory() {
    const remaining = history.filter((item) => vaultIds.includes(item.id));
    const removed = history.filter((item) => !vaultIds.includes(item.id));
    const remainingFavorites = favorites.filter((id) => vaultIds.includes(id));
    setHistory(remaining);
    setFavorites(remainingFavorites);
    if (playerItem && !vaultIds.includes(playerItem.id)) setPlayerItem(null);
    void Promise.all(removed.map((item) => deleteAudioBlob(item.id))).catch(() => {
      notify("Your history was cleared, but some cached audio could not be removed.", "error");
    });
    try {
      persistHistory(remaining);
      localStorage.setItem(FAVORITES_KEY, JSON.stringify(remainingFavorites));
      notify("Your history has been cleared. Vault items were kept.");
    } catch {
      notify("History was cleared for this session, but the change could not be saved on this device.", "error");
    }
  }

  function moveItemToVault(item: HistoryItem) {
    if (vaultIds.includes(item.id)) return;
    const nextIds = [...vaultIds, item.id];
    try {
      localStorage.setItem(VAULT_ITEMS_KEY, JSON.stringify(nextIds));
      setVaultIds(nextIds);
      notify("Moved to your Private Vault.");
    } catch {
      notify("This item could not be moved because Vault storage is unavailable.", "error");
    }
  }

  function moveItemBackToHistory(item: HistoryItem) {
    const nextIds = vaultIds.filter((id) => id !== item.id);
    try {
      localStorage.setItem(VAULT_ITEMS_KEY, JSON.stringify(nextIds));
      setVaultIds(nextIds);
      notify("Moved back to History.");
    } catch {
      notify("This item could not be moved back because Vault storage is unavailable.", "error");
    }
  }

  function deleteHistoryItem(item: HistoryItem) {
    if (!window.confirm(`Remove "${item.title}" from download history? The downloaded file itself will not be deleted.`)) return;
    const nextHistory = history.filter((entry) => entry.id !== item.id);
    const nextFavorites = favorites.filter((id) => id !== item.id);
    setHistory(nextHistory);
    setFavorites(nextFavorites);
    if (playerItem?.id === item.id) setPlayerItem(null);
    void deleteAudioBlob(item.id).catch(() => {
      notify("Item removed from history, but its cached audio could not be removed.", "error");
    });
    try {
      persistHistory(nextHistory);
      localStorage.setItem(FAVORITES_KEY, JSON.stringify(nextFavorites));
      notify("Item removed from download history.");
    } catch {
      notify("Item removed for this session, but the change could not be saved on this device.", "error");
    }
  }

  function openHistoryItem(item: HistoryItem) {
    if (item.format.toUpperCase() === "MP3") {
      setPlayerItem(null);
      void playAudio(item);
      return;
    }
    setPlayerItem(item);
  }

  function toggleFavorite(item: HistoryItem) {
    const nextFavorites = favorites.includes(item.id)
      ? favorites.filter((id) => id !== item.id)
      : [...favorites, item.id];
    setFavorites(nextFavorites);
    try {
      localStorage.setItem(FAVORITES_KEY, JSON.stringify(nextFavorites));
      notify(nextFavorites.includes(item.id) ? "Added to favorites." : "Removed from favorites.");
    } catch {
      notify("Favorite updated for this session, but the change could not be saved on this device.", "error");
    }
  }

  async function shareHistoryItem(item: HistoryItem) {
    const text = `${item.title} · ${item.quality} ${item.format} · ${item.platform}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: item.title, text });
        return;
      }
      if (!navigator.clipboard) throw new Error("Sharing and clipboard access are not available in this browser.");
      await navigator.clipboard.writeText(text);
      notify("Download details copied to clipboard.");
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      notify(error instanceof Error ? error.message : "Could not share this download.", "error");
    }
  }

  return (
    <MotionConfig reducedMotion={prefersReducedMotion ? "always" : "never"}>
      <>
      <main className="app-shell">
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={activeTab}
          className="route-transition"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.22, ease: "easeOut" }}
        >
      {activeTab === "download" ? (
        <DownloadPage
          url={downloadUrl}
          onUrlChange={setDownloadUrl}
          batchMode={batchMode}
          onBatchModeChange={setBatchMode}
          media={media}
          batchCount={batchCount}
          selected={selectedItems}
          onSelectedChange={setSelectedItems}
          loading={loading}
          fetchError={fetchError}
          mode={format}
          videoOnly={videoOnly}
          onVideoOnlyChange={setVideoOnly}
          quality={quality}
          downloading={downloading}
          progress={progress}
          downloadSpeed={downloadSpeed}
          downloadEta={downloadEta}
          downloadStage={downloadStage}
          downloadError={downloadError}
          trimStart={trimStart}
          trimEnd={trimEnd}
          onTrimChange={(range) => {
            setTrimEnabled(range.enabled);
            setTrimStart(range.start);
            setTrimEnd(range.end || media?.duration || "00:00");
          }}
          onFetch={fetchMedia}
          onModeChange={(next) => {
            setFormat(next);
            setQuality(media?.formats[next][0]?.format_id ?? "");
          }}
          onQualityChange={setQuality}
          onDownload={startDownload}
          onCancel={() => downloadController.current?.abort()}
          onHistory={() => openLibrary("history")}
          onFavorites={() => openLibrary("favorites")}
          onVault={() => navigate("vault")}
          onSettings={() => navigate("settings")}
          onHint={(message) => notify(message)}
        />
      ) : activeTab === "downloads" ? (
        <DownloadsPage
          initialTab={libraryTab}
          items={libraryHistory}
          favorites={favorites}
          onMoveToVault={moveItemToVault}
          onDownload={() => navigate("download")}
          onPlay={openHistoryItem}
          onShare={shareHistoryItem}
          onDelete={deleteHistoryItem}
          onToggleFavorite={toggleFavorite}
        />
      ) : activeTab === "vault" ? (
        <PrivateVaultPage
          items={vaultItems}
          onDownload={() => navigate("download")}
          onPlay={openHistoryItem}
          onMoveBack={moveItemBackToHistory}
        />
      ) : activeTab === "profile" ? (
        <ProfilePage
          downloadCount={libraryHistory.length}
          historyCount={libraryHistory.length}
          favoritesCount={favorites.filter((id) => libraryHistory.some((item) => item.id === id)).length}
          onHistory={() => openLibrary("history")}
          onFavorites={() => openLibrary("favorites")}
          onSettings={() => navigate("settings")}
          onHelp={() => notify("Help and support are coming soon.", "info")}
          onAbout={() => notify("Downvdo version 1.0.0", "info")}
          onPremium={() => navigate("premium")}
        />
      ) : activeTab === "settings" ? (
        <SettingsPage
          history={libraryHistory}
          onBack={() => navigate("profile")}
          onClearHistory={clearHistory}
          onHelp={() => notify("Help and support are coming soon.", "info")}
          onAbout={() => notify("Downvdo version 1.0.0", "info")}
        />
      ) : activeTab === "premium" ? (
        <PremiumPage
          onBack={() => navigate("profile")}
          onUpgrade={() => notify("Pro subscriptions and payment are not available yet. No payment has been started.", "info")}
        />
      ) : (
        <>
          <Navbar
            downloads={libraryHistory.length}
            onHistory={() => openLibrary("history")}
            onPremium={() => navigate("premium")}
            onSettings={() => navigate("settings")}
          />
          <div className="main-content">
            <HomeHero />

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
          <motion.div className="skeleton-card" aria-label="Loading media preview" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
            <div className="skeleton-image shimmer" />
            <div className="skeleton-lines"><i className="shimmer" /><i className="shimmer" /><i className="shimmer" /></div>
          </motion.div>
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
            <div className="progress-head"><span className="progress-icon"><Download size={16} /></span><span><strong>Saving to your library</strong><small>Streaming from the media server…</small></span><strong className="progress-percent">{progress === null ? "…" : <><AnimatedNumber value={progress} />%</>}</strong></div>
            <div className={`progress-track ${progress === null ? "indeterminate" : ""}`}>
              <motion.i
                initial={false}
                animate={progress === null ? { x: ["-100%", "360%"] } : { width: `${progress}%`, x: 0 }}
                transition={progress === null ? { duration: 1.2, repeat: Infinity, ease: "easeInOut" } : { duration: 0.24, ease: "linear" }}
              />
            </div>
            <div className="progress-foot"><motion.span key={`${downloadSpeed}-${downloadEta}`} initial={{ opacity: 0.75 }} animate={{ opacity: 1 }} transition={{ duration: 0.14 }}>{downloadSpeed || "Receiving media"}{downloadEta ? ` · ${downloadEta}` : ""}</motion.span><button onClick={() => downloadController.current?.abort()}>Cancel</button></div>
          </motion.section>
        )}

        <HomeShowcase history={libraryHistory} onPlay={openHistoryItem} onViewAll={() => navigate("downloads")} />
        <section className="trust-row"><span><span className="trust-icon"><Check size={12} /></span>History stays on this device</span><span><span className="trust-icon"><CircleHelp size={12} /></span>Just paste a link</span><span><span className="trust-icon"><FileVideo2 size={12} /></span>Video & audio formats</span></section>

            <div className="footnote"><span><FileAudio2 size={13} /> A little more room for what you love.</span><span>Save media you have permission to download.</span></div>
          </div>
        </>
      )}
        </motion.div>
      </AnimatePresence>

      <BottomNav active={activeTab === "settings" ? "profile" : activeTab === "downloads" ? "download" : activeTab} onNavigate={navigate} saves={libraryHistory.length} />
      <HistoryDrawer open={historyOpen} items={libraryHistory} onClose={() => setHistoryOpen(false)} onClear={clearHistory} onPlay={openHistoryItem} />
      <MiniPlayerModal item={playerItem} onClose={() => setPlayerItem(null)} />

      <AnimatePresence>
        {toast && <Toast key={toast.id} message={toast.message} type={toast.type} onDismiss={dismissToast} />}
      </AnimatePresence>
      </main>
      <AnimatePresence>
        {splashVisible && <AppSplash reducedMotion={Boolean(prefersReducedMotion)} />}
      </AnimatePresence>
      </>
    </MotionConfig>
  );
}
