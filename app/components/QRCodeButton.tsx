"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Check, Copy, Download, QrCode, X } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState } from "react";

type Props = {
  url?: string;
  title: string;
  className: string;
  iconOnly?: boolean;
};

function isValidSourceUrl(value?: string): value is string {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export default function QRCodeButton({ url, title, className, iconOnly = false }: Props) {
  const [open, setOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [message, setMessage] = useState("");
  const validUrl = isValidSourceUrl(url);

  useEffect(() => {
    if (!open || !validUrl || !url) return;
    let cancelled = false;
    setQrDataUrl("");
    setMessage("");
    void QRCode.toDataURL(url, {
      errorCorrectionLevel: "H",
      margin: 2,
      width: 320,
      color: { dark: "#160d26", light: "#ffffff" },
    }).then((dataUrl) => {
      if (!cancelled) setQrDataUrl(dataUrl);
    }).catch(() => {
      if (!cancelled) setMessage("The QR code could not be generated for this link.");
    });
    return () => {
      cancelled = true;
    };
  }, [open, url, validUrl]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  async function copyLink() {
    if (!validUrl || !url) return;
    try {
      await navigator.clipboard.writeText(url);
      setMessage("Copied!");
    } catch {
      setMessage("Could not copy the link. Check clipboard permissions and try again.");
    }
  }

  function downloadQr() {
    if (!qrDataUrl) return;
    const anchor = document.createElement("a");
    anchor.href = qrDataUrl;
    anchor.download = "Downvdo-QR.png";
    anchor.click();
  }

  return (
    <>
      <button
        type="button"
        className={className}
        onClick={() => { setMessage(""); setOpen(true); }}
        disabled={!validUrl}
        aria-label={`Create QR code for ${title}`}
        title={validUrl ? "Create QR Code" : "No valid source link is available"}
      >
        <QrCode size={14} />{!iconOnly && " QR Code"}
      </button>
      <AnimatePresence>
        {open && validUrl && url && (
          <motion.div
            className="qr-modal-backdrop"
            role="presentation"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setOpen(false);
            }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <motion.section
              className="qr-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="qr-modal-title"
              initial={{ opacity: 0, y: 12, scale: .98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: .98 }}
              transition={{ duration: .18 }}
            >
              <button type="button" className="qr-modal-close" onClick={() => setOpen(false)} aria-label="Close QR code dialog"><X size={18} /></button>
              <span className="qr-modal-icon"><QrCode size={20} /></span>
              <h2 id="qr-modal-title">Scan to open video</h2>
              <p className="qr-modal-title">{title}</p>
              <div className="qr-image-frame" aria-live="polite">
                {qrDataUrl ? <img src={qrDataUrl} alt={`QR code linking to ${url}`} /> : message && message !== "Copied!" ? <p role="alert">{message}</p> : <span>Generating QR code…</span>}
              </div>
              <div className="qr-modal-actions">
                <button type="button" onClick={downloadQr} disabled={!qrDataUrl}><Download size={15} />Download QR PNG</button>
                <button type="button" onClick={() => void copyLink()}><Copy size={15} />Copy Link</button>
              </div>
              {message && <p className={`qr-modal-message ${message === "Copied!" ? "success" : ""}`} role="status">{message === "Copied!" && <Check size={13} />}{message}</p>}
            </motion.section>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
