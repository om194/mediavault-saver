"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import AnimatedNumber from "@/app/components/AnimatedNumber";
import {
  AlertCircle,
  ArrowDownToLine,
  AudioLines,
  BellRing,
  Check,
  ChevronDown,
  Clock3,
  Eye,
  Heart,
  Image,
  ImageUp,
  ImageDown,
  Link2,
  LockKeyhole,
  LoaderCircle,
  MessageCircle,
  MonitorPlay,
  Music2,
  Settings,
  ShieldCheck,
  Subtitles,
  Video,
  X,
  Zap,
} from "lucide-react";
import type { MediaInfo, MediaMode } from "@/app/types";
import TrimSelector from "@/app/components/TrimSelector";
import TranscriptNotesButton from "@/app/components/TranscriptNotesButton";
import CaptionHashtagCopier from "@/app/components/CaptionHashtagCopier";
import QRCodeButton from "@/app/components/QRCodeButton";
import VideoSummaryButton from "@/app/components/VideoSummaryButton";

type DownloadStage = "idle" | "preparing" | "downloading" | "processing" | "completed" | "error";

type Props = {
  url: string;
  onUrlChange: (value: string) => void;
  batchMode: boolean;
  onBatchModeChange: (enabled: boolean) => void;
  media: MediaInfo | null;
  batchCount: number;
  selected: number[];
  loading: boolean;
  fetchError: string;
  mode: MediaMode;
  videoOnly: boolean;
  onVideoOnlyChange: (videoOnly: boolean) => void;
  quality: string;
  downloading: boolean;
  progress: number | null;
  downloadSpeed: string;
  downloadEta: string;
  downloadStage: DownloadStage;
  downloadError: string;
  trimStart: string;
  trimEnd: string;
  onTrimChange: (range: { enabled: boolean; start: string; end: string }) => void;
  onSelectedChange: (selected: number[]) => void;
  onFetch: (urls: string[]) => void;
  onModeChange: (mode: MediaMode) => void;
  onQualityChange: (quality: string) => void;
  onDownload: () => void;
  onCancel: () => void;
  onHistory: () => void;
  onFavorites: () => void;
  onVault: () => void;
  onSettings: () => void;
  onHint: (message: string) => void;
};

type DownloadOption = "video-audio" | "video-only" | "audio-only" | "custom";

function qualitySummary(media: MediaInfo | null, mode: MediaMode): string {
  const formats = media?.formats[mode] ?? [];
  return formats.length ? formats.map((format) => format.label).join(" · ") : "Fetch a link to see available qualities";
}

function mediaDurationSeconds(media: MediaInfo): number | null {
  if (typeof media.duration_seconds === "number" && Number.isFinite(media.duration_seconds) && media.duration_seconds > 0) {
    return Math.floor(media.duration_seconds);
  }
  const parts = media.duration.split(":").map(Number);
  if (!parts.length || parts.some((part) => !Number.isFinite(part) || part < 0)) return null;
  const seconds = parts.reduce((total, part) => total * 60 + part, 0);
  return seconds > 0 ? Math.floor(seconds) : null;
}

