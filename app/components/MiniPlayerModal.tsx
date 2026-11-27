"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Capacitor } from "@capacitor/core";
import { Volume2, X } from "lucide-react";
import type { HistoryItem } from "@/app/types";

type Props = { item: HistoryItem | null; onClose: () => void };

export default function MiniPlayerModal({ item, onClose }: Props) {
  const mediaUrl = item?.localUri ? Capacitor.convertFileSrc(item.localUri) : "";
  return (
    <AnimatePresence>
      {item && (
        <>
          <motion.button className="player-scrim" onClick={onClose} aria-label="Close player" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
          <motion.div className="player-modal" role="dialog" aria-modal="true" aria-label="Media preview" initial={{ opacity: 0, y: 18, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 14, scale: 0.97 }} transition={{ duration: 0.2 }}>
            <div className="player-visual" style={{ backgroundImage: `linear-gradient(180deg, transparent 35%, rgba(8,10,17,.78)), url("${item.thumbnail}")` }}>
              <button className="player-close" onClick={onClose} aria-label="Close preview"><X size={18} /></button>
              {mediaUrl && item.format === "MP4" && <video className="saved-video" src={mediaUrl} poster={item.thumbnail} controls playsInline />}
              <span className="player-duration">{item.duration}</span>
            </div>
            {mediaUrl && item.format === "MP3" && <audio className="saved-audio" src={mediaUrl} controls />}
            <div className="player-details"><div><span className="source-badge">{item.platform}</span><h2>{item.title}</h2><p>{item.creator} · {item.quality} {item.format}</p></div><button className="volume-button" aria-label="Volume"><Volume2 size={17} /></button></div>
            <div className="player-timeline"><span /><i /></div>
            <div className="player-disclaimer">{mediaUrl ? "Saved on this device." : "This file was downloaded by your browser; open it from your device downloads."}</div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
