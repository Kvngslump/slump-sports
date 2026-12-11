/* Phone host for the Rewind helper (Chalkboard Rewind, points only). The ranking math is the desktop's RewindCore
   (js/desktop/rewind-core.js, unchanged) and the result cards are the desktop's S.rewindResultHtml. This file only draws a
   phone-sized form and loads data/desktop/rewind.json.gz from the private data branch with the same read-only token as
   the board, cached in IndexedDB. Estimates only; the tier cutoffs are guesses until calibrated. */
"use strict";
(function () {
  const PATH = "data/desktop/rewind.json.gz";
  const URL_ = `https://api.github.com/repos/${Feed.REPO}/contents/${PATH}?ref=${Feed.FEED_REF}`;
  const DB = "slump-rewind", STORE = "file", MAX_AGE_MS = 7 * 24 * 3600 * 1000, KEY = "slump.rewind";
  const open = () => new Promise((res, rej) => { const q = indexedDB.open(DB, 1); q.onupgradeneeded = () => q.result.createObjectStore(STORE); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
  async function readCache() {
    try { const db = await open(); const r = await new Promise((res, rej) => { const q = db.transaction(STORE).objectStore(STORE).get("current"); q.onsuccess = () => res(q.result || null); q.onerror = () => rej(q.error); }); db.close(); return r; } catch { return null; }
  }
  async function writeCache(rec) {
    try { const db = await open(); await new Promise((res, rej) => { const tx = db.transaction(STORE, "readwrite"); tx.objectStore(STORE).put(rec, "current"); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); db.close(); } catch { /* optional */ }
  }
  async function decode(buf) { const o = JSON.parse(await Feed.gunzipBytes(buf)); if (!o || !Array.isArray(o.players) || !o.teams) throw new Error("not a Rewind file"); return o; }
  async function loadData() {
    if (window.__rwFixtureUrl) return decode(await (await fetch(window.__rwFixtureUrl)).arrayBuffer());   // tests only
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
  const blankCard = () => ({ player: "", spanText: "", avg: "", pace: "", def: "", min: "" });
  const blank = () => ({ line: "", picks: 2, cards: Array.from({ length: START_CARDS }, blankCard) });
  // Saved entries from before the card counter have 4 cards and no "picks": they load as they were, with 2 picks.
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
  let v = load(), data = null, out = null, err = "", loading = false;
  const sel = (k, i, val, opts) => `<select data-rw="${k}" data-i="${i}" aria-label="${k}"><option value="">—</option>${opts.map((o) => `<option ${o === val ? "selected" : ""}>${o}</option>`).join("")}</select>`;
  function render() {
    const T = window.RewindCore.TIERS;
    const status = err || (data ? `Data: ${data.players.length} players, 1996-97 to 2025-26 (ESPN + Basketball-Reference).` : loading ? "Loading game logs…" : "Game logs load when you tap Rank.");
    const cards = v.cards.map((c, i) => `<fieldset class="rw-pc"><legend>Card ${i + 1}</legend>
        ${v.cards.length > MIN_CARDS ? `<button type="button" class="rw-x" data-rw-del="${i}" aria-label="Remove card ${i + 1}">✕</button>` : ""}
        <label>Player<input data-rw="player" data-i="${i}" list="rw-names" autocomplete="off" value="${esc(c.player)}" placeholder="LaMarcus Aldridge"></label>
        <div class="rw-row2"><label>Span<input data-rw="spanText" data-i="${i}" inputmode="numeric" value="${esc(c.spanText)}" placeholder="2010-2015"></label>
        <label>Avg PPG<input data-rw="avg" data-i="${i}" type="number" inputmode="decimal" step="0.1" value="${esc(c.avg)}" placeholder="22.3"></label></div>
        <div class="rw-row3"><label>Pace${sel("pace", i, c.pace, T.pace)}</label><label>Opp Def.${sel("def", i, c.def, ["Weak", "Med", "Elite"])}</label><label>Minutes${sel("min", i, c.min, T.min)}</label></div>
      </fieldset>`).join("");
    return `<header class="topbar"><button type="button" class="icon-btn" data-go="more" aria-label="Back">←</button><div class="brand"><div><h1>Rewind <span>helper</span></h1><div class="meta">Chalkboard Rewind · points only</div></div></div><span class="pill">Estimates</span></header>
      <p class="disclaimer">Type the line and your cards (2 to 10). It checks each player's real games in that span that match the hints and ranks them. The top picks (1, 2 or 3) get the badge. Estimates, not a sure thing. Analysis only.</p>
      <div class="rw-phone">
        <div class="rw-top">
          <label class="rw-line">Line to beat (points)<input data-rw="line" type="number" inputmode="decimal" step="0.5" value="${esc(v.line)}" placeholder="16.5"></label>
          <label class="rw-line">How many picks<select data-rw="picks">${PICKS.map((n) => `<option value="${n}" ${n === Number(v.picks) ? "selected" : ""}>${n}</option>`).join("")}</select></label>
        </div>
        ${cards}
        <div class="actions rw-count">
          <button type="button" class="ghost" data-rw-add="1" ${v.cards.length >= MAX_CARDS ? "disabled" : ""}>+ Add card</button>
          <button type="button" class="ghost" data-rw-remove="1" ${v.cards.length <= MIN_CARDS ? "disabled" : ""}>− Remove card</button>
          <span class="sub">${v.cards.length} cards (${MIN_CARDS} to ${MAX_CARDS})</span>
        </div>
        <div class="actions"><button type="button" class="primary" data-rw-go="1">Rank the cards</button><button type="button" class="ghost" data-rw-clear="1">Clear</button></div>
        <div class="sub" id="rw-status" style="margin:6px 0">${esc(status)}</div>
        <div class="dk">${out ? S.rewindResultHtml(out) : ""}</div>
        <datalist id="rw-names">${data ? window.RewindCore.names(data).map((n) => `<option value="${esc(n)}"></option>`).join("") : ""}</datalist>
        <p class="sub"><button type="button" class="ghost" data-go="glossary" style="min-height:44px">What do these terms mean? · Help &amp; Glossary</button></p>
      </div>`;
  }
  function read() {
    document.querySelectorAll(".rw-phone [data-rw]").forEach((el) => { const k = el.dataset.rw, i = el.dataset.i; if (k === "line") v.line = el.value; else if (k === "picks") v.picks = Number(el.value); else v.cards[Number(i)][k] = el.value; });
    save(v);
  }
  async function rank() {
    read();
    if (v.line === "" || !isFinite(Number(v.line))) { err = "Enter the line to beat first."; window.SlumpApp.render(); return; }
    loading = true; err = ""; window.SlumpApp.render();
    try { data = data || await loadData(); err = ""; } catch (e) { err = String((e && e.message) || e); loading = false; window.SlumpApp.render(); return; }
    loading = false;
    out = window.RewindCore.evaluateRound(data, Number(v.line), v.cards.map((c) => ({ ...c, avg: c.avg === "" ? null : Number(c.avg) })), Number(v.picks));
    window.SlumpApp.render();
    const r = document.querySelector(".rw-phone .rw-results"); if (r && r.scrollIntoView) r.scrollIntoView({ block: "start" });
  }
  function bind() {
    document.querySelectorAll(".rw-phone [data-rw]").forEach((el) => el.addEventListener("change", read));
    const go = document.querySelector("[data-rw-go]"); if (go) go.addEventListener("click", rank);
    const rerender = () => { out = null; window.SlumpApp.render(); };
    const add = document.querySelector("[data-rw-add]");
    if (add) add.addEventListener("click", () => { read(); if (v.cards.length < MAX_CARDS) v.cards.push(blankCard()); save(v); rerender(); });
    const rem = document.querySelector("[data-rw-remove]");
    if (rem) rem.addEventListener("click", () => { read(); if (v.cards.length > MIN_CARDS) v.cards.pop(); save(v); rerender(); });
    document.querySelectorAll("[data-rw-del]").forEach((b) => b.addEventListener("click", () => {
      read();
      if (v.cards.length > MIN_CARDS) v.cards.splice(Number(b.dataset.rwDel), 1);
      save(v); rerender();
    }));
    const cl = document.querySelector("[data-rw-clear]"); if (cl) cl.addEventListener("click", () => { v = blank(); save(v); out = null; err = ""; window.SlumpApp.render(); });
    if (!data && !loading) loadData().then((d) => { data = d; const dl = document.getElementById("rw-names"); if (dl) dl.innerHTML = window.RewindCore.names(d).map((n) => `<option value="${esc(n)}"></option>`).join(""); const st = document.getElementById("rw-status"); if (st && !err) st.textContent = `Data: ${d.players.length} players, 1996-97 to 2025-26 (ESPN + Basketball-Reference).`; }).catch(() => { /* shown when he taps Rank */ });
  }
  if (window.Views) Views.screens.rewind = { noFeed: true, title: "Rewind helper", icon: "⏮️", sub: "Chalkboard Rewind (points only): rank the four cards from real games that match the hints", render, bind };
})();
