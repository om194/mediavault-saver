import time
import pytest
from ytdl_app import server as srv
from ytdl_app.config import Config
from ytdl_app.lifecycle import LifecycleMonitor
from tests.test_download_service import FakeYDL, INFO  # reuse the fake yt-dlp

VID = "dQw4w9WgXcQ"


@pytest.fixture
def client(tmp_path, monkeypatch):
    from ytdl_app import download_service as ds, youtube_service as ys
    FakeYDL.calls = 0; FakeYDL.behaviour = ["ok"]
    monkeypatch.setattr(ds, "YoutubeDL", FakeYDL)
    full = {**INFO, "thumbnail": "https://i.ytimg.com/vi/x/hq.jpg", "uploader": "Chan", "view_count": 5}
    monkeypatch.setattr(ds, "fetch_raw_info", lambda u: dict(full))
    monkeypatch.setattr(ys, "fetch_raw_info", lambda u: dict(full))
    monkeypatch.setattr(ds.tools, "get_ffmpeg_exe", lambda *a: "/usr/bin/ffmpeg")
    cfg = Config(temp_root=tmp_path / "t", log_dir=tmp_path / "l")
    mon = LifecycleMonitor(lambda: None, lambda: False)
    app = srv.create_app(cfg, monitor=mon)
    app.testing = True
    c = app.test_client(); c.monitor = mon; c.app = app
    yield c
    app.extensions["manager"].shutdown()


def post(c, path, body, **kw):
    return c.post(path, json=body, **kw)


def test_index_and_static_served(client):
    assert client.get("/").status_code == 200
    r = client.get("/static/app.js"); assert r.status_code == 200
    assert "Content-Security-Policy" in r.headers and r.headers["X-Content-Type-Options"] == "nosniff"


def test_static_path_traversal_blocked(client):
    for p in ["/static/../server.py", "/static/..%2fserver.py", "/static/%2e%2e/config.py", "/static//etc/passwd"]:
        assert client.get(p, follow_redirects=True).status_code in (400, 404)


def test_video_endpoint_returns_options_and_hides_internals(client):
    r = post(client, "/api/video", {"url": f"https://youtu.be/{VID}"})
    assert r.status_code == 200
    j = r.get_json()
    assert j["video"]["title"] == "My: Video/Title?" and j["video"]["likes"] is None
    assert [o["id"] for o in j["options"]["av"]] == ["720"]


def test_invalid_url_gives_friendly_json_error(client):
    r = post(client, "/api/video", {"url": "https://evil.com/x"})
    assert r.status_code == 400 and r.get_json()["error"]["code"] == "invalid_url"
    assert "Traceback" not in r.get_data(as_text=True)


def test_bad_json_and_wrong_types(client):
    assert client.post("/api/video", data="nope", content_type="text/plain").status_code == 400
    assert post(client, "/api/video", {"url": ["x"]}).status_code == 400


def test_full_download_flow(client):
    jid = post(client, "/api/downloads", {"url": f"https://youtu.be/{VID}", "mode": "video", "quality": "720"}).get_json()["id"]
    for _ in range(100):
        s = client.get(f"/api/downloads/{jid}").get_json()
        if s["status"] == "completed": break
        time.sleep(0.05)
    assert s["status"] == "completed" and "/" not in s["file_name"]
    assert not any(k in s for k in ("dir", "file", "path"))
    r = client.get(f"/api/downloads/{jid}/file")
    assert r.status_code == 200 and len(r.get_data()) == 1000
    assert "attachment" in r.headers["Content-Disposition"]


def test_file_is_deleted_after_save_on_real_server(tmp_path, monkeypatch):
    """Uses a real waitress server: the Flask test client doesn't run WSGI close callbacks."""
    import threading, urllib.request, json
    from waitress.server import create_server
    from ytdl_app import download_service as ds, youtube_service as ys
    FakeYDL.calls = 0; FakeYDL.behaviour = ["ok"]
    monkeypatch.setattr(ds, "YoutubeDL", FakeYDL)
    monkeypatch.setattr(ds, "fetch_raw_info", lambda u: dict(INFO))
    monkeypatch.setattr(ds.tools, "get_ffmpeg_exe", lambda *a: "/usr/bin/ffmpeg")
    cfg = Config(temp_root=tmp_path / "t", log_dir=tmp_path / "l")
    app = srv.create_app(cfg)
    httpd = create_server(app, host="127.0.0.1", port=0)
    port = httpd.effective_port
    threading.Thread(target=httpd.run, daemon=True).start()
    base = f"http://127.0.0.1:{port}"
    try:
        req = urllib.request.Request(base + "/api/downloads", method="POST", headers={"Content-Type": "application/json"},
                                     data=json.dumps({"url": f"https://youtu.be/{VID}", "mode": "video", "quality": "720"}).encode())
        jid = json.load(urllib.request.urlopen(req))["id"]
        for _ in range(100):
            st = json.load(urllib.request.urlopen(f"{base}/api/downloads/{jid}"))
            if st["status"] == "completed": break
            time.sleep(0.05)
        assert st["status"] == "completed"
        body = urllib.request.urlopen(f"{base}/api/downloads/{jid}/file").read()
        assert len(body) == 1000
        for _ in range(40):
            if not list(cfg.temp_root.glob("job-*")): break
            time.sleep(0.05)
        assert not list(cfg.temp_root.glob("job-*")), "temp job dir must be removed after the file is sent"
        with pytest.raises(urllib.error.HTTPError) as e:
            urllib.request.urlopen(f"{base}/api/downloads/{jid}")
        assert e.value.code == 404
    finally:
        httpd.close(); app.extensions["manager"].shutdown()


def test_job_ids_are_validated(client):
    for bad in ["../../etc/passwd", "a" * 32, "x", "%2e%2e"]:
        assert client.get(f"/api/downloads/{bad}").status_code == 404
        assert client.get(f"/api/downloads/{bad}/file").status_code == 404


def test_file_not_ready_is_409(client, monkeypatch):
    from ytdl_app import download_service as ds
    FakeYDL.behaviour = ["slow"]
    jid = post(client, "/api/downloads", {"url": f"https://youtu.be/{VID}", "mode": "video", "quality": "720"}).get_json()["id"]
    assert client.get(f"/api/downloads/{jid}/file").status_code == 409
    client.post(f"/api/downloads/{jid}/cancel", json={})


def test_host_header_guard_blocks_dns_rebinding(client):
    assert client.get("/", headers={"Host": "evil.example.com"}).status_code == 403
    assert client.get("/", headers={"Host": "localhost:8765"}).status_code == 200


def test_cross_origin_post_blocked(client):
    r = client.post("/api/video", json={"url": "x"}, headers={"Origin": "https://evil.com"})
    assert r.status_code == 403


def test_oversized_body_rejected(client):
    assert client.post("/api/video", json={"url": "x" * 20000}).status_code == 413


def test_heartbeat_registers_client(client):
    assert client.post("/api/heartbeat", data='{"client":"abcdef123"}', content_type="text/plain").status_code == 204
    assert "abcdef123" in client.monitor._clients
    client.post("/api/heartbeat", json={"client": "../../bad"})
    assert "../../bad" not in client.monitor._clients
