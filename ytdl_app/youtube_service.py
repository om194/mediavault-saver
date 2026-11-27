"""Fetches and parses YouTube metadata through yt-dlp."""
from __future__ import annotations

import logging
from datetime import datetime
from typing import Any

from yt_dlp import YoutubeDL

from . import tools
from .errors import AppError, classify_exception
from .validation import normalize_url, safe_thumbnail

log = logging.getLogger(__name__)


def base_ydl_opts() -> dict:
    """Options shared by every yt-dlp call (extraction and download)."""
    opts: dict[str, Any] = {
        "color": "never", "no_warnings": True, "noprogress": True, "quiet": True,
        "retries": 5, "fragment_retries": 5, "extractor_retries": 3, "socket_timeout": 30,
        "noplaylist": True, "windowsfilenames": True,
    }
    js = tools.get_js_runtimes()
    if js:
        opts["js_runtimes"] = js
    return opts


def fetch_raw_info(video_id_url: str) -> dict:
    """Run yt-dlp extraction (no download). `video_id_url` must already be normalised."""
    opts = {**base_ydl_opts(), "skip_download": True}
    try:
        with YoutubeDL(opts) as ydl:
            info = ydl.extract_info(video_id_url, download=False)
    except Exception as exc:  # yt-dlp raises many types; classify them all
        log.warning("metadata fetch failed: %s", type(exc).__name__)
        raise classify_exception(exc) from None
    if not info or info.get("_type") == "playlist":
        raise AppError("unsupported", "Playlists aren't supported. Paste a single video link.", 400)
    return info


def _fmt_date(raw: str | None) -> str | None:
    try:
        return datetime.strptime(raw, "%Y%m%d").strftime("%d %b %Y") if raw else None
    except ValueError:
        return None


def _int_or_none(v: Any) -> int | None:
    return int(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else None


def parse_metadata(info: dict, video_id: str) -> dict:
    """Pick the display fields; every optional field degrades to None instead of raising."""
    desc = (info.get("description") or "").strip()
    return {
        "id": video_id,
        "title": info.get("title") or "Untitled video",
        "uploader": info.get("uploader") or info.get("channel") or None,
        "duration": _int_or_none(info.get("duration")),
        "thumbnail": safe_thumbnail(info.get("thumbnail")),
        "views": _int_or_none(info.get("view_count")),
        "likes": _int_or_none(info.get("like_count")),
        "upload_date": _fmt_date(info.get("upload_date")),
        "description": (desc[:300] + "…") if len(desc) > 300 else (desc or None),
        "is_live": bool(info.get("is_live")),
    }


def get_video(raw_url: str, max_duration: int = 0) -> tuple[dict, dict]:
    """Return (display metadata, raw yt-dlp info). Raises AppError."""
    url = normalize_url(raw_url)
    video_id = url.rsplit("=", 1)[1]
    log.info("metadata request id=%s", video_id)
    info = fetch_raw_info(url)
    if info.get("is_live") or info.get("live_status") in ("is_upcoming", "is_live"):
        raise AppError("live", "Live streams and upcoming premieres can't be downloaded until they finish.", 400)
    meta = parse_metadata(info, video_id)
    if max_duration and (meta["duration"] or 0) > max_duration:
        raise AppError("too_long", "This video is longer than this server allows.", 413)
    log.info("metadata ok id=%s", video_id)
    return meta, info
