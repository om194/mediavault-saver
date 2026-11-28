"use client";

import { motion } from "framer-motion";
import { ArrowDownToLine, House, CircleUserRound, Crown } from "lucide-react";

type Props = {
  active: string;
  onNavigate: (tab: string) => void;
  saves: number;
};

const items = [
  { id: "home", label: "Home", Icon: House },
  { id: "download", label: "Download", Icon: ArrowDownToLine },
  { id: "premium", label: "Premium", Icon: Crown },
  { id: "profile", label: "Profile", Icon: CircleUserRound },
];

export default function BottomNav({ active, onNavigate, saves }: Props) {
  return (
    <nav className="bottom-nav" aria-label="Main navigation">
      {items.map(({ id, label, Icon }) => (
        <button key={id} className={active === id ? "active" : ""} onClick={() => onNavigate(id)} aria-current={active === id ? "page" : undefined}>
          {active === id && <motion.span className="bottom-nav-indicator" layoutId="bottom-nav-indicator" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
          <motion.span className="bottom-icon" animate={{ y: active === id ? -1 : 0, scale: active === id ? 1.06 : 1 }} transition={{ duration: 0.18 }}>
            <Icon size={20} />{id === "download" && saves > 0 && <i />}
          </motion.span>
          <span>{label}</span>
        </button>
      ))}
    </nav>
  );
}
