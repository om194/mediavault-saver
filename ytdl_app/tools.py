"""Locate FFmpeg and a JavaScript runtime. Logic carried over from the original downloader.py."""
from __future__ import annotations

import functools
import importlib.util
import os
import shutil
import subprocess
import sys
from pathlib import Path

from .config import resource_dir

_WIN = sys.platform.startswith("win")
_EXT = ".exe" if _WIN else ""
NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)


def bin_dir() -> Path:
    return resource_dir() / "bin"


@functools.lru_cache(maxsize=1)
def get_ffmpeg_exe(override: str = "") -> str | None:
    """Order: explicit override -> ./bin (bundled) -> imageio-ffmpeg wheel -> PATH."""
    if override and os.path.isfile(override):
        return override
    bundled = bin_dir() / f"ffmpeg{_EXT}"
    if bundled.is_file():
        return str(bundled)
    try:
        import imageio_ffmpeg  # optional pip package that ships an ffmpeg binary
        exe = imageio_ffmpeg.get_ffmpeg_exe()
        if exe and os.path.isfile(exe):
            return exe
    except Exception:
        pass
    return shutil.which("ffmpeg")


def check_ffmpeg() -> bool:
    return get_ffmpeg_exe() is not None


@functools.lru_cache(maxsize=None)
def ffmpeg_has_encoder(name: str) -> bool:
    exe = get_ffmpeg_exe()
    if not exe:
        return False
    try:
        out = subprocess.run([exe, "-hide_banner", "-encoders"], capture_output=True, text=True,
                             timeout=15, creationflags=NO_WINDOW).stdout
    except Exception:
        return False
    return any(line.split()[1:2] == [name] for line in out.splitlines())


def get_js_runtimes() -> dict | None:
    """Format yt-dlp's `js_runtimes` option expects: bundled deno/node first, then PATH."""
    for name in ("deno", "node"):
        p = bin_dir() / f"{name}{_EXT}"
        if p.is_file():
            return {name: {"path": str(p)}}
    for name in ("deno", "node", "bun"):
        if shutil.which(name):
            return {name: {}}
    return None


def get_js_support_problem() -> str | None:
    missing = []
    if get_js_runtimes() is None:
        missing.append("a JavaScript runtime (Node.js 22+ or Deno)")
    if importlib.util.find_spec("yt_dlp_ejs") is None:
        missing.append("the yt-dlp-ejs package")
    return " and ".join(missing) or None


def system_status() -> dict:
    """Shown as a small health banner in the UI."""
    return {"ffmpeg": check_ffmpeg(), "js_runtime": get_js_support_problem() is None,
            "hevc_encoder": ffmpeg_has_encoder("libx265"), "h264_encoder": ffmpeg_has_encoder("libx264")}
