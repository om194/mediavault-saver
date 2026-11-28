"use client";

import { motion } from "framer-motion";
import { ArrowDownToLine, Sparkles } from "lucide-react";

type Props = { reducedMotion: boolean };

export default function AppSplash({ reducedMotion }: Props) {
  const duration = reducedMotion ? 0.18 : 0.55;

  return (
    <motion.div
      className="app-splash"
      initial={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reducedMotion ? 0.12 : 0.28, ease: "easeOut" }}
      aria-label="SnapSave loading"
      role="status"
    >
      <motion.div
        className="splash-mark-wrap"
        initial={{ opacity: 0, scale: reducedMotion ? 1 : 0.85 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration, ease: [0.22, 1, 0.36, 1] }}
      >
        <motion.span
          className="splash-glow"
          aria-hidden="true"
          initial={{ opacity: 0.2, scale: reducedMotion ? 1 : 0.7 }}
          animate={{ opacity: 0, scale: reducedMotion ? 1 : 1.15 }}
          transition={{ duration: reducedMotion ? 0.2 : 1.25, ease: "easeOut" }}
        />
        {!reducedMotion && (
          <>
            <motion.span className="splash-spark splash-spark-one" initial={{ opacity: 0, scale: 0.7 }} animate={{ opacity: [0, 0.75, 0], scale: [0.7, 1, 0.8], y: [3, -5, -10] }} transition={{ duration: 1.1, delay: 0.25 }} />
            <motion.span className="splash-spark splash-spark-two" initial={{ opacity: 0, scale: 0.7 }} animate={{ opacity: [0, 0.6, 0], scale: [0.7, 1, 0.8], y: [2, -4, -8] }} transition={{ duration: 1, delay: 0.42 }} />
          </>
        )}
        <span className="splash-mark"><ArrowDownToLine size={35} strokeWidth={2.2} /></span>
      </motion.div>
      <motion.div
        className="splash-copy"
        initial={{ opacity: 0, y: reducedMotion ? 0 : 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reducedMotion ? 0.18 : 0.38, delay: reducedMotion ? 0 : 0.22, ease: "easeOut" }}
      >
        <strong>Snap<span>Save</span></strong>
        <small><Sparkles size={12} /> Save. Manage. Enjoy.</small>
      </motion.div>
    </motion.div>
  );
}
