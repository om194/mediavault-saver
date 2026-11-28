"use client";

import { useEffect, useMemo, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { motion } from "framer-motion";
import usePrefersReducedMotion from "@/app/lib/usePrefersReducedMotion";
import {
  ArrowDownToLine,
  AudioLines,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Database,
  Download,
  HardDrive,
  Info,
  LockKeyhole,
  Moon,
  Palette,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  Volume2,
} from "lucide-react";
import type { HistoryItem } from "@/app/types";

type Props = {
  history: HistoryItem[];
  onBack: () => void;
  onClearHistory: () => void;
  onHelp: () => void;
  onAbout: () => void;
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function SettingRow({
  icon: Icon,
  title,
  description,
  children,
  disabled = false,
  className = "",
}: {
  icon: typeof Download;
  title: string;
  description: string;
  children?: React.ReactNode;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <div className={`settings-row ${disabled ? "disabled" : ""} ${className}`}>
      <span className="settings-row-icon"><Icon size={19} /></span>
      <span className="settings-row-copy"><strong>{title}</strong><small>{description}</small></span>
      {children}
    </div>
  );
}

function SelectSetting({ value, fixed = false }: { value: string; fixed?: boolean }) {
  return (
    <span className="settings-select-wrap">
      <select className="settings-select" value={value} disabled aria-label={`${value} setting unavailable`}>
        <option>{value}</option>
      </select>
      <small>{fixed ? "Fixed" : "Coming soon"}</small>
    </span>
  );
}

function FutureBadge() {
  return <span className="settings-future-badge">Coming soon</span>;
}

export default function SettingsPage({ history, onBack, onClearHistory, onHelp, onAbout }: Props) {
  const [nativeStorage, setNativeStorage] = useState(false);
  const reducedMotion = usePrefersReducedMotion();
  const historyBytes = useMemo(() => new Blob([JSON.stringify(history)]).size, [history]);

  useEffect(() => {
    setNativeStorage(Capacitor.isNativePlatform());
  }, []);

  function clearSavedHistory() {
    if (!history.length) return;
    if (window.confirm("Clear all saved download history from this device? This cannot be undone.")) {
      onClearHistory();
    }
  }

  return (
    <div className="settings-page">
      <header className="settings-topbar">
        <a className="settings-brand" href="/" aria-label="SnapSave home">
          <span className="settings-brand-mark"><ArrowDownToLine size={23} strokeWidth={2.5} /></span>
          <span><strong>Snap<span>Save</span></strong><small>Download · Save · Share</small></span>
        </a>
        <button className="settings-back-button" type="button" onClick={onBack}><ChevronLeft size={17} /> Profile</button>
      </header>

      <motion.main className="settings-content" initial="hidden" animate="show" variants={{ hidden: {}, show: { transition: { staggerChildren: 0.07, delayChildren: 0.04 } } }}>
        <motion.div className="settings-title" variants={{ hidden: { opacity: 0, y: 7 }, show: { opacity: 1, y: 0, transition: { duration: 0.22 } } }}>
          <span className="settings-title-icon"><Settings size={22} /></span>
          <span><h1>Settings</h1><p>Make SnapSave work the way you like.</p></span>
        </motion.div>

        <motion.section className="settings-section" aria-labelledby="settings-download-title" variants={{ hidden: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0, transition: { duration: 0.22 } } }}>
          <div className="settings-section-heading"><span><Download size={17} /></span><div><h2 id="settings-download-title">Download</h2><p>Default format and download behavior</p></div></div>
          <div className="settings-section-body">
            <SettingRow icon={HardDrive} title="Default quality" description="Quality choices depend on the media source." disabled>
              <SelectSetting value="Not configurable" />
            </SettingRow>
            <SettingRow icon={Download} title="Default download type" description="Choose video or audio for each download." disabled>
              <SelectSetting value="Not configurable" />
            </SettingRow>
            <SettingRow icon={Volume2} title="Audio quality" description="Audio quality is selected from available formats." disabled>
              <SelectSetting value="Source dependent" />
            </SettingRow>
            <SettingRow icon={Sparkles} title="Auto-download" description="Downloads start only when you tap Download Now." disabled>
              <FutureBadge />
            </SettingRow>
          </div>
        </motion.section>

        <motion.section className="settings-section" aria-labelledby="settings-appearance-title" variants={{ hidden: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0, transition: { duration: 0.22 } } }}>
          <div className="settings-section-heading"><span><Palette size={17} /></span><div><h2 id="settings-appearance-title">Appearance</h2><p>Theme and motion preferences</p></div></div>
          <div className="settings-section-body">
            <SettingRow icon={Moon} title="Theme" description="SnapSave currently uses its dark appearance." disabled>
              <SelectSetting value="Dark" fixed />
            </SettingRow>
            <SettingRow icon={Sparkles} title="Animations" description={reducedMotion ? "Reduced motion is enabled in your device settings." : "Follows your device's reduced-motion preference."}>
              <span className="settings-live-badge"><Check size={13} /> System</span>
            </SettingRow>
            <SettingRow icon={Palette} title="Accent appearance" description="Purple accents are part of the current app theme." disabled>
              <FutureBadge />
            </SettingRow>
          </div>
        </motion.section>

        <motion.section className="settings-section" aria-labelledby="settings-storage-title" variants={{ hidden: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0, transition: { duration: 0.22 } } }}>
          <div className="settings-section-heading"><span><Database size={17} /></span><div><h2 id="settings-storage-title">Storage</h2><p>Download location and saved app data</p></div></div>
          <div className="settings-section-body">
            <SettingRow icon={HardDrive} title="Download location" description={nativeStorage ? "Saved to Documents/SnapSave in the app's documents directory." : "Files are saved using your browser's download location."}>
              <span className="settings-value">{nativeStorage ? "Documents" : "Browser default"}</span>
            </SettingRow>
            <SettingRow icon={Trash2} title="Clear cache" description="The app does not currently keep a separate cache." disabled>
              <FutureBadge />
            </SettingRow>
            <SettingRow icon={Database} title="History storage" description={`${history.length} saved ${history.length === 1 ? "item" : "items"} · Stored on this device`}>
              <span className="settings-value">{formatBytes(historyBytes)}</span>
            </SettingRow>
            <motion.button type="button" className="settings-action-row" onClick={clearSavedHistory} disabled={!history.length} whileTap={history.length ? { scale: 0.985 } : undefined}>
              <span className="settings-row-icon danger"><Trash2 size={18} /></span>
              <span className="settings-row-copy"><strong>Clear saved history</strong><small>Remove local download records from this device</small></span>
              <ChevronRight size={18} />
            </motion.button>
          </div>
        </motion.section>

        <motion.section className="settings-section" aria-labelledby="settings-privacy-title" variants={{ hidden: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0, transition: { duration: 0.22 } } }}>
          <div className="settings-section-heading"><span><ShieldCheck size={17} /></span><div><h2 id="settings-privacy-title">Privacy &amp; Security</h2><p>How SnapSave handles your data</p></div></div>
          <div className="settings-section-body">
            <SettingRow icon={LockKeyhole} title="Local history" description="Download history is stored in this browser on this device.">
              <span className="settings-live-badge"><Check size={13} /> On-device</span>
            </SettingRow>
            <SettingRow icon={ShieldCheck} title="Connection security" description="Media requests use the configured SnapSave backend.">
              <span className="settings-live-badge"><Check size={13} /> Backend</span>
            </SettingRow>
            <SettingRow icon={Database} title="Privacy controls" description="Use Clear saved history above to remove local records." />
          </div>
        </motion.section>

        <motion.section className="settings-section" aria-labelledby="settings-app-title" variants={{ hidden: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0, transition: { duration: 0.22 } } }}>
          <div className="settings-section-heading"><span><Info size={17} /></span><div><h2 id="settings-app-title">App</h2><p>Version and support resources</p></div></div>
          <div className="settings-section-body">
            <SettingRow icon={Info} title="Version" description="SnapSave application version">
              <span className="settings-value">1.0.0</span>
            </SettingRow>
            <motion.button type="button" className="settings-action-row" onClick={onAbout} whileTap={{ scale: 0.985 }}>
              <span className="settings-row-icon"><Info size={18} /></span>
              <span className="settings-row-copy"><strong>About SnapSave</strong><small>Application information</small></span>
              <ChevronRight size={18} />
            </motion.button>
            <motion.button type="button" className="settings-action-row" onClick={onHelp} whileTap={{ scale: 0.985 }}>
              <span className="settings-row-icon"><CircleHelp size={18} /></span>
              <span className="settings-row-copy"><strong>Help &amp; Support</strong><small>Help using the app</small></span>
              <ChevronRight size={18} />
            </motion.button>
          </div>
        </motion.section>

        <p className="settings-footnote"><AudioLines size={14} /> Settings that are not implemented are disabled and marked for future support.</p>
      </motion.main>
    </div>
  );
}
