(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const MODE_LABELS = { av: "Video + Audio", video: "Video only", audio: "Audio only" };
  const POLL_MS = 500;
  const state = { url: "", video: null, options: null, mode: "av", quality: null, job: null, poll: null, busy: false };

  /* ---------- helpers ---------- */
  const bytes = (n) => {
    if (n == null) return "–";
    const u = ["B", "KB", "MB", "GB"]; let i = 0;
    while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
    return `${n >= 100 || i === 0 ? n.toFixed(0) : n.toFixed(1)} ${u[i]}`;
  };
  const clock = (s) => {
    if (s == null || !isFinite(s)) return "–";
    s = Math.max(0, Math.round(s));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60, p = (x) => String(x).padStart(2, "0");
    return h ? `${h}:${p(m)}:${p(sec)}` : `${p(m)}:${p(sec)}`;
  };
  const num = (n) => (n == null ? "Not available" : n.toLocaleString());
  const toast = (msg, kind = "") => {
    const t = document.createElement("div");
    t.className = `toast ${kind}`; t.textContent = msg; $("toasts").appendChild(t);
    setTimeout(() => t.remove(), kind === "error" ? 8000 : 4000);
  };
  async function api(path, opts = {}) {
    let res;
    try {
      res = await fetch(path, { ...opts, headers: { "Content-Type": "application/json" },
        body: opts.body ? JSON.stringify(opts.body) : undefined });
    } catch { throw new Error("Can't reach the app. Is it still running?"); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error?.message || "Something went wrong.");
    return data;
  }
  const setStep = (name) => {
    const order = ["paste", "fetch", "choose", "download"], idx = order.indexOf(name);
    document.querySelectorAll("#steps li").forEach((li) => {
      const i = order.indexOf(li.dataset.step);
      li.className = i < idx ? "done" : i === idx ? "on" : "";
    });
  };

  /* ---------- theme ---------- */
  const savedTheme = localStorage.getItem("ytdl-theme");
  document.documentElement.dataset.theme = savedTheme || (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
  $("themeBtn").onclick = () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next; localStorage.setItem("ytdl-theme", next);
  };

  /* ---------- heartbeat (lets the desktop app notice a closed tab) ---------- */
  const cid = (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now()).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40);
  const beat = () => fetch("/api/heartbeat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ client: cid }), keepalive: true }).catch(() => {});
  beat(); setInterval(beat, 2000);
  addEventListener("pagehide", () => navigator.sendBeacon("/api/closing", new Blob([JSON.stringify({ client: cid })], { type: "application/json" })));

  /* ---------- system status ---------- */
  api("/api/status").then((s) => {
    const probs = [];
    if (!s.tools.ffmpeg) probs.push("FFmpeg wasn't found, so merging video with audio and audio extraction won't work.");
    if (!s.tools.js_runtime) probs.push("No JavaScript runtime (Node.js 22+ or Deno) was found. YouTube downloads may fail with HTTP 403.");
    if (probs.length) { $("sysWarn").hidden = false; $("sysWarn").textContent = probs.join(" "); }
  }).catch(() => {});

  /* ---------- URL input: paste + drag & drop ---------- */
  $("pasteBtn").onclick = async () => {
    try { $("urlInput").value = (await navigator.clipboard.readText()).trim(); $("urlInput").focus(); }
    catch { toast("Your browser blocked clipboard access. Press Ctrl+V in the box instead."); }
  };
  const zone = $("dropZone");
  ["dragenter", "dragover"].forEach((e) => zone.addEventListener(e, (ev) => { ev.preventDefault(); zone.classList.add("drag"); }));
  ["dragleave", "drop"].forEach((e) => zone.addEventListener(e, (ev) => { ev.preventDefault(); zone.classList.remove("drag"); }));
  zone.addEventListener("drop", (ev) => {
    const t = (ev.dataTransfer.getData("text/uri-list") || ev.dataTransfer.getData("text/plain") || "").split("\n")[0].trim();
    if (t) { $("urlInput").value = t; $("fetchForm").requestSubmit(); }
  });

  /* ---------- fetch video ---------- */
  $("fetchForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (state.busy) return;
    const url = $("urlInput").value.trim();
    if (!url) { toast("Paste a YouTube link first.", "error"); return; }
    stopPolling(); resetBelow(); state.busy = true;
    $("fetchBtn").disabled = true; $("fetchBtn").textContent = "Fetching…"; setStep("fetch");
    try {
      const data = await api("/api/video", { method: "POST", body: { url } });
      state.url = url; state.video = data.video; state.options = data.options;
      renderPreview(data.video); renderOptions(); setStep("choose");
    } catch (err) { toast(err.message, "error"); setStep("paste"); }
    finally { state.busy = false; $("fetchBtn").disabled = false; $("fetchBtn").textContent = "Fetch video"; }
  });
  function resetBelow() { ["preview", "options", "progress"].forEach((id) => ($(id).hidden = true)); }

  function renderPreview(v) {
    $("thumb").src = v.thumbnail || ""; $("thumb").style.visibility = v.thumbnail ? "visible" : "hidden";
    $("durBadge").textContent = v.duration != null ? clock(v.duration) : ""; $("durBadge").hidden = v.duration == null;
    $("vTitle").textContent = v.title; $("vChannel").textContent = v.uploader || "Channel not available";
    $("vViews").textContent = num(v.views); $("vLikes").textContent = num(v.likes); $("vDate").textContent = v.upload_date || "Not available";
    $("vDesc").textContent = v.description || ""; $("vDesc").hidden = !v.description;
    $("preview").hidden = false;
  }

  /* ---------- options: mode + quality built only from real formats ---------- */
  function renderOptions() {
    const modes = Object.keys(MODE_LABELS);
    const seg = $("modeSeg"); seg.replaceChildren();
    const firstAvailable = modes.find((m) => state.options[m].length);
    if (!state.options[state.mode]?.length) state.mode = firstAvailable;
    modes.forEach((m) => {
      const b = document.createElement("button");
      b.type = "button"; b.setAttribute("role", "radio"); b.textContent = MODE_LABELS[m];
      b.disabled = !state.options[m].length; b.setAttribute("aria-checked", m === state.mode);
      b.onclick = () => { state.mode = m; state.quality = null; renderOptions(); };
      seg.appendChild(b);
    });
    const list = state.options[state.mode];
    if (!list.find((o) => o.id === state.quality)) state.quality = list[0]?.id || null;
    const chips = $("qualChips"); chips.replaceChildren();
    list.forEach((o) => {
      const c = document.createElement("button");
      c.type = "button"; c.className = "chip"; c.setAttribute("role", "radio"); c.setAttribute("aria-checked", o.id === state.quality);
      c.textContent = o.label;
      if (o.est_bytes) { const s = document.createElement("small"); s.textContent = `~${bytes(o.est_bytes)}`; c.appendChild(s); }
      c.onclick = () => { state.quality = o.id; renderOptions(); };
      chips.appendChild(c);
    });
    $("codecWrap").hidden = state.mode === "audio"; $("audioFmtWrap").hidden = state.mode !== "audio";
    const sel = list.find((o) => o.id === state.quality);
    $("estimate").textContent = sel?.est_bytes ? `Estimated size: ~${bytes(sel.est_bytes)}` : "Estimated size not available";
    $("options").hidden = false;
  }

  /* ---------- start / poll / cancel ---------- */
  $("downloadBtn").onclick = async () => {
    if (state.busy || !state.quality) return;
    state.busy = true; $("downloadBtn").disabled = true;
    try {
      const { id } = await api("/api/downloads", { method: "POST", body: {
        url: state.url, mode: state.mode, quality: state.quality,
        codec: state.mode === "audio" ? "auto" : $("codecSel").value, audio_format: $("audioFmtSel").value } });
      state.job = id; showProgress(); setStep("download"); poll();
    } catch (err) { toast(err.message, "error"); $("downloadBtn").disabled = false; }
    finally { state.busy = false; }
  };
  function showProgress() {
    $("progress").hidden = false; $("progress").dataset.state = "active";
    $("cancelBtn").hidden = false; $("cancelBtn").disabled = false; $("saveBtn").hidden = true; $("againBtn").hidden = true;
    $("pNote").textContent = ""; render({ status: "preparing", message: "Preparing…", percent: 0 });
    $("progress").scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
  function stopPolling() { clearTimeout(state.poll); state.poll = null; }
  async function poll() {
    if (!state.job) return;
    try {
      const j = await api(`/api/downloads/${state.job}`);
      render(j);
      if (["completed", "failed", "cancelled"].includes(j.status)) return finish(j);
    } catch (err) { toast(err.message, "error"); return finish({ status: "failed", message: err.message }); }
    state.poll = setTimeout(poll, POLL_MS);
  }
  $("cancelBtn").onclick = async () => {
    $("cancelBtn").disabled = true;
    try { await api(`/api/downloads/${state.job}/cancel`, { method: "POST", body: {} }); } catch (e) { toast(e.message, "error"); }
  };

  function render(j) {
    const indeterminate = ["preparing", "fetching_stream", "merging", "processing", "retrying"].includes(j.status) || (j.status === "converting" && !j.percent);
    $("bar").classList.toggle("indeterminate", indeterminate);
    const pct = Math.round(j.percent || 0);
    $("barFill").style.width = `${pct}%`; $("bar").setAttribute("aria-valuenow", pct);
    $("pStatus").textContent = j.message || j.status;
    $("pPercent").textContent = indeterminate ? "" : `${pct}%`;
    $("pSpeed").textContent = j.speed ? `${bytes(j.speed)}/s` : "–";
    $("pBytes").textContent = j.total ? `${bytes(j.downloaded)} / ${bytes(j.total)}` : bytes(j.downloaded || null);
    $("pEta").textContent = clock(j.eta);
    if (j.attempt > 1) $("pNote").textContent = `Attempt ${j.attempt}`;
  }
  function finish(j) {
    stopPolling(); $("progress").dataset.state = j.status; $("bar").classList.remove("indeterminate");
    $("cancelBtn").hidden = true; $("againBtn").hidden = false; $("downloadBtn").disabled = false;
    if (j.status === "completed") {
      $("barFill").style.width = "100%"; $("pPercent").textContent = "100%";
      $("pStatus").textContent = "Ready to save"; $("pNote").textContent = `${j.file_name} · ${bytes(j.file_size)}`;
      const a = $("saveBtn"); a.hidden = false; a.href = `/api/downloads/${state.job}/file`; a.setAttribute("download", j.file_name || "");
      a.onclick = () => { setTimeout(() => { $("pStatus").textContent = "Saved. Choose another quality or download another video."; a.hidden = true; }, 600); };
      toast("Download complete. Click Save file.", "ok");
    } else {
      $("pPercent").textContent = ""; $("pSpeed").textContent = $("pEta").textContent = "–";
      if (j.status === "failed") toast(j.message, "error");
    }
    addHistory(j);
  }
  $("againBtn").onclick = () => { $("progress").hidden = true; state.job = null; setStep("choose"); $("urlInput").focus(); window.scrollTo({ top: 0, behavior: "smooth" }); };

  /* ---------- history (browser-only; titles + thumbnails, never URLs) ---------- */
  const HKEY = "ytdl-history-v1", HMAX = 50;
  const loadHistory = () => { try { return JSON.parse(localStorage.getItem(HKEY)) || []; } catch { return []; } };
  function addHistory(j) {
    if (!state.video) return;
    const label = state.options[state.mode].find((o) => o.id === state.quality)?.label || "";
    const fmt = (j.ext || (state.mode === "audio" ? $("audioFmtSel").value : "")).toUpperCase();
    const item = { title: state.video.title, thumb: state.video.thumbnail, quality: state.mode === "audio" ? label : label, format: fmt || MODE_LABELS[state.mode], status: j.status, at: new Date().toISOString() };
    try { localStorage.setItem(HKEY, JSON.stringify([item, ...loadHistory()].slice(0, HMAX))); } catch {}
    renderHistory();
  }
  function renderHistory() {
    const items = loadHistory(), ul = $("historyList"); ul.replaceChildren();
    $("historyEmpty").hidden = items.length > 0; $("clearHistory").hidden = !items.length;
    items.forEach((h) => {
      const li = document.createElement("li"); li.className = "h-item";
      let img; if (h.thumb) { img = document.createElement("img"); img.src = h.thumb; img.alt = ""; img.referrerPolicy = "no-referrer"; } else { img = document.createElement("div"); img.className = "ph"; }
      const box = document.createElement("div");
      const t = document.createElement("div"); t.className = "h-title"; t.textContent = h.title;
      const m = document.createElement("div"); m.className = "h-meta";
      const ok = h.status === "completed", st = document.createElement("span");
      st.className = `h-status ${ok ? "ok" : h.status === "failed" ? "bad" : ""}`;
      st.textContent = ok ? "Completed" : h.status === "failed" ? "Failed" : "Cancelled";
      m.append(`${h.quality} ${h.format} · ${new Date(h.at).toLocaleDateString()} · `, st);
      box.append(t, m); li.append(img, box); ul.appendChild(li);
    });
  }
  $("historyBtn").onclick = () => { const p = $("historyPanel"); p.hidden = !p.hidden; $("historyBtn").setAttribute("aria-expanded", String(!p.hidden)); };
  $("clearHistory").onclick = () => { localStorage.removeItem(HKEY); renderHistory(); toast("History cleared.", "ok"); };
  addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("historyPanel").hidden) $("historyBtn").click(); });
  renderHistory();
})();
