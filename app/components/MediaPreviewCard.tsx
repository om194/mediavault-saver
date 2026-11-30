"use client";

import { motion } from "framer-motion";
import { AudioLines, Check, Clock3, Download, FileAudio2, FileVideo2, ImageDown, ListChecks, Subtitles } from "lucide-react";
import type { MediaFormat, MediaInfo, MediaMode } from "@/app/types";
import TrimSelector from "./TrimSelector";
import TranscriptNotesButton from "./TranscriptNotesButton";
import QRCodeButton from "./QRCodeButton";
import VideoSummaryButton from "./VideoSummaryButton";

type Props = {
  media: MediaInfo;
  mode: MediaMode;
  quality: string;
  batchCount: number;
  selected: number[];
  onModeChange: (mode: MediaMode) => void;
  onQualityChange: (quality: string) => void;
  onSelectedChange: (selected: number[]) => void;
  onDownload: () => void;
  onHint: (message: string) => void;
  onTrimChange: (range: { enabled: boolean; start: string; end: string }) => void;
  trimStart: string;
  trimEnd: string;
}

export default function MediaPreviewCard({
  media, mode, quality, batchCount, selected, onModeChange, onQualityChange, onSelectedChange, onDownload, onHint,
  onTrimChange, trimStart, trimEnd,
}: Props) {
  const qualities: MediaFormat[] = media.formats[mode];
  const selectedFormat = qualities.find((item) => item.format_id === quality);
  const sizeLabel = (size: number | null) => size == null ? "Size unknown" : size >= 1_000_000 ? `${(size / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(size / 1000))} KB`;

  return (
    <motion.section
      className="media-card"
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: "easeOut" }}
      aria-label="Media preview and format options"
    >
      <div className="media-card-topline"><span className="section-eyebrow"><span className="eyebrow-dot" /> READY TO SAVE</span><span className="preview-chip">Live metadata</span></div>
      <div className="media-summary">
        <div className="thumbnail-wrap">
          <img className="media-thumbnail" src={media.thumbnail} alt="" />
          <span className="duration-chip"><Clock3 size={11} /> {media.duration}</span>
          <span className="play-overlay"><span>▶</span></span>
        </div>
        <div className="media-copy">
          <span className={`source-badge ${media.platform.toLowerCase().replace(/\s/g, "-")}`}>{media.platform}</span>
          <h2>{media.title}</h2>
          <p className="creator-line">{media.creator}<span className="meta-separator">·</span>{media.views}</p>
        </div>
      </div>

      {batchCount > 1 && (
        <div className="batch-selection">
          <div><ListChecks size={16} /><span><strong>{selected.length} of {batchCount} links selected</strong><small>Choose which links to include</small></span></div>
          <div className="selection-checks">
            {Array.from({ length: batchCount }, (_, index) => (
              <button key={index} className={`selection-check ${selected.includes(index) ? "checked" : ""}`} onClick={() => onSelectedChange(selected.includes(index) ? selected.filter((item) => item !== index) : [...selected, index])} aria-label={`Toggle item ${index + 1}`}>
                {selected.includes(index) && <Check size={12} />}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="quick-actions">
        <button onClick={() => media.thumbnail ? window.open(media.thumbnail, "_blank", "noopener,noreferrer") : onHint("No thumbnail is available for this media.")}><ImageDown size={14} /> Save thumbnail <span>HD</span></button>
        <button onClick={() => media.subtitles[0] ? window.open(media.subtitles[0].url, "_blank", "noopener,noreferrer") : onHint("No subtitle tracks are available for this media.")}><Subtitles size={14} /> Get subtitles <span>{media.subtitles.length ? media.subtitles[0].ext.toUpperCase() : "N/A"}</span></button>
        <TranscriptNotesButton media={media} />
        <VideoSummaryButton media={media} />
        <QRCodeButton url={media.url} title={media.title} className="preview-qr-button" iconOnly />
      </div>

      <div className="format-section">
        <div className="format-title"><span>CHOOSE YOUR FORMAT</span><span className="format-hint">Best quality, smaller file</span></div>
        <div className="format-tabs" role="tablist" aria-label="Media format">
          <button role="tab" aria-selected={mode === "video"} aria-disabled={!media.formats.video.length} disabled={!media.formats.video.length} className={mode === "video" ? "active" : ""} onClick={() => onModeChange("video")}><FileVideo2 size={15} /> Video <span>MP4</span></button>
          <button role="tab" aria-selected={mode === "audio"} aria-disabled={!media.formats.audio.length} disabled={!media.formats.audio.length} className={mode === "audio" ? "active" : ""} onClick={() => onModeChange("audio")}><FileAudio2 size={15} /> Audio <span>MP3</span></button>
        </div>
        <div className="quality-list">
          {qualities.map((item) => (
            <button key={item.format_id} className={`quality-option ${quality === item.format_id ? "chosen" : ""}`} onClick={() => onQualityChange(item.format_id)} aria-pressed={quality === item.format_id}>
              <span className="quality-radio">{quality === item.format_id && <span />}</span>
              <span className="quality-name">{item.label}<small>{item.format_note || item.ext.toUpperCase()}</small></span>
              <span className="quality-size">~{sizeLabel(item.filesize)}</span>
            </button>
          ))}
        </div>
      </div>

      <TrimSelector start={trimStart} end={trimEnd} onChange={onTrimChange} />
      <div className="download-action-row"><span><AudioLines size={14} /> Est. file size <strong>{selectedFormat ? sizeLabel(selectedFormat.filesize) : "Unavailable"}</strong></span></div>
      <motion.button className="save-button" onClick={onDownload} disabled={!selectedFormat || selected.length === 0} whileHover={selectedFormat && selected.length ? { scale: 1.015 } : undefined} whileTap={selectedFormat && selected.length ? { scale: 0.975 } : undefined}>
        <Download size={17} /> Save to my library <span>→</span>
      </motion.button>
      <p className="demo-caption">Save media you have permission to download.</p>
    </motion.section>
  );
}
