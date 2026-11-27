"""FFmpeg post-processing (H.264/HEVC re-encode). Uses argument lists only, never a shell."""
from __future__ import annotations

import logging
import os
import subprocess
import threading
from pathlib import Path
from typing import Callable

from . import tools
from .errors import AppError, Cancelled

log = logging.getLogger(__name__)


def source_codecs(result: dict) -> tuple[str | None, str | None]:
    """(video_codec, audio_codec) that yt-dlp actually downloaded."""
    rd = (result.get("requested_downloads") or [result])[0]
    formats = rd.get("requested_formats") or result.get("requested_formats") or [rd]

    def pick(key: str):
        for f in formats:
            v = f.get(key)
            if v and v != "none":
                return v
        return None
    return pick("vcodec"), pick("acodec")


def finalize_mp4(src: Path, result: dict, with_audio: bool, codec: str,
                 on_progress: Callable[[float], None], cancel: threading.Event) -> Path:
    """Make an MP4 with H.264/HEVC (+AAC). Streams already matching are copied, not re-encoded."""
    ffmpeg = tools.get_ffmpeg_exe()
    if not ffmpeg:
        raise AppError("ffmpeg", "FFmpeg is required for this format but wasn't found.", 500)

    v_codec, a_codec = source_codecs(result)
    v_prefixes = ("avc1",) if codec == "h264" else ("hev1", "hvc1")
    v_ok = bool(v_codec) and v_codec.startswith(v_prefixes)
    a_ok = bool(a_codec) and a_codec.startswith("mp4a")
    dst = src.with_suffix(".mp4")

    if src.suffix.lower() == ".mp4" and v_ok and (a_ok or not with_audio):
        return src

    if v_ok:
        v_args = ["-c:v", "copy"]
    elif codec == "h264":
        if not tools.ffmpeg_has_encoder("libx264"):
            raise AppError("ffmpeg", "This FFmpeg build has no H.264 (libx264) encoder.", 500)
        v_args = ["-c:v", "libx264", "-preset", "fast", "-crf", "20", "-pix_fmt", "yuv420p"]
    else:
        if not tools.ffmpeg_has_encoder("libx265"):
            raise AppError("ffmpeg", "This FFmpeg build has no HEVC (libx265) encoder. "
                           "Use a full FFmpeg build or choose H.264.", 500)
        v_args = ["-c:v", "libx265", "-preset", "fast", "-crf", "24", "-pix_fmt", "yuv420p"]
    if codec == "hevc":
        v_args += ["-tag:v", "hvc1"]  # Apple/QuickTime compatibility

    a_args = ["-an"] if not with_audio else (["-c:a", "copy"] if a_ok else ["-c:a", "aac", "-b:a", "192k"])
    tmp = src.with_name(src.stem + ".converted.mp4")
    cmd = [ffmpeg, "-y", "-hide_banner", "-loglevel", "error", "-i", str(src), "-map", "0:v:0",
           *(["-map", "0:a:0?"] if with_audio else []), *v_args, *a_args,
           "-movflags", "+faststart", "-progress", "pipe:1", "-nostats", str(tmp)]
    total = result.get("duration") or 0
    log.info("ffmpeg convert start codec=%s", codec)

    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
                            creationflags=tools.NO_WINDOW)  # list args, shell=False (default)
    stderr_buf: list[str] = []
    threading.Thread(target=lambda: stderr_buf.append(proc.stderr.read()), daemon=True).start()
    try:
        for line in proc.stdout:
            if cancel.is_set():
                proc.kill()
                raise Cancelled()
            if total and line.startswith(("out_time_us=", "out_time_ms=")):
                try:
                    on_progress(min(int(line.split("=", 1)[1]) / 1_000_000 / total, 1.0))
                except ValueError:
                    pass
        proc.wait()
    except BaseException:
        proc.kill()
        proc.wait()
        tmp.unlink(missing_ok=True)
        raise

    if proc.returncode != 0:
        tmp.unlink(missing_ok=True)
        log.error("ffmpeg failed rc=%s: %s", proc.returncode, "".join(stderr_buf)[-300:])
        raise AppError("ffmpeg", "Media processing (FFmpeg) failed. Try a different format.", 500)

    if src != dst:
        src.unlink(missing_ok=True)
    os.replace(tmp, dst)
    return dst
