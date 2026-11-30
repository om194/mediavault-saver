from __future__ import annotations

import ipaddress
import logging
import os
import re
import shutil
import tempfile
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

import yt_dlp
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from starlette.background import BackgroundTask

logger = logging.getLogger("downvdo.api")
MAX_PLAYLIST_ENTRIES = 50
MAX_DOWNLOAD_BYTES = int(os.getenv("MAX_DOWNLOAD_MB", "1024")) * 1024 * 1024
TIME_PATTERN = re.compile(r"^(?:(\d{1,2}):)?([0-5]?\d):([0-5]?\d)$")

SUPPORTED_HOSTS = {
    "youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com",
    "youtube-nocookie.com", "www.youtube-nocookie.com", "youtu.be", "www.youtu.be",
    "instagram.com", "www.instagram.com", "m.instagram.com",
    "tiktok.com", "www.tiktok.com", "vm.tiktok.com", "vt.tiktok.com",
    "x.com", "www.x.com", "twitter.com", "www.twitter.com", "mobile.twitter.com",
    "facebook.com", "www.facebook.com", "m.facebook.com", "web.facebook.com", "fb.watch",
    "pinterest.com", "www.pinterest.com", "pin.it",
}
URL_IN_ERROR_PATTERN = re.compile(r"https?://[^\s\"'<>]+", re.IGNORECASE)
SENSITIVE_HEADER_PATTERN = re.compile(
    r"(?i)\b(cookie|set-cookie|authorization|proxy-authorization)\b\s*:"
)
SENSITIVE_INLINE_PATTERN = re.compile(
    r"(?i)\b(cookie|set-cookie|authorization|proxy-authorization)\b\s*=.*$"
)
SENSITIVE_VALUE_PATTERN = re.compile(
    r"(?i)\b(authorization|proxy-authorization|api[_-]?key|access[_-]?token|"
    r"refresh[_-]?token|password|secret|signature|sig)"
    r"\b\s*[:=]\s*[^,\s;]+"
)

app = FastAPI(title="Downvdo Media API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
    expose_headers=["Content-Disposition", "Content-Length"],
)


def _ffmpeg_location() -> str | None:
    configured = os.getenv("YTDL_FFMPEG")
    if configured:
        candidate = Path(configured).expanduser()
        if candidate.is_file():
            return str(candidate)
    return shutil.which("ffmpeg")


class FetchRequest(BaseModel):
    url: str = Field(min_length=8, max_length=2048)


class DownloadRequest(BaseModel):
    url: str = Field(min_length=8, max_length=2048)
    format_id: str = Field(min_length=1, max_length=128)
    audio_only: bool = False
    video_only: bool = False
    start_time: str | None = Field(default=None, max_length=16)
    end_time: str | None = Field(default=None, max_length=16)


def validate_media_url(raw_url: str) -> str:
    """Accept only supported public platform URLs, never arbitrary server-side URLs."""
    try:
        parsed = urlsplit(raw_url.strip())
        hostname = (parsed.hostname or "").rstrip(".").lower()
        port = parsed.port
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Enter a valid media link.") from exc

    if (
        parsed.scheme not in {"http", "https"}
        or not hostname
        or parsed.username is not None
        or parsed.password is not None
        or port not in {None, 80, 443}
    ):
        raise HTTPException(status_code=400, detail="Enter a valid http or https media link.")

    try:
        address = ipaddress.ip_address(hostname.strip("[]"))
    except ValueError:
        address = None
    if address is not None or hostname not in SUPPORTED_HOSTS:
        raise HTTPException(
            status_code=400,
            detail="This link host is not supported. Use a public link from a supported platform.",
        )
    return parsed.geturl()


def parse_time(value: str | None) -> int | None:
    if value is None or value == "":
        return None
    match = TIME_PATTERN.fullmatch(value)
    if not match:
        raise HTTPException(status_code=400, detail="Trim times must use MM:SS or HH:MM:SS.")
    hours, minutes, seconds = match.groups()
    return int(hours or 0) * 3600 + int(minutes) * 60 + int(seconds)


def _format_duration(value: Any) -> str:
    if not isinstance(value, (int, float)) or value < 0:
        return "00:00"
    seconds = int(value)
    hours, remainder = divmod(seconds, 3600)
    minutes, seconds = divmod(remainder, 60)
    return f"{hours:02}:{minutes:02}:{seconds:02}" if hours else f"{minutes:02}:{seconds:02}"


def _estimated_size(format_info: dict[str, Any]) -> int | None:
    size = format_info.get("filesize") or format_info.get("filesize_approx")
    return int(size) if isinstance(size, (int, float)) and size > 0 else None


