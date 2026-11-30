"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Capacitor } from "@capacitor/core";
import { Music2, Pause, Play, Volume2, VolumeX, X } from "lucide-react";
import type { HistoryItem } from "@/app/types";
import { fetchAudioBlob } from "@/app/lib/api";
import { deleteAudioBlob, getAudioBlob, saveAudioBlob } from "@/app/lib/audioStorage";

type AudioPlayerContextValue = {
  playAudio: (item: HistoryItem) => Promise<void>;
};

const AudioPlayerContext = createContext<AudioPlayerContextValue | null>(null);

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${Math.floor(seconds % 60).toString().padStart(2, "0")}`;
}

async function isPlayableAudioBlob(blob: Blob): Promise<boolean> {
  if (blob.size === 0 || !blob.type.toLowerCase().startsWith("audio/")) return false;
  const header = await blob.slice(0, 512).text();
  return !/^\s*(?:<!doctype\s+html|<html\b|<head\b|<body\b|\{\s*"(?:detail|error)"\s*:)/i.test(header);
}

export function useAudioPlayer(): AudioPlayerContextValue {
  const context = useContext(AudioPlayerContext);
  if (!context) throw new Error("useAudioPlayer must be used within AudioPlayerProvider.");
  return context;
}

export default function AudioPlayerProvider({ children }: Readonly<{ children: React.ReactNode }>) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const objectUrl = useRef<string | null>(null);
  const fetchController = useRef<AbortController | null>(null);
  const playAttempt = useRef(0);
  const toastTimer = useRef<number | null>(null);
  const [item, setItem] = useState<HistoryItem | null>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [errorMessage, setErrorMessage] = useState("");

  const showError = useCallback((message: string) => {
    setErrorMessage(message);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setErrorMessage(""), 3800);
  }, []);

  const playAudio = useCallback(async (nextItem: HistoryItem) => {
    if (nextItem.format.toUpperCase() !== "MP3") {
      showError("Only downloaded MP3 audio can be played in the mini player.");
      return;
    }

    const audio = audioRef.current;
    if (!audio) {
      showError("The audio player is unavailable. Please try again.");
      return;
    }

    const attempt = ++playAttempt.current;
    fetchController.current?.abort();
    fetchController.current = null;
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
    if (objectUrl.current) {
      URL.revokeObjectURL(objectUrl.current);
      objectUrl.current = null;
    }
    setItem(nextItem);
    setCurrentTime(0);
    setDuration(0);
    setPlaying(false);

    let requestController: AbortController | null = null;
    try {
      let blob: Blob | undefined;
      try {
        blob = await getAudioBlob(nextItem.id);
      } catch {
        blob = undefined;
      }
      if (attempt !== playAttempt.current) return;
      if (blob && !(await isPlayableAudioBlob(blob))) {
        blob = undefined;
        try {
          await deleteAudioBlob(nextItem.id);
        } catch {
          showError("The saved audio is invalid and could not be removed from local storage.");
        }
      }
      if (attempt !== playAttempt.current) return;

      let source: string;
      if (blob) {
        source = URL.createObjectURL(blob);
        objectUrl.current = source;
      } else if (nextItem.localUri && Capacitor.isNativePlatform()) {
        source = Capacitor.convertFileSrc(nextItem.localUri);
      } else {
        const sourceUrl = nextItem.sourceUrl;
        if (!sourceUrl || !/^https?:\/\//i.test(sourceUrl)) {
          showError("Re-download this track once to play it.");
          return;
        }

        requestController = new AbortController();
        fetchController.current = requestController;
        blob = await fetchAudioBlob(
          sourceUrl,
          nextItem.audioFormatId || (/128/i.test(nextItem.quality) ? "bestaudio_128" : "bestaudio_320"),
          requestController.signal,
        );
        if (fetchController.current === requestController) fetchController.current = null;
        if (attempt !== playAttempt.current) return;
        if (!(await isPlayableAudioBlob(blob))) {
          throw new Error("The audio source returned an invalid or empty audio file.");
        }
        try {
          await saveAudioBlob(nextItem.id, blob);
        } catch {
          showError("Audio is playing, but could not be cached for offline playback.");
        }
        if (attempt !== playAttempt.current) return;
        source = URL.createObjectURL(blob);
        objectUrl.current = source;
      }

      audio.muted = false;
      audio.volume = 1;
      setMuted(false);
      audio.src = source;
      audio.load();
      await audio.play();
    } catch (error) {
      if (requestController && fetchController.current === requestController) {
        fetchController.current = null;
      }
      if (attempt === playAttempt.current) {
        setPlaying(false);
        showError(error instanceof Error ? `Could not play this audio file: ${error.message}` : "Could not play this audio file.");
      }
    }
  }, [showError]);

  const togglePlayback = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !item) return;
    if (audio.paused) {
      if (audio.ended) audio.currentTime = 0;
      const attempt = ++playAttempt.current;
      void audio.play().catch(() => {
        if (attempt === playAttempt.current) {
          setPlaying(false);
          showError("Could not resume this audio file. It may no longer be available.");
        }
      });
    } else {
      playAttempt.current += 1;
      audio.pause();
      setPlaying(false);
    }
  }, [item, showError]);

  const closePlayer = useCallback(() => {
    playAttempt.current += 1;
    fetchController.current?.abort();
    fetchController.current = null;
    const audio = audioRef.current;
    audio?.pause();
    if (audio) {
      audio.removeAttribute("src");
      audio.load();
    }
    if (objectUrl.current) {
      URL.revokeObjectURL(objectUrl.current);
      objectUrl.current = null;
    }
    setItem(null);
    setPlaying(false);
    setCurrentTime(0);
    setDuration(0);
  }, []);

  const toggleMute = useCallback(() => {
    const nextMuted = !muted;
    setMuted(nextMuted);
    if (audioRef.current) audioRef.current.muted = nextMuted;
  }, [muted]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.muted = false;
      audioRef.current.volume = 1;
    }
    return () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
      fetchController.current?.abort();
      audioRef.current?.pause();
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    };
  }, []);

  const progress = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <AudioPlayerContext.Provider value={{ playAudio }}>
      <div className={`audio-player-root${item ? " has-audio-player" : ""}`}>
        {children}
        <audio
          ref={audioRef}
          preload="metadata"
          muted={muted}
          onTimeUpdate={(event) => {
            setCurrentTime(event.currentTarget.currentTime);
            if (Number.isFinite(event.currentTarget.duration) && event.currentTarget.duration > 0) {
              setDuration(event.currentTarget.duration);
            }
          }}
          onLoadedMetadata={(event) => setDuration(Number.isFinite(event.currentTarget.duration) && event.currentTarget.duration > 0 ? event.currentTarget.duration : 0)}
          onDurationChange={(event) => setDuration(Number.isFinite(event.currentTarget.duration) && event.currentTarget.duration > 0 ? event.currentTarget.duration : 0)}
          onPlaying={(event) => {
            const actualDuration = event.currentTarget.duration;
            if (Number.isFinite(actualDuration) && actualDuration > 0) {
              setDuration(actualDuration);
              setPlaying(true);
            }
          }}
          onPause={() => setPlaying(Boolean(audioRef.current && !audioRef.current.paused))}
          onEnded={() => setPlaying(false)}
          onError={() => {
            if (item && audioRef.current?.src) {
              setPlaying(false);
              showError("This audio file is unavailable or has expired. Download it again to play it.");
            }
          }}
        />
        <AnimatePresence>
          {item && (
            <motion.section
              className="mini-audio-player"
              aria-label="Audio player"
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 14 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
            >
              <span className="mini-audio-art"><Music2 size={18} /></span>
              <div className="mini-audio-main">
                <div className="mini-audio-heading">
                  <strong title={item.title}>{item.title}</strong>
                  <div className="mini-audio-actions">
                    <button type="button" className="mini-audio-control" onClick={toggleMute} aria-label={muted ? "Unmute" : "Mute"}>
                      {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
                    </button>
                    <button type="button" className="mini-audio-control" onClick={closePlayer} aria-label="Close audio player"><X size={17} /></button>
                  </div>
                </div>
                <div className="mini-audio-seek-row">
                  <span>{formatTime(currentTime)}</span>
                  <input
                    type="range"
                    min={0}
                    max={duration || 0}
                    step={0.1}
                    value={Math.min(currentTime, duration || 0)}
                    disabled={!duration}
                    aria-label="Seek audio"
                    style={{ "--audio-player-progress": `${progress}%` } as React.CSSProperties}
                    onChange={(event) => {
                      const nextTime = Number(event.currentTarget.value);
                      setCurrentTime(nextTime);
                      if (audioRef.current) audioRef.current.currentTime = nextTime;
                    }}
                  />
                  <span>{formatTime(duration)}</span>
                </div>
              </div>
              <button type="button" className="mini-audio-play" onClick={togglePlayback} aria-label={playing ? "Pause audio" : "Play audio"}>
                {playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
              </button>
            </motion.section>
          )}
        </AnimatePresence>
        <AnimatePresence>
          {errorMessage && (
            <motion.div className="mini-audio-error" role="alert" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}>
              <span>{errorMessage}</span>
              <button type="button" aria-label="Dismiss error" onClick={() => setErrorMessage("")}><X size={14} /></button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </AudioPlayerContext.Provider>
  );
}
