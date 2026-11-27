"""Flask app factory + HTTP routes. Routes stay thin: they validate, delegate, and shape JSON."""
from __future__ import annotations

import logging
import re
from pathlib import Path

from flask import Flask, Response, jsonify, request, send_from_directory

from . import __version__, tools
from . import format_selector as fs
from .config import Config, resource_dir
from .download_service import DownloadManager, _MIME
from .errors import AppError, classify_exception
from .lifecycle import LifecycleMonitor
from .temp_storage import TempStorage
from .youtube_service import get_video

log = logging.getLogger(__name__)
_CLIENT_ID = re.compile(r"^[A-Za-z0-9_-]{6,64}$")
_CSP = ("default-src 'self'; img-src 'self' https://i.ytimg.com https://i9.ytimg.com https://img.youtube.com "
        "https://yt3.ggpht.com data:; style-src 'self' 'unsafe-inline'; script-src 'self'; "
        "connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")


def create_app(cfg: Config | None = None, manager: DownloadManager | None = None,
               monitor: LifecycleMonitor | None = None) -> Flask:
    cfg = cfg or Config.from_env()
    static_dir = resource_dir() / "ytdl_app" / "static"
    app = Flask(__name__, static_folder=None)
    app.config.update(MAX_CONTENT_LENGTH=8 * 1024, JSON_SORT_KEYS=False)
    storage = TempStorage(cfg.temp_root)
    storage.sweep_stale(0)  # fresh start: remove leftovers from any crashed earlier run
    manager = manager or DownloadManager(cfg, storage)
    app.extensions["manager"], app.extensions["cfg"] = manager, cfg
    app.extensions["monitor"] = monitor

    # ---------- security ----------
    @app.before_request
    def guard():
        host = (request.host or "").rsplit(":", 1)[0] if not request.host.startswith("[") else request.host.split("]")[0] + "]"
        if cfg.allowed_hosts != ("*",) and host.lower() not in cfg.allowed_hosts:
            return _err(AppError("bad_host", "Request blocked: unexpected host name.", 403))  # DNS-rebinding guard
        if request.method == "POST":
            origin = request.headers.get("Origin")
            if origin and origin.split("://", 1)[-1] != request.host:
                return _err(AppError("bad_origin", "Cross-site request blocked.", 403))  # CSRF guard

    @app.after_request
    def headers(resp: Response):
        resp.headers.update({"Content-Security-Policy": _CSP, "X-Content-Type-Options": "nosniff",
                             "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY"})
        if request.path.startswith("/api/"):
            resp.headers["Cache-Control"] = "no-store"
        return resp

    def _err(e: AppError):
        r = jsonify({"error": {"code": e.code, "message": e.message}})
        r.status_code = e.http_status
        return r

    @app.errorhandler(AppError)
    def _app_error(e: AppError):
        return _err(e)

    @app.errorhandler(Exception)
    def _unexpected(e: Exception):
        if hasattr(e, "code") and isinstance(e.code, int):  # HTTP errors (404, 413…)
            return _err(AppError("http_error", "Request could not be processed.", e.code))
        log.exception("unhandled error")             # full detail only in the log file
        return _err(classify_exception(e))

    def _json() -> dict:
        data = request.get_json(silent=True)
        if not isinstance(data, dict):
            raise AppError("bad_request", "Invalid request.", 400)
        return data

    # ---------- pages ----------
    @app.get("/")
    def index():
        return send_from_directory(static_dir, "index.html")

    @app.get("/static/<path:name>")
    def static_files(name: str):
        return send_from_directory(static_dir, name)  # werkzeug blocks traversal outside static_dir

    # ---------- API ----------
    @app.get("/api/status")
    def status():
        return jsonify({"version": __version__, "tools": tools.system_status(), "desktop": cfg.desktop_mode})

    @app.post("/api/video")
    def video():
        url = str(_json().get("url", ""))
        meta, info = get_video(url, cfg.max_duration_seconds)
        options = fs.build_options(info.get("formats") or [])
        if not any(options.values()):
            raise AppError("format_unavailable", "No downloadable formats were found for this video.", 409)
        return jsonify({"video": meta, "options": options, "ffmpeg": tools.check_ffmpeg()})

    @app.post("/api/downloads")
    def start_download():
        d = _json()
        job = manager.start(str(d.get("url", "")), str(d.get("mode", "")), str(d.get("quality", "")),
                            str(d.get("codec", "auto")), str(d.get("audio_format", "mp3")))
        return jsonify({"id": job.id}), 202

    def _job_or_404(job_id: str):
        job = manager.get(job_id) if re.fullmatch(r"[0-9a-f]{32}", job_id) else None
        if not job:
            raise AppError("not_found", "That download no longer exists.", 404)
        return job

    @app.get("/api/downloads/<job_id>")
    def job_status(job_id: str):
        return jsonify(_job_or_404(job_id).public())

    @app.post("/api/downloads/<job_id>/cancel")
    def cancel(job_id: str):
        _job_or_404(job_id)
        return jsonify({"cancelled": manager.cancel(job_id)})

    @app.get("/api/downloads/<job_id>/file")
    def file(job_id: str):
        job = _job_or_404(job_id)
        # The path comes from our own Job record, never from the request.
        if job.status != "completed" or not job.file or not storage.contains(job.file) or not job.file.is_file():
            raise AppError("not_ready", "The file isn't ready.", 409)
        path, size = job.file, job.file.stat().st_size

        def stream():
            """1 MB chunks (flat RAM use). `finally` runs on completion AND on client disconnect."""
            try:
                with open(path, "rb") as fh:
                    while chunk := fh.read(1 << 20):
                        yield chunk
            finally:
                manager.release(job_id)  # delete temp data once streamed

        resp = Response(stream(), mimetype=_MIME.get(job.file_ext or "", "application/octet-stream"))
        resp.headers.set("Content-Disposition", "attachment", filename=job.file_name)
        resp.headers["Content-Length"] = str(size)
        return resp

    @app.post("/api/heartbeat")
    def heartbeat():
        cid = str(_json_lenient().get("client", ""))
        if monitor and _CLIENT_ID.match(cid):
            monitor.heartbeat(cid)
        return ("", 204)

    @app.post("/api/closing")
    def closing():
        cid = str(_json_lenient().get("client", ""))
        if monitor and _CLIENT_ID.match(cid):
            monitor.closing(cid)
        return ("", 204)

    def _json_lenient() -> dict:  # sendBeacon bodies may arrive as text/plain
        data = request.get_json(silent=True, force=True)
        return data if isinstance(data, dict) else {}

    return app
