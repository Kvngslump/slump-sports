/* Phone host for the Rewind helper (Chalkboard Rewind, points only). Ranking math stays in RewindCore
   (js/desktop/rewind-core.js, unchanged). This file draws a 1-tap phone form, live rankings, and optional
   screenshot auto-fill. Game logs load from data/desktop/rewind.json.gz on the private data branch. */
"use strict";
(function () {
  const PATH = "data/desktop/rewind.json.gz";
  const URL_ = `https://api.github.com/repos/${Feed.REPO}/contents/${PATH}?ref=${Feed.FEED_REF}`;
  const DB = "slump-rewind", STORE = "file", MAX_AGE_MS = 7 * 24 * 3600 * 1000, KEY = "slump.rewind";
  const P = () => window.RewindPhone;
  const open = () => new Promise((res, rej) => { const q = indexedDB.open(DB, 1); q.onupgradeneeded = () => q.result.createObjectStore(STORE); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
  async function readCache() {
    try { const db = await open(); const r = await new Promise((res, rej) => { const q = db.transaction(STORE).objectStore(STORE).get("current"); q.onsuccess = () => res(q.result || null); q.onerror = () => rej(q.error); }); db.close(); return r; } catch { return null; }
  }
  async function writeCache(rec) {
    try { const db = await open(); await new Promise((res, rej) => { const tx = db.transaction(STORE, "readwrite"); tx.objectStore(STORE).put(rec, "current"); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); db.close(); } catch { /* optional */ }
  }
  async function decode(buf) { const o = JSON.parse(await Feed.gunzipBytes(buf)); if (!o || !Array.isArray(o.players) || !o.teams) throw new Error("not a Rewind file"); return o; }
  async function loadData() {
    if (window.__rwFixtureUrl) return decode(await (await fetch(window.__rwFixtureUrl)).arrayBuffer());
    const cached = await readCache();
    if (cached && Date.now() - cached.at < MAX_AGE_MS) return cached.data;
    const token = Feed.getToken();
    let why = "";
    if (!token) why = "Add a GitHub token in Settings to load the game logs.";
    else {
      try {
        const res = await fetch(URL_, { headers: { Accept: "application/vnd.github.raw", Authorization: `Bearer ${token}`, "X-GitHub-Api-Version": "2022-11-28" } });
        if (res.ok) { const data = await decode(await res.arrayBuffer()); await writeCache({ at: Date.now(), data }); return data; }
        why = res.status === 404 ? "The Rewind file is not on the data branch yet." : res.status === 401 || res.status === 403 ? `GitHub refused the saved token (HTTP ${res.status}).` : `GitHub returned HTTP ${res.status}.`;
      } catch { why = "Could not reach GitHub."; }
    }
    if (cached) return cached.data;
    throw new Error(why);
  }
  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const MIN_CARDS = 2, MAX_CARDS = 10, START_CARDS = 4, PICKS = [1, 2, 3];
  const PACE = ["Slow", "Med", "Fast"], DEF = ["Weak", "Med", "Elite"], MIN = ["Low", "Med", "High"];
  const blankCard = () => ({ player: "", spanText: "", avg: "", pace: "", def: "", min: "" });
  const blank = () => ({ line: "", picks: 2, cards: Array.from({ length: START_CARDS }, blankCard) });
  const load = () => {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) || "null");
      if (!v || !Array.isArray(v.cards) || v.cards.length < MIN_CARDS || v.cards.length > MAX_CARDS) return blank();
      v.cards = v.cards.map((c) => ({ ...blankCard(), ...(c || {}) }));
      v.picks = PICKS.includes(Number(v.picks)) ? Number(v.picks) : 2;
      if (v.line == null) v.line = "";
      return v;
    } catch { return blank(); }
  };
  const save = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* optional */ } };
  let v = load(), data = null, out = null, err = "", loading = false, shotBusy = "", shotMsg = "", keyMsg = "";
  let suggestFor = -1, pasteBound = false;

  const pc = (x) => (x == null ? "—" : `${Math.round(x * 100)}%`);
  const f1 = (x) => (x == null ? "—" : Number(x).toFixed(1));

  function pills(kind, i, val, opts) {
    return `<div class="rw-pills" role="group" aria-label="${esc(kind)} card ${i + 1}">${opts.map((o) =>
      `<button type="button" class="rw-pill${o === val ? " on" : ""}" data-rw-pill="${kind}" data-i="${i}" data-val="${esc(o)}" aria-pressed="${o === val ? "true" : "false"}">${esc(o)}</button>`
    ).join("")}</div>`;
  }
  function picksHtml() {
    return `<div class="rw-pills rw-picks" role="group" aria-label="How many picks">${PICKS.map((n) =>
      `<button type="button" class="rw-pill${n === Number(v.picks) ? " on" : ""}" data-rw="picks" data-val="${n}" aria-pressed="${n === Number(v.picks) ? "true" : "false"}">${n}</button>`
    ).join("")}</div>`;
  }
  function seasonHint(card, i) {
    if (!data || !card.player) return "";
    const seasons = P().playerSeasons(data, card.player);
    if (!seasons.length) return "";
    const chips = P().suggestedSpans(seasons);
    return `<div class="rw-seasons"><span>Seasons ${esc(seasons[0])} to ${esc(seasons[seasons.length - 1])}</span>${chips.map((s) =>
      `<button type="button" class="rw-chip" data-rw-span="${esc(s)}" data-i="${i}">${esc(s)}</button>`).join("")}</div>`;
  }
  function cardLiveHtml(i) {
    const r = out && out.cards ? out.cards[i] : null;
    if (!r) return "";
    if (!r.ok) return `<div class="rw-live bad">${esc(r.error || "This card is not ready yet.")}</div>`;
    const used = ["pace", "def", "min"].map((k) => r.want[k] ? `${window.RewindCore.HINT_NAME[k]} ${r.used[k] ? r.used[k].join("/") : "any"}` : null).filter(Boolean).join(" · ") || "no hints";
    return `<div class="rw-live">
      <div class="rw-head">${r.top ? `<span class="rw-badge">Top ${out.topN || 2}</span>` : `<span class="rw-rank">#${r.rank}</span>`}<b>${esc(r.player)}</b></div>
      <div class="rw-nums">
        <div><span>Over ${esc(out.line)}</span><b>${pc(r.match.rate)}</b><small>${r.match.hits}/${r.match.n} games</small></div>
        <div><span>Rank score</span><b>${pc(r.score)}</b><small>avg ${f1(r.match.avg)}</small></div>
      </div>
      <div class="dim small">Matched on: ${esc(used)}${r.smallSample ? " · small sample" : ""}</div>
    </div>`;
  }
  function stickyHtml() {
    if (!out || !out.order || !out.order.length) return `<div class="rw-sticky" id="rw-sticky"><div class="rw-sticky-empty">Fill the line and a card to see live Top ${esc(v.picks)} picks.</div></div>`;
    const tops = out.order.filter((i) => out.cards[i] && out.cards[i].top);
    return `<div class="rw-sticky" id="rw-sticky"><div class="rw-sticky-label">Top ${esc(out.topN || v.picks)} · over ${esc(out.line)}</div>
      <div class="rw-sticky-row">${tops.map((i) => {
        const r = out.cards[i];
        return `<button type="button" class="rw-sticky-pick" data-rw-jump="${i}"><span class="rw-badge">Top ${esc(out.topN)}</span><b>${esc(r.player)}</b><small>${pc(r.score)}</small></button>`;
      }).join("")}</div></div>`;
  }
  function keyPromptHtml() {
    if (P().hasGeminiKey()) {
      const G = window.GeminiClient, k = P().getGeminiKey(), l4 = G && k ? G.last4(k) : "";
      return `<div class="rw-key ok">Screenshot key saved on this phone${l4 ? ` · ends …${esc(l4)}` : ""}. ${keyMsg ? esc(keyMsg) : ""}</div>`;
    }
    return `<details class="rw-key" id="rw-key-prompt">
      <summary>Screenshot auto-fill needs a Gemini key</summary>
      <p>Manual 1-tap entry still works with no key. Paste a Gemini API key to read Chalkboard screenshots. The key stays in this phone's browser storage, same as Ask, and is never uploaded to this app.</p>
      <label>Gemini API key<input id="rw-gemini-key" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="AIza… or AQ.…"></label>
      <div class="actions"><button type="button" class="primary" data-rw-key-save>Save key</button><button type="button" class="ghost" data-go="settings">Open Settings</button></div>
      ${keyMsg ? `<p class="rw-key-msg">${esc(keyMsg)}</p>` : ""}
      <p class="sub">Free keys: aistudio.google.com</p>
    </details>`;
  }
  function render() {
    const status = err || (data ? `Data: ${data.players.length} players, 1996-97 to 2025-26 (ESPN + Basketball-Reference).` : loading ? "Loading game logs…" : "Game logs load when you open Rewind.");
    const cards = v.cards.map((c, i) => `<fieldset class="rw-pc${out && out.cards[i] && out.cards[i].top ? " top" : ""}" data-card="${i}">
        <legend>Card ${i + 1}${out && out.cards[i] && out.cards[i].ok ? (out.cards[i].top ? ` · Top ${out.topN}` : ` · #${out.cards[i].rank}`) : ""}</legend>
        ${v.cards.length > MIN_CARDS ? `<button type="button" class="rw-x" data-rw-del="${i}" aria-label="Remove card ${i + 1}">✕</button>` : ""}
        <label>Player<input data-rw="player" data-i="${i}" autocomplete="off" autocapitalize="words" value="${esc(c.player)}" placeholder="Last name, kd, lbj"></label>
        <div class="rw-suggest" data-rw-suggest="${i}" hidden></div>
        <label>Span<input data-rw="spanText" data-i="${i}" inputmode="numeric" value="${esc(c.spanText)}" placeholder="10-15 or 2010-2015"></label>
        <div class="rw-season-slot" data-rw-seasons="${i}">${seasonHint(c, i)}</div>
        <div class="rw-hint"><span>Pace</span>${pills("pace", i, c.pace, PACE)}</div>
        <div class="rw-hint"><span>Opp Def.</span>${pills("def", i, c.def, DEF)}</div>
        <div class="rw-hint"><span>Minutes</span>${pills("min", i, c.min, MIN)}</div>
        <label class="rw-avg">Avg PPG <small>optional</small><input data-rw="avg" data-i="${i}" type="number" inputmode="decimal" step="0.1" value="${esc(c.avg)}" placeholder="22.3"></label>
        <div class="rw-live-slot" data-rw-live="${i}">${cardLiveHtml(i)}</div>
      </fieldset>`).join("");
    return `<header class="topbar rw-headbar"><button type="button" class="icon-btn" data-go="more" aria-label="Back">←</button><div class="brand"><div><h1>Rewind <span>helper</span></h1><div class="meta">Chalkboard Rewind · points only</div></div></div><span class="pill">Estimates</span></header>
      <p class="disclaimer">Tap Pace, Opp Def. and Minutes. Rankings update as soon as the line and a card are filled. Top ${esc(v.picks)} get the badge. Estimates, not a sure thing. Analysis only.</p>
      <div class="rw-phone">
        <div class="rw-top">
          <label class="rw-line">Line to beat (points)<input data-rw="line" type="number" inputmode="decimal" step="0.5" value="${esc(v.line)}" placeholder="16.5"></label>
          <div class="rw-line"><span class="rw-picks-label">How many picks</span>${picksHtml()}</div>
        </div>
        ${stickyHtml()}
        <div class="rw-shot">
          <label class="rw-file">Screenshots<input id="rw-shots" type="file" accept="image/*" multiple></label>
          ${shotBusy ? `<p class="rw-shot-msg">${esc(shotBusy)}</p>` : shotMsg ? `<p class="rw-shot-msg">${esc(shotMsg)}</p>` : ""}
          ${keyPromptHtml()}
        </div>
        ${cards}
        <div class="actions rw-count">
          <button type="button" class="ghost" data-rw-add="1" ${v.cards.length >= MAX_CARDS ? "disabled" : ""}>+ Add card</button>
          <button type="button" class="ghost" data-rw-remove="1" ${v.cards.length <= MIN_CARDS ? "disabled" : ""}>− Remove card</button>
          <span class="sub">${v.cards.length} cards (${MIN_CARDS} to ${MAX_CARDS})</span>
        </div>
        <div class="actions"><button type="button" class="primary" data-rw-new="1">New round</button><button type="button" class="ghost" data-rw-go="1">Rank now</button></div>
        <div class="sub" id="rw-status" style="margin:6px 0">${esc(status)}</div>
        <div class="dk" id="rw-results">${out && window.S && S.rewindResultHtml ? S.rewindResultHtml(out) : ""}</div>
        <p class="sub"><button type="button" class="ghost" data-go="glossary" style="min-height:44px">What do these terms mean? · Help &amp; Glossary</button></p>
      </div>`;
  }

  function readInputs() {
    document.querySelectorAll(".rw-phone [data-rw]").forEach((el) => {
      const k = el.dataset.rw, i = el.dataset.i;
      if (el.tagName === "BUTTON") return;
      if (k === "line") v.line = el.value;
      else if (k === "picks") v.picks = Number(el.value);
      else if (v.cards[Number(i)]) v.cards[Number(i)][k] = el.value;
    });
    save(v);
  }

  function paintLive() {
    const sticky = document.getElementById("rw-sticky");
    if (sticky) sticky.outerHTML = stickyHtml();
    v.cards.forEach((_, i) => {
      const slot = document.querySelector(`[data-rw-live="${i}"]`);
      if (slot) slot.innerHTML = cardLiveHtml(i);
      const fs = document.querySelector(`.rw-pc[data-card="${i}"]`);
      if (fs) fs.classList.toggle("top", !!(out && out.cards[i] && out.cards[i].top));
      const lg = fs && fs.querySelector("legend");
      if (lg) lg.textContent = `Card ${i + 1}${out && out.cards[i] && out.cards[i].ok ? (out.cards[i].top ? ` · Top ${out.topN}` : ` · #${out.cards[i].rank}`) : ""}`;
    });
    const box = document.getElementById("rw-results");
    if (box) box.innerHTML = out && window.S && S.rewindResultHtml ? S.rewindResultHtml(out) : "";
    bindSticky();
  }

  async function ensureData() {
    if (data) return data;
    loading = true;
    const st = document.getElementById("rw-status");
    if (st && !err) st.textContent = "Loading game logs…";
    try { data = await loadData(); err = ""; }
    catch (e) { err = String((e && e.message) || e); }
    loading = false;
    const st2 = document.getElementById("rw-status");
    if (st2) st2.textContent = err || (data ? `Data: ${data.players.length} players, 1996-97 to 2025-26 (ESPN + Basketball-Reference).` : "");
    return data;
  }

  async function rankLive() {
    readInputs();
    if (!P().canLiveRank(v)) { out = null; paintLive(); return; }
    await ensureData();
    if (!data) { paintLive(); return; }
    out = P().evaluateLive(data, v);
    paintLive();
  }

  function showSuggest(i, query) {
    const box = document.querySelector(`[data-rw-suggest="${i}"]`);
    if (!box) return;
    if (!data || !String(query || "").trim()) { box.hidden = true; box.innerHTML = ""; suggestFor = -1; return; }
    const hits = P().searchPlayers(data, query, 8);
    if (!hits.length) { box.hidden = true; box.innerHTML = ""; return; }
    suggestFor = i;
    box.hidden = false;
    box.innerHTML = hits.map((h) => `<button type="button" class="rw-suggest-item" data-rw-pick="${esc(h.name)}" data-i="${i}">${esc(h.name)}</button>`).join("");
    box.querySelectorAll("[data-rw-pick]").forEach((b) => {
      b.addEventListener("mousedown", (e) => e.preventDefault());
      b.addEventListener("click", () => pickPlayer(Number(b.dataset.i), b.dataset.rwPick));
    });
  }

  function pickPlayer(i, name) {
    v.cards[i].player = name;
    save(v);
    const inp = document.querySelector(`[data-rw=player][data-i="${i}"]`);
    if (inp) inp.value = name;
    const box = document.querySelector(`[data-rw-suggest="${i}"]`);
    if (box) { box.hidden = true; box.innerHTML = ""; }
    const slot = document.querySelector(`[data-rw-seasons="${i}"]`);
    if (slot) {
      slot.innerHTML = seasonHint(v.cards[i], i);
      slot.querySelectorAll("[data-rw-span]").forEach((b) => b.addEventListener("click", () => applySpan(Number(b.dataset.i), b.dataset.rwSpan)));
    }
    const span = document.querySelector(`[data-rw=spanText][data-i="${i}"]`);
    if (span) span.focus();
    rankLive();
  }

  function applySpan(i, span) {
    v.cards[i].spanText = span;
    save(v);
    const inp = document.querySelector(`[data-rw=spanText][data-i="${i}"]`);
    if (inp) inp.value = span;
    rankLive();
  }

  function bindSticky() {
    document.querySelectorAll("[data-rw-jump]").forEach((b) => b.addEventListener("click", () => {
      const card = document.querySelector(`.rw-pc[data-card="${b.dataset.rwJump}"]`);
      if (card && card.scrollIntoView) card.scrollIntoView({ block: "start", behavior: "smooth" });
    }));
  }

  async function compressFile(file) {
    const buf = await file.arrayBuffer();
    const blob = new Blob([buf], { type: file.type || "image/jpeg" });
    const url = URL.createObjectURL(blob);
    try {
      const img = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = url; });
      const max = 1280;
      let w = img.width, h = img.height;
      if (w > max || h > max) { const s = max / Math.max(w, h); w = Math.round(w * s); h = Math.round(h * s); }
      const canvas = document.createElement("canvas");
      canvas.width = w; canvas.height = h;
      canvas.getContext("2d").drawImage(img, 0, 0, w, h);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
      return { mimeType: "image/jpeg", data: dataUrl.split(",")[1] };
    } catch {
      const bytes = new Uint8Array(buf);
      let bin = "";
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      return { mimeType: file.type || "image/jpeg", data: btoa(bin) };
    } finally { URL.revokeObjectURL(url); }
  }

  function applyParsed(parsed) {
    if (parsed.line) v.line = parsed.line;
    const incoming = parsed.cards || [];
    if (incoming.length) {
      const n = Math.max(MIN_CARDS, Math.min(MAX_CARDS, incoming.length));
      v.cards = Array.from({ length: n }, (_, i) => ({ ...blankCard(), ...(incoming[i] || {}) }));
    }
    save(v);
  }

  async function handleImages(files) {
    const list = [...(files || [])].filter((f) => f && /^image\//.test(f.type || "image/jpeg"));
    if (!list.length) { shotMsg = "Pick a screenshot image first."; window.SlumpApp.render(); return; }
    if (!P().hasGeminiKey()) { shotMsg = "Add a Gemini API key below to read screenshots. Manual entry still works."; window.SlumpApp.render(); return; }
    shotBusy = "Reading screenshots…"; shotMsg = ""; window.SlumpApp.render();
    try {
      await ensureData();
      const images = [];
      for (const f of list) images.push(await compressFile(f));
      const parsed = await P().parseScreenshots(images, { data });
      shotBusy = "";
      if (!parsed.ok) { shotMsg = parsed.message || parsed.error || "Could not read that screenshot."; window.SlumpApp.render(); return; }
      applyParsed(parsed);
      shotMsg = `Filled ${parsed.cards.length} card${parsed.cards.length === 1 ? "" : "s"} from the screenshot. Tap any field to fix it.`;
      out = data && P().canLiveRank(v) ? P().evaluateLive(data, v) : null;
      window.SlumpApp.render();
    } catch (e) {
      shotBusy = "";
      shotMsg = String((e && e.message) || e);
      window.SlumpApp.render();
    }
  }

  function newRound() {
    const n = v.cards.length, picks = v.picks;
    v = { line: "", picks, cards: Array.from({ length: n }, blankCard) };
    save(v); out = null; err = ""; shotMsg = ""; window.SlumpApp.render();
  }

  function bind() {
    document.querySelectorAll(".rw-phone input[data-rw]").forEach((el) => {
      el.addEventListener("input", () => {
        readInputs();
        if (el.dataset.rw === "player") showSuggest(Number(el.dataset.i), el.value);
        if (el.dataset.rw === "spanText") {
          const parsed = P().parseSpanShorthand(el.value);
          const slot = document.querySelector(`[data-rw-seasons="${el.dataset.i}"]`);
          if (slot && parsed) slot.dataset.parsed = parsed.text;
        }
        rankLive();
      });
      el.addEventListener("change", () => {
        if (el.dataset.rw === "spanText") {
          const parsed = P().parseSpanShorthand(el.value);
          if (parsed) { el.value = P().formatSpan(parsed); v.cards[Number(el.dataset.i)].spanText = el.value; save(v); }
        }
        if (el.dataset.rw === "player" && data) {
          const best = P().bestPlayerName(data, el.value);
          if (best) { el.value = best; v.cards[Number(el.dataset.i)].player = best; save(v); pickPlayer(Number(el.dataset.i), best); return; }
        }
        rankLive();
      });
      if (el.dataset.rw === "player") {
        el.addEventListener("focus", () => { ensureData().then(() => showSuggest(Number(el.dataset.i), el.value)); });
        el.addEventListener("blur", () => setTimeout(() => { const box = document.querySelector(`[data-rw-suggest="${el.dataset.i}"]`); if (box) box.hidden = true; }, 180));
      }
    });
    document.querySelectorAll("[data-rw-pill]").forEach((b) => b.addEventListener("click", () => {
      const i = Number(b.dataset.i), k = b.dataset.rwPill, val = b.dataset.val;
      v.cards[i][k] = v.cards[i][k] === val ? "" : val;
      save(v);
      document.querySelectorAll(`[data-rw-pill="${k}"][data-i="${i}"]`).forEach((p) => {
        const on = p.dataset.val === v.cards[i][k];
        p.classList.toggle("on", on); p.setAttribute("aria-pressed", on ? "true" : "false");
      });
      rankLive();
    }));
    document.querySelectorAll("[data-rw=picks]").forEach((b) => b.addEventListener("click", () => {
      v.picks = Number(b.dataset.val); save(v);
      document.querySelectorAll("[data-rw=picks]").forEach((p) => {
        const on = Number(p.dataset.val) === v.picks;
        p.classList.toggle("on", on); p.setAttribute("aria-pressed", on ? "true" : "false");
      });
      rankLive();
    }));
    document.querySelectorAll("[data-rw-span]").forEach((b) => b.addEventListener("click", () => applySpan(Number(b.dataset.i), b.dataset.rwSpan)));
    const go = document.querySelector("[data-rw-go]"); if (go) go.addEventListener("click", () => rankLive());
    const rerender = () => { out = null; window.SlumpApp.render(); };
    const add = document.querySelector("[data-rw-add]");
    if (add) add.addEventListener("click", () => { readInputs(); if (v.cards.length < MAX_CARDS) v.cards.push(blankCard()); save(v); rerender(); });
    const rem = document.querySelector("[data-rw-remove]");
    if (rem) rem.addEventListener("click", () => { readInputs(); if (v.cards.length > MIN_CARDS) v.cards.pop(); save(v); rerender(); });
    document.querySelectorAll("[data-rw-del]").forEach((b) => b.addEventListener("click", () => {
      readInputs();
      if (v.cards.length > MIN_CARDS) v.cards.splice(Number(b.dataset.rwDel), 1);
      save(v); rerender();
    }));
    const nw = document.querySelector("[data-rw-new]"); if (nw) nw.addEventListener("click", newRound);
    const file = document.getElementById("rw-shots");
    if (file) file.addEventListener("change", () => handleImages(file.files));
    const saveKey = document.querySelector("[data-rw-key-save]");
    if (saveKey) saveKey.addEventListener("click", () => {
      const el = document.getElementById("rw-gemini-key");
      const raw = el ? el.value : "";
      if (el) el.value = "";
      if (!raw) { keyMsg = "Paste your key into the box first."; window.SlumpApp.render(); return; }
      if (!P().setGeminiKey(raw)) { keyMsg = "That doesn't look like a Gemini key."; window.SlumpApp.render(); return; }
      keyMsg = "Key saved on this phone."; window.SlumpApp.render();
    });
    bindSticky();
    if (!pasteBound) {
      pasteBound = true;
      document.addEventListener("paste", (e) => {
        if (!document.querySelector(".rw-phone")) return;
        const items = [...((e.clipboardData && e.clipboardData.items) || [])];
        const files = items.filter((it) => it.kind === "file" && /^image\//.test(it.type)).map((it) => it.getAsFile()).filter(Boolean);
        if (files.length) { e.preventDefault(); handleImages(files); }
      });
    }
    ensureData().then(() => {
      document.querySelectorAll("[data-rw-seasons]").forEach((slot) => {
        const i = Number(slot.dataset.rwSeasons);
        slot.innerHTML = seasonHint(v.cards[i] || blankCard(), i);
        slot.querySelectorAll("[data-rw-span]").forEach((b) => b.addEventListener("click", () => applySpan(Number(b.dataset.i), b.dataset.rwSpan)));
      });
      if (P().canLiveRank(v)) rankLive();
    });
  }

  if (window.Views) Views.screens.rewind = { noFeed: true, title: "Rewind helper", icon: "⏮️", sub: "Chalkboard Rewind (points only): 1-tap cards, live ranking, screenshot fill", render, bind };

  window.RewindHostTest = { load, save, blank, blankCard, KEY, getState: () => v, setState: (nv) => { v = nv; }, rankLive, parseSpan: (t) => P().parseSpanShorthand(t) };
})();
