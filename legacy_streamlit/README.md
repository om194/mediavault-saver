# Legacy Streamlit version (kept for reference)

These are the original files from before the upgrade: `app.py`, `downloader.py`, `utils.py`,
`heartbeat.py` and the old README (`README.old.md`). Nothing here is used by the new app.

To run the old version anyway:

    pip install streamlit "yt-dlp[default]" requests pillow
    cd legacy_streamlit && streamlit run app.py   # copy ../ico1.png, ../ico1.ico and ../bin next to it first

The new app (`python run.py` in the project root) replaces it. Its logic was ported, not discarded:
FFmpeg/JS-runtime detection, the H.264/HEVC conversion step, the 403 retry idea and the
tab-close heartbeat all live on in `ytdl_app/`.
