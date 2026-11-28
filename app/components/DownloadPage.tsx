"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowDownToLine,
  AudioLines,
  Check,
  ChevronDown,
  Clock3,
  Eye,
  Heart,
  Image,
  ImageDown,
  Link2,
  LoaderCircle,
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
  onSettings: () => void;
  onHint: (message: string) => void;
};

type DownloadOption = "video-audio" | "video-only" | "audio-only" | "custom";

function qualitySummary(media: MediaInfo | null, mode: MediaMode): string {
  const formats = media?.formats[mode] ?? [];
  return formats.length ? formats.map((format) => format.label).join(" · ") : "Fetch a link to see available qualities";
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
  onSettings,
  onHint,
}: Props) {
  const [option, setOption] = useState<DownloadOption>(mode === "audio" ? "audio-only" : "video-audio");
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
    if (media) setOption(media.formats.video.length ? "video-audio" : "audio-only");
  }, [media]);

  function chooseOption(next: DownloadOption) {
    setOption(next);
    onVideoOnlyChange(next === "video-only");
    if (next === "audio-only") onModeChange("audio");
    else onModeChange("video");
    if (next === "video-only") {
      const firstVideoOnly = availableVideoOnly[0];
      if (firstVideoOnly) onQualityChange(firstVideoOnly.format_id);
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

  return (
    <div className="download-page">
      <header className="download-header">
        <a className="download-brand" href="/" aria-label="SnapSave home">
          <span className="download-brand-mark"><ArrowDownToLine size={25} strokeWidth={2.5} /></span>
          <span><strong>Snap<span>Save</span></strong><small>Download · Save · Share</small></span>
        </a>
        <nav className="download-header-nav" aria-label="Download page navigation">
          <button type="button" className="download-tab active" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}><ArrowDownToLine size={17} /> Download</button>
          <button type="button" className="download-tab" onClick={onHistory}><Clock3 size={17} /> History</button>
          <button type="button" className="download-tab" onClick={onFavorites}><Heart size={17} /> Favorites</button>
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
          {fetchError && !loading && <p className="download-inline-error"><AlertCircle size={15} />{fetchError}</p>}
          {loading && <div className="download-fetch-status" role="status"><LoaderCircle className="spin" size={16} /> Fetching metadata from the source…</div>}
        </section>

        {media && !loading && (
          <>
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
            </div>

            <section className="download-options" aria-labelledby="download-options-title">
              <h2 id="download-options-title"><Zap size={19} fill="currentColor" /> Choose Download Option</h2>
              <div className="download-option-grid">
                <button type="button" className={`download-option ${option === "video-audio" ? "selected" : ""}`} onClick={() => chooseOption("video-audio")} disabled={!hasVideo} aria-pressed={option === "video-audio"}>
                  <Video size={28} />
                  <span><strong>Video + Audio</strong><small>Best available quality</small></span>
                  {option === "video-audio" && <Check className="option-check" size={19} />}
                </button>
                <button type="button" className={`download-option ${option === "video-only" ? "selected" : ""}`} onClick={() => chooseOption("video-only")} disabled={!availableVideoOnly.length} aria-pressed={option === "video-only"} title={!availableVideoOnly.length ? "The source does not provide a compatible video-only format." : undefined}>
                  <MonitorPlay size={28} />
                  <span><strong>Video Only</strong><small>{availableVideoOnly.length ? "No audio" : "Not available from source"}</small></span>
                  {option === "video-only" && <Check className="option-check" size={19} />}
                </button>
                <button type="button" className={`download-option ${option === "audio-only" ? "selected" : ""}`} onClick={() => chooseOption("audio-only")} disabled={!hasAudio} aria-pressed={option === "audio-only"}>
                  <Music2 size={28} />
                  <span><strong>Audio Only</strong><small>{(mode === "audio" ? selectedFormat?.label : media.formats.audio[0]?.label) ?? "Audio format"}</small></span>
                  {option === "audio-only" && <Check className="option-check" size={19} />}
                </button>
                <button type="button" className={`download-option ${option === "custom" ? "selected" : ""}`} onClick={() => chooseOption("custom")} disabled={!hasVideo} aria-pressed={option === "custom"}>
                  <Image size={28} />
                  <span><strong>Custom Quality</strong><small>{qualitySummary(media, "video")}</small></span>
                  {option === "custom" && <Check className="option-check" size={19} />}
                </button>
              </div>
            </section>

            <TrimSelector
              start={trimStart}
              end={trimEnd}
              onChange={onTrimChange}
            />
            <label className="download-quality">
              <span><span className="quality-gem">◇</span><strong>Quality</strong></span>
              <span className="quality-select-wrap">
                <select value={selectedFormat?.format_id ?? ""} onChange={(event) => onQualityChange(event.target.value)} disabled={!qualities.length || downloading} aria-label="Download quality">
                  {!qualities.length && <option value="">No qualities available</option>}
                  {qualities.map((item) => <option key={item.format_id} value={item.format_id}>{item.label}{item.format_note ? ` · ${item.format_note}` : ""}</option>)}
                </select>
                <ChevronDown size={18} />
              </span>
            </label>
            <button className="download-now-button" type="button" onClick={onDownload} disabled={!selectedFormat || downloading}>
              {downloading ? <><LoaderCircle className="spin" size={23} /> {statusLabel || "Downloading…"}</> : <><ArrowDownToLine size={25} /> Download Now</>}
            </button>

            {(downloading || downloadStage === "completed" || downloadStage === "error") && (
              <section className={`download-status ${downloadStage}`} aria-live="polite">
                <div className="download-status-head">
                  <span className="download-status-icon">{downloadStage === "completed" ? <Check size={17} /> : downloadStage === "error" ? <AlertCircle size={17} /> : <LoaderCircle className="spin" size={17} />}</span>
                  <span><strong>{statusLabel}</strong><small>{downloadStage === "error" ? downloadError : downloadStage === "completed" ? "Your file has been saved successfully." : downloadSpeed || "Waiting for download data…"}</small></span>
                  {downloading && progress !== null && <strong className="download-percent">{progress}%</strong>}
                </div>
                {downloading && <div className={`download-progress-track ${progress === null ? "indeterminate" : ""}`}><i style={progress === null ? undefined : { width: `${progress}%` }} /></div>}
                {downloading && <div className="download-status-foot"><span>{downloadEta || (progress === null ? "Progress unavailable" : "Receiving media")}</span><button type="button" onClick={onCancel}>Cancel</button></div>}
              </section>
            )}
          </>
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
