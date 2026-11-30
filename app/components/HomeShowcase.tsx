"use client";

import { motion } from "framer-motion";
import {
  ArrowDownToLine,
  ArrowRight,
  AudioLines,
  Check,
  Clock3,
  HardDriveDownload,
  ImageDown,
  LockKeyhole,
  Play,
  Scissors,
  Sparkles,
  Video,
} from "lucide-react";
import type { HistoryItem } from "@/app/types";
import { useAudioPlayer } from "@/app/components/AudioPlayerProvider";

type Props = {
  history: HistoryItem[];
  onPlay: (item: HistoryItem) => void;
  onViewAll: () => void;
};

const features = [
  { title: "Quick metadata", detail: "Paste a link to get started", Icon: Sparkles },
  { title: "Private history", detail: "Saved on this device", Icon: LockKeyhole },
  { title: "Video & audio", detail: "Choose your format", Icon: Video },
  { title: "Batch links", detail: "Up to 10 links at once", Icon: HardDriveDownload },
  { title: "Trim clips", detail: "Pick the moment you want", Icon: Scissors },
  { title: "Save thumbnails", detail: "Available from the preview", Icon: ImageDown },
];

function timeAgo(value: string): string {
  const elapsed = Math.max(0, Date.now() - new Date(value).getTime());
  const minutes = Math.floor(elapsed / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  return `${Math.floor(hours / 24)} d ago`;
}

function sizeLabel(bytes?: number): string {
  if (typeof bytes !== "number" || bytes <= 0) return "Size unavailable";
  return bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`;
}

export function HomeHero() {
  return (
    <motion.section
        className="home-hero"
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.38, delay: 0.12, ease: "easeOut" }}
        aria-labelledby="home-hero-title"
      >
        <div className="hero-copy">
          <span className="hero-kicker"><Sparkles size={14} /> YOUR MOMENTS, KEPT</span>
          <h1 id="home-hero-title">Save What <span>Moves You</span></h1>
          <p>Download videos and audio from your favorite platforms. One link brings it all together.</p>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="hero-orbit hero-orbit-one" />
          <div className="hero-orbit hero-orbit-two" />
          <div className="hero-phone">
            <div className="hero-phone-camera" />
            <div className="hero-phone-screen"><Play size={35} fill="currentColor" /></div>
          </div>
          <span className="hero-float hero-float-instagram">◎</span>
          <span className="hero-float hero-float-music"><AudioLines size={22} /></span>
          <span className="hero-float hero-float-download"><ArrowDownToLine size={23} /></span>
          <i className="hero-spark hero-spark-one">✦</i>
          <i className="hero-spark hero-spark-two">✧</i>
        </div>
      </motion.section>
  );
}

export default function HomeShowcase({ history, onPlay, onViewAll }: Props) {
  const { playAudio } = useAudioPlayer();

  return (
    <>
      <motion.section
        className="feature-grid"
        aria-label="Downvdo features"
        initial="hidden"
        animate="show"
        variants={{
          hidden: {},
          show: { transition: { staggerChildren: 0.055, delayChildren: 0.12 } },
        }}
      >
        {features.map(({ title, detail, Icon }) => (
          <motion.article
            className="feature-card"
            key={title}
            variants={{
              hidden: { opacity: 0, y: 8 },
              show: { opacity: 1, y: 0, transition: { duration: 0.25 } },
            }}
          >
            <span className="feature-icon"><Icon size={18} /></span>
            <span className="feature-copy"><strong>{title}</strong><small>{detail}</small></span>
          </motion.article>
        ))}
      </motion.section>

      <section className="recent-section" aria-labelledby="recent-title">
        <div className="recent-heading">
          <div>
            <span className="recent-heading-icon"><Clock3 size={18} /></span>
            <h2 id="recent-title">Recent Downloads</h2>
          </div>
          {history.length > 0 && <button className="recent-view-all" onClick={onViewAll}>View all <ArrowRight size={15} /></button>}
        </div>

        {history.length > 0 ? (
          <motion.div
            className="recent-list"
            initial="hidden"
            animate="show"
            variants={{ hidden: {}, show: { transition: { staggerChildren: 0.06 } } }}
          >
            {history.slice(0, 3).map((item) => (
              <motion.article
                className="recent-item"
                key={item.id}
                variants={{ hidden: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0, transition: { duration: 0.22 } } }}
              >
                <button className="recent-thumb" onClick={() => onPlay(item)} aria-label={`Play ${item.title}`}>
                  {item.thumbnail ? <img src={item.thumbnail} alt="" /> : <span className="recent-thumb-placeholder"><ArrowDownToLine size={18} /></span>}
                  <span className="recent-play"><Play size={12} fill="currentColor" /></span>
                </button>
                <button className="recent-info" onClick={() => onPlay(item)}>
                  <strong>{item.title}</strong>
                  <small>{sizeLabel(item.bytes)} <i /> {timeAgo(item.createdAt)}</small>
                </button>
                {item.format === "MP3" && <button className="recent-audio-play" type="button" onClick={() => playAudio(item)} aria-label={`Play ${item.title}`}><Play size={14} fill="currentColor" /></button>}
                <span className="recent-format"><Check size={12} /> {item.format}</span>
                <button className="recent-more" onClick={onViewAll} aria-label={`More options for ${item.title}`}><span /><span /><span /></button>
              </motion.article>
            ))}
          </motion.div>
        ) : (
          <motion.div className="recent-empty" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22 }}>
            <span><ArrowDownToLine size={19} /></span>
            <div><strong>Your recent saves will appear here</strong><small>Fetch a link and save something to start your library.</small></div>
          </motion.div>
        )}
      </section>
    </>
  );
}
