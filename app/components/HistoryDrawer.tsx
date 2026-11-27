"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ArrowDownToLine, Check, Clock3, Play, Trash2, X } from "lucide-react";
import type { HistoryItem } from "@/app/types";

type Props = {
  open: boolean;
  items: HistoryItem[];
  onClose: () => void;
  onClear: () => void;
  onPlay: (item: HistoryItem) => void;
};

export default function HistoryDrawer({ open, items, onClose, onClear, onPlay }: Props) {
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.button className="drawer-scrim" aria-label="Close saves" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
          <motion.aside className="history-drawer" initial={{ x: "100%" }} animate={{ x: 0 }} exit={{ x: "100%" }} transition={{ type: "spring", damping: 30, stiffness: 280 }} aria-label="Your saved media">
            <div className="drawer-heading">
              <div><span className="drawer-icon"><ArrowDownToLine size={17} /></span><span><strong>Your saves</strong><small>{items.length} moments kept</small></span></div>
              <button className="icon-button" onClick={onClose} aria-label="Close drawer"><X size={19} /></button>
            </div>
            {items.length > 0 ? (
              <>
                <div className="drawer-list">
                  {items.map((item) => (
                    <button className="saved-item" key={item.id} onClick={() => onPlay(item)}>
                      <span className="saved-thumb"><img src={item.thumbnail} alt="" /><span><Play size={14} fill="currentColor" /></span></span>
                      <span className="saved-copy"><strong>{item.title}</strong><small>{item.quality} · {item.format} <span>·</span> {item.platform}</small><small className="saved-status"><Check size={11} /> Saved <Clock3 size={11} /> {new Date(item.createdAt).toLocaleDateString()}</small></span>
                    </button>
                  ))}
                </div>
                <button className="clear-history" onClick={onClear}><Trash2 size={14} /> Clear all saves</button>
              </>
            ) : (
              <div className="drawer-empty"><span><ArrowDownToLine size={21} /></span><strong>Your next favorite is one link away.</strong><p>Saved media will find its home here.</p><button onClick={onClose}>Explore SnapSave</button></div>
            )}
            <div className="drawer-note">Your list is stored on this device only.</div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
