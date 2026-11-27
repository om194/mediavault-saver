"""Download jobs: background worker, live progress, cancel, retry with fresh stream URLs, cleanup."""
from __future__ import annotations

import logging
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from pathlib import Path
from time import sleep as _sleep

from yt_dlp import YoutubeDL
from yt_dlp.utils import DownloadCancelled

from . import format_selector as fs
from . import media, tools
from .config import Config
from .errors import AppError, Cancelled, classify_exception, format_unavailable
from .temp_storage import TempStorage
from .validation import normalize_url, sanitize_filename
from .youtube_service import base_ydl_opts, fetch_raw_info

log = logging.getLogger(__name__)

ACTIVE = {"preparing", "fetching_stream", "downloading", "processing", "merging", "converting", "retrying"}
FINAL = {"completed", "failed", "cancelled"}
_MIME = {"mp4": "video/mp4", "webm": "video/webm", "mkv": "video/x-matroska", "mp3": "audio/mpeg",
         "m4a": "audio/mp4", "opus": "audio/ogg"}


@dataclass
class Job:
    id: str
    video_id: str
    title: str
    mode: str
    quality: str
    quality_label: str
    codec: str
    audio_format: str
    expected_bytes: int | None = None
    status: str = "preparing"
    message: str = "Preparing…"
    percent: float = 0.0
    downloaded: int = 0
    total: int | None = None
    speed: float | None = None
    eta: int | None = None
    attempt: int = 1
    error_code: str | None = None
    file_name: str | None = None
    file_ext: str | None = None
    file_size: int | None = None
    created: float = field(default_factory=time.time)
    finished: float | None = None
    dir: Path | None = None
    file: Path | None = None
    cancel: threading.Event = field(default_factory=threading.Event)
    lock: threading.Lock = field(default_factory=threading.Lock)
    streams: dict = field(default_factory=dict)

    def public(self) -> dict:
        """What the browser may see. No filesystem paths."""
        return {k: getattr(self, k) for k in (
            "id", "status", "message", "percent", "downloaded", "total", "speed", "eta", "attempt",
            "error_code", "file_name", "file_size", "mode", "quality_label", "title")} | {"ext": self.file_ext}


