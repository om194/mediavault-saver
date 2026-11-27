"""Builds the quality choices from the formats a video really has, and turns a choice into a yt-dlp format string."""
from __future__ import annotations

from dataclasses import dataclass

from .errors import format_unavailable

MODES = ("av", "video", "audio")         # video+audio, video only, audio only
CODECS = ("auto", "h264", "hevc")        # container/codec choice (kept from the original app)
AUDIO_FORMATS = ("mp3", "m4a")


@dataclass(frozen=True)
class Choice:
    id: str                 # e.g. "720" or "a128"
    label: str              # e.g. "720p" / "720p60" / "128 kbps"
    height: int | None = None
    fps: int | None = None
    abr: int | None = None
    est_bytes: int | None = None


def _size(f: dict) -> int | None:
    v = f.get("filesize") or f.get("filesize_approx")
    return int(v) if isinstance(v, (int, float)) and v > 0 else None


def _has_video(f: dict) -> bool:
    return bool(f.get("vcodec")) and f.get("vcodec") != "none" and bool(f.get("height"))


def _has_audio(f: dict) -> bool:
    return bool(f.get("acodec")) and f.get("acodec") != "none"


def _sum(*vals: int | None) -> int | None:
    return None if any(v is None for v in vals) else sum(vals)  # type: ignore[arg-type]


def video_choices(formats: list[dict]) -> list[Choice]:
    """One entry per real resolution (+fps when >30), highest first, with best size estimate."""
    best: dict[tuple[int, int], dict] = {}
    for f in formats:
        if not _has_video(f) or f.get("format_note") == "storyboard":
            continue
        fps = int(f.get("fps") or 30)
        key = (int(f["height"]), 60 if fps > 30 else 30)
        cur = best.get(key)
        if cur is None or (f.get("tbr") or 0) > (cur.get("tbr") or 0):
            best[key] = f
    out = []
    for (h, fps), f in sorted(best.items(), reverse=True):
        out.append(Choice(id=f"{h}" if fps == 30 else f"{h}p{fps}", label=f"{h}p" + ("60" if fps == 60 else ""),
                          height=h, fps=fps, est_bytes=_size(f)))
    return out


def audio_choices(formats: list[dict]) -> list[Choice]:
    """Distinct audio bitrates that exist for the video (rounded to nearest 8 kbps), best first."""
    best: dict[int, dict] = {}
    for f in formats:
        if _has_audio(f) and not _has_video(f) and f.get("abr"):
            bucket = round(float(f["abr"]) / 8) * 8
            if bucket not in best or (f.get("abr") or 0) > (best[bucket].get("abr") or 0):
                best[bucket] = f
    return [Choice(id=f"a{b}", label=f"{b} kbps", abr=b, est_bytes=_size(f)) for b, f in sorted(best.items(), reverse=True)]


def best_audio_size(formats: list[dict]) -> int | None:
    sizes = [(f.get("abr") or 0, _size(f)) for f in formats if _has_audio(f) and not _has_video(f)]
    sizes = [s for s in sizes if s[1]]
    return max(sizes)[1] if sizes else None


def build_options(formats: list[dict]) -> dict:
    """JSON-ready description of what can be downloaded. Empty lists mean 'not offered'."""
    vids = video_choices(formats)
    auds = audio_choices(formats)
    has_sep_audio = bool(auds)
    a_size = best_audio_size(formats)
    av = [{"id": c.id, "label": c.label, "est_bytes": _sum(c.est_bytes, a_size) if has_sep_audio else c.est_bytes}
          for c in vids]
    # progressive (already combined) streams still count as video+audio if no separate audio exists
    if not has_sep_audio:
        av = [{"id": c.id, "label": c.label, "est_bytes": c.est_bytes}
              for c in video_choices([f for f in formats if _has_audio(f)])]
    return {
        "av": av,
        "video": [{"id": c.id, "label": c.label, "est_bytes": c.est_bytes} for c in vids],
        "audio": [{"id": c.id, "label": c.label, "est_bytes": c.est_bytes} for c in auds],
    }


def option_exists(options: dict, mode: str, quality: str) -> bool:
    return any(o["id"] == quality for o in options.get(mode, []))


def _parse_quality(quality: str) -> tuple[int, int]:
    """'720' -> (720, 30); '1080p60' -> (1080, 60)."""
    if "p" in quality:
        h, fps = quality.split("p")
        return int(h), int(fps)
    return int(quality), 30


def _video_filter(quality: str) -> str:
    h, fps = _parse_quality(quality)
    return f"[height={h}]" + ("[fps>30]" if fps > 30 else "[fps<=30]")


def build_format_string(mode: str, quality: str, codec: str = "auto") -> str:
    """Translate a UI choice into a yt-dlp format selector. Raises AppError on bad input."""
    if mode not in MODES or codec not in CODECS:
        raise format_unavailable()
    if mode == "audio":
        if not quality.startswith("a") or not quality[1:].isdigit():
            raise format_unavailable()
        abr = int(quality[1:])
        return f"ba[abr>={abr - 4}][abr<={abr + 4}]/ba/b"
    try:
        flt = _video_filter(quality)
    except (ValueError, IndexError):
        raise format_unavailable() from None
    if mode == "video":
        if codec == "h264":
            return f"bv{flt}[vcodec^=avc1]/bv{flt}"
        return f"bv{flt}"
    # video + audio
    if codec == "h264":
        return f"bv*{flt}[vcodec^=avc1]+ba[acodec^=mp4a]/bv*{flt}[vcodec^=avc1]+ba/bv*{flt}+ba/b{flt}"
    return f"bv*{flt}+ba/b{flt}"
