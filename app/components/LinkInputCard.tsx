"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, ArrowDown, ArrowRight, Check, Clipboard, Link2, ListVideo, LoaderCircle } from "lucide-react";

type Props = {
  initialUrl: string;
  mode: boolean;
  loading: boolean;
  onModeChange: (enabled: boolean) => void;
  onFetch: (urls: string[]) => void;
};

export default function LinkInputCard({ initialUrl, mode, loading, onModeChange, onFetch }: Props) {
  const [value, setValue] = useState("");
  const [pasteMessage, setPasteMessage] = useState("");
  const [pasteError, setPasteError] = useState(false);

  const detectedPlatform = (() => {
    try {
      const host = new URL(value.split(/\s+/)[0]).hostname.toLowerCase().replace(/^www\./, "");
      if (host === "youtube.com" || host === "youtu.be" || host.endsWith(".youtube.com")) return "YouTube";
      if (host === "instagram.com" || host.endsWith(".instagram.com")) return "Instagram";
      if (host === "tiktok.com" || host.endsWith(".tiktok.com")) return "TikTok";
      if (host === "x.com" || host === "twitter.com" || host.endsWith(".x.com")) return "X";
      if (host === "facebook.com" || host.endsWith(".facebook.com") || host === "fb.watch") return "Facebook";
      if (host === "pinterest.com" || host === "pin.it" || host.endsWith(".pinterest.com")) return "Pinterest";
      return "Direct link";
    } catch {
      return "";
    }
  })();

  useEffect(() => {
    if (initialUrl) setValue(initialUrl);
  }, [initialUrl]);

  async function pasteLink() {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        setPasteMessage("Your clipboard is empty.");
        setPasteError(true);
        window.setTimeout(() => setPasteMessage(""), 2600);
        return;
      }
      setValue((previous) => mode ? [previous, text.trim()].filter(Boolean).join("\n") : text.trim());
      setPasteMessage("Link pasted");
      setPasteError(false);
    } catch {
      setPasteMessage("Clipboard access blocked — paste with Ctrl/⌘ + V.");
      setPasteError(true);
    }
    window.setTimeout(() => setPasteMessage(""), 2600);
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const urls = value.split(/\s+/).map((url) => url.trim()).filter(Boolean);
    onFetch(urls);
  }

  return (
    <motion.section className="input-card" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, delay: 0.12, ease: "easeOut" }}>
      <div className="paste-card-heading">
        <div className="paste-card-title"><span><Link2 size={18} /></span><strong>Paste Link</strong></div>
        <div className="paste-card-supported"><span className="privacy-dot" /> YouTube, Instagram, TikTok &amp; more</div>
      </div>

      <div className="mode-row">
        <div className="mode-switch" role="group" aria-label="Link input mode">
          <button type="button" className={!mode ? "selected" : ""} onClick={() => onModeChange(false)}><Link2 size={14} /> Single link</button>
          <button type="button" className={mode ? "selected" : ""} onClick={() => onModeChange(true)}><ListVideo size={14} /> Batch mode</button>
        </div>
        {mode && <span className="batch-helper">One link per line</span>}
      </div>

      <form onSubmit={submit}>
        <motion.label className={`link-field ${mode ? "multi-field" : ""}`} initial={{ opacity: 0, scale: 0.99 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.22, delay: 0.08 }}>
          <span className="link-field-icon"><Link2 size={18} /></span>
          {mode ? (
            <textarea
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder={"Paste links here, one per line\nhttps://…"}
              aria-label="Media links"
              rows={3}
              maxLength={8192}
            />
          ) : (
            <input
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder="Paste a video or post link..."
              aria-label="Media link"
              inputMode="url"
              autoComplete="url"
              maxLength={2048}
            />
          )}
          <motion.button className="paste-button" type="button" onClick={pasteLink} whileTap={{ scale: 0.97 }}><Clipboard size={14} /> Paste</motion.button>
        </motion.label>
        <AnimatePresence mode="wait" initial={false}>
          {detectedPlatform && <motion.span key={detectedPlatform} className="detected-platform" initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -5 }} transition={{ duration: 0.16 }}><span />{detectedPlatform} link detected</motion.span>}
        </AnimatePresence>
        <AnimatePresence mode="wait" initial={false}>
          {pasteMessage && <motion.p key={pasteMessage} className={`paste-feedback ${pasteError ? "error" : ""}`} initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.16 }}>{pasteError ? <AlertCircle size={13} /> : <Check size={13} />}{pasteMessage}</motion.p>}
        </AnimatePresence>
        <motion.button className="fetch-button" type="submit" disabled={loading || !value.trim()} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2, delay: 0.14 }} whileTap={{ scale: 0.98 }}>
          {loading ? <><LoaderCircle className="spin" size={17} /> Finding your media…</> : <>Fetch media <ArrowRight size={17} /></>}
        </motion.button>
      </form>

      <div className="input-footer">
        <span><span className="privacy-dot" /> Links stay yours. Always.</span>
        <span><ArrowDown size={13} /> Paste from anywhere</span>
      </div>
    </motion.section>
  );
}
