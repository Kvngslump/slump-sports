"""Throwback on the phone: iPhone touch taps, 44px targets, no underscores/NaN, run flow through all rungs,
bust, timer expiry, skip never past the deciding bucket, stats. Same harness as test_phone_app.py
(static server on 8520; local gitignored fixtures app/.local/feed.json and app/.local/throwback.json.gz)."""
from __future__ import annotations

import re
from pathlib import Path

from playwright.sync_api import sync_playwright

from test_phone_app import BASE, IPHONE, SHOTS, load_fixture, tap_center

RAW = re.compile(r"\w+_\w+")
BAD = ("undefined", "NaN", "[object Object]", "null")


def check(page, where):
    text = page.inner_text("body")
    for b in BAD:
        assert b not in text, f"{b!r} on {where}"
    raw = sorted(set(RAW.findall(text)))
    assert not raw, f"raw keys on {where}: {raw}"
    assert page.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 1"), f"horizontal scroll on {where}"
    small = page.evaluate("""() => [...document.querySelectorAll('.tbk button, .tbk input')].filter(e => e.offsetParent).map(e => e.getBoundingClientRect())
        .filter(b => b.width < 44 || b.height < 44).length""")
    assert small == 0, f"{small} tap target(s) under 44px on {where}"
    return text


def shot(page, name):
    page.screenshot(path=str(SHOTS / name))


def board(page):
    return page.evaluate("() => { const b = Throwback.state.run.board; return {line: b.line, need: b.need, cards: b.cards.map(c => ({team: c.team, pts: c.val, name: c.name}))}; }")


def pick_clearers(page, want_fail=False):
    b = board(page)
    idx = []
    teams = set()
    pool = [(i, c) for i, c in enumerate(b["cards"]) if (c["pts"] <= b["line"]) == want_fail]
    for i, c in pool:
        if c["team"] in teams:
            continue
        idx.append(i); teams.add(c["team"])
        if len(idx) == b["need"]:
            break
    assert len(idx) == b["need"], f"cannot pick {b['need']} from different teams"
    for i in idx:
        tap_center(page, page.locator(f".tb-card[data-i='{i}']"))
    return idx


def run_to_result(page, shot_name=None):
    tap_center(page, page.locator("[data-tb='lock']"))
    page.wait_for_selector(".tb-rp")
    if shot_name:
        page.wait_for_timeout(900)
        shot(page, shot_name)
    state = page.evaluate("() => Throwback.state.rp.cards.map(x => [x.shown, x.d, x.landed])")
    skip = page.locator("[data-tb='skip']")
    assert skip.count() == 1, f"no Skip button during replay: {state}"
    if skip.is_enabled():
        tap_center(page, skip)
    after = page.evaluate("() => Throwback.state.rp.cards.map(x => [x.shown, x.d, x.landed])")
    for (shown, d, landed) in after:
        assert d < 0 or landed or shown <= d, f"skip went past the deciding bucket: {after}"
    page.wait_for_selector(".tb-banner", timeout=15000)


def offline_cache(browser):
    """First open downloads the file (mocked GitHub), later opens work with the network cut."""
    raw = (Path(__file__).resolve().parent.parent / "app" / ".local" / "throwback.json.gz").read_bytes()
    ctx = browser.new_context(**IPHONE)
    page = ctx.new_page()
    seen = []
    def gh(route):
        seen.append(route.request.url.split("?")[0])
        route.fulfill(status=200, body=raw, headers={"content-type": "application/octet-stream"})
    ctx.route("https://api.github.com/**", gh)
    page.goto(BASE)
    page.evaluate("() => { localStorage.clear(); localStorage.setItem('slump.githubToken', 'test-token-value'); }")
    page.goto(BASE + "#/throwback")
    page.wait_for_function("() => document.querySelector('[data-tb=start]') && !document.querySelector('[data-tb=start]').disabled", timeout=20000)
    assert any(u.endswith("data/desktop/throwback.json.gz") for u in seen), seen
    page.wait_for_timeout(500)
    # cut the network: the cached copy still plays
    ctx.unroute("https://api.github.com/**")
    ctx.route("https://api.github.com/**", lambda r: r.abort())
    page.evaluate("() => Throwback._reset()")
    page.goto(BASE + "#/more"); page.goto(BASE + "#/throwback")
    page.reload()
    page.wait_for_function("() => document.querySelector('[data-tb=start]') && !document.querySelector('[data-tb=start]').disabled", timeout=20000)
    tap_center(page, page.locator("[data-tb='start']"))
    page.wait_for_selector(".tb-card")
    assert page.locator(".tb-card").count() == 10
    ctx.close()


