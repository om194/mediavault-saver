"use client";

import { ArrowDownToLine, AtSign, Bookmark, Facebook, Instagram, Link2, Music2 } from "lucide-react";

type Props = { downloads: number; onHistory: () => void };

export default function Navbar({ downloads, onHistory }: Props) {
  return (
    <header className="topbar">
      <a className="brand" href="/" aria-label="SnapSave home">
        <span className="brand-mark">
          <svg viewBox="0 0 40 40" aria-hidden="true">
            <rect x="4" y="7" width="32" height="26" rx="8" fill="url(#brand-gradient)" />
            <path d="m17 14 10 6-10 6z" fill="white" />
            <path d="M20 3v7m0 0-3-3m3 3 3-3" fill="none" stroke="white" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            <defs><linearGradient id="brand-gradient" x1="4" y1="7" x2="36" y2="33" gradientUnits="userSpaceOnUse"><stop stopColor="#a28cff" /><stop offset="1" stopColor="#6d58f6" /></linearGradient></defs>
          </svg>
        </span>
        <span className="brand-copy"><strong>snap<span>save</span></strong><small>KEEP THE GOOD STUFF</small></span>
      </a>

      <div className="platform-list" aria-label="Supported platforms">
        <span className="platform-chip instagram"><Instagram size={13} /> Instagram</span>
        <span className="platform-chip tiktok"><Music2 size={13} /> TikTok</span>
        <span className="platform-chip"><AtSign size={13} /> X / Twitter</span>
        <span className="platform-chip"><Facebook size={13} /> Facebook</span>
        <span className="platform-chip"><Bookmark size={13} /> Pinterest</span>
        <span className="platform-chip"><Link2 size={13} /> Direct links</span>
      </div>

      <button className="history-trigger" onClick={onHistory} aria-label={`Open downloads, ${downloads} items`}>
        <ArrowDownToLine size={19} />
        <span className="history-label">My saves</span>
        {downloads > 0 && <span className="history-count">{downloads}</span>}
      </button>
    </header>
  );
}
