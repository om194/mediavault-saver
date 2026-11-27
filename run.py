"""Development / server entry point:  python run.py [--open]"""
from __future__ import annotations

import sys
import threading
import webbrowser

from ytdl_app.config import Config
from ytdl_app.logging_setup import setup_logging
from ytdl_app.server import create_app


def main() -> None:
    cfg = Config.from_env()
    setup_logging(cfg)
    app = create_app(cfg)
    url = f"http://localhost:{cfg.port}"
    print(f"YouTube Downloader running at {url}  (Ctrl+C to stop)")
    if "--open" in sys.argv:
        threading.Timer(1.0, webbrowser.open, args=(url,)).start()
    if cfg.debug:
        app.run(host=cfg.host, port=cfg.port, debug=True)  # only when YTDL_DEBUG=1 on your own machine
    else:
        from waitress import serve
        serve(app, host=cfg.host, port=cfg.port, threads=8)


if __name__ == "__main__":
    main()
