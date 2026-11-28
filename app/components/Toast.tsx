"use client";

import { useEffect } from "react";
import { motion } from "framer-motion";
import { AlertCircle, Check, Info, TriangleAlert, X } from "lucide-react";

export type ToastType = "success" | "error" | "warning" | "info";

type Props = {
  message: string;
  type: ToastType;
  duration?: number;
  onDismiss: () => void;
};

const icons = {
  success: Check,
  error: AlertCircle,
  warning: TriangleAlert,
  info: Info,
};

export default function Toast({ message, type, duration = 3400, onDismiss }: Props) {
  const Icon = icons[type];

  useEffect(() => {
    const timer = window.setTimeout(onDismiss, duration);
    return () => window.clearTimeout(timer);
  }, [duration, onDismiss]);

  return (
    <motion.div
      className={`toast ${type}`}
      role={type === "error" ? "alert" : "status"}
      initial={{ opacity: 0, y: -12, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -8, scale: 0.98 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
    >
      <motion.span initial={{ opacity: 0, scale: 0.7 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.18 }}>
        <Icon size={15} />
      </motion.span>
      <p>{message}</p>
      <button onClick={onDismiss} aria-label="Dismiss notification"><X size={14} /></button>
    </motion.div>
  );
}
