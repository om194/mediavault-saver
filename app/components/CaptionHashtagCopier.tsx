"use client";

import { Check, ChevronDown, Clipboard, Hash, Text } from "lucide-react";
import { useEffect, useState } from "react";
import type { MediaInfo } from "@/app/types";

type Props = { media: MediaInfo };

function extractHashtags(media: MediaInfo): string[] {
  const hashtags = new Set<string>();
  const addMatches = (text: string) => {
    for (const match of text.matchAll(/#[\p{L}\p{N}_]+/gu)) hashtags.add(match[0]);
  };

  addMatches(media.title);
  addMatches(media.description ?? "");
  for (const tag of media.tags ?? []) {
    addMatches(tag);
    if (!tag.includes("#")) {
      const normalizedTag = tag.trim().replace(/\s+/g, "_");
      if (normalizedTag) hashtags.add(`#${normalizedTag}`);
    }
  }
  return [...hashtags];
}

export default function CaptionHashtagCopier({ media }: Props) {
  const [copyMessage, setCopyMessage] = useState("");
  const caption = media.description?.trim() || media.title.trim();
  const hashtags = extractHashtags(media);
  const hashtagText = hashtags.join(" ");

  useEffect(() => {
    if (!copyMessage) return;
    const timer = window.setTimeout(() => setCopyMessage(""), 1800);
    return () => window.clearTimeout(timer);
  }, [copyMessage]);

  async function copyText(value: string) {
    if (!value) {
      setCopyMessage("Nothing to copy.");
      return;
    }
    try {
      await navigator.clipboard.writeText(value);
      setCopyMessage("Copied!");
    } catch {
      setCopyMessage("Clipboard access is unavailable.");
    }
  }

  return (
    <details className="caption-hashtag-box">
      <summary>
        <span><Text size={15} /> Caption &amp; Hashtags</span>
        <ChevronDown size={15} className="caption-hashtag-chevron" />
      </summary>
      <div className="caption-hashtag-content">
        <section>
          <div className="caption-hashtag-label">CAPTION</div>
          <p>{caption || "No caption or description is available for this video."}</p>
        </section>
        <section>
          <div className="caption-hashtag-label"><Hash size={12} /> HASHTAGS</div>
          <p>{hashtagText || "No hashtags were found in the video metadata."}</p>
        </section>
        <div className="caption-hashtag-actions">
          <span className="caption-hashtag-toast" role="status">{copyMessage && <><Check size={12} /> {copyMessage}</>}</span>
          <button type="button" onClick={() => void copyText(caption)}><Clipboard size={13} /> Copy Caption</button>
          <button type="button" onClick={() => void copyText(hashtagText)}><Clipboard size={13} /> Copy Hashtags</button>
        </div>
      </div>
    </details>
  );
}
