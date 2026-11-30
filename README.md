# Downvdo and YouTube Downloader

The primary app is Downvdo: a mobile-first Next.js web app backed by the FastAPI service described below.
This repository also contains a separate legacy local Flask app and Windows desktop EXE under `ytdl_app/`.
The two apps have different APIs and are maintained independently.

## Downvdo web app and FastAPI backend

The mobile-first Next.js app is in the project root and the separate FastAPI/yt-dlp service is in `backend/`.
The backend fetches metadata and playlist entries, provides source-based MP4 video, video-only, and MP3 options,
and streams processed files with optional clip trimming. Video-only formats are listed separately and are
available only when provided by the source. It intentionally accepts links only from supported public platforms (YouTube,
Instagram, TikTok, X/Twitter, Facebook, Pinterest); arbitrary direct URLs are rejected so the API is not an
open server-side URL fetcher. Download only media you have the right to save.

The frontend uses Framer Motion for its one-time launch intro, page transitions, and focused interaction
feedback. It honors the device's reduced-motion preference; download progress remains based on received bytes,
with an indeterminate indicator when the server does not provide a known total. Downloaded MP3 files are
cached as blobs in IndexedDB for persistent mini-player playback; older history entries are fetched from
their saved source link on first play when one is available.

Production frontend builds use `NEXT_PUBLIC_API_URL` when set. If it is unset, they use the deployed
`mediavault-api-k5u8.onrender.com` backend; development builds default to `http://127.0.0.1:8000`.
Set `NEXT_PUBLIC_API_URL` in Vercel and rebuild after changing it, since static exports bake the value into
the frontend bundle.

On Windows, install FFmpeg once if it is not already installed:

```powershell
winget install --id Gyan.FFmpeg.Shared -e
```

Then open a new PowerShell from the project root and start the backend. The first lines find the FFmpeg
executable installed by winget and pass its exact path to yt-dlp:

```powershell
$ffmpeg = Get-ChildItem (Join-Path $env:LOCALAPPDATA "Microsoft\WinGet\Packages\Gyan.FFmpeg.Shared*") -Filter ffmpeg.exe -File -Recurse | Select-Object -First 1
if (-not $ffmpeg) { throw "FFmpeg was not found. Install it with winget and reopen PowerShell." }
$env:YTDL_FFMPEG = $ffmpeg.FullName
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --reload --host 0.0.0.0 --port 8000
```

Keep that terminal open. Check `http://127.0.0.1:8000/health`; it should return
`{"status":"ok","ffmpeg":"available"}`. In a second PowerShell from the project root, start the frontend:

```powershell
npm install
$env:NEXT_PUBLIC_API_URL = "http://127.0.0.1:8000"
npm run dev
```

Open `http://localhost:3000`. Type-check with `npm run typecheck`. In Docker, FFmpeg is installed by the
image and does not need a local `YTDL_FFMPEG` setting.

The backend can also run in Docker:

```powershell
docker build -f backend\Dockerfile -t downvdo-api .
docker run --rm -p 8000:8000 downvdo-api
```

The backend image includes FFmpeg, yt-dlp's default extras (including its YouTube EJS components), and the Deno runtime used for YouTube JavaScript challenges. It binds to `0.0.0.0` and uses the hosting provider's `PORT` value, falling back to port 8000 for local Docker runs.

For a shareable Android APK, deploy the backend first so every phone can reach it. This repository includes a
Render Blueprint (`render.yaml`): connect the GitHub repository in Render and create the `mediavault-api`
service. After deployment, verify `https://YOUR-SERVICE.onrender.com/health` reports
`{"status":"ok","ffmpeg":"available"}`. Render's free service may sleep when idle and take a little time to wake.

## Capacitor Android APK

Capacitor is configured in `capacitor.config.ts` with app id `com.mediavault.saver`, app name `Downvdo`,
and `webDir: "out"`. Install Android Studio and the Android SDK first. For an emulator, set the API URL to
`http://10.0.2.2:8000` (the debug manifest permits local HTTP); for a device or production build, use a
reachable HTTPS backend URL. The URL is baked
into the static export at build time.

```powershell
npm install
npm install @capacitor/core @capacitor/android @capacitor/filesystem
npm install --save-dev @capacitor/cli
# Only for a fresh checkout without an android/ folder:
npx cap add android
$env:NEXT_PUBLIC_API_URL = "http://10.0.2.2:8000"
npm run build
npx cap sync android
```

If you prefer an environment file for repeated builds, copy `.env.next.example` to `.env.local` and edit the
URL there. Do not ship an APK built with `localhost` or `10.0.2.2`; use the deployed HTTPS API address.

For a deployed service, replace the API URL before `npm run build`, for example
`$env:NEXT_PUBLIC_API_URL = "https://your-api.example.com"`.

```powershell
# Debug APK
Set-Location android
.\gradlew.bat assembleDebug
# android\app\build\outputs\apk\debug\app-debug.apk

# Release APK (unsigned unless you configure an Android signing key)
.\gradlew.bat assembleRelease
# android\app\build\outputs\apk\release\app-release-unsigned.apk
```