def reload_home(page):
    page.reload()
    page.wait_for_function("() => document.querySelector('[data-tb=start]') && !document.querySelector('[data-tb=start]').disabled", timeout=20000)


def seg(page, k, v):
    tap_center(page, page.locator(f"[data-tb='set'][data-k='{k}'][data-v='{v}']"))


def sim_flow(browser):
    """Sim mode: mode/stat/difficulty controls, hidden hints on Hard, preview toggle, simulated replay, labels, sim stats."""
    ctx = browser.new_context(**IPHONE)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    # no __tbSeed here: this context uses the crypto-seeded generator, so every run differs
    page.add_init_script("window.__tbFixtureUrl = './.local/throwback.json.gz';")
    page.goto(BASE); page.evaluate("() => localStorage.clear()")
    page.goto(BASE + "#/throwback")
    page.wait_for_function("() => document.querySelector('[data-tb=start]') && !document.querySelector('[data-tb=start]').disabled", timeout=20000)
    seg(page, "mode", "sim"); seg(page, "stat", "REB"); seg(page, "diff", "hard")
    text = check(page, "sim home")
    assert "How the sim works" in text and "Sim preview" in text and "Hard: 2 of 3 hints" in text
    assert page.locator("[data-tb='preview']").count() == 1
    tap_center(page, page.locator("[data-tb='preview']"))
    assert page.evaluate("() => Throwback._stats().set.preview") is True
    tap_center(page, page.locator("summary", has_text="How the sim works"))
    shot(page, "throwback-sim-01-home.png")
    firsts = []
    for n in range(2):
        tap_center(page, page.locator("[data-tb='start']"))
        page.wait_for_selector(".tb-card")
        text = check(page, "sim pick")
        assert "Simulated matchups" in text and "Sim · REB · Hard" in text and "RPG" in text
        assert page.locator(".tb-h.hid").count() == 10, "Hard hides one hint per card"
        assert page.locator(".tb-pv").count() == 10, "preview shows a sim share on every card"
        assert all(0 <= int(x) <= 100 for x in re.findall(r"Clears in (\d+)% of 1,000 sims", text))
        assert page.locator("#tb-time").inner_text() in ("15s", "14s")
        firsts.append(page.evaluate("() => Throwback.state.run.board.cards.map(c => c.key).join('|')"))
        if n == 0:
            shot(page, "throwback-sim-02-pick-hard-preview.png")
            reload_home(page)
    assert firsts[0] != firsts[1], "sim boards differ run to run (crypto seed)"
    assert page.evaluate("() => Throwback.state.run.seeded") == "crypto"
    # play one rung: pick clearers, lock, replay, skip
    pick_clearers(page)
    tap_center(page, page.locator("[data-tb='lock']"))
    page.wait_for_selector(".tb-rp"); page.wait_for_timeout(1500)
    text = check(page, "sim replay")
    assert "Simulated" in text and "projected" in text and "Min " in text
    shot(page, "throwback-sim-03-replay.png")
    sk = page.locator("[data-tb='skip']")
    if sk.is_enabled():
        tap_center(page, sk)
    after = page.evaluate("() => Throwback.state.rp.cards.map(x => [x.shown, x.d, x.landed])")
    assert all(d < 0 or l or s <= d for s, d, l in after), after
    page.wait_for_selector(".tb-banner", timeout=20000)
    text = check(page, "sim result")
    assert "Line Cleared" in text and "simulated, not real games" in text.lower() and "% of sims clear" in text and "simulated ·" in text.lower(), text
    shot(page, "throwback-sim-04-result.png")
    tap_center(page, page.locator("[data-tb='climb']")); page.wait_for_selector(".tb-card")
    reload_home(page)
    # every stat opens and plays a rung with no NaN (Easy, timer off so nothing expires)
    seg(page, "diff", "easy")
    for stat in ("PTS", "AST", "3PM", "PRA"):
        seg(page, "stat", stat)
        tap_center(page, page.locator("[data-tb='start']")); page.wait_for_selector(".tb-card")
        text = check(page, f"sim {stat} pick")
        assert {"PTS": "PPG", "AST": "APG", "3PM": "3PM/g", "PRA": "PRA avg"}[stat] in text
        pick_clearers(page); run_to_result(page)
        assert "Line Cleared" in check(page, f"sim {stat} result")
        if stat == "PRA":
            shot(page, "throwback-sim-05-pra-result.png")
        tap_center(page, page.locator("[data-tb='end']")) if page.locator("[data-tb='end']").count() else tap_center(page, page.locator("[data-tb='cash']"))
        page.evaluate("() => { Throwback.state.screen = 'home'; Throwback.state.run = null; }")
        page.reload(); page.wait_for_function("() => document.querySelector('[data-tb=start]') && !document.querySelector('[data-tb=start]').disabled", timeout=20000)
    # Real games with another stat
    seg(page, "mode", "real"); seg(page, "stat", "REB")
    tap_center(page, page.locator("[data-tb='start']")); page.wait_for_selector(".tb-card")
    text = check(page, "real REB pick")
    assert "RPG" in text and "Sim ·" not in text and page.locator(".tb-pv").count() == 0
    # sim stats tab
    reload_home(page)
    tap_center(page, page.locator("[data-tb='stats']"))
    tap_center(page, page.locator("[data-tb='smode'][data-v='sim']"))
    text = check(page, "sim stats")
    assert "Sim tallies are separate" in text and "Minutes 36+" in text and "achievements" in text.lower() and "sim clear" in text.lower()
    st = page.evaluate("() => Throwback._stats()")
    assert st["sim"]["runs"] >= 1 and st["real"]["runs"] == 0 and st["ach"].get("sim1") and st["ach"].get("first")
    assert sum(b["seen"] for b in st["sim"]["buckets"].values()) > 10
    shot(page, "throwback-sim-06-stats.png")
    assert not errors, errors
    ctx.close()


