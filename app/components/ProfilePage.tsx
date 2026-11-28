"use client";

import { motion } from "framer-motion";
import AnimatedNumber from "@/app/components/AnimatedNumber";
import {
  ArrowDownToLine,
  ChevronRight,
  CircleHelp,
  Crown,
  Download,
  Heart,
  History,
  Info,
  LogOut,
  Settings,
  ShieldCheck,
  UserRound,
} from "lucide-react";

type Props = {
  downloadCount: number;
  historyCount: number;
  favoritesCount: number;
  onHistory: () => void;
  onFavorites: () => void;
  onSettings: () => void;
  onHelp: () => void;
  onAbout: () => void;
  onPremium: () => void;
};

const menuItems = [
  { title: "My Profile", description: "View your local profile", Icon: UserRound, action: "profile" },
  { title: "Download History", description: "Your saved media on this device", Icon: History, action: "history" },
  { title: "Favorites", description: "Saved videos and links", Icon: Heart, action: "favorites" },
  { title: "Settings", description: "App preferences and options", Icon: Settings, action: "settings" },
  { title: "Help & Support", description: "Get help using SnapSave", Icon: CircleHelp, action: "help" },
  { title: "About App", description: "SnapSave · Version 1.0.0", Icon: Info, action: "about" },
] as const;

export default function ProfilePage({
  downloadCount,
  historyCount,
  favoritesCount,
  onHistory,
  onFavorites,
  onSettings,
  onHelp,
  onAbout,
  onPremium,
}: Props) {
  function activate(action: (typeof menuItems)[number]["action"]) {
    if (action === "history") onHistory();
    else if (action === "favorites") onFavorites();
    else if (action === "settings") onSettings();
    else if (action === "help") onHelp();
    else if (action === "about") onAbout();
  }

  return (
    <div className="profile-page">
      <header className="profile-topbar">
        <a className="profile-brand" href="/" aria-label="SnapSave home">
          <span className="profile-brand-mark"><ArrowDownToLine size={23} strokeWidth={2.5} /></span>
          <span><strong>Snap<span>Save</span></strong><small>Download · Save · Share</small></span>
        </a>
        <button className="profile-settings-shortcut" type="button" aria-label="Settings" onClick={onSettings}><Settings size={19} /></button>
      </header>

      <main className="profile-content">
        <motion.section className="profile-hero" aria-labelledby="profile-title" initial="hidden" animate="show" variants={{ hidden: {}, show: { transition: { staggerChildren: 0.07 } } }}>
          <motion.div className="profile-avatar-ring" variants={{ hidden: { opacity: 0, scale: 0.88 }, show: { opacity: 1, scale: 1, transition: { duration: 0.28 } } }}><span className="profile-avatar"><UserRound size={52} strokeWidth={1.45} /></span></motion.div>
          <div className="profile-identity">
            <h1 id="profile-title">Guest</h1>
            <p className="profile-username">Username not set</p>
            <span className="profile-account-state"><ShieldCheck size={14} /> Local profile · No account linked</span>
          </div>
          <p className="profile-tagline">“Your moments, kept on this device.”</p>
          <motion.div className="profile-hero-crown" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.3, delay: 0.18 }} aria-hidden="true"><Crown size={76} strokeWidth={1.15} /></motion.div>
        </motion.section>

        <motion.section className="profile-stats" aria-label="Your activity" initial="hidden" animate="show" variants={{ hidden: {}, show: { transition: { staggerChildren: 0.07, delayChildren: 0.08 } } }}>
          <motion.article className="profile-stat-card" variants={{ hidden: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0, transition: { duration: 0.22 } } }}>
            <span className="profile-stat-icon downloads"><Download size={23} /></span>
            <motion.strong initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}><AnimatedNumber value={downloadCount} duration={0.65} /></motion.strong><small>Downloads</small>
          </motion.article>
          <motion.article className="profile-stat-card" variants={{ hidden: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0, transition: { duration: 0.22 } } }}>
            <span className="profile-stat-icon favorites"><Heart size={23} /></span>
            <motion.strong initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}><AnimatedNumber value={favoritesCount} duration={0.65} /></motion.strong><small>Favorites</small>
          </motion.article>
          <motion.article className="profile-stat-card" variants={{ hidden: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0, transition: { duration: 0.22 } } }}>
            <span className="profile-stat-icon history"><History size={23} /></span>
            <motion.strong initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}><AnimatedNumber value={historyCount} duration={0.65} /></motion.strong><small>History</small>
          </motion.article>
        </motion.section>

        <motion.section className="profile-membership" aria-label="Membership status" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.24, delay: 0.12 }}>
          <span className="profile-membership-crown"><Crown size={27} fill="currentColor" /></span>
          <div className="profile-membership-copy">
            <strong>Plan unavailable</strong>
            <small>Membership details aren’t available in this app</small>
          </div>
          <span className="profile-membership-status">Not connected</span>
          <motion.button type="button" className="profile-upgrade" onClick={onPremium} whileTap={{ scale: 0.97 }}>Explore Pro</motion.button>
        </motion.section>

        <motion.nav className="profile-menu" aria-label="Profile menu" initial="hidden" animate="show" variants={{ hidden: {}, show: { transition: { staggerChildren: 0.045, delayChildren: 0.12 } } }}>
          {menuItems.map(({ title, description, Icon, action }) => (
            <motion.button
              type="button"
              className="profile-menu-card"
              key={title}
              onClick={() => activate(action)}
              aria-current={action === "profile" ? "page" : undefined}
              variants={{ hidden: { opacity: 0, y: 7 }, show: { opacity: 1, y: 0, transition: { duration: 0.2 } } }}
              whileTap={{ scale: 0.985 }}
            >
              <span className="profile-menu-icon"><Icon size={24} /></span>
              <span className="profile-menu-copy"><strong>{title}</strong><small>{description}</small></span>
              <ChevronRight className="profile-menu-arrow" size={21} />
            </motion.button>
          ))}
        </motion.nav>

        <motion.button className="profile-logout" type="button" disabled title="There is no signed-in account to log out of." initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2, delay: 0.25 }}>
          <LogOut size={21} /><span>Log out</span><small>Not signed in</small>
        </motion.button>
        <p className="profile-note">Your download history is stored locally on this device.</p>
      </main>
    </div>
  );
}
