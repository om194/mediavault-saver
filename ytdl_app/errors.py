"""User-friendly error model. Raw exceptions never reach the browser."""
from __future__ import annotations

import logging
import re
from dataclasses import dataclass

log = logging.getLogger(__name__)


@dataclass
class AppError(Exception):
    code: str
    message: str            # safe, shown to the user
    http_status: int = 400
    retryable: bool = False  # True => stream refresh + retry may help

    def __str__(self) -> str:  # pragma: no cover - trivial
        return f"{self.code}: {self.message}"


class Cancelled(Exception):
    """Raised inside the worker when the user cancels."""


# (regex on the lowercased raw message, code, user message, http status, retryable)
_RULES: list[tuple[str, str, str, int, bool]] = [
    (r"private video", "private", "This video is private. Only its owner can download it.", 403, False),
    (r"video (has been removed|is no longer available)|has been terminated|account associated.*terminated",
     "deleted", "This video has been removed or deleted.", 404, False),
    (r"confirm your age|age-restricted|age restricted|inappropriate for some users",
     "age_restricted", "This video is age-restricted and can't be downloaded without signing in.", 403, False),
    (r"requested format is not available|no video formats|format.*not available", "format_unavailable",
     "That quality is not available for this video. Pick another option.", 409, False),
    (r"video unavailable|not available in your country|blocked it|is not available|members-only|join this channel",
     "unavailable", "This video is unavailable (it may be region-locked, members-only or removed).", 404, False),
    (r"live event will begin|is live|premieres in", "live",
     "Live streams and upcoming premieres can't be downloaded until they finish.", 400, False),
    (r"http error 403|http error 410|forbidden|expired|signature", "expired",
     "The stream URL expired or was rejected.", 502, True),
    (r"timed out|timeout", "timeout", "The connection timed out. Check your internet and try again.", 504, True),
    (r"getaddrinfo|name or service|network is unreachable|connection (reset|refused|aborted)|"
     r"unable to download (webpage|json)|temporary failure|remote end closed|incompleteread|urlopen error",
     "network", "Network problem. Check your internet connection and try again.", 503, True),
    (r"permission denied|access is denied|errno 13", "permission",
     "The app couldn't write to its temporary folder. Check folder permissions.", 500, False),
    (r"no space left|disk full", "disk_full", "Not enough free disk space for this download.", 507, False),
    (r"ffmpeg|ffprobe|postprocessing", "ffmpeg",
     "Media processing (FFmpeg) failed. Try a different format, or check FFmpeg is available.", 500, False),
    (r"unsupported url|is not a valid url", "unsupported", "This link isn't supported. Use a YouTube video link.", 400, False),
]

_ANSI = re.compile(r"\x1b\[[0-9;]*m")


def classify_exception(exc: BaseException) -> AppError:
    """Map any exception to an AppError with a safe message."""
    if isinstance(exc, AppError):
        return exc
    raw = _ANSI.sub("", str(exc)).lower()
    for pattern, code, msg, status, retry in _RULES:
        if re.search(pattern, raw):
            return AppError(code, msg, status, retry)
    if isinstance(exc, PermissionError):
        return AppError("permission", _RULES[9][2], 500)
    if isinstance(exc, (TimeoutError,)):
        return AppError("timeout", _RULES[6][2], 504, True)
    if isinstance(exc, (ConnectionError, OSError)) and "ffmpeg" not in raw:
        return AppError("network", _RULES[7][2], 503, True)
    return AppError("unknown", "Something went wrong. Please try again.", 500)


# Specific constructors used across modules
def invalid_url() -> AppError:
    return AppError("invalid_url", "That doesn't look like a YouTube video link. "
                    "Try a link like https://www.youtube.com/watch?v=…", 400)


def format_unavailable() -> AppError:
    return AppError("format_unavailable", "That quality is no longer available for this video. "
                    "Fetch the video again and pick another option.", 409)