class DownloadManager:
    def __init__(self, cfg: Config, storage: TempStorage):
        self.cfg, self.storage = cfg, storage
        self.jobs: dict[str, Job] = {}
        self._lock = threading.Lock()
        self._pool = ThreadPoolExecutor(max_workers=cfg.max_concurrent_jobs, thread_name_prefix="dl")
        self._reaper = threading.Thread(target=self._reap_loop, daemon=True, name="reaper")
        self._reaper.start()

    # ---------- public API ----------
    def start(self, raw_url: str, mode: str, quality: str, codec: str, audio_format: str) -> Job:
        url = normalize_url(raw_url)
        video_id = url.rsplit("=", 1)[1]
        if codec not in fs.CODECS or audio_format not in fs.AUDIO_FORMATS:
            raise format_unavailable()
        fs.build_format_string(mode, quality, codec)  # validates mode/quality syntax early
        if self.active_count() >= self.cfg.max_concurrent_jobs * 2:
            raise AppError("busy", "The app is busy with other downloads. Try again in a moment.", 429)
        job = Job(id=uuid.uuid4().hex, video_id=video_id, title="", mode=mode, quality=quality,
                  quality_label=quality, codec=codec, audio_format=audio_format)
        with self._lock:
            self.jobs[job.id] = job
        log.info("job %s queued mode=%s quality=%s codec=%s", job.id[:8], mode, quality, codec)
        self._pool.submit(self._run, job, url)
        return job

    def get(self, job_id: str) -> Job | None:
        return self.jobs.get(job_id)

    def cancel(self, job_id: str) -> bool:
        job = self.get(job_id)
        if not job or job.status in FINAL:
            return False
        job.cancel.set()
        self._set(job, message="Cancelling…")
        log.info("job %s cancel requested", job.id[:8])
        return True

    def active_count(self) -> int:
        return sum(1 for j in list(self.jobs.values()) if j.status in ACTIVE)

    def release(self, job_id: str) -> None:
        """Delete a job's files and forget it (called after the file was sent, or by the reaper)."""
        job = self.jobs.pop(job_id, None)
        if job:
            self.storage.remove(job.dir)
            log.info("job %s cleaned up", job.id[:8])

    def shutdown(self) -> None:
        for job in list(self.jobs.values()):
            job.cancel.set()
        for job_id in list(self.jobs):
            self.release(job_id)
        self._pool.shutdown(wait=False, cancel_futures=True)

    # ---------- internals ----------
    def _set(self, job: Job, **kw) -> None:
        with job.lock:
            for k, v in kw.items():
                setattr(job, k, v)

    def _reap_loop(self) -> None:
        while True:
            time.sleep(60)
            now = time.time()
            for job in list(self.jobs.values()):
                if job.status in FINAL and job.finished and now - job.finished > self.cfg.job_ttl_seconds:
                    self.release(job.id)
            self.storage.sweep_stale(self.cfg.job_ttl_seconds * 2, keep={j.dir for j in self.jobs.values() if j.dir})

    def _run(self, job: Job, url: str) -> None:
        job.dir = self.storage.new_job_dir()
        try:
            self._download_with_retries(job, url)
            self._set(job, status="completed", message="Download ready", percent=100.0, finished=time.time(), eta=0)
            log.info("job %s completed", job.id[:8])
        except (Cancelled, DownloadCancelled):
            self._fail_cleanup(job, "cancelled", "Download cancelled.", None)
            log.info("job %s cancelled", job.id[:8])
        except Exception as exc:
            err = classify_exception(exc)
            log.error("job %s failed code=%s (%s)", job.id[:8], err.code, type(exc).__name__)
            self._fail_cleanup(job, "failed", err.message, err.code)

    def _fail_cleanup(self, job: Job, status: str, message: str, code: str | None) -> None:
        self.storage.remove(job.dir)   # no partial / corrupted files left behind
        job.dir = job.file = None
        self._set(job, status=status, message=message, error_code=code, finished=time.time(), speed=None, eta=None)

    def _check_cancel(self, job: Job) -> None:
        if job.cancel.is_set():
            raise Cancelled()

    def _download_with_retries(self, job: Job, url: str) -> None:
        last: AppError | None = None
        for attempt in range(1, self.cfg.max_retries + 1):
            self._check_cancel(job)
            self._set(job, attempt=attempt, status="fetching_stream", speed=None, eta=None,
                      message="Fetching stream…" if attempt == 1 else
                      f"Download failed. Refreshing stream and retrying (attempt {attempt}/{self.cfg.max_retries})…")
            # Always re-extract: this is what produces fresh, signed stream URLs.
            info = fetch_raw_info(url)
            self._check_cancel(job)
            options = fs.build_options(info.get("formats") or [])
            if not fs.option_exists(options, job.mode, job.quality):
                raise format_unavailable()
            label = next(o for o in options[job.mode] if o["id"] == job.quality)
            self._set(job, title=info.get("title") or "video", quality_label=label["label"],
                      expected_bytes=label.get("est_bytes"))
            self._reset_progress(job)
            try:
                self._download_once(job, url, info)
                return
            except (Cancelled, DownloadCancelled):
                raise
            except Exception as exc:
                last = classify_exception(exc)
                self._wipe_partial(job)
                if not last.retryable or attempt == self.cfg.max_retries:
                    break
                log.warning("job %s attempt %d failed (%s); retrying", job.id[:8], attempt, last.code)
                _sleep(min(2 * attempt, 6))
        if last and last.retryable:
            raise AppError(last.code, f"{last.message} Gave up after {self.cfg.max_retries} attempts — "
                           "try again later or update yt-dlp.", last.http_status)
        raise last or AppError("unknown", "Download failed.", 500)

    def _reset_progress(self, job: Job) -> None:
        job.streams.clear()
        self._set(job, percent=0.0, downloaded=0, total=job.expected_bytes)

    def _wipe_partial(self, job: Job) -> None:
        for p in (job.dir.iterdir() if job.dir and job.dir.exists() else []):
            if p.is_file():
                p.unlink(missing_ok=True)

    def _progress_hook(self, job: Job):
        def hook(d: dict) -> None:
            if job.cancel.is_set():
                raise DownloadCancelled()
            name = d.get("filename") or "?"
            if d.get("status") == "downloading":
                total = d.get("total_bytes") or d.get("total_bytes_estimate")
                job.streams[name] = (d.get("downloaded_bytes") or 0, total)
            elif d.get("status") == "finished":
                size = d.get("total_bytes") or d.get("downloaded_bytes") or 0
                job.streams[name] = (size, size)
            downloaded = sum(s[0] for s in job.streams.values())
            seen_total = sum((s[1] or s[0]) for s in job.streams.values())
            total = max(seen_total, job.expected_bytes or 0) or None
            speed, pct = d.get("speed"), (min(downloaded / total * 100, 99.9) if total else 0.0)
            eta = int((total - downloaded) / speed) if total and speed else d.get("eta")
            self._set(job, status="downloading", message="Downloading…", downloaded=downloaded, total=total,
                      percent=round(pct, 1), speed=speed, eta=eta)
        return hook

    def _pp_hook(self, job: Job):
        def hook(d: dict) -> None:
            if d.get("status") != "started":
                return
            pp = d.get("postprocessor", "")
            status, msg = (("merging", "Merging video and audio…") if "Merger" in pp else
                           ("converting", "Converting audio…") if "ExtractAudio" in pp else
                           ("processing", "Processing…"))
            self._set(job, status=status, message=msg, speed=None, eta=None)
            if job.cancel.is_set():  # yt-dlp's ffmpeg steps are short; stop as soon as one ends
                raise DownloadCancelled()
        return hook

    def _download_once(self, job: Job, url: str, info: dict) -> None:
        cfg_dir = job.dir
        fmt = fs.build_format_string(job.mode, job.quality, job.codec)
        log.info("job %s selected format: %s", job.id[:8], fmt)
        needs_ffmpeg = job.mode in ("av", "audio") or job.codec != "auto"
        ffmpeg = tools.get_ffmpeg_exe(self.cfg.ffmpeg_path)
        if needs_ffmpeg and not ffmpeg:
            raise AppError("ffmpeg", "FFmpeg wasn't found. It's needed to merge video/audio or extract audio.", 500)

        opts = {**base_ydl_opts(), "format": fmt, "outtmpl": str(cfg_dir / "media.%(ext)s"),
                "progress_hooks": [self._progress_hook(job)], "postprocessor_hooks": [self._pp_hook(job)],
                "overwrites": True, "nopart": False, "restrictfilenames": True}
        if ffmpeg:
            opts["ffmpeg_location"] = ffmpeg
        if job.mode == "av":
            opts["merge_output_format"] = "mp4" if job.codec == "auto" else "mkv"
        elif job.mode == "audio":
            opts["postprocessors"] = [{"key": "FFmpegExtractAudio", "preferredcodec": job.audio_format,
                                       "preferredquality": "192"}]
        elif job.codec != "auto":
            pass  # converted below

        log.info("job %s download started", job.id[:8])
        with YoutubeDL(opts) as ydl:
            result = ydl.process_ie_result(info, download=True)  # uses the fresh info: fresh stream URLs
        self._check_cancel(job)

        files = [p for p in cfg_dir.glob("media.*") if p.is_file() and p.suffix not in (".part", ".ytdl")]
        if not files:
            raise AppError("download_failed", "The download finished but no file was produced.", 500)
        final = max(files, key=lambda p: p.stat().st_size)

        if job.mode in ("av", "video") and job.codec != "auto":
            self._set(job, status="converting", message="Converting to a compatible format…", speed=None, eta=None)
            final = media.finalize_mp4(final, result, job.mode == "av", job.codec,
                                       lambda f: self._set(job, percent=round(f * 100, 1)), job.cancel)

        ext = final.suffix.lstrip(".").lower()
        job.file = final
        self._set(job, file_ext=ext, file_size=final.stat().st_size,
                  file_name=f"{sanitize_filename(job.title)}.{ext}")
