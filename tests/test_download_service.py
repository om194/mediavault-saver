"""Download manager tests with a fake yt-dlp (no network needed)."""
import threading, time
import pytest
from yt_dlp.utils import DownloadCancelled
from ytdl_app import download_service as ds
from ytdl_app.config import Config
from ytdl_app.errors import AppError
from ytdl_app.temp_storage import TempStorage

INFO = {"title": "My: Video/Title?", "duration": 10, "formats": [
    {"vcodec": "avc1", "acodec": "none", "height": 720, "fps": 30, "filesize": 1000},
    {"vcodec": "none", "acodec": "mp4a", "abr": 128, "filesize": 200}]}
URL = "https://www.youtube.com/watch?v=dQw4w9WgXcQ"


class FakeYDL:
    behaviour = ["ok"]          # one entry per call: ok | 403 | slow | boom
    calls = 0

    def __init__(self, opts): self.opts = opts
    def __enter__(self): return self
    def __exit__(self, *a): return False

    def process_ie_result(self, info, download=True):
        step = FakeYDL.behaviour[min(FakeYDL.calls, len(FakeYDL.behaviour) - 1)]
        FakeYDL.calls += 1
        out = self.opts["outtmpl"].replace("%(ext)s", "mp4")
        hook = self.opts["progress_hooks"][0]
        if step == "403":
            open(out + ".part", "wb").write(b"partial")
            raise Exception("unable to download video data: HTTP Error 403: Forbidden")
        if step == "boom":
            raise Exception("ffmpeg exited with code 1")
        if step == "slow":
            for i in range(200):
                hook({"status": "downloading", "filename": out, "downloaded_bytes": i, "total_bytes": 200, "speed": 10})
                time.sleep(0.01)
        hook({"status": "downloading", "filename": out, "downloaded_bytes": 500, "total_bytes": 1000, "speed": 100})
        open(out, "wb").write(b"x" * 1000)
        hook({"status": "finished", "filename": out, "downloaded_bytes": 1000, "total_bytes": 1000})
        return info


@pytest.fixture
def mgr(tmp_path, monkeypatch):
    FakeYDL.calls = 0; FakeYDL.behaviour = ["ok"]
    monkeypatch.setattr(ds, "YoutubeDL", FakeYDL)
    monkeypatch.setattr(ds, "fetch_raw_info", lambda url: dict(INFO))
    monkeypatch.setattr(ds.time, "sleep", lambda s: None) if False else None
    monkeypatch.setattr(ds.tools, "get_ffmpeg_exe", lambda *a: "/usr/bin/ffmpeg")
    cfg = Config(temp_root=tmp_path / "t", max_retries=3, log_dir=tmp_path / "logs")
    m = ds.DownloadManager(cfg, TempStorage(cfg.temp_root))
    yield m
    m.shutdown()


def wait(job, timeout=15):
    end = time.time() + timeout
    while job.status not in ds.FINAL and time.time() < end:
        time.sleep(0.05)
    return job


def test_successful_download(mgr):
    job = wait(mgr.start(URL, "video", "720", "auto", "mp3"))
    assert job.status == "completed" and job.file.is_file() and job.file_size == 1000
    assert job.file_name == "My Video Title.mp4"     # sanitised, never contains path characters
    assert "dir" not in job.public() and "file" not in job.public()


def test_unknown_quality_is_rejected_after_refresh(mgr):
    job = wait(mgr.start(URL, "video", "144", "auto", "mp3"))
    assert job.status == "failed" and job.error_code == "format_unavailable"


def test_403_triggers_refresh_and_retry_then_succeeds(mgr, monkeypatch):
    monkeypatch.setattr(ds, "_sleep", lambda s: None)
    FakeYDL.behaviour = ["403", "403", "ok"]
    refreshed = []
    monkeypatch.setattr(ds, "fetch_raw_info", lambda url: refreshed.append(1) or dict(INFO))
    job = wait(mgr.start(URL, "video", "720", "auto", "mp3"))
    assert job.status == "completed" and job.attempt == 3 and len(refreshed) == 3
    assert not list(job.dir.glob("*.part"))          # partial files wiped between attempts


def test_retries_are_limited_and_cleaned_up(mgr, monkeypatch):
    monkeypatch.setattr(ds, "_sleep", lambda s: None)
    FakeYDL.behaviour = ["403"]
    job = wait(mgr.start(URL, "video", "720", "auto", "mp3"))
    assert job.status == "failed" and FakeYDL.calls == 3 and job.error_code == "expired"
    assert job.dir is None and not any(mgr.storage.root.iterdir())


def test_non_retryable_error_fails_immediately(mgr):
    FakeYDL.behaviour = ["boom"]
    job = wait(mgr.start(URL, "video", "720", "auto", "mp3"))
    assert job.status == "failed" and FakeYDL.calls == 1 and job.error_code == "ffmpeg"
    assert "Traceback" not in job.message


def test_cancel_stops_and_cleans(mgr, monkeypatch):
    FakeYDL.behaviour = ["slow"]
    job = mgr.start(URL, "video", "720", "auto", "mp3")
    while job.status != "downloading":
        time.sleep(0.01)
    assert mgr.cancel(job.id)
    wait(job)
    assert job.status == "cancelled" and not any(mgr.storage.root.iterdir())


def test_release_deletes_files(mgr):
    job = wait(mgr.start(URL, "video", "720", "auto", "mp3")); d = job.dir
    mgr.release(job.id)
    assert not d.exists() and mgr.get(job.id) is None


def test_bad_inputs_rejected_before_any_work(mgr):
    for args in [("https://evil.com/x", "av", "720", "auto", "mp3"), (URL, "av", "720", "bad", "mp3"),
                 (URL, "av", "720", "auto", "exe"), (URL, "zzz", "720", "auto", "mp3")]:
        with pytest.raises(AppError):
            mgr.start(*args)
    assert not mgr.jobs


def test_progress_aggregates_two_streams(mgr):
    job = mgr.start(URL, "video", "720", "auto", "mp3"); wait(job)
    assert job.percent == 100.0
