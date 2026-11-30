export type Platform = "YouTube" | "Instagram" | "TikTok" | "X" | "Facebook" | "Pinterest" | "Direct link" | "Unknown";
export type MediaMode = "video" | "audio";

export type MediaFormat = {
  format_id: string;
  ext: string;
  label: string;
  format_note: string;
  filesize: number | null;
  height: number | null;
};

export type SubtitleTrack = {
  language: string;
  ext: string;
  url: string;
  name: string;
};

export type MediaInfo = {
  id: string;
  url: string;
  platform: Platform;
  title: string;
  description?: string;
  tags?: string[];
  creator: string;
  duration: string;
  duration_seconds: number | null;
  thumbnail: string;
  views: string;
  formats: { video: MediaFormat[]; video_only?: MediaFormat[]; audio: MediaFormat[] };
  subtitles: SubtitleTrack[];
};

export type HistoryItem = {
  id: string;
  title: string;
  creator: string;
  platform: Platform;
  thumbnail: string;
  format: string;
  quality: string;
  filename?: string;
  createdAt: string;
  duration: string;
  bytes?: number;
  localUri?: string;
  sourceUrl?: string;
  audioFormatId?: string;
};
