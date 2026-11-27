import pytest
from ytdl_app import format_selector as fs
from ytdl_app.errors import AppError

FORMATS = [
    {"vcodec": "avc1", "acodec": "none", "height": 360, "fps": 30, "tbr": 400, "filesize": 10_000_000},
    {"vcodec": "avc1", "acodec": "none", "height": 720, "fps": 30, "tbr": 1200, "filesize": 40_000_000},
    {"vcodec": "vp9", "acodec": "none", "height": 720, "fps": 30, "tbr": 900, "filesize": 30_000_000},
    {"vcodec": "vp9", "acodec": "none", "height": 1080, "fps": 60, "tbr": 3000, "filesize": 100_000_000},
    {"vcodec": "none", "acodec": "opus", "abr": 130.2, "filesize": 4_000_000},
    {"vcodec": "none", "acodec": "mp4a", "abr": 48, "filesize": 1_000_000},
    {"vcodec": "none", "acodec": "none", "height": 90, "format_note": "storyboard"},
]


def test_only_real_resolutions_are_offered():
    o = fs.build_options(FORMATS)
    assert [x["label"] for x in o["video"]] == ["1080p60", "720p", "360p"]
    assert "144p" not in [x["label"] for x in o["av"]]


def test_best_bitrate_variant_is_used_for_size_estimate():
    o = fs.build_options(FORMATS)
    assert next(x for x in o["video"] if x["id"] == "720")["est_bytes"] == 40_000_000
    assert next(x for x in o["av"] if x["id"] == "720")["est_bytes"] == 44_000_000  # video + best audio


def test_audio_choices_list_real_bitrates():
    assert [x["label"] for x in fs.build_options(FORMATS)["audio"]] == ["128 kbps", "48 kbps"]


def test_no_audio_streams_means_no_audio_mode():
    o = fs.build_options([FORMATS[0]])
    assert o["audio"] == [] and o["video"]


def test_progressive_only_video_counts_as_av():
    prog = [{"vcodec": "avc1", "acodec": "mp4a", "height": 360, "fps": 30, "filesize": 5}]
    o = fs.build_options(prog)
    assert [x["id"] for x in o["av"]] == ["360"]


def test_missing_size_is_none_not_a_crash():
    o = fs.build_options([{"vcodec": "avc1", "acodec": "none", "height": 480}, {"vcodec": "none", "acodec": "opus", "abr": 64}])
    assert o["av"][0]["est_bytes"] is None


def test_option_exists():
    o = fs.build_options(FORMATS)
    assert fs.option_exists(o, "av", "720") and not fs.option_exists(o, "av", "144")


@pytest.mark.parametrize("mode,q,codec,expect", [
    ("av", "720", "auto", "bv*[height=720][fps<=30]+ba/b[height=720][fps<=30]"),
    ("video", "1080p60", "auto", "bv[height=1080][fps>30]"),
    ("audio", "a128", "auto", "ba[abr>=124][abr<=132]/ba/b"),
])
def test_format_strings(mode, q, codec, expect):
    assert fs.build_format_string(mode, q, codec) == expect


def test_h264_prefers_native_avc():
    assert "vcodec^=avc1" in fs.build_format_string("av", "720", "h264")


@pytest.mark.parametrize("mode,q,codec", [("bogus", "720", "auto"), ("av", "abc", "auto"), ("av", "720", "xvid"),
                                           ("audio", "720", "auto"), ("av", "720; rm -rf /", "auto"), ("av", "", "auto")])
def test_bad_inputs_raise(mode, q, codec):
    with pytest.raises(AppError) as e:
        fs.build_format_string(mode, q, codec)
    assert e.value.code == "format_unavailable"
