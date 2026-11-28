"use client";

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
          <span className="bottom-icon"><Icon size={20} />{id === "download" && saves > 0 && <i />}</span>
          <span>{label}</span>
        </button>
      ))}
    </nav>
  );
}