def _media_formats(info: dict[str, Any]) -> dict[str, list[dict[str, Any]]]:
    video_formats: list[dict[str, Any]] = []
    video_only_formats: list[dict[str, Any]] = []
    seen_heights: set[int] = set()
    seen_video_only_heights: set[int] = set()
    for item in info.get("formats") or []:
        if not isinstance(item, dict):
            continue
        if item.get("ext") != "mp4" or item.get("vcodec") in {None, "none"}:
            continue
        height = item.get("height")
        quality = f"{height}p" if isinstance(height, int) else str(item.get("format_note") or "MP4")
        media_format = {
            "format_id": str(item.get("format_id", "")),
            "ext": "mp4",
            "label": quality,
            "format_note": str(item.get("format_note") or ""),
            "filesize": _estimated_size(item),
            "height": height,
        }
        if not isinstance(height, int) or height not in seen_heights:
            video_formats.append(media_format)
            if isinstance(height, int):
                seen_heights.add(height)
        if (
            item.get("acodec") in {None, "none"}
            and (not isinstance(height, int) or height not in seen_video_only_heights)
        ):
            video_only_formats.append(media_format)
            if isinstance(height, int):
                seen_video_only_heights.add(height)
    video_formats.sort(key=lambda item: item.get("height") or 0, reverse=True)
    video_only_formats.sort(key=lambda item: item.get("height") or 0, reverse=True)

    duration = info.get("duration")
    duration_seconds = int(duration) if isinstance(duration, (int, float)) and duration > 0 else 0
    audio_formats = [
        {
            "format_id": "bestaudio_320",
            "ext": "mp3",
            "label": "320 kbps",
            "format_note": "High quality",
            "filesize": round(duration_seconds * 320_000 / 8),
            "height": None,
        },
        {
            "format_id": "bestaudio_128",
            "ext": "mp3",
            "label": "128 kbps",
            "format_note": "Standard",
            "filesize": round(duration_seconds * 128_000 / 8),
            "height": None,
        },
    ]
    return {
        "video": video_formats[:8],
        "video_only": video_only_formats[:8],
        "audio": audio_formats,
    }


def _subtitle_tracks(info: dict[str, Any]) -> list[dict[str, str]]:
    tracks: list[dict[str, str]] = []
    for track_set in (info.get("subtitles") or {}, info.get("automatic_captions") or {}):
        for language, entries in track_set.items():
            for entry in entries:
                url = entry.get("url")
                if isinstance(url, str) and url.startswith("https://"):
                    tracks.append(
                        {
                            "language": str(language),
                            "ext": str(entry.get("ext") or ""),
                            "url": url,
                            "name": str(entry.get("name") or language),
                        }
                    )
                    break
            if len(tracks) >= 50:
                return tracks
    return tracks


def _entry_url(entry: dict[str, Any], playlist_url: str) -> str | None:
    candidate = entry.get("webpage_url") or entry.get("original_url")
    if isinstance(candidate, str) and candidate.startswith(("http://", "https://")):
        try:
            return validate_media_url(candidate)
        except HTTPException:
            return None
    parsed = urlsplit(playlist_url)
    if parsed.hostname and (
        parsed.hostname == "youtube.com" or parsed.hostname.endswith(".youtube.com") or parsed.hostname == "youtu.be"
    ):
        video_id = entry.get("id")
        if isinstance(video_id, str) and re.fullmatch(r"[A-Za-z0-9_-]{6,20}", video_id):
            return f"https://www.youtube.com/watch?v={video_id}"
    return None


def _public_media(info: dict[str, Any], url: str) -> dict[str, Any]:
    extractor = str(info.get("extractor_key") or info.get("extractor") or "").lower()
    platform = next(
        (
            label
            for domains, label in (
                (("youtube",), "YouTube"),
                (("instagram",), "Instagram"),
                (("tiktok",), "TikTok"),
                (("twitter", "x"), "X"),
                (("facebook",), "Facebook"),
                (("pinterest",), "Pinterest"),
            )
            if any(name in extractor for name in domains)
        ),
        "Direct link",
    )
    return {
        "id": str(info.get("id") or ""),
        "url": _entry_url(info, url) or url,
        "platform": platform,
        "title": str(info.get("title") or "Untitled media"),
        "description": str(info.get("description") or ""),
        "tags": [tag for tag in info.get("tags", []) if isinstance(tag, str)] if isinstance(info.get("tags"), list) else [],
        "thumbnail": info.get("thumbnail") if isinstance(info.get("thumbnail"), str) else "",
        "duration": _format_duration(info.get("duration")),
        "duration_seconds": info.get("duration") if isinstance(info.get("duration"), (int, float)) else None,
        "uploader": str(info.get("uploader") or info.get("channel") or "Creator"),
        "creator": str(info.get("uploader") or info.get("channel") or "Creator"),
        "views": f"{info['view_count']:,} views" if isinstance(info.get("view_count"), int) else "",
        "formats": _media_formats(info),
        "subtitles": _subtitle_tracks(info),
    }


