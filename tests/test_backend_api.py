from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from fastapi import HTTPException

from backend import main


client = TestClient(main.app)


def test_cors_preflight_allows_web_frontends() -> None:
    response = client.options(
        "/api/fetch",
        headers={
            "Origin": "https://app.example",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "*"


def test_validate_media_url_allows_supported_hosts_and_rejects_arbitrary_urls() -> None:
    assert main.validate_media_url("https://www.youtube.com/watch?v=example") == "https://www.youtube.com/watch?v=example"
    with pytest.raises(HTTPException) as error:
        main.validate_media_url("http://127.0.0.1:8000/admin")
    assert error.value.status_code == 400
    with pytest.raises(HTTPException):
        main.validate_media_url("https://youtube.com.attacker.invalid/watch?v=example")


@pytest.mark.parametrize(
    "url",
    [
        "https://www.youtube.com/watch?v=abcdefghijk",
        "https://youtube.com/watch?v=abcdefghijk",
        "https://youtu.be/abcdefghijk",
        "https://www.youtube.com/shorts/abcdefghijk",
        "https://youtube.com/shorts/abcdefghijk?si=example",
        "https://www.youtube.com/embed/abcdefghijk",
    ],
)
def test_validate_media_url_accepts_common_youtube_urls(url: str) -> None:
    assert main.validate_media_url(url) == url


@pytest.mark.parametrize(
    ("raw", "expected"),
    [("00:45", 45), ("01:02:03", 3723), ("0:00", 0), (None, None)],
)
def test_parse_time(raw: str | None, expected: int | None) -> None:
    assert main.parse_time(raw) == expected


def test_parse_time_rejects_invalid_values() -> None:
    with pytest.raises(HTTPException) as error:
        main.parse_time("99:99")
    assert error.value.status_code == 400


def test_health_reports_configured_ffmpeg(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    ffmpeg_path = tmp_path / "ffmpeg.exe"
    ffmpeg_path.touch()
    monkeypatch.setenv("YTDL_FFMPEG", str(ffmpeg_path))

    assert client.get("/health").json() == {"status": "ok", "ffmpeg": "available"}


def test_fetch_returns_playlist_metadata_and_available_formats(monkeypatch: pytest.MonkeyPatch) -> None:
    entry = {
        "id": "abcdefghijk",
        "webpage_url": "https://www.youtube.com/watch?v=abcdefghijk",
        "extractor_key": "Youtube",
        "title": "Sample video",
        "description": "A sample video description #sample",
        "tags": ["sample", "video"],
        "thumbnail": "https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg",
        "duration": 45,
        "uploader": "Sample creator",
        "formats": [
            {
                "format_id": "137",
                "ext": "mp4",
                "vcodec": "avc1",
                "acodec": "none",
                "height": 1080,
                "filesize": 2_000_000,
            },
            {
                "format_id": "136",
                "ext": "mp4",
                "vcodec": "avc1",
                "acodec": "mp4a.40.2",
                "height": 720,
                "filesize": 1_000_000,
            },
        ],
        "subtitles": {"en": [{"ext": "srt", "url": "https://captions.example/subtitles.srt"}]},
    }
    monkeypatch.setattr(main, "_extract_info", lambda _url: {"title": "Playlist", "entries": [entry]})

    response = client.post("/api/fetch", json={"url": "https://www.youtube.com/playlist?list=sample"})

    assert response.status_code == 200
    result = response.json()
    assert result["is_playlist"] is True
    assert result["items"][0]["title"] == "Sample video"
    assert result["items"][0]["description"] == "A sample video description #sample"
    assert result["items"][0]["tags"] == ["sample", "video"]
    assert result["items"][0]["platform"] == "YouTube"
    assert result["items"][0]["formats"]["video"][0]["format_id"] == "137"
    assert result["items"][0]["formats"]["video_only"][0]["format_id"] == "137"
    assert result["items"][0]["formats"]["audio"][0]["format_id"] == "bestaudio_320"
    assert result["items"][0]["subtitles"][0]["ext"] == "srt"


def test_fetch_rejects_unsupported_host_before_extraction(monkeypatch: pytest.MonkeyPatch) -> None:
    def unexpected_extract(_url: str) -> dict[str, object]:
        raise AssertionError("yt-dlp must not be called for unsupported hosts")

    monkeypatch.setattr(main, "_extract_info", unexpected_extract)
    response = client.post("/api/fetch", json={"url": "http://127.0.0.1/private"})
    assert response.status_code == 400


def test_download_selects_real_format_and_applies_trim_range(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    captured: dict[str, object] = {}
    ffmpeg_path = tmp_path / "ffmpeg.exe"
    ffmpeg_path.touch()
    monkeypatch.setenv("YTDL_FFMPEG", str(ffmpeg_path))

    class FakeYoutubeDL:
        def __init__(self, options: dict[str, object]) -> None:
            captured.update(options)

        def __enter__(self) -> FakeYoutubeDL:
            return self

        def __exit__(self, *_args: object) -> None:
            return None

        def download(self, _urls: list[str]) -> None:
            output_template = str(captured["outtmpl"])
            path = Path(output_template.replace("%(ext)s", "mp4"))
            path.write_bytes(b"trimmed-media")

    monkeypatch.setattr(
        main,
        "_extract_info",
        lambda _url: {
            "title": "Sample clip",
            "duration": 120,
            "formats": [{"format_id": "137", "acodec": "none"}],
        },
    )
    monkeypatch.setattr(main.yt_dlp, "YoutubeDL", FakeYoutubeDL)
    request = main.DownloadRequest(
        url="https://www.youtube.com/watch?v=abcdefghijk",
        format_id="137",
        audio_only=False,
        start_time="00:05",
        end_time="00:20",
    )

    path, title = main._download_to_directory(request, request.url, str(tmp_path))

    assert title == "Sample clip"
    assert path.read_bytes() == b"trimmed-media"
    assert "137+bestaudio[ext=m4a]" in str(captured["format"])
    assert captured["ffmpeg_location"] == str(ffmpeg_path)
    assert captured["merge_output_format"] == "mp4"
    assert callable(captured["download_ranges"])
    assert captured["force_keyframes_at_cuts"] is True


def test_download_video_only_uses_video_stream_without_audio_merge(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    captured: dict[str, object] = {}

    class FakeYoutubeDL:
        def __init__(self, options: dict[str, object]) -> None:
            captured.update(options)

        def __enter__(self) -> FakeYoutubeDL:
            return self

        def __exit__(self, *_args: object) -> None:
            return None

        def download(self, _urls: list[str]) -> None:
            output_template = str(captured["outtmpl"])
            Path(output_template.replace("%(ext)s", "mp4")).write_bytes(b"video-only")

    monkeypatch.setattr(
        main,
        "_extract_info",
        lambda _url: {
            "title": "Sample video",
            "formats": [{"format_id": "137", "ext": "mp4", "vcodec": "avc1", "acodec": "none"}],
        },
    )
    monkeypatch.setattr(main.yt_dlp, "YoutubeDL", FakeYoutubeDL)
    request = main.DownloadRequest(
        url="https://www.youtube.com/watch?v=abcdefghijk",
        format_id="137",
        video_only=True,
    )

    path, _ = main._download_to_directory(request, request.url, str(tmp_path))

    assert path.read_bytes() == b"video-only"
    assert captured["format"] == "137"
    assert "merge_output_format" not in captured


def test_download_rejects_audio_format_for_video_only_request(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    monkeypatch.setattr(
        main,
        "_extract_info",
        lambda _url: {
            "title": "Sample video",
            "formats": [{"format_id": "136", "ext": "mp4", "vcodec": "avc1", "acodec": "mp4a.40.2"}],
        },
    )
    request = main.DownloadRequest(
        url="https://www.youtube.com/watch?v=abcdefghijk",
        format_id="136",
        video_only=True,
    )
    with pytest.raises(HTTPException) as error:
        main._download_to_directory(request, request.url, str(tmp_path))
    assert error.value.status_code == 400


def test_download_streams_file_with_attachment_header(monkeypatch: pytest.MonkeyPatch) -> None:
    def fake_download(_request: main.DownloadRequest, _url: str, output_dir: str) -> tuple[Path, str]:
        path = Path(output_dir) / "media.mp4"
        path.write_bytes(b"test-media")
        return path, "A sample video"

    monkeypatch.setattr(main, "_download_to_directory", fake_download)
    response = client.post(
        "/api/download",
        json={
            "url": "https://www.youtube.com/watch?v=abcdefghijk",
            "format_id": "137",
            "audio_only": False,
        },
    )
    assert response.status_code == 200
    assert response.content == b"test-media"
    assert response.headers["content-disposition"].startswith("attachment;")
    assert "filename*=utf-8''A%20sample%20video.mp4" in response.headers["content-disposition"]


def test_download_returns_json_error_when_metadata_extraction_fails(
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    def fail_extraction(_url: str) -> dict[str, object]:
        raise RuntimeError(
            "extractor failure https://youtube.com/watch?v=abcdefghijk&sig=private "
            "authorization=secret-value\nCookie: session=first-secret; auth=second-secret"
        )

    monkeypatch.setattr(main, "_extract_info", fail_extraction)
    response = client.post(
        "/api/download",
        json={
            "url": "https://www.youtube.com/watch?v=abcdefghijk",
            "format_id": "137",
            "audio_only": False,
        },
    )

    assert response.status_code == 422
    assert response.json() == {
        "detail": "Could not read this media link. It may be private or unavailable."
    }
    assert "exception_type=RuntimeError" in caplog.text
    assert f"yt_dlp_version={main.yt_dlp.version.__version__}" in caplog.text
    assert "hostname=www.youtube.com" in caplog.text
    assert "extractor failure" in caplog.text
    assert "secret-value" not in caplog.text
    assert "first-secret" not in caplog.text
    assert "second-secret" not in caplog.text
    assert "abcdefghijk" not in caplog.text


def test_fetch_logs_extraction_exception_without_url_secrets(monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture) -> None:
    def fail_extraction(_url: str) -> dict[str, object]:
        raise RuntimeError("ERROR: private https://youtube.com/watch?v=abcdefghijk&sig=private")

    monkeypatch.setattr(main, "_extract_info", fail_extraction)
    response = client.post(
        "/api/fetch",
        json={"url": "https://youtube.com/watch?v=abcdefghijk&token=private"},
    )

    assert response.status_code == 422
    assert "exception_type=RuntimeError" in caplog.text
    assert "hostname=youtube.com" in caplog.text
    assert "ERROR: private" in caplog.text
    assert "abcdefghijk" not in caplog.text
    assert "private" in caplog.text
    assert "token=" not in caplog.text


@pytest.mark.parametrize(
    ("path", "payload"),
    [
        ("/api/fetch", {"url": "https://youtube.com/shorts/abcdefghijk"}),
        (
            "/api/download",
            {
                "url": "https://youtube.com/shorts/abcdefghijk",
                "format_id": "137",
                "audio_only": False,
            },
        ),
    ],
)
def test_youtube_bot_challenge_returns_controlled_forbidden_response(
    monkeypatch: pytest.MonkeyPatch,
    path: str,
    payload: dict[str, object],
) -> None:
    def fail_with_bot_challenge(_url: str) -> dict[str, object]:
        raise main.yt_dlp.utils.DownloadError(
            "[youtube] abcdefghijk: Sign in to confirm you're not a bot."
        )

    monkeypatch.setattr(main, "_extract_info", fail_with_bot_challenge)

    response = client.post(path, json=payload)

    assert response.status_code == 403
    assert response.json() == {
        "detail": "YouTube requires additional verification for this request. Try again later."
    }
