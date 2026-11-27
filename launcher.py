"""Entry point for the packaged YouTubeDownloader.exe (also works as `python launcher.py`).

Starts the local server on a free port, opens the browser, and exits shortly after the last
browser tab closes (refreshing the page does not count as closing).
"""
from __future__ import annotations

import os
import socket
import sys
import threading
import time
import webbrowser
from dataclasses import replace

from ytdl_app.config import Config
from ytdl_app.lifecycle import LifecycleMonitor
from ytdl_app.logging_setup import setup_logging
from ytdl_app.server import create_app


def _free_port(preferred: int) -> int:
    for port in (preferred, 0):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(("127.0.0.1", port))
                return s.getsockname()[1]
            except OSError:
                continue
    raise RuntimeError("No free local port available")


def main() -> None:
    os.environ["YTDL_DESKTOP_MODE"] = "1"
    os.environ.setdefault("YTDL_HOST", "127.0.0.1")
    base = Config.from_env()
    port = _free_port(base.port)
    cfg = replace(base, port=port, host="127.0.0.1", desktop_mode=True)
    setup_logging(cfg)

    holder: dict = {}

    def stop() -> None:
        mgr = holder.get("manager")
        if mgr:
            mgr.shutdown()
        os._exit(0)  # ends waitress threads too

    monitor = LifecycleMonitor(on_shutdown=stop, has_active_work=lambda: bool(
        holder.get("manager") and holder["manager"].active_count()))
    app = create_app(cfg, monitor=monitor)
    holder["manager"] = app.extensions["manager"]
    monitor.start()

    threading.Thread(target=lambda: (time.sleep(1.2), webbrowser.open(f"http://localhost:{port}")),
                     daemon=True).start()
    from waitress import serve
    serve(app, host="127.0.0.1", port=port, threads=8)


if __name__ == "__main__":
    main()
