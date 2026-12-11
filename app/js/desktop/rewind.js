/* Vendored unchanged from slump-desktop app/js/rewind.js @ f12674a by tools/sync-desktop.sh. Edit the desktop copy, then re-sync. */
/* Rewind helper screen (desktop). He types the Chalkboard Rewind line and the four cards; RewindCore filters
   each player's real games in that span to the ones matching the Pace / Opp Def. / Minutes hints and ranks
   the cards. Estimates only: tier cutoffs are guesses until calibrated. Nothing here places a bet. */
"use strict";
(function () {
  const S = window.S;
  const KEY = "slump.rewind";
  const MIN_CARDS = 2, MAX_CARDS = 10, START_CARDS = 4;
  const PICKS = [1, 2, 3];
  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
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
  let data = null, loading = null, lastErr = "", out = null;
  async function ensureData() {
    if (data) return data;
    if (!loading) loading = (async () => {
      const r = window.slump && window.slump.rewindData ? await window.slump.rewindData() : null;
      if (!r || !r.ok) throw new Error((r && r.message) || "The Rewind data could not be loaded.");
      data = r.data; return data;
    })().catch((e) => { loading = null; throw e; });
    return loading;
  }
  const sel = (name, i, val, opts) => `<select data-rw="${name}" data-i="${i}"><option value="">—</option>${opts.map((o) => `<option ${o === val ? "selected" : ""}>${o}</option>`).join("")}</select>`;
  function formHtml(v) {
    const T = window.RewindCore.TIERS;
    return `<div class="rw-form">
      <div class="rw-top">
        <label class="rw-line">Line to beat (points) <input data-rw="line" type="number" step="0.5" value="${esc(v.line)}" placeholder="16.5" /></label>
        <label class="rw-line">How many picks <select data-rw="picks">${PICKS.map((n) => `<option value="${n}" ${n === Number(v.picks) ? "selected" : ""}>${n}</option>`).join("")}</select></label>
      </div>
      <table class="rw-cards"><thead><tr><th>#</th><th>Player</th><th>Span</th><th>Avg PPG</th><th>Pace</th><th>Opp Def.</th><th>Minutes</th><th></th></tr></thead><tbody>
      ${v.cards.map((c, i) => `<tr><td>${i + 1}</td>
        <td><input data-rw="player" data-i="${i}" list="rw-names" value="${esc(c.player)}" placeholder="LaMarcus Aldridge" /></td>
        <td><input data-rw="spanText" data-i="${i}" value="${esc(c.spanText)}" placeholder="2010-2015" size="9" /></td>
        <td><input data-rw="avg" data-i="${i}" type="number" step="0.1" value="${esc(c.avg)}" placeholder="22.3" style="width:64px" /></td>
        <td>${sel("pace", i, c.pace, T.pace)}</td><td>${sel("def", i, c.def, ["Weak", "Med", "Elite"])}</td><td>${sel("min", i, c.min, T.min)}</td>
        <td>${v.cards.length > MIN_CARDS ? `<button class="btn-script sm rw-x" data-rw-del="${i}" title="Remove card ${i + 1}" aria-label="Remove card ${i + 1}">✕</button>` : ""}</td></tr>`).join("")}
      </tbody></table>
      <div class="rw-actions">
        <button class="btn-script sm" data-rw-add ${v.cards.length >= MAX_CARDS ? "disabled" : ""}>+ Add card</button>
        <button class="btn-script sm" data-rw-remove ${v.cards.length <= MIN_CARDS ? "disabled" : ""}>− Remove card</button>
        <span class="dim small">${v.cards.length} cards (${MIN_CARDS} to ${MAX_CARDS})</span>
      </div>
      <div class="rw-actions"><button class="btn-script" data-rw-go>Rank the cards</button> <button class="btn-script sm" data-rw-clear>Clear</button></div>
    </div>`;
  }
  const pc = (x) => (x == null ? "—" : `${Math.round(x * 100)}%`);
  const f1 = (x) => (x == null ? "—" : x.toFixed(1));
  function resultHtml(out) {
    if (!out) return "";
    const order = out.order.concat(out.cards.map((c, i) => i).filter((i) => !out.order.includes(i)));
    return `<div class="rw-results"><h3>Ranked for over ${esc(out.line)} pts <span class="rw-est">estimates · tier cutoffs are guesses until calibrated</span></h3>
      ${order.map((i) => {
        const r = out.cards[i];
        if (!r) return "";
        if (!r.ok) return `<div class="rw-card bad"><b>Card ${i + 1}: ${esc(r.card.player)}</b><div class="dim small">${esc(r.error)}</div></div>`;
        const used = ["pace", "def", "min"].map((k) => r.want[k] ? `${window.RewindCore.HINT_NAME[k]} ${r.used[k] ? r.used[k].join("/") : "any"}` : null).filter(Boolean).join(" · ") || "no hints";
        return `<div class="rw-card ${r.top ? "top" : ""}">
          <div class="rw-head">${r.top ? `<span class="rw-badge">Top ${out.topN || 2}</span>` : `<span class="rw-rank">#${r.rank}</span>`}<b>${esc(r.player)}</b> <span class="dim small">${esc(r.seasons[0])} to ${esc(r.seasons[r.seasons.length - 1])}</span></div>
          <div class="rw-nums">
            <div><span>Over ${esc(out.line)} in matching games</span><b>${pc(r.match.rate)}</b><small>${r.match.hits}/${r.match.n} games</small></div>
            <div><span>Avg pts, matching games</span><b>${f1(r.match.avg)}</b></div>
            <div><span>Whole span</span><b>${pc(r.span.rate)}</b><small>${r.span.hits}/${r.span.n} · avg ${f1(r.span.avg)}</small></div>
            <div title="Matching-game hit rate pulled toward his whole-span rate by ${window.RewindCore.MIN_N} games, so a tiny sample can't top the list by luck."><span>Rank score</span><b>${pc(r.score)}</b></div>
          </div>
          <div class="dim small">Matched on: ${esc(used)}${r.smallSample ? " · small sample" : ""}</div>
          ${r.notes.map((n) => `<div class="rw-note">${esc(n)}</div>`).join("")}
        </div>`;
      }).join("")}
      <p class="dim small">Pace = the two teams' season pace vs that season's thirds; Opp Def. = opponent's season defensive rating thirds (best third = Elite); Minutes = thirds of his own minutes in the span. Chalkboard's own cutoffs aren't published, so these can be off. Send results of real rounds to calibrate.</p></div>`;
  }
  S.renderRewind = function () { return `<div class="rw-host" id="rw-host"></div>`; };
  S.mountRewind = function () {
    const host = document.getElementById("rw-host");
    if (!host) return;
    const v = load();
    const draw = () => {
      host.innerHTML = `<div class="rw-wrap"><h2>⏮️ Rewind helper <small class="dim">Chalkboard Rewind · points only</small></h2>
        <p class="dim small">Type the line and your cards (2 to 10). It checks each player's real games in that span that match the hints and ranks them. The top picks (1, 2 or 3) get the badge. Estimates, not a sure thing.</p>
        ${formHtml(v)}<div id="rw-status" class="dim small">${esc(lastErr || (data ? `Data: ${data.players.length} players, 1996-97 to 2025-26 (ESPN + Basketball-Reference).` : "Loading game logs…"))}</div>${resultHtml(out)}
        <datalist id="rw-names">${data ? window.RewindCore.names(data).map((n) => `<option value="${esc(n)}"></option>`).join("") : ""}</datalist></div>`;
      host.querySelectorAll("[data-rw]").forEach((el) => {
        el.addEventListener("change", () => {
          const k = el.getAttribute("data-rw"), i = el.getAttribute("data-i");
          if (k === "line") v.line = el.value; else if (k === "picks") v.picks = Number(el.value); else v.cards[Number(i)][k] = el.value;
          save(v);
        });
      });
      const readAll = () => host.querySelectorAll("[data-rw]").forEach((el) => { const k = el.getAttribute("data-rw"), i = el.getAttribute("data-i"); if (k === "line") v.line = el.value; else if (k === "picks") v.picks = Number(el.value); else v.cards[Number(i)][k] = el.value; });
      const add = host.querySelector("[data-rw-add]");
      if (add) add.addEventListener("click", () => { readAll(); if (v.cards.length < MAX_CARDS) v.cards.push(blankCard()); save(v); out = null; draw(); });
      const rem = host.querySelector("[data-rw-remove]");
      if (rem) rem.addEventListener("click", () => { readAll(); if (v.cards.length > MIN_CARDS) v.cards.pop(); save(v); out = null; draw(); });
      host.querySelectorAll("[data-rw-del]").forEach((b) => b.addEventListener("click", () => {
        readAll();
        if (v.cards.length > MIN_CARDS) v.cards.splice(Number(b.getAttribute("data-rw-del")), 1);
        save(v); out = null; draw();
      }));
      const go = host.querySelector("[data-rw-go]");
      if (go) go.addEventListener("click", async () => {
        readAll();
        save(v);
        try { await ensureData(); lastErr = ""; } catch (e) { lastErr = String(e.message || e); draw(); return; }
        if (v.line === "" || !isFinite(Number(v.line))) { lastErr = "Enter the line to beat first."; draw(); return; }
        out = window.RewindCore.evaluateRound(data, Number(v.line), v.cards.map((c) => ({ ...c, avg: c.avg === "" ? null : Number(c.avg) })), Number(v.picks));
        draw();
      });
      const clr = host.querySelector("[data-rw-clear]");
      if (clr) clr.addEventListener("click", () => { Object.assign(v, blank()); save(v); out = null; draw(); });
    };
    draw();
    ensureData().then(() => { lastErr = ""; draw(); }).catch((e) => { lastErr = String(e.message || e); draw(); });
  };
  S.rewindResultHtml = resultHtml;
})();
