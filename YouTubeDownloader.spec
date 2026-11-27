# PyInstaller build config.  Build with:   pyinstaller YouTubeDownloader.spec --noconfirm
# Before building, put these in ./bin (they are not stored in git because of their size):
#   bin/ffmpeg.exe   (required)      bin/node.exe or bin/deno.exe  (required for YouTube)
import os
import sys

sys.setrecursionlimit(sys.getrecursionlimit() * 5)

from PyInstaller.utils.hooks import collect_all

# ---- collect packages that load files/plugins dynamically ----
datas, binaries, hiddenimports = [], [], []
for pkg in ("yt_dlp", "yt_dlp_ejs", "certifi", "waitress"):
    try:
        d, b, h = collect_all(pkg)
        datas += d; binaries += b; hiddenimports += h
    except Exception:
        pass  # optional package not installed

try:  # pip-provided ffmpeg fallback (used only if ./bin/ffmpeg.exe is absent)
    d, b, h = collect_all("imageio_ffmpeg")
    datas += d; binaries += b; hiddenimports += h
except Exception:
    pass

hiddenimports += ["flask", "waitress", "ytdl_app.server", "ytdl_app.lifecycle", "ytdl_app.download_service"]

# ---- app files ----
datas += [
    ("ytdl_app/static", "ytdl_app/static"),
    ("1.ico", "."),
    ("ico1.png", "."),
]

# ---- bundled helper programs (fail loudly if missing so you never ship a broken exe) ----
missing = []
for name in ("ffmpeg.exe", "node.exe"):
    path = os.path.join("bin", name)
    if os.path.isfile(path):
        datas.append((path, "bin"))
    elif not (name == "node.exe" and os.path.isfile(os.path.join("bin", "deno.exe"))):
        missing.append(name)
if os.path.isfile(os.path.join("bin", "deno.exe")):
    datas.append((os.path.join("bin", "deno.exe"), "bin"))
if missing:
    print("\n*** WARNING: missing in ./bin: " + ", ".join(missing) +
          "\n*** The EXE will rely on the target PC having them. See README > Packaging.\n")

a = Analysis(
    ["launcher.py"],
    pathex=["."],
    binaries=binaries,
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=["streamlit", "tkinter", "pytest"],
    noarchive=False,
)

pyz = PYZ(a.pure, a.zipped_data)

exe = EXE(
    pyz,
    a.scripts,
    a.binaries,
    a.datas,
    [],
    name="YouTubeDownloader",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    console=False,          # no black console window; logs go to %LOCALAPPDATA%\YouTubeDownloader\app.log
    icon="1.ico",
)
