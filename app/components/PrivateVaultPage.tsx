"use client";

import { useEffect, useState } from "react";
import { ArrowDownToLine, ArrowLeft, FileAudio2, FileVideo2, LockKeyhole, ShieldCheck, UnlockKeyhole } from "lucide-react";
import type { HistoryItem } from "@/app/types";
import { useAudioPlayer } from "@/app/components/AudioPlayerProvider";

const PIN_HASH_KEY = "snapsave-vault-pin-sha256-v1";

type Props = {
  items: HistoryItem[];
  onDownload: () => void;
  onPlay: (item: HistoryItem) => void;
  onMoveBack: (item: HistoryItem) => void;
};

async function hashPin(pin: string): Promise<string> {
  if (!globalThis.crypto?.subtle) {
    throw new Error("Secure PIN storage is unavailable in this browser. Open Downvdo on localhost or HTTPS.");
  }
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(pin));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function formatSize(bytes?: number): string {
  if (typeof bytes !== "number" || bytes <= 0) return "Size unavailable";
  if (bytes >= 1_000_000_000) return `${(bytes / 1_000_000_000).toFixed(2)} GB`;
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1000))} KB`;
}

export default function PrivateVaultPage({ items, onDownload, onPlay, onMoveBack }: Props) {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [unlocked, setUnlocked] = useState(false);
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [error, setError] = useState("");
  const { playAudio } = useAudioPlayer();

  useEffect(() => {
    try {
      setConfigured(Boolean(localStorage.getItem(PIN_HASH_KEY)));
    } catch {
      setError("Vault storage is unavailable. Check your browser's local storage settings.");
      setConfigured(false);
    }
  }, []);

  async function submitPin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!/^\d{4}$/.test(pin)) {
      setError("Enter a 4-digit PIN.");
      return;
    }

    try {
      const savedHash = localStorage.getItem(PIN_HASH_KEY);
      if (savedHash) {
        if ((await hashPin(pin)) !== savedHash) {
          setError("That PIN is incorrect. Please try again.");
          setPin("");
          return;
        }
        setUnlocked(true);
        setPin("");
        return;
      }

      if (!/^\d{4}$/.test(confirmPin)) {
        setError("Confirm your 4-digit PIN.");
        return;
      }
      if (pin !== confirmPin) {
        setError("The PINs do not match.");
        setConfirmPin("");
        return;
      }
      localStorage.setItem(PIN_HASH_KEY, await hashPin(pin));
      setConfigured(true);
      setUnlocked(true);
      setPin("");
      setConfirmPin("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not securely save the Vault PIN.");
    }
  }

  function lockVault() {
    setUnlocked(false);
    setPin("");
    setConfirmPin("");
  }

  return (
    <div className="vault-page">
      <header className="downloads-topbar">
        <a className="downloads-brand" href="/" aria-label="Downvdo home">
          <span className="downloads-brand-mark"><ArrowDownToLine size={23} strokeWidth={2.5} /></span>
          <span><strong>Down<span>vdo</span></strong><small>Download · Save · Share</small></span>
        </a>
        <button type="button" className="downloads-back" onClick={onDownload}><ArrowLeft size={16} /> Download</button>
      </header>

      {configured === null ? (
        <main className="vault-panel" role="status">Opening your Private Vault…</main>
      ) : !unlocked ? (
        <main className="vault-panel">
          <span className="vault-icon"><LockKeyhole size={23} /></span>
          <h1>{configured ? "Unlock Private Vault" : "Set up Private Vault"}</h1>
          <p>{configured ? "Enter your 4-digit PIN to view your private saves." : "Create a 4-digit PIN. Only its SHA-256 hash is stored on this device."}</p>
          <form className="vault-pin-form" onSubmit={(event) => void submitPin(event)}>
            <label>
              <span>{configured ? "4-DIGIT PIN" : "CREATE PIN"}</span>
              <input inputMode="numeric" autoComplete="new-password" pattern="[0-9]{4}" maxLength={4} value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 4))} aria-label={configured ? "Vault PIN" : "Create a 4-digit PIN"} autoFocus />
            </label>
            {!configured && (
              <label>
                <span>CONFIRM PIN</span>
                <input inputMode="numeric" autoComplete="new-password" pattern="[0-9]{4}" maxLength={4} value={confirmPin} onChange={(event) => setConfirmPin(event.target.value.replace(/\D/g, "").slice(0, 4))} aria-label="Confirm Vault PIN" />
              </label>
            )}
            {error && <p className="vault-error" role="alert">{error}</p>}
            <button type="submit" className="vault-submit-button"><UnlockKeyhole size={16} />{configured ? "Unlock Vault" : "Create Private Vault"}</button>
          </form>
          <small className="vault-security-note"><ShieldCheck size={13} /> PIN hash is kept in local storage on this device.</small>
        </main>
      ) : (
        <main className="downloads-content vault-content">
          <section className="downloads-heading">
            <span className="downloads-heading-icon"><LockKeyhole size={21} /></span>
            <div><h1>Private Vault</h1><p>Your private saves are hidden from the main History list.</p></div>
            <button type="button" className="vault-lock-button" onClick={lockVault}><LockKeyhole size={14} /> Lock Vault</button>
          </section>
          <div className="vault-items">
            {items.length ? items.map((item) => (
              <article className="download-history-card" key={item.id}>
                <button type="button" className="download-history-thumb" onClick={() => onPlay(item)} aria-label={`Open ${item.title}`}>
                  {item.thumbnail
                    ? <img src={item.thumbnail} alt="" />
                    : <span className="download-history-placeholder">{item.format === "MP3" ? <FileAudio2 size={25} /> : <FileVideo2 size={25} />}</span>}
                  <span className="download-history-play"><span>▶</span></span>
                  <span className="download-history-duration">{item.duration}</span>
                </button>
                <div className="download-history-info">
                  <button type="button" className="download-history-title" onClick={() => onPlay(item)}>{item.title}</button>
                  {item.filename && <span className="download-history-filename">{item.filename}</span>}
                  <div className="download-history-meta">
                    <span className="history-type">{item.format === "MP3" ? <FileAudio2 size={13} /> : <FileVideo2 size={13} />}{item.format}</span>
                    <span>{item.quality}</span>
                    <span>{formatSize(item.bytes)}</span>
                  </div>
                </div>
                <div className="download-history-actions">
                  {item.format === "MP3" && <button type="button" className="history-audio-play" onClick={() => void playAudio(item)} aria-label={`Play ${item.title}`}><span>▶</span></button>}
                  <button type="button" className="history-open-button" onClick={() => onPlay(item)} aria-label={`Play or open ${item.title}`}><span>▶</span><span>Open</span></button>
                  <button type="button" className="vault-unhide-button" onClick={() => onMoveBack(item)}>Move back</button>
                </div>
              </article>
            )) : (
              <section className="downloads-empty">
                <span className="downloads-empty-icon"><LockKeyhole size={28} /></span>
                <h2>Your Vault is empty</h2>
                <p>Move items here from the History list using the more options menu.</p>
                <button type="button" onClick={onDownload}><ArrowDownToLine size={16} /> Go to downloads</button>
              </section>
            )}
          </div>
        </main>
      )}
    </div>
  );
}
