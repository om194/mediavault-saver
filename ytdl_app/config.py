"""All configuration lives here. Everything can be overridden with YTDL_* env vars."""
from __future__ import annotations

import os
import sys
import tempfile
from dataclasses import dataclass, field
from pathlib import Path


def _bool(name: str, default: bool) -> bool:
    raw = os.environ.get(name)
    return default if raw is None else raw.strip().lower() in {"1", "true", "yes", "on"}


def _int(name: str, default: int, lo: int, hi: int) -> int:
    try:
        return max(lo, min(hi, int(os.environ.get(name, default))))
    except ValueError:
        return default


def resource_dir() -> Path:
    """Project root in dev, PyInstaller extraction folder when frozen."""
    return Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent.parent))


def user_data_dir() -> Path:
    """Per-user folder for logs (never for media)."""
    if sys.platform.startswith("win"):
        base = Path(os.environ.get("LOCALAPPDATA", Path.home() / "AppData" / "Local"))
    else:
        base = Path(os.environ.get("XDG_STATE_HOME", Path.home() / ".local" / "state"))
    return base / "YouTubeDownloader"


@dataclass(frozen=True)
class Config:
    host: str = "127.0.0.1"          # keep loopback for local use; 0.0.0.0 only for cloud
    port: int = 8765
    debug: bool = False              # never expose Flask's debugger
    desktop_mode: bool = False       # enables tab-close auto shutdown
    log_level: str = "INFO"
    temp_root: Path = field(default_factory=lambda: Path(tempfile.gettempdir()) / "ytdl-app")
    max_retries: int = 3             # total download attempts (includes the first)
    max_concurrent_jobs: int = 2
    job_ttl_seconds: int = 1800      # finished-but-unsaved files are deleted after this
    max_duration_seconds: int = 0    # 0 = no limit (set on shared/cloud deployments)
    allowed_hosts: tuple[str, ...] = ("127.0.0.1", "localhost", "[::1]")
    ffmpeg_path: str = ""            # explicit override
    log_dir: Path = field(default_factory=user_data_dir)

    @classmethod
    def from_env(cls) -> "Config":
        env = os.environ.get
        extra_hosts = tuple(h.strip() for h in env("YTDL_ALLOWED_HOSTS", "").split(",") if h.strip())
        return cls(
            host=env("YTDL_HOST", cls.host),
            port=_int("YTDL_PORT", cls.port, 0, 65535),
            debug=False if getattr(sys, "frozen", False) else _bool("YTDL_DEBUG", False),
            desktop_mode=_bool("YTDL_DESKTOP_MODE", False),
            log_level=env("YTDL_LOG_LEVEL", "INFO").upper(),
            temp_root=Path(env("YTDL_TEMP_DIR") or Path(tempfile.gettempdir()) / "ytdl-app"),
            max_retries=_int("YTDL_MAX_RETRIES", 3, 1, 6),
            max_concurrent_jobs=_int("YTDL_MAX_CONCURRENT", 2, 1, 8),
            job_ttl_seconds=_int("YTDL_JOB_TTL", 1800, 60, 86400),
            max_duration_seconds=_int("YTDL_MAX_DURATION", 0, 0, 10**7),
            allowed_hosts=cls.allowed_hosts + extra_hosts,
            ffmpeg_path=env("YTDL_FFMPEG", ""),
        )
