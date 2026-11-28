"use client";

import { motion } from "framer-motion";
import { ArrowDownToLine, Crown, Settings } from "lucide-react";

type Props = {
  downloads: number;
  onHistory: () => void;
  onPremium: () => void;
  onSettings: () => void;
};

export default function Navbar({ downloads, onHistory, onPremium, onSettings }: Props) {
  return (
    <motion.header className="topbar" initial={{ opacity: 0, y: -7 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, delay: 0.05, ease: "easeOut" }}>
      <a className="brand" href="/" aria-label="SnapSave home">
        <span className="brand-mark">
          <ArrowDownToLine size={25} strokeWidth={2.5} />
        </span>
        <span className="brand-copy"><strong>Snap<span>Save</span></strong><small>Download · Save · Share</small></span>
      </a>

      <div className="header-actions">
        <button className="pro-button" onClick={onPremium}><Crown size={16} fill="currentColor" /> Pro</button>
        <button className="settings-button" onClick={onSettings} aria-label="Settings"><Settings size={19} /></button>
        <button className="history-trigger" onClick={onHistory} aria-label={`Open downloads, ${downloads} items`}>
          <ArrowDownToLine size={18} />
          <span className="history-label">My saves</span>
          {downloads > 0 && <span className="history-count">{downloads}</span>}
        </button>
      </div>
    </motion.header>
  );
}