To open the native project in Android Studio, run `npx cap open android` from the project root. Configure a
release signing key in the generated Android Gradle project before distributing a release APK or uploading to
Google Play. Native downloads are written under `Documents/Downvdo`; browser downloads use a streamed
Blob URL.

## Screenshots

Add your own images to a `screenshots/` folder and link them here:

```
![Home](screenshots/home.png)   ![Downloading](screenshots/progress.png)
```

## Legacy Flask app features

- Paste, or drag and drop, a `watch`, `youtu.be` or Shorts link. Links are validated and normalised.
- Video card: thumbnail, title, channel, duration, views, likes, upload date, description preview. Missing fields show "Not available" and never crash the page.
- **Quality choices come from the formats the video really has.** Nothing is hard-coded, and a quality that doesn't exist is never shown.
- Three modes: Video + Audio, Video only, Audio only (MP3 or M4A). Optional MP4 H.264/HEVC conversion (kept from the original app).
- Live progress: percent, speed, downloaded / total, time left, and a status (Preparing, Fetching stream, Downloading, Merging, Converting, Processing, Completed, Failed, Cancelled).
- **Cancel** at any time. Temporary files are removed.
- **Automatic retry** with a fresh stream URL when YouTube answers 403 or the URL expires (max 3 attempts, then a clear message).
- Friendly errors (private, deleted, age-restricted, region-locked, network, timeout, FFmpeg problems…). No stack traces in the UI.
- Download history stored **only in your browser** (title, thumbnail, quality, format, date, status). No URLs. "Clear history" button.
- Dark/light theme, responsive layout, keyboard-accessible.
- Windows EXE that opens your browser and quits shortly after you close the tab. Refreshing the page does not quit it.

## Legacy Flask app architecture

```
Browser (static/index.html, app.css, app.js)
   │  JSON over HTTP, polling every 0.5 s
   ▼
ytdl_app/server.py ............ routes + security headers (thin, no business logic)
   ├─ validation.py ........... URL validation/normalisation, filename sanitising
   ├─ youtube_service.py ...... fetch + parse metadata (yt-dlp)
   ├─ format_selector.py ...... build quality list, turn a choice into a yt-dlp format string
   ├─ download_service.py ..... background jobs, progress, cancel, retry
   ├─ media.py ................ FFmpeg H.264/HEVC conversion (argument lists, no shell)
   ├─ temp_storage.py ......... per-job temp folders + cleanup
   ├─ tools.py ................ finds FFmpeg and a JavaScript runtime
   ├─ lifecycle.py ............ tab-close auto shutdown (EXE only)
   ├─ errors.py ............... raw exception → friendly message
   ├─ config.py / logging_setup.py
launcher.py ................... entry point for the EXE      run.py ........ entry point for normal use
```

### The download flow

1. **Paste URL → Fetch video.** `POST /api/video` validates the URL, rebuilds a clean
   `https://www.youtube.com/watch?v=<id>` (only this string ever reaches yt-dlp), reads the metadata and builds the quality list.
2. **Choose type and quality → Download.** `POST /api/downloads` creates a job and returns its id immediately. The UI never blocks.
3. A worker thread **re-fetches the video info** (this gives fresh signed stream URLs), checks the chosen quality still exists, and downloads into a private temp folder. The browser polls `GET /api/downloads/<id>`.
4. If the download fails with 403/expired/timeout/network errors, the worker wipes partial files, refreshes the info and tries again (up to `YTDL_MAX_RETRIES`, default 3). The UI shows "Refreshing stream and retrying (attempt 2/3)…".
5. Merging/conversion runs through FFmpeg, then the job is **Completed**.
6. **Save file** streams the file to the browser in 1 MB chunks; the temp folder is deleted as soon as the transfer ends.
   Unsaved files are deleted automatically after 30 minutes. **Cancel** stops the job and deletes its folder.

## Local setup (beginner friendly)

You need **Python 3.10+** and (for YouTube downloads to work reliably) **Node.js 22+ or Deno**.

```bash
# 1. get the project and open a terminal in its folder
python -m venv .venv
.venv\Scripts\activate            # Windows      (Mac/Linux: source .venv/bin/activate)
pip install -r requirements.txt

# 2. run
python run.py --open              # opens http://localhost:8765
```

FFmpeg comes from the `imageio-ffmpeg` pip package, so you don't need to install it separately.
To keep yt-dlp current (YouTube changes often): `pip install -U "yt-dlp[default]"`.

## Using the Windows EXE

1. Double-click `YouTubeDownloader.exe`. Wait a few seconds (the first start is slower).
2. Your browser opens the app. Paste a link → **Fetch video** → pick type and quality → **Download** → **Save file**.
3. Close the tab. The app stops itself after about 5 seconds. Refreshing is safe.

Windows SmartScreen may warn about an unsigned app: **More info → Run anyway** if you built it yourself.
Logs are written to `%LOCALAPPDATA%\YouTubeDownloader\app.log` (there is no console window).

