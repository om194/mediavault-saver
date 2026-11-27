import pytest
from ytdl_app.errors import AppError, classify_exception
from ytdl_app.youtube_service import parse_metadata


def test_metadata_full():
    m = parse_metadata({"title": "T", "uploader": "U", "duration": 125, "view_count": 1234, "like_count": 56,
                        "upload_date": "20240115", "thumbnail": "https://i.ytimg.com/vi/a/b.jpg",
                        "description": "x" * 500}, "abcdefghijk")
    assert m["title"] == "T" and m["views"] == 1234 and m["upload_date"] == "15 Jan 2024"
    assert m["description"].endswith("…") and len(m["description"]) == 301


def test_metadata_missing_everything_never_crashes():
    m = parse_metadata({}, "abcdefghijk")
    assert m["title"] == "Untitled video" and m["likes"] is None and m["views"] is None
    assert m["upload_date"] is None and m["thumbnail"] is None and m["description"] is None


def test_metadata_bad_types_are_ignored():
    m = parse_metadata({"view_count": "many", "like_count": True, "upload_date": "garbage", "duration": None}, "abcdefghijk")
    assert m["views"] is None and m["likes"] is None and m["upload_date"] is None and m["duration"] is None


@pytest.mark.parametrize("msg,code,retry", [
    ("ERROR: [youtube] x: Private video. Sign in", "private", False),
    ("Video unavailable. This video has been removed by the uploader", "deleted", False),
    ("Sign in to confirm your age", "age_restricted", False),
    ("Video unavailable", "unavailable", False),
    ("unable to download video data: HTTP Error 403: Forbidden", "expired", True),
    ("Requested format is not available", "format_unavailable", False),
    ("The read operation timed out", "timeout", True),
    ("<urlopen error [Errno -2] Name or service not known>", "network", True),
    ("[Errno 13] Permission denied: 'x'", "permission", False),
    ("ffmpeg exited with code 1", "ffmpeg", False),
    ("something weird", "unknown", False),
])
def test_classification(msg, code, retry):
    e = classify_exception(Exception(msg))
    assert (e.code, e.retryable) == (code, retry)
    assert "Traceback" not in e.message and "yt_dlp" not in e.message


def test_ansi_codes_are_stripped_before_matching():
    assert classify_exception(Exception("\x1b[0;31mERROR:\x1b[0m Private video")).code == "private"


def test_app_error_passes_through():
    e = AppError("x", "msg")
    assert classify_exception(e) is e