function formatTrimTime(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  return hours
    ? `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`
    : `${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
}

const WHATSAPP_MAX_FILE_BYTES = 16 * 1024 * 1024;

function formatResolution(format: MediaInfo["formats"]["video"][number]): number {
  if (typeof format.height === "number") return format.height;
  return Number(format.label.match(/(\d{3,4})p/i)?.[1] ?? 0);
}

function formatBitrate(format: MediaInfo["formats"]["video"][number]): number | null {
  const match = `${format.label} ${format.format_note}`.match(/(\d+(?:\.\d+)?)\s*(k|kbps)\b/i);
  if (!match) return null;
  return Number(match[1]) * 1000;
}

function formatEstimatedSize(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes <= 0) return "Unavailable";
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

function chooseWhatsAppFormat(formats: MediaInfo["formats"]["video"]): MediaInfo["formats"]["video"][number] | undefined {
  const highestResolutionFirst = (items: typeof formats) => [...items].sort(
    (a, b) => formatResolution(b) - formatResolution(a) || (a.filesize ?? Infinity) - (b.filesize ?? Infinity),
  );
  const underLimit = formats.filter((format) => format.filesize !== null && format.filesize < WHATSAPP_MAX_FILE_BYTES);
  if (underLimit.length) return highestResolutionFirst(underLimit)[0];

  const unknownSize = formats.filter((format) => format.filesize === null);
  if (unknownSize.length) {
    for (const preferredHeight of [360, 480]) {
      const preferred = unknownSize.find((format) => formatResolution(format) === preferredHeight);
      if (preferred) return preferred;
    }
    const withBitrate = unknownSize
      .map((format) => ({ format, bitrate: formatBitrate(format) }))
      .filter((entry): entry is { format: (typeof formats)[number]; bitrate: number } => entry.bitrate !== null)
      .sort((a, b) => a.bitrate - b.bitrate);
    if (withBitrate.length) return withBitrate[0].format;
    return highestResolutionFirst(unknownSize).at(-1);
  }

  return [...formats]
    .filter((format) => format.filesize !== null)
    .sort((a, b) => (a.filesize ?? Infinity) - (b.filesize ?? Infinity))[0];
}

export default function DownloadPage({
  url,
  onUrlChange,
  batchMode,
  onBatchModeChange,
  media,
  batchCount,
  selected,
  loading,
  fetchError,
  mode,
  videoOnly,
  onVideoOnlyChange,
  quality,
  downloading,
  progress,
  downloadSpeed,
  downloadEta,
  downloadStage,
  downloadError,
  trimStart,
  trimEnd,
  onTrimChange,
  onSelectedChange,
  onFetch,
  onModeChange,
  onQualityChange,
  onDownload,
  onCancel,
  onHistory,
  onFavorites,
  onVault,
  onSettings,
  onHint,
}: Props) {
  const [option, setOption] = useState<DownloadOption>(mode === "audio" ? "audio-only" : "video-audio");
  const [trimExpandRequest, setTrimExpandRequest] = useState(0);
  const [whatsappShareMode, setWhatsappShareMode] = useState(false);
  const qualityBeforeShareMode = useRef<string | null>(null);
  const qualities = videoOnly
    ? media?.formats.video_only ?? []
    : media?.formats[mode] ?? [];
  const selectedFormat = qualities.find((format) => format.format_id === quality);
  const availableVideoOnly = useMemo(
    () => media?.formats.video_only ?? [],
    [media],
  );
  const hasVideo = Boolean(media?.formats.video.length);
  const hasAudio = Boolean(media?.formats.audio.length);

  useEffect(() => {
    if (media) {
      setOption(media.formats.video.length ? "video-audio" : "audio-only");
      setWhatsappShareMode(false);
      qualityBeforeShareMode.current = null;
    }
  }, [media]);

  function chooseOption(next: DownloadOption) {
    if (whatsappShareMode) {
      setWhatsappShareMode(false);
      const previousQuality = qualityBeforeShareMode.current;
      if (previousQuality && media?.formats.video.some((format) => format.format_id === previousQuality)) {
        onQualityChange(previousQuality);
      }
      qualityBeforeShareMode.current = null;
    }
    setOption(next);
    onVideoOnlyChange(next === "video-only");
    if (next === "audio-only") onModeChange("audio");
    else onModeChange("video");
    if (next === "video-only") {
      const firstVideoOnly = availableVideoOnly[0];
      if (firstVideoOnly) onQualityChange(firstVideoOnly.format_id);
    }
  }

  function toggleWhatsAppShareMode() {
    if (!media || !hasVideo) return;
    if (whatsappShareMode) {
      setWhatsappShareMode(false);
      const previousQuality = qualityBeforeShareMode.current;
      if (previousQuality && media.formats.video.some((format) => format.format_id === previousQuality)) {
        onQualityChange(previousQuality);
      }
      qualityBeforeShareMode.current = null;
      return;
    }

    const shareFormat = chooseWhatsAppFormat(media.formats.video);
    if (!shareFormat) {
      onHint("No video formats are available for WhatsApp Share Mode.");
      return;
    }
    qualityBeforeShareMode.current = quality;
    onQualityChange(shareFormat.format_id);
    setWhatsappShareMode(true);
  }

  function prepareRingtone() {
    if (!media) return;
    const duration = mediaDurationSeconds(media);
    const end = formatTrimTime(duration === null ? 30 : Math.min(30, duration));
    setOption("audio-only");
    onVideoOnlyChange(false);
    onModeChange("audio");
    onQualityChange(media.formats.audio[0]?.format_id ?? "");
    onTrimChange({ enabled: true, start: "00:00", end });
    setTrimExpandRequest((current) => current + 1);
    onHint("30s Ringtone trim ready — adjust range or click Download Now");
  }

  async function saveWallpaper() {
    if (!media?.thumbnail) {
      onHint("No video frame or thumbnail is available for this media.");
      return;
    }

    try {
      const canvas = document.createElement("canvas");
      canvas.width = 1920;
      canvas.height = 1080;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Canvas is unavailable in this browser.");

      const drawCover = (source: CanvasImageSource, width: number, height: number) => {
        const scale = Math.max(canvas.width / width, canvas.height / height);
        const cropWidth = canvas.width / scale;
        const cropHeight = canvas.height / scale;
        context.drawImage(
          source,
          (width - cropWidth) / 2,
          (height - cropHeight) / 2,
          cropWidth,
          cropHeight,
          0,
          0,
          canvas.width,
          canvas.height,
        );
      };

      const previewVideo = document.querySelector<HTMLVideoElement>(".download-result video");
      if (previewVideo && previewVideo.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && !previewVideo.paused) {
        drawCover(previewVideo, previewVideo.videoWidth, previewVideo.videoHeight);
      } else {
        const image = new window.Image();
        image.crossOrigin = "anonymous";
        image.src = media.thumbnail;
        await image.decode();
        if (!image.naturalWidth || !image.naturalHeight) throw new Error("The video thumbnail is unavailable.");
        drawCover(image, image.naturalWidth, image.naturalHeight);
      }

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((result) => {
          if (result) resolve(result);
          else reject(new Error("Could not create the wallpaper image."));
        }, "image/png");
      });
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = "Downvdo-Wallpaper.png";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      onHint("HD wallpaper saved.");
    } catch (error) {
      onHint(error instanceof Error ? `Could not save wallpaper: ${error.message}` : "Could not save the wallpaper image.");
    }
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const urls = url.split(/\s+/).map((value) => value.trim()).filter(Boolean);
    onFetch(urls);
  }

  const statusLabel = {
    preparing: "Preparing download",
    downloading: "Downloading",
    processing: "Processing",
    completed: "Completed",
    error: "Download error",
    idle: "",
  }[downloadStage];
  const ctaIcon = downloading
    ? <LoaderCircle className="spin" size={23} />
    : downloadStage === "completed"
      ? <Check size={23} />
      : downloadStage === "error"
        ? <AlertCircle size={23} />
        : <ArrowDownToLine size={25} />;
  const ctaLabel = downloading
    ? statusLabel || "Downloading…"
    : downloadStage === "completed"
      ? "Download Complete"
      : downloadStage === "error"
        ? "Retry Download"
        : "Download Now";

  return (
    <div className="download-page">
      <header className="download-header">
        <a className="download-brand" href="/" aria-label="Downvdo home">
          <span className="download-brand-mark"><ArrowDownToLine size={25} strokeWidth={2.5} /></span>
          <span><strong>Down<span>vdo</span></strong><small>Download · Save · Share</small></span>
        </a>
        <nav className="download-header-nav" aria-label="Download page navigation">
          <button type="button" className="download-tab active" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}><ArrowDownToLine size={17} /> Download</button>
          <button type="button" className="download-tab" onClick={onHistory}><Clock3 size={17} /> History</button>
          <button type="button" className="download-tab" onClick={onFavorites}><Heart size={17} /> Favorites</button>
          <button type="button" className="download-tab" onClick={onVault}><LockKeyhole size={17} /> Vault</button>
          <button type="button" className="download-settings" aria-label="Settings" onClick={onSettings}><Settings size={19} /></button>
        </nav>
      </header>

      <div className="download-content">
        <section className="download-input-card" aria-labelledby="paste-video-heading">
          <div className="download-card-heading">
            <span className="download-heading-icon"><Link2 size={21} /></span>
            <div>
              <h1 id="paste-video-heading">Paste Video Link</h1>
              <p>Paste a link from YouTube, Instagram, TikTok, Facebook &amp; more</p>
            </div>
          </div>
          <div className="download-input-tools">
            <button type="button" className={batchMode ? "selected" : ""} onClick={() => onBatchModeChange(!batchMode)}>
              {batchMode ? "Batch links on" : "Single link"}
            </button>
            {batchMode && <span>One link per line</span>}
          </div>
          <form onSubmit={submit}>
            <div className={`download-url-field ${batchMode ? "multiline" : ""}`}>
              <Link2 size={21} aria-hidden="true" />
              {batchMode ? (
                <textarea value={url} onChange={(event) => onUrlChange(event.target.value)} placeholder="Paste links here, one per line…" aria-label="Video links" rows={3} />
              ) : (
                <input value={url} onChange={(event) => onUrlChange(event.target.value)} placeholder="https://…" aria-label="Video link" inputMode="url" autoComplete="url" />
              )}
              {url && <button type="button" className="clear-url" aria-label="Clear link" onClick={() => onUrlChange("")}><X size={19} /></button>}
            </div>
            <button className="get-info-button" type="submit" disabled={loading || !url.trim()}>
              {loading ? <><LoaderCircle className="spin" size={20} /> Fetching metadata…</> : <><ArrowDownToLine size={22} /> Get Video Info</>}
            </button>
          </form>
          {fetchError && !loading && <motion.p className="download-inline-error" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0, x: [0, -2, 2, 0] }} transition={{ duration: 0.24 }}><AlertCircle size={15} />{fetchError}</motion.p>}
          {loading && (
            <motion.div className="download-loading-card" role="status" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
              <span className="download-loading-thumb shimmer" />
              <span className="download-loading-copy"><i className="shimmer" /><i className="shimmer" /><i className="shimmer" /><small><LoaderCircle className="spin" size={13} /> Fetching metadata from the source…</small></span>
            </motion.div>
          )}
        </section>

        {media && !loading && (
          <motion.div className="download-result" key={media.id} initial={{ opacity: 0, y: 18, scale: 0.985 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.28, ease: "easeOut" }}>
            <section className="download-media-card" aria-label="Video information">
              <div className="download-thumbnail">
                {media.thumbnail ? <img src={media.thumbnail} alt="" /> : <span><Image size={28} /></span>}
                <span className="download-duration"><Clock3 size={13} />{media.duration}</span>
              </div>
              <div className="download-media-details">
                <span className="download-platform">{media.platform}</span>
                <h2>{media.title}</h2>
                <p className="download-media-meta"><span><MonitorPlay size={15} />{selectedFormat?.label ?? qualities[0]?.label ?? "Quality unavailable"}</span><span><Clock3 size={15} />{media.duration}</span><span><Eye size={15} />{media.views}</span></p>
                <span className="ready-badge"><Check size={14} /> Ready to Download</span>
              </div>
            </section>
            {batchCount > 1 && (
              <section className="download-batch-select" aria-label="Choose batch downloads">
                <div><strong>{selected.length} of {batchCount} selected</strong><small>Choose the items to download</small></div>
                <div>{Array.from({ length: batchCount }, (_, index) => (
                  <button
                    key={index}
                    type="button"
                    className={selected.includes(index) ? "selected" : ""}
                    aria-label={`Toggle item ${index + 1}`}
                    aria-pressed={selected.includes(index)}
                    onClick={() => onSelectedChange(selected.includes(index) ? selected.filter((item) => item !== index) : [...selected, index])}
                  >{selected.includes(index) ? <Check size={12} /> : index + 1}</button>
                ))}</div>
              </section>
            )}
            <div className="download-quick-actions">
              <button type="button" onClick={() => media.thumbnail ? window.open(media.thumbnail, "_blank", "noopener,noreferrer") : onHint("No thumbnail is available for this media.")}><ImageDown size={14} /> Save thumbnail</button>
              <button type="button" onClick={() => media.subtitles[0] ? window.open(media.subtitles[0].url, "_blank", "noopener,noreferrer") : onHint("No subtitle tracks are available for this media.")}><Subtitles size={14} /> Get subtitles</button>
              <TranscriptNotesButton media={media} />
              <VideoSummaryButton media={media} />
              <QRCodeButton url={media.url} title={media.title} className="download-quick-qr-button" iconOnly />
              <button type="button" onClick={prepareRingtone}><BellRing size={14} /> Make 30s Ringtone</button>
              <button type="button" onClick={() => void saveWallpaper()}><ImageUp size={14} /> Save HD Wallpaper</button>
            </div>
            <CaptionHashtagCopier media={media} />

            <section className="download-options" aria-labelledby="download-options-title">
              <h2 id="download-options-title"><Zap size={19} fill="currentColor" /> Choose Download Option</h2>
              <div className="download-option-grid">
                <motion.button type="button" className={`download-option ${option === "video-audio" ? "selected" : ""}`} onClick={() => chooseOption("video-audio")} disabled={!hasVideo} aria-pressed={option === "video-audio"} whileHover={!hasVideo ? undefined : { y: -1 }} whileTap={!hasVideo ? undefined : { scale: 0.985 }}>
                  <Video size={28} />
                  <span><strong>Video + Audio</strong><small>Best available quality</small></span>
                  {option === "video-audio" && <Check className="option-check" size={19} />}
                </motion.button>
                <motion.button type="button" className={`download-option ${option === "video-only" ? "selected" : ""}`} onClick={() => chooseOption("video-only")} disabled={!availableVideoOnly.length} aria-pressed={option === "video-only"} title={!availableVideoOnly.length ? "The source does not provide a compatible video-only format." : undefined} whileHover={!availableVideoOnly.length ? undefined : { y: -1 }} whileTap={!availableVideoOnly.length ? undefined : { scale: 0.985 }}>
                  <MonitorPlay size={28} />
                  <span><strong>Video Only</strong><small>{availableVideoOnly.length ? "No audio" : "Not available from source"}</small></span>
                  {option === "video-only" && <Check className="option-check" size={19} />}
                </motion.button>
                <motion.button type="button" className={`download-option ${option === "audio-only" ? "selected" : ""}`} onClick={() => chooseOption("audio-only")} disabled={!hasAudio} aria-pressed={option === "audio-only"} whileHover={!hasAudio ? undefined : { y: -1 }} whileTap={!hasAudio ? undefined : { scale: 0.985 }}>
                  <Music2 size={28} />
                  <span><strong>Audio Only</strong><small>{(mode === "audio" ? selectedFormat?.label : media.formats.audio[0]?.label) ?? "Audio format"}</small></span>
                  {option === "audio-only" && <Check className="option-check" size={19} />}
                </motion.button>
                <motion.button type="button" className={`download-option ${option === "custom" ? "selected" : ""}`} onClick={() => chooseOption("custom")} disabled={!hasVideo} aria-pressed={option === "custom"} whileHover={!hasVideo ? undefined : { y: -1 }} whileTap={!hasVideo ? undefined : { scale: 0.985 }}>
                  <Image size={28} />
                  <span><strong>Custom Quality</strong><small>{qualitySummary(media, "video")}</small></span>
                  {option === "custom" && <Check className="option-check" size={19} />}
                </motion.button>
              </div>
            </section>

            <TrimSelector
              start={trimStart}
              end={trimEnd}
              onChange={onTrimChange}
              expandRequest={trimExpandRequest}
            />
            <label className="download-quality">
              <span><span className="quality-gem">◇</span><strong>Quality</strong></span>
              <span className="quality-select-wrap">
                <select value={selectedFormat?.format_id ?? ""} onChange={(event) => onQualityChange(event.target.value)} disabled={!qualities.length || downloading || whatsappShareMode} aria-label="Download quality">
                  {!qualities.length && <option value="">No qualities available</option>}
                  {qualities.map((item) => <option key={item.format_id} value={item.format_id}>{item.label}{item.format_note ? ` · ${item.format_note}` : ""}</option>)}
                </select>
                <ChevronDown size={18} />
              </span>
            </label>
            {option === "video-audio" && mode === "video" && !videoOnly && (
              <div className="whatsapp-share-mode">
                <button
                  type="button"
                  className={`whatsapp-share-pill${whatsappShareMode ? " active" : ""}`}
                  aria-pressed={whatsappShareMode}
                  onClick={toggleWhatsAppShareMode}
                  disabled={!media.formats.video.length || downloading}
                >
                  <MessageCircle size={15} />
                  <span>WhatsApp Share Mode (&lt; 16 MB)</span>
                  <span className="whatsapp-data-saver-badge">Data Saver</span>
                </button>
                <small>Optimized for instant WhatsApp sharing &amp; low data usage.</small>
                {whatsappShareMode && (
                  <small className="whatsapp-estimated-size">
                    Estimated file size: {formatEstimatedSize(selectedFormat?.filesize)}
                    {selectedFormat?.filesize !== null && selectedFormat?.filesize !== undefined && selectedFormat.filesize >= WHATSAPP_MAX_FILE_BYTES
                      ? " · Closest available format is over the 16 MB target."
                      : ""}
                  </small>
                )}
              </div>
            )}
            <motion.button className={`download-now-button ${downloadStage}`} type="button" onClick={onDownload} disabled={!selectedFormat || downloading}
              animate={!downloading && downloadStage === "idle" ? { scale: [1, 1.008, 1] } : { scale: 1 }}
              transition={!downloading && downloadStage === "idle" ? { duration: 2.8, repeat: Infinity, ease: "easeInOut" } : { duration: 0.16 }}
              whileHover={!downloading ? { scale: 1.015 } : undefined}
              whileTap={!downloading ? { scale: 0.975 } : undefined}
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.span className="download-cta-content" key={`${downloadStage}-${ctaLabel}`} initial={{ opacity: 0, y: 4, scale: 0.94 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -4, scale: 0.94 }} transition={{ duration: 0.14 }}>
                  {ctaIcon}{ctaLabel}
                </motion.span>
              </AnimatePresence>
            </motion.button>

            {(downloading || downloadStage === "completed" || downloadStage === "error") && (
              <motion.section className={`download-status ${downloadStage}`} aria-live="polite" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
                <div className="download-status-head">
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.span
                      key={downloadStage}
                      className="download-status-icon"
                      initial={{ opacity: 0, scale: 0.7 }}
                      animate={downloadStage === "error" ? { opacity: 1, scale: 1, x: [0, -3, 3, 0] } : { opacity: 1, scale: 1, x: 0 }}
                      exit={{ opacity: 0, scale: 0.75 }}
                      transition={{ duration: 0.2 }}
                    >
                      {downloadStage === "completed" ? <Check size={17} /> : downloadStage === "error" ? <AlertCircle size={17} /> : <LoaderCircle className="spin" size={17} />}
                    </motion.span>
                  </AnimatePresence>
                  <span><strong>{statusLabel}</strong><motion.small key={`${downloadStage}-${downloadSpeed}-${downloadError}`} initial={{ opacity: 0, y: 2 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.14 }}>{downloadStage === "error" ? downloadError : downloadStage === "completed" ? "Your file has been saved successfully." : downloadSpeed || "Waiting for download data…"}</motion.small></span>
                  {downloading && progress !== null && <strong className="download-percent"><AnimatedNumber value={progress} />%</strong>}
                </div>
                {downloading && <div className={`download-progress-track ${progress === null ? "indeterminate" : ""}`}><motion.i initial={false} animate={progress === null ? { x: ["-100%", "360%"] } : { width: `${progress}%`, x: 0 }} transition={progress === null ? { duration: 1.2, repeat: Infinity, ease: "easeInOut" } : { duration: 0.24, ease: "linear" }} /></div>}
                {downloading && <div className="download-status-foot"><motion.span key={downloadEta} initial={{ opacity: 0.75 }} animate={{ opacity: 1 }} transition={{ duration: 0.14 }}>{downloadEta || (progress === null ? "Progress unavailable" : "Receiving media")}</motion.span><button type="button" onClick={onCancel}>Cancel</button></div>}
              </motion.section>
            )}
          </motion.div>
        )}

        <section className="download-security" aria-label="Download benefits">
          <div><ShieldCheck size={22} /><span><strong>Safe &amp; Secure</strong><small>Private by design</small></span></div>
          <div><Check size={21} /><span><strong>No Watermark</strong><small>Original media</small></span></div>
          <div><Zap size={22} /><span><strong>High Speed</strong><small>Direct download</small></span></div>
        </section>
      </div>
    </div>
  );
}
