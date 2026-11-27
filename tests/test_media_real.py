"""Runs real FFmpeg on a tiny generated clip. Skipped automatically if FFmpeg is missing."""
import subprocess, threading
import pytest
from ytdl_app import media, tools
from ytdl_app.errors import Cancelled

pytestmark = pytest.mark.skipif(not tools.check_ffmpeg(), reason="ffmpeg not available")


def make_clip(path, vcodec="libvpx-vp9", seconds=2):
    ff = tools.get_ffmpeg_exe()
    subprocess.run([ff, "-y", "-loglevel", "error", "-f", "lavfi", "-i", f"testsrc=size=320x180:rate=15:duration={seconds}",
                    "-f", "lavfi", "-i", f"sine=frequency=440:duration={seconds}", "-c:v", vcodec, "-c:a", "libopus", str(path)], check=True)


def codec_of(path):
    out = subprocess.run([tools.get_ffmpeg_exe(), "-i", str(path)], capture_output=True, text=True).stderr
    return out


@pytest.mark.skipif(not tools.ffmpeg_has_encoder("libx264"), reason="no libx264")
def test_reencode_to_h264_mp4_and_cleans_source(tmp_path):
    src = tmp_path / "media.webm"; make_clip(src)
    progress = []
    out = media.finalize_mp4(src, {"duration": 2, "requested_formats": [{"vcodec": "vp9", "acodec": "opus"}]},
                             True, "h264", progress.append, threading.Event())
    assert out.suffix == ".mp4" and out.exists() and not src.exists()
    assert "h264" in codec_of(out) and "aac" in codec_of(out)
    assert not list(tmp_path.glob("*.converted.mp4"))


@pytest.mark.skipif(not tools.ffmpeg_has_encoder("libx264"), reason="no libx264")
def test_cancel_kills_ffmpeg_and_leaves_no_temp_file(tmp_path):
    src = tmp_path / "media.webm"; make_clip(src, seconds=2)
    ev = threading.Event(); ev.set()
    with pytest.raises(Cancelled):
        media.finalize_mp4(src, {"duration": 2}, True, "h264", lambda f: None, ev)
    assert not list(tmp_path.glob("*.converted.mp4"))