## Configuration

Everything is optional and set with environment variables (see `.env.example`):

| Variable | Default | Meaning |
|---|---|---|
| `YTDL_HOST` / `YTDL_PORT` | `127.0.0.1` / `8765` | Where to listen. Keep `127.0.0.1` on your own PC. |
| `YTDL_TEMP_DIR` | system temp / `ytdl-app` | Where job folders are created |
| `YTDL_MAX_RETRIES` | `3` | Total download attempts |
| `YTDL_MAX_CONCURRENT` | `2` | Parallel downloads |
| `YTDL_JOB_TTL` | `1800` | Seconds before an unsaved file is deleted |
| `YTDL_MAX_DURATION` | `0` (no limit) | Reject longer videos (useful when hosting) |
| `YTDL_ALLOWED_HOSTS` | | Extra host names allowed (for hosting), or `*` |
| `YTDL_FFMPEG` | | Full path to a specific ffmpeg |
| `YTDL_LOG_LEVEL` | `INFO` | `DEBUG`, `INFO`, `WARNING`… |
| `YTDL_DEBUG` | `0` | Flask debugger. **Local development only.** Ignored inside the EXE. |

## FFmpeg handling

FFmpeg is needed to merge video with audio, extract MP3/M4A and convert to H.264/HEVC. The app looks in this order:
`YTDL_FFMPEG` → `bin/ffmpeg(.exe)` (bundled) → the `imageio-ffmpeg` package → your system `PATH`.
The EXE bundles `bin/ffmpeg.exe`, so users install nothing. Commands are always run as argument lists, never through a shell.

## Packaging the Windows EXE

1. On Windows: `pip install -r requirements-dev.txt`
2. Put these files in `bin/` (they are too large for git):
   - `ffmpeg.exe` (an "essentials" build from https://www.gyan.dev/ffmpeg/builds/)
   - `node.exe` (Node.js 22+) **or** `deno.exe`
3. Build: `pyinstaller YouTubeDownloader.spec --noconfirm`
4. Your app is `dist/YouTubeDownloader.exe`. Test it on a PC without Python.

## Tests

```bash
pip install -r requirements-dev.txt
python -m pytest -q
```

Covers URL validation/normalisation, metadata parsing, format selection, filename sanitising, error mapping, temp cleanup,
retry/cancel logic (with a fake yt-dlp), the HTTP routes and security guards, tab-close logic, and real FFmpeg conversion.
Manual checklist: normal video, Shorts link, 720p, video-only, audio-only, invalid URL, cancel mid-download, refresh and close the tab (EXE).

## Security notes

- Only YouTube hosts are accepted, and only the 11-character video id is used. A clean URL is rebuilt.
- No shell is ever used. Temp filenames are fixed (`media.<ext>`); the download name is sanitised separately.
- The file endpoint never takes a path from the request. It serves the file recorded for a random 128-bit job id, and only if it is inside the temp root.
- The server only answers requests addressed to `localhost`/`127.0.0.1` (blocks DNS-rebinding) and rejects cross-site POSTs.
- Content-Security-Policy, `nosniff`, no-referrer and frame blocking headers are set. Debug mode is off by default and always off in the EXE.
- Logs contain the video id and status, never full URLs or file paths.

## Deployment notes

The code is split so it can run on a server (`YTDL_HOST=0.0.0.0`, set `YTDL_ALLOWED_HOSTS`, run behind HTTPS, install ffmpeg + Node.js).
Be aware: a public downloader has no user accounts or rate limiting yet, YouTube often blocks datacentre IP addresses, and hosting
such a service may breach YouTube's terms. It is designed first for personal, local use.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Yellow banner about a JavaScript runtime | Install Node.js 22+ or Deno (or put `node.exe` in `bin/`) |
| HTTP 403 / "stream expired" repeatedly | `pip install -U "yt-dlp[default]"`, then retry |
| "FFmpeg wasn't found" | `pip install imageio-ffmpeg`, or put `ffmpeg` in `bin/` |
| Fetch says "Network problem" | Check your internet; YouTube may be rate-limiting, wait and retry |
| Port already in use | Set `YTDL_PORT=9000` (the EXE picks a free port by itself) |
| EXE still running after closing the tab | Wait about 10 seconds, or end it in Task Manager |

## Limitations

- Live streams, premieres and playlists are not supported (single videos only).
- Age-restricted and members-only videos can't be downloaded (no sign-in/cookies support).
- Cancelling during yt-dlp's own merge step takes effect when that step ends (a few seconds); H.264/HEVC conversion is stopped immediately.
- YouTube changes often; keep yt-dlp updated.
- One finished file must be saved from the same page; closing the app deletes unsaved files.

## Legal notice

Download only content you own or have permission to download (your own uploads, Creative Commons, or where the owner allows offline use).
Downloading copyrighted material without permission, or circumventing YouTube's terms of service, may be illegal in your country.
You are responsible for how you use this tool. It is not affiliated with YouTube or Google.

## License

MIT, free to use, modify and distribute.
