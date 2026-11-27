"use client";

import { Download, Home, ListVideo, Settings2 } from "lucide-react";

type Props = {
  active: string;
  onNavigate: (tab: string) => void;
  saves: number;
};

const items = [
  { id: "home", label: "Home", Icon: Home },
  { id: "batch", label: "Batch", Icon: ListVideo },
  { id: "downloads", label: "Saves", Icon: Download },
  { id: "settings", label: "Settings", Icon: Settings2 },
];

export default function BottomNav({ active, onNavigate, saves }: Props) {
  return (
    <nav className="bottom-nav" aria-label="Main navigation">
      {items.map(({ id, label, Icon }) => (
        <button key={id} className={active === id ? "active" : ""} onClick={() => onNavigate(id)}>
          <span className="bottom-icon"><Icon size={20} />{id === "downloads" && saves > 0 && <i />}</span>
          <span>{label}</span>
        </button>
      ))}
    </nav>
  );
}