def _extract_info(url: str) -> dict[str, Any]:
    options = {
        "ignoreconfig": True,
        "quiet": True,
        "no_warnings": True,
        "noplaylist": False,
        "playlistend": MAX_PLAYLIST_ENTRIES,
        "socket_timeout": 20,
        "retries": 2,
        "extractor_retries": 2,
        "ignoreerrors": False,
    }
    with yt_dlp.YoutubeDL(options) as downloader:
        result = downloader.extract_info(url, download=False)
    if not isinstance(result, dict):
        raise HTTPException(status_code=422, detail="No media was found at that link.")
    return result


def _log_ytdlp_failure(operation: str, url: str, exc: Exception) -> None:
    error = getattr(exc, "msg", None)
    if not isinstance(error, str) or not error:
        error = str(exc)
    error = " ".join(
        (
            "<redacted sensitive diagnostic>"
            if SENSITIVE_HEADER_PATTERN.search(line)
            else SENSITIVE_INLINE_PATTERN.sub(r"\1=<redacted>", URL_IN_ERROR_PATTERN.sub("<url>", line))
        )
        for line in error.splitlines()
    )
    error = SENSITIVE_VALUE_PATTERN.sub("<redacted>", error)
    error = re.sub(r"\s+", " ", error).strip()[:1000]
    hostname = urlsplit(url).hostname or "unknown"
    logger.warning(
        "yt-dlp %s failed: exception_type=%s yt_dlp_version=%s hostname=%s error=%s",
        operation,
        type(exc).__name__,
        yt_dlp.version.__version__,
        hostname,
        error,
    )


def _is_youtube_bot_challenge(url: str, exc: Exception) -> bool:
    hostname = (urlsplit(url).hostname or "").lower()
    message = str(exc).lower().replace("’", "'")
    return (
        (hostname == "youtu.be" or hostname.endswith("youtube.com"))
        and "sign in to confirm" in message
        and "not a bot" in message
    )


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "ffmpeg": "available" if _ffmpeg_location() else "missing"}


@app.post("/api/fetch")
def fetch_media(request: FetchRequest) -> dict[str, Any]:
    url = validate_media_url(request.url)
    try:
        result = _extract_info(url)
    except HTTPException:
        raise
    except Exception as exc:
        _log_ytdlp_failure("metadata extraction", url, exc)
        if _is_youtube_bot_challenge(url, exc):
            raise HTTPException(
                status_code=403,
                detail="YouTube requires additional verification for this request. Try again later.",
            ) from exc
        raise HTTPException(status_code=422, detail="Could not read this media link. It may be private or unavailable.") from exc

    raw_entries = result.get("entries")
    is_playlist = isinstance(raw_entries, list)
    sources = raw_entries[:MAX_PLAYLIST_ENTRIES] if is_playlist else [result]
    items = [
        _public_media(entry, url)
        for entry in sources
        if isinstance(entry, dict) and _entry_url(entry, url)
    ]
    if not items:
        items = [_public_media(result, url)]
    return {
        "title": str(result.get("title") or items[0]["title"]),
        "is_playlist": is_playlist,
        "items": items,
    }