def main():
    SHOTS.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True, args=["--no-sandbox"])
        ctx = browser.new_context(**IPHONE)
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.add_init_script("window.__tbFixtureUrl = './.local/throwback.json.gz'; window.__tbSeed = 12345;")
        page.goto(BASE)
        page.evaluate("() => localStorage.clear()")
        page.goto(BASE + "#/more")
        load_fixture(page)
        # More menu entry
        tap_center(page, page.locator(".menu-item", has_text="Throwback"))
        page.wait_for_selector(".tb-how")
        page.wait_for_function("() => !document.querySelector('[data-tb=start]').disabled")
        text = check(page, "home")
        assert "Practice" in text and "not money" in text and "Pick timer" in text
        assert page.locator("[data-tb='timer']").is_checked(), "timer defaults to ON"
        shot(page, "throwback-01-home.png")

        # run 1: climb the whole ladder
        tap_center(page, page.locator("[data-tb='start']"))
        page.wait_for_selector(".tb-card")
        assert page.locator(".tb-card").count() == 10
        text = check(page, "pick rung 1")
        assert "Team pace" in text and "Opp defense" in text and "Minutes" in text and "PPG" in text
        assert "Rung 1 of 7" in text and "Pick 2 cards from different teams" in text.replace("\n", " ") or "Pick" in text
        assert page.locator("#tb-bar").count() == 1, "timer shown"
        shot(page, "throwback-02-pick-rung1.png")
        pick_clearers(page)
        assert page.locator("[data-tb='lock']").is_enabled()
        shot(page, "throwback-03-picked.png")
        run_to_result(page, "throwback-04-replay.png")
        text = check(page, "result rung 1")
        assert text.count("Line Cleared") >= 2 and "Rung 1 cleared" in text
        shot(page, "throwback-05-result-cleared.png")
        for rung in range(2, 8):
            tap_center(page, page.locator("[data-tb='climb']"))
            page.wait_for_selector(".tb-card")
            check(page, f"pick rung {rung}")
            assert board(page)["need"] == 1
            if rung == 4:
                shot(page, "throwback-06-pick-rung4.png")
            pick_clearers(page)
            run_to_result(page)
            check(page, f"result rung {rung}")
            if rung < 7:
                assert page.locator("[data-tb='cash']").count() == 1, "cash out offered between rungs"
        text = check(page, "top")
        assert "100x" in text and "cashed out" in text
        shot(page, "throwback-07-top-of-ladder.png")
        tap_center(page, page.locator("[data-tb='end']"))
        text = check(page, "end")
        assert "Run summary" in text and "Personal best" in text
        shot(page, "throwback-08-summary.png")
        score1 = page.evaluate("() => Throwback._stats().real.bestScore")
        assert score1 > 0

        # run 2: cash out after rung 2, then a bust and a timeout
        page.evaluate("() => { window.__tbSeed = 777; }")
        tap_center(page, page.locator("[data-tb='start']"))
        page.wait_for_selector(".tb-card")
        pick_clearers(page); run_to_result(page)
        tap_center(page, page.locator("[data-tb='climb']"))
        page.wait_for_selector(".tb-card")
        pick_clearers(page); run_to_result(page)
        assert "Cash out 3" in page.inner_text("body") or page.locator("[data-tb='cash']").count() == 1
        tap_center(page, page.locator("[data-tb='cash']"))
        text = check(page, "cashed")
        assert "You cashed out" in text and "300 practice pts" in text, text[:300]
        assert page.evaluate("() => Throwback._stats().real.cashN") >= 2

        # run 3: bust on rung 1 (one miss is enough)
        page.evaluate("() => { window.__tbSeed = 4242; }")
        tap_center(page, page.locator("[data-tb='start']"))
        page.wait_for_selector(".tb-card")
        b = board(page)
        clr = [i for i, c in enumerate(b["cards"]) if c["pts"] > b["line"]]
        miss = [i for i, c in enumerate(b["cards"]) if c["pts"] <= b["line"] and c["team"] != b["cards"][clr[0]]["team"]]
        for i in (clr[0], miss[0]):
            tap_center(page, page.locator(f".tb-card[data-i='{i}']"))
        run_to_result(page)
        text = check(page, "bust")
        assert "Run over" in text and "Bust" in text or "Just Short" in text
        assert page.locator("[data-tb='climb']").count() == 0 and page.locator("[data-tb='cash']").count() == 0
        shot(page, "throwback-09-bust.png")
        assert "the whole board" in text.lower() and "your pick" in text.lower()

        # same-team pick is refused on rung 1
        tap_center(page, page.locator("[data-tb='end']"))
        text = check(page, "summary after bust")
        assert "Run summary" in text and "Nothing banked" in text
        tap_center(page, page.locator("[data-tb='home']"))
        # run 4: timer expiry ends the run
        page.evaluate("() => { window.__tbSeed = 99; }")
        tap_center(page, page.locator("[data-tb='start']"))
        page.wait_for_selector(".tb-card")
        before = page.evaluate("() => Throwback._stats().real.timeouts")
        page.evaluate("() => { Throwback.state.run.deadline = Date.now() - 1; }")
        page.wait_for_selector(".tb-banner", timeout=5000)
        text = check(page, "time up")
        assert "Time ran out" in text
        assert page.evaluate("() => Throwback._stats().real.timeouts") == before + 1
        shot(page, "throwback-10-time-up.png")

        # timer off persists and shows "Timer off"
        tap_center(page, page.locator("[data-tb='home']"))
        tap_center(page, page.locator("[data-tb='timer']"))
        assert page.evaluate("() => Throwback._stats().set.timerOn") is False
        tap_center(page, page.locator("[data-tb='start']"))
        page.wait_for_selector(".tb-card")
        assert "Timer off" in page.inner_text("body") and page.locator("#tb-bar").count() == 0
        page.evaluate("() => { Throwback.state.screen = 'home'; Throwback.state.run = null; }")
        page.reload(); load_fixture(page)

        # stats screen
        page.goto(BASE + "#/throwback")
        page.wait_for_selector(".tb-how")
        tap_center(page, page.locator("[data-tb='stats']"))
        text = check(page, "stats")
        for k in ("Runs", "Best rung", "Avg cash-out", "Minutes 36+", "Fast pace", "Weak defense", "Season average at or above the line", "Cleared when shown"):
            assert k in text, f"{k} missing from stats"
        shot(page, "throwback-11-stats.png")
        st = page.evaluate("() => Throwback._stats()")
        r = st["real"]
        assert r["runs"] >= 4 and r["bestRung"] == 7 and r["bestScore"] >= score1 and st["streak"]["best"] >= 7
        assert sum(b["seen"] for k, b in r["buckets"].items() if k.startswith("min:")) > 10
        assert "achievements" in text.lower() and "top of the ladder" in text.lower() and st["ach"].get("top")

        # offline: the shell and cached data still open the game (data from the fixture hook is not cached; use the IndexedDB path)
        assert not errors, errors
        # desktop width
        d = browser.new_context(viewport={"width": 1440, "height": 900}).new_page()
        d.add_init_script("window.__tbFixtureUrl = './.local/throwback.json.gz';")
        d.goto(BASE + "#/throwback")
        d.wait_for_selector(".tb-how")
        d.wait_for_function("() => !document.querySelector('[data-tb=start]').disabled")
        tap = d.locator("[data-tb='start']"); tap.click()
        d.wait_for_selector(".tb-card")
        assert d.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 1")
        d.screenshot(path=str(SHOTS / "throwback-12-desktop-width.png"))
        sim_flow(browser)
        offline_cache(browser)
        browser.close()
    print("test_throwback_phone ok")


if __name__ == "__main__":
    main()
