import pytest
from ytdl_app.errors import AppError
from ytdl_app.validation import extract_video_id, normalize_url, sanitize_filename, safe_thumbnail

VID = "dQw4w9WgXcQ"


@pytest.mark.parametrize("url", [
    f"https://www.youtube.com/watch?v={VID}", f"https://youtube.com/watch?v={VID}&t=30s&list=PL1",
    f"http://m.youtube.com/watch?v={VID}", f"https://youtu.be/{VID}", f"https://youtu.be/{VID}?si=abc",
    f"https://www.youtube.com/shorts/{VID}", f"https://www.youtube.com/embed/{VID}", f"youtube.com/watch?v={VID}",
    f"  https://www.youtube.com/watch?v={VID}  ",
])
def test_valid_urls_normalise_to_canonical(url):
    assert normalize_url(url) == f"https://www.youtube.com/watch?v={VID}"


@pytest.mark.parametrize("url", [
    "", "   ", "not a url", "https://example.com/watch?v=" + VID, f"https://youtube.com.evil.com/watch?v={VID}",
    f"https://evil.com/?u=https://youtube.com/watch?v={VID}", "file:///etc/passwd", "javascript:alert(1)",
    f"ftp://youtube.com/watch?v={VID}", "https://www.youtube.com/watch?v=short", "https://www.youtube.com/watch",
    f"https://user:pw@youtube.com/watch?v={VID}", f"https://youtube.com:8080/watch?v={VID}",
    f"https://www.youtube.com/watch?v={VID};rm -rf /", f"https://youtu.be/{VID}\nhttps://evil.com",
    "https://www.youtube.com/playlist?list=PL123", "https://www.youtube.com/@channel", "x" * 400, None, 123,
])
def test_invalid_urls_are_rejected(url):
    with pytest.raises(AppError) as e:
        extract_video_id(url)
    assert e.value.code == "invalid_url"


@pytest.mark.parametrize("raw,expected", [
    ("../../etc/passwd", "etc passwd"), ("a/b\\c", "a b c"), ('what?*:"<>|', "what"), ("CON", "video"),
    ("nul.txt", "video"), ("  .hidden. ", "hidden"), ("", "video"), (None, "video"), ("-rf --flag", "rf --flag"),
    ("tab\tnew\nline", "tab new line"), ("日本語のタイトル", "日本語のタイトル"),
])
def test_sanitize_filename(raw, expected):
    assert sanitize_filename(raw) == expected


def test_sanitize_filename_length_limit_is_in_bytes():
    out = sanitize_filename("あ" * 200)
    assert len(out.encode()) <= 150 and out


def test_thumbnail_allowlist():
    assert safe_thumbnail("https://i.ytimg.com/vi/x/hq.jpg")
    assert safe_thumbnail("http://i.ytimg.com/vi/x/hq.jpg") is None
    assert safe_thumbnail("https://evil.com/x.jpg") is None
    assert safe_thumbnail(None) is None