def _download_to_directory(request: DownloadRequest, url: str, output_dir: str) -> tuple[Path, str]:
    start = parse_time(request.start_time)
    end = parse_time(request.end_time)
    if (start is None) != (end is None) or (start is not None and end is not None and start >= end):
        raise HTTPException(status_code=400, detail="Provide a valid trim range with start before end.")

    try:
        info = _extract_info(url)
    except HTTPException:
        raise
    except Exception as exc:
        _log_ytdlp_failure("metadata extraction before download", url, exc)
        if _is_youtube_bot_challenge(url, exc):
            raise HTTPException(
                status_code=403,
                detail="YouTube requires additional verification for this request. Try again later.",
            ) from exc
        raise HTTPException(
            status_code=422,
            detail="Could not read this media link. It may be private or unavailable.",
        ) from exc
    raw_title = str(info.get("title") or "media")
    safe_title = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", raw_title).strip(" .")[:120] or "media"
    reserved_names = {"con", "prn", "aux", "nul", *(f"com{i}" for i in range(1, 10)), *(f"lpt{i}" for i in range(1, 10))}
    if safe_title.split(".")[0].lower() in reserved_names:
        safe_title = "media"
    available = {
        str(item.get("format_id")): item
        for item in (info.get("formats") or [])
        if isinstance(item, dict) and item.get("format_id") is not None
    }
    audio_format = request.format_id in {"bestaudio_320", "bestaudio_128"}
    if request.audio_only and request.video_only:
        raise HTTPException(status_code=400, detail="Choose either audio-only or video-only output.")
    if request.audio_only != audio_format:
        raise HTTPException(status_code=400, detail="The selected format does not match the requested media type.")
    if audio_format:
        selected_format = "bestaudio/best"
        preferred_quality = "320" if request.format_id == "bestaudio_320" else "128"
    else:
        if request.format_id not in available:
            raise HTTPException(status_code=400, detail="That format is not available for this media.")
        chosen_format = available[request.format_id]
        if request.video_only and chosen_format.get("acodec") not in {None, "none"}:
            raise HTTPException(status_code=400, detail="That format includes audio and cannot be used for video-only output.")
        if request.video_only and chosen_format.get("vcodec") in {None, "none"}:
            raise HTTPException(status_code=400, detail="That format does not contain a video stream.")
        if not request.video_only and chosen_format.get("acodec") in {None, "none"}:
            selected_format = f"{request.format_id}+bestaudio[ext=m4a]/{request.format_id}+bestaudio"
        else:
            selected_format = request.format_id
        preferred_quality = "192"

    duration = info.get("duration")
    if start is not None and isinstance(duration, (int, float)) and end is not None and end > duration:
        raise HTTPException(status_code=400, detail="The trim end time exceeds the media duration.")

    def enforce_download_limit(status: dict[str, Any]) -> None:
        downloaded = status.get("downloaded_bytes", 0)
        total = status.get("total_bytes") or status.get("total_bytes_estimate") or 0
        if status.get("status") == "downloading" and max(downloaded, total) > MAX_DOWNLOAD_BYTES:
            raise HTTPException(status_code=413, detail="This media exceeds the configured download size limit.")

    options: dict[str, Any] = {
        "ignoreconfig": True,
        "quiet": True,
        "no_warnings": True,
        "format": selected_format,
        "outtmpl": str(Path(output_dir) / f"{safe_title}.%(ext)s"),
        "noplaylist": True,
        "socket_timeout": 20,
        "retries": 2,
        "progress_hooks": [enforce_download_limit],
    }
    ffmpeg_location = _ffmpeg_location()
    if ffmpeg_location:
        options["ffmpeg_location"] = ffmpeg_location
    if start is not None and end is not None:
        options["download_ranges"] = yt_dlp.utils.download_range_func(None, [(start, end)])
        options["force_keyframes_at_cuts"] = True
    if audio_format:
        options["postprocessors"] = [
            {
                "key": "FFmpegExtractAudio",
                "preferredcodec": "mp3",
                "preferredquality": preferred_quality,
            }
        ]
    elif not request.video_only:
        options["merge_output_format"] = "mp4"

    try:
        with yt_dlp.YoutubeDL(options) as downloader:
            downloader.download([url])
    except HTTPException:
        raise
    except Exception as exc:
        _log_ytdlp_failure("download", url, exc)
        if "ffmpeg" in str(exc).lower():
            raise HTTPException(
                status_code=503,
                detail="FFmpeg is required for this download. Install FFmpeg or set YTDL_FFMPEG to its executable path, then restart the backend.",
            ) from exc
        raise HTTPException(status_code=422, detail="Media processing failed. Check the link and try again.") from exc

    files = [path for path in Path(output_dir).glob(f"{safe_title}.*") if path.is_file() and not path.name.endswith(".part")]
    if not files:
        raise HTTPException(status_code=422, detail="The media processor did not produce a downloadable file.")
    path = files[0]
    if path.stat().st_size > MAX_DOWNLOAD_BYTES:
        raise HTTPException(status_code=413, detail="The processed media exceeds the configured size limit.")
    return path, str(info.get("title") or "media")


@app.post("/api/download")
def download_media(request: DownloadRequest) -> FileResponse:
    url = validate_media_url(request.url)
    output_dir = tempfile.mkdtemp(prefix="downvdo-")
    try:
        path, media_title = _download_to_directory(request, url, output_dir)
        title = re.sub(r'[<>:"/\\|?*\r\n]', "_", media_title).strip(" .")[:150] or "media"
        filename = f"{title}{path.suffix}"
        media_type = "audio/mpeg" if path.suffix.lower() == ".mp3" else "video/mp4"
        return FileResponse(
            path,
            media_type=media_type,
            filename=filename,
            content_disposition_type="attachment",
            background=BackgroundTask(shutil.rmtree, output_dir, ignore_errors=True),
        )
    except Exception:
        shutil.rmtree(output_dir, ignore_errors=True)
        raise
