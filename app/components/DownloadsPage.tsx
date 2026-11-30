"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowDownToLine,
  ArrowLeft,
  Check,
  Clock3,
  Download,
  FileAudio2,
  FileVideo2,
  Heart,
  LockKeyhole,
  MoreHorizontal,
  Play,
  Share2,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import type { HistoryItem } from "@/app/types";
import { useAudioPlayer } from "@/app/components/AudioPlayerProvider";
import QRCodeButton from "@/app/components/QRCodeButton";

type Props = {
  initialTab: LibraryTab;
  items: HistoryItem[];
  favorites: string[];
  onMoveToVault: (item: HistoryItem) => void;
  onDownload: () => void;
  onPlay: (item: HistoryItem) => void;
  onShare: (item: HistoryItem) => void;
  onDelete: (item: HistoryItem) => void;
  onToggleFavorite: (item: HistoryItem) => void;
};

type LibraryTab = "history" | "favorites";

function formatSize(bytes?: number): string {
  if (typeof bytes !== "number" || bytes <= 0) return "Size unavailable";
  if (bytes >= 1_000_000_000) return `${(bytes / 1_000_000_000).toFixed(2)} GB`;
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1000))} KB`;
}

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

export default function DownloadsPage({ initialTab, items, favorites, onDownload, onPlay, onShare, onDelete, onToggleFavorite, onMoveToVault }: Props) {
  const [tab, setTab] = useState<LibraryTab>(initialTab);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const { playAudio } = useAudioPlayer();
  const visibleItems = tab === "favorites" ? items.filter((item) => favorites.includes(item.id)) : items;

  function chooseTab(next: "download" | LibraryTab) {
    if (next === "download") onDownload();
    else {
      setTab(next);
      setOpenMenu(null);
    }
  }

  return (
    <div className="downloads-page">
      <header className="downloads-topbar">
        <a className="downloads-brand" href="/" aria-label="Downvdo home">
          <span className="downloads-brand-mark"><ArrowDownToLine size={23} strokeWidth={2.5} /></span>
          <span><strong>Down<span>vdo</span></strong><small>Download · Save · Share</small></span>
        </a>
        <button type="button" className="downloads-back" onClick={onDownload}><ArrowLeft size={16} /> Download</button>
      </header>

      <main className="downloads-content">
        <section className="downloads-heading">
          <span className="downloads-heading-icon"><Download size={22} /></span>
          <div><h1>Your Library</h1><p>Your downloads and favorites, saved on this device.</p></div>
          <span className="downloads-total">{items.length} {items.length === 1 ? "item" : "items"}</span>
        </section>

        <nav className="downloads-tabs" aria-label="Library sections" role="tablist">
          <button type="button" role="tab" aria-selected={false} className="downloads-tab" onClick={() => chooseTab("download")}><ArrowDownToLine size={17} /> Download</button>
          <button type="button" role="tab" aria-selected={tab === "history"} className={`downloads-tab ${tab === "history" ? "active" : ""}`} onClick={() => chooseTab("history")}><Clock3 size={17} /> History<span>{items.length}</span></button>
          <button type="button" role="tab" aria-selected={tab === "favorites"} className={`downloads-tab ${tab === "favorites" ? "active" : ""}`} onClick={() => chooseTab("favorites")}><Heart size={17} /> Favorites<span>{items.filter((item) => favorites.includes(item.id)).length}</span></button>
        </nav>

        <div className="downloads-list" role="tabpanel">
          <AnimatePresence mode="popLayout" initial={false}>
            {visibleItems.length ? visibleItems.map((item, index) => {
              const isFavorite = favorites.includes(item.id);
              const isMenuOpen = openMenu === item.id;
              return (
                <motion.article
                  className="download-history-card"
                  key={item.id}
                  layout
                  initial={{ opacity: 0, y: 12, scale: 0.985 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, height: 0, marginBottom: 0, x: 30, transition: { duration: 0.2, ease: "easeOut" } }}
                  transition={{ duration: 0.22, delay: index * 0.06, ease: "easeOut" }}
                >
                  <button type="button" className="download-history-thumb" onClick={() => onPlay(item)} aria-label={`Open ${item.title}`}>
                    {item.thumbnail ? <img src={item.thumbnail} alt="" /> : <span className="download-history-placeholder">{item.format === "MP3" ? <FileAudio2 size={25} /> : <FileVideo2 size={25} />}</span>}
                    <span className="download-history-play"><Play size={16} fill="currentColor" /></span>
                    <span className="download-history-duration">{item.duration}</span>
                  </button>
                  <div className="download-history-info">
                    <button type="button" className="download-history-title" onClick={() => onPlay(item)}>{item.title}</button>
                    {item.filename && <span className="download-history-filename">{item.filename}</span>}
                    <div className="download-history-meta">
                      <span className="history-type">{item.format === "MP3" ? <FileAudio2 size={13} /> : <FileVideo2 size={13} />}{item.format}</span>
                      <span>{item.quality}</span>
                      <span>{formatSize(item.bytes)}</span>
                    </div>
                    <span className="download-history-date"><Clock3 size={12} />{formatDate(item.createdAt)}</span>
                  </div>
                  <div className="download-history-actions">
                    {item.format === "MP3" && <button type="button" className="history-audio-play" onClick={() => playAudio(item)} aria-label={`Play ${item.title}`}><Play size={15} fill="currentColor" /></button>}
                    <QRCodeButton url={item.sourceUrl} title={item.title} className="history-qr-button" iconOnly />
                    <button type="button" className="history-open-button" onClick={() => onPlay(item)} aria-label={`Play or open ${item.title}`}><Play size={16} fill="currentColor" /><span>Open</span></button>
                    <div className="history-more-wrap">
                      <button type="button" className={`history-more-button ${isMenuOpen ? "active" : ""}`} aria-label={`More options for ${item.title}`} aria-expanded={isMenuOpen} onClick={() => setOpenMenu(isMenuOpen ? null : item.id)}><MoreHorizontal size={19} /></button>
                      <AnimatePresence>
                        {isMenuOpen && (
                          <motion.div className="history-more-menu" initial={{ opacity: 0, y: 5, scale: .97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 4 }} transition={{ duration: .14 }}>
                            <button type="button" onClick={() => { onToggleFavorite(item); setOpenMenu(null); }}><Heart size={15} fill={isFavorite ? "currentColor" : "none"} />{isFavorite ? "Remove favorite" : "Add to favorites"}{isFavorite && <Check size={13} />}</button>
                            <button type="button" onClick={() => { onShare(item); setOpenMenu(null); }}><Share2 size={15} />Share</button>
                            <button type="button" onClick={() => { onMoveToVault(item); setOpenMenu(null); }}><LockKeyhole size={15} />Move to Vault</button>
                            <button type="button" className="delete" onClick={() => { onDelete(item); setOpenMenu(null); }}><Trash2 size={15} />Delete from history</button>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                    {isFavorite && <span className="history-favorite-indicator" aria-label="Favorite"><Heart size={14} fill="currentColor" /></span>}
                  </div>
                </motion.article>
              );
            }) : (
              <motion.section className="downloads-empty" key={`${tab}-empty`} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.22 }}>
                <motion.span className="downloads-empty-icon" animate={{ y: [0, -3, 0] }} transition={{ duration: 2, repeat: Infinity, repeatDelay: 1, ease: "easeInOut" }}>{tab === "favorites" ? <Heart size={30} /> : <ArrowDownToLine size={32} />}</motion.span>
                <h2>{tab === "favorites" ? "No favorites yet" : "Your downloads will appear here"}</h2>
                <p>{tab === "favorites" ? "Save items from your history with the more options menu." : "Download a video or audio file and it will be saved here on this device."}</p>
                <button type="button" onClick={onDownload}><Download size={16} /> Start a download</button>
              </motion.section>
            )}
          </AnimatePresence>
        </div>
        {visibleItems.length > 0 && <p className="downloads-storage-note"><Check size={13} /> Your list is stored locally on this device.</p>}
      </main>
    </div>
  );
}
