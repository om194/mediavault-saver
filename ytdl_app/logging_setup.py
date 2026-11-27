from __future__ import annotations

import logging
import logging.handlers
import sys

from .config import Config

_FORMAT = "%(asctime)s %(levelname)-7s %(name)s: %(message)s"


def setup_logging(cfg: Config) -> None:
    """Console (when one exists) + rotating file. Never logs full URLs or paths of media."""
    root = logging.getLogger()
    if getattr(root, "_ytdl_configured", False):
        return
    root.setLevel(cfg.log_level)
    fmt = logging.Formatter(_FORMAT)
    if sys.stderr is not None:  # windowed PyInstaller builds have no stderr
        h = logging.StreamHandler(sys.stderr)
        h.setFormatter(fmt)
        root.addHandler(h)
    try:
        cfg.log_dir.mkdir(parents=True, exist_ok=True)
        fh = logging.handlers.RotatingFileHandler(
            cfg.log_dir / "app.log", maxBytes=1_000_000, backupCount=2, encoding="utf-8")
        fh.setFormatter(fmt)
        root.addHandler(fh)
    except OSError:
        pass  # logging must never stop the app from starting
    logging.getLogger("werkzeug").setLevel(logging.WARNING)
    logging.getLogger("waitress").setLevel(logging.WARNING)
    root._ytdl_configured = True  # type: ignore[attr-defined]
