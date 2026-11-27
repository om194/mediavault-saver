"""URL validation/normalisation and filename sanitisation (pure functions, easy to test)."""
from __future__ import annotations

import re
import unicodedata
from urllib.parse import parse_qs, urlparse

from .errors import invalid_url

_VIDEO_ID = re.compile(r"^[A-Za-z0-9_-]{11}$")
_YT_HOSTS = {"youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtube-nocookie.com",
             "www.youtube-nocookie.com"}
_SHORT_HOSTS = {"youtu.be", "www.youtu.be"}
_PATH_PREFIXES = ("shorts", "embed", "live", "v")
MAX_URL_LENGTH = 300


def extract_video_id(raw: str) -> str:
    """Return the 11-char video id from any supported YouTube URL or raise AppError."""
    if not isinstance(raw, str):
        raise invalid_url()
    text = raw.strip()
    if not text or len(text) > MAX_URL_LENGTH or any(c in text for c in "\r\n\x00 \t"):
        raise invalid_url()
    if "://" not in text:
        text = "https://" + text  # allow "youtube.com/watch?v=..." pasted without scheme
    try:
        parsed = urlparse(text)
        host = (parsed.hostname or "").lower()
        port = parsed.port
    except ValueError:
        raise invalid_url() from None
    if parsed.scheme not in ("http", "https") or port not in (None, 80, 443) or parsed.username:
        raise invalid_url()

    candidate = ""
    if host in _SHORT_HOSTS:
        candidate = parsed.path.lstrip("/").split("/")[0]
    elif host in _YT_HOSTS:
        parts = [p for p in parsed.path.split("/") if p]
        if parsed.path.rstrip("/") == "/watch":
            candidate = (parse_qs(parsed.query).get("v") or [""])[0]
        elif len(parts) >= 2 and parts[0] in _PATH_PREFIXES:
            candidate = parts[1]
    if not _VIDEO_ID.match(candidate):
        raise invalid_url()
    return candidate


def normalize_url(raw: str) -> str:
    """Canonical watch URL. Only this rebuilt string is ever handed to yt-dlp."""
    return f"https://www.youtube.com/watch?v={extract_video_id(raw)}"


_FORBIDDEN = re.compile(r'[<>:"/\\|?*\x00-\x1f\x7f]')
_RESERVED = {"con", "prn", "aux", "nul", *(f"com{i}" for i in range(1, 10)), *(f"lpt{i}" for i in range(1, 10))}


def sanitize_filename(name: str, fallback: str = "video", max_bytes: int = 150) -> str:
    """Safe base name (no extension): no separators, no control chars, no reserved Windows names."""
    name = unicodedata.normalize("NFC", name or "")
    name = _FORBIDDEN.sub(" ", name)
    name = re.sub(r"\s+", " ", name).strip(" .")
    name = name.lstrip("-")  # avoid anything that looks like a CLI flag
    while len(name.encode("utf-8")) > max_bytes:
        name = name[:-1]
    name = name.strip(" .")
    if not name or name.split(".")[0].lower() in _RESERVED:
        return fallback
    return name


_THUMB_HOSTS = ("i.ytimg.com", "i9.ytimg.com", "img.youtube.com", "yt3.ggpht.com")


def safe_thumbnail(url: str | None) -> str | None:
    """Only pass through https thumbnails from known YouTube image hosts."""
    try:
        p = urlparse(url or "")
    except ValueError:
        return None
    return url if p.scheme == "https" and (p.hostname or "") in _THUMB_HOSTS else None
