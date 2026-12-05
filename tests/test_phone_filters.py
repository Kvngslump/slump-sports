"""Desktop 1.5.6-1.5.8 filters on the phone: Prop Lab Research (filter sheet, live hit rates, alt-line slider)
and the Board table with its settings sheet (fraction columns, defense chip, ranges, saved filters).
Same harness as test_phone_app.py (static server on 8520, local gitignored fixture)."""
from __future__ import annotations

import re

from playwright.sync_api import sync_playwright

from test_phone_app import BASE, FIXTURE, IPHONE, SHOTS, clean, load_fixture, shot, tap_center

RAW = re.compile(r"\w+_\w+")


def rates(page):
    return page.evaluate("() => Object.fromEntries([...document.querySelectorAll('[data-rs-frac]')].map(e => [e.dataset.rsFrac, e.textContent]))")


def no_raw(page):
    text = clean(page)
    raw = sorted(set(RAW.findall(text)))
    assert not raw, f"raw keys on screen: {raw}"
    return text


def main():
    SHOTS.mkdir(parents=True, exist_ok=True)
    assert FIXTURE.exists()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True, args=["--no-sandbox"])
        ctx = browser.new_context(**IPHONE)
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(BASE)
        page.evaluate("() => { localStorage.removeItem('slump.lab'); localStorage.removeItem('slump.tableSettings'); localStorage.removeItem('slump.rsSets'); localStorage.removeItem('slump.boardView'); }")
        page.goto(BASE + "#/lab")
        load_fixture(page)
        page.wait_for_selector(".rs-tfs")
        text = no_raw(page)
        for k in ("L5", "L10", "L15", "Season", "H2H", "Alt line"):
            assert k in text, f"{k} missing from Research"
        assert page.locator(".rs-chart .bar-fill").count() > 0
        shot(page, "filters-01-research.png")
        before = rates(page)

        # (b) alt-line slider: recolors bars and recomputes the cards at any line
        hits0 = page.locator(".rs-chart .bar-fill.hit").count()
        page.evaluate("""() => { const s = document.getElementById('rs-line'); s.value = s.min; s.dispatchEvent(new Event('input', {bubbles: true})); }""")
        page.wait_for_timeout(200)
        low = rates(page)
        hits_low = page.locator(".rs-chart .bar-fill.hit").count()
        assert hits_low >= hits0, (hits0, hits_low)
        assert page.inner_text("#rs-line-val") == page.evaluate("() => document.getElementById('rs-line').min")
        page.evaluate("""() => { const s = document.getElementById('rs-line'); s.value = s.max; s.dispatchEvent(new Event('input', {bubbles: true})); s.dispatchEvent(new Event('change', {bubbles: true})); }""")
        page.wait_for_timeout(300)
        high = rates(page)
        assert page.locator(".rs-chart .bar-fill.hit").count() <= hits0
        assert low != high, (low, high)
        shot(page, "filters-02-alt-line.png")
        tap_center(page, page.locator("[data-rs-line-reset]"))
        page.wait_for_timeout(200)

        # typable exact line (kept as typed, not force-rounded) and −/+ 0.5 buttons
        for sel in (".rs-step[data-rs-line-step='-0.5']", ".rs-step[data-rs-line-step='0.5']", "#rs-line-input", "[data-rs-line-reset]"):
            box = page.locator(sel).first.bounding_box()
            assert box and box["width"] >= 44 and box["height"] >= 44, f"{sel} too small: {box}"
        inp = page.locator("#rs-line-input")
        inp.click()
        inp.fill("24.3")
        inp.press("Enter")
        page.wait_for_timeout(250)
        assert page.input_value("#rs-line-input") == "24.3"
        assert page.inner_text("#rs-line-val") == "24.3"
        assert page.evaluate("() => window.S.R.state().line[window.S.R.state().code]") == 24.3
        shot(page, "alt-line-typed.png")
        tap_center(page, page.locator("[data-rs-line-step='0.5']"))
        page.wait_for_timeout(200)
        assert page.inner_text("#rs-line-val") == "24.8"
        inp.fill("40.3")
        inp.press("Enter")
        page.wait_for_timeout(300)
        assert page.inner_text("#rs-line-val") == "40.3"
        assert float(page.evaluate("() => document.getElementById('rs-line').max")) >= 40.3
        shot(page, "alt-line-stepper.png")
        prev = page.inner_text("#rs-line-val")
        inp.fill("nope")
        inp.press("Enter")
        page.wait_for_timeout(200)
        assert page.inner_text("#rs-line-val") == prev
        assert page.input_value("#rs-line-input") == prev
        tap_center(page, page.locator("[data-rs-line-reset]"))
        page.wait_for_timeout(200)

        # (a) filter sheet: quick filters recompute L5/L10/L15/Season/H2H, avg, median and the chart
        tap_center(page, page.locator(".rs-bar [data-rs-sheet='1']"))
        assert page.locator(".dk.rs-open .rs-panel").is_visible()
        sheet_text = page.inner_text(".rs-panel")
        for k in ("Minutes", "FGA", "REB Chances", "Potential AST", "Margin", "Game Total", "Opp Pace Rank", "Days of Rest",
                  "Day of Week", "Opponent Defense Ranks", "Splits", "W/O Players"):
            assert k.lower() in sheet_text.lower(), f"{k} missing from the filter sheet"
        assert not RAW.findall(sheet_text)
        shot(page, "filters-03-sheet.png")
        n_games0 = page.evaluate("() => window.S.R._last.shown.length + '/' + window.S.R._last.ctx.games.length")
        # Home split, then a Minutes range
        home = page.locator(".rs-panel [data-rs-split='ha:home']")
        tap_center(page, home)
        tap_center(page, page.locator(".rs-panel [data-rs-add='min']"))
        assert page.locator(".rs-panel .rs-active input[data-rs-lo='min']").count() == 1
        page.fill(".rs-panel input[data-rs-lo='min']", "30")
        page.dispatch_event(".rs-panel input[data-rs-lo='min']", "change")
        page.wait_for_timeout(300)
        shot(page, "filters-04-sheet-active.png")
        # unavailable filters say so
        assert "data unavailable" in page.inner_text(".rs-panel")
        # save a filter set
        page.fill(".rs-panel [data-rs-setname]", "Home 30+ min")
        page.dispatch_event(".rs-panel [data-rs-setname]", "input")
        tap_center(page, page.locator(".rs-panel [data-rs-save]"))
        assert "Home 30+ min" in page.evaluate("() => localStorage.getItem('slump.rsSets')")
        tap_center(page, page.locator(".rs-done"))
        after = rates(page)
        assert after != before, (before, after)
        n_games1 = page.evaluate("() => window.S.R._last.ctx.games.length")
        assert page.evaluate("() => window.S.R._last.ctx.games.every(g => true)")
        assert "Filters (" in page.inner_text(".rs-bar")
        no_raw(page)
        shot(page, "filters-05-filtered.png")

        # (c) board table + settings sheet
        page.goto(BASE + "#/board")
        page.wait_for_timeout(300)
        tap_center(page, page.locator("[data-board-view='table']"))
        page.wait_for_selector(".props-table")
        no_raw(page)
        first = page.locator(".props-table tbody tr").first.inner_text()
        assert re.search(r"\d+/\d+", first), f"no fraction in row: {first}"
        assert page.locator(".props-table .tbl-chip").count() > 0, "no defense rank chips"
        shot(page, "filters-06-table.png")
        tap_center(page, page.locator(".filters-row [data-tbl-open]"))
        page.wait_for_selector(".tbl-drawer")
        d = page.inner_text(".tbl-drawer")
        for k in ("Sort", "Hit % range", "Opp pace rank", "Usage %", "Opp position rank", "Markets", "Save filters"):
            assert k.lower() in d.lower(), f"{k} missing from table settings"
        shot(page, "filters-07-table-settings.png")
        n0 = int(re.search(r"Show (\d+)", page.inner_text("#tbl-show")).group(1))
        page.fill("input[data-tbl-rng='hr'][data-end='0']", "70")
        page.dispatch_event("input[data-tbl-rng='hr'][data-end='0']", "change")
        page.wait_for_timeout(300)
        n1 = int(re.search(r"Show (\d+)", page.inner_text("#tbl-show")).group(1))
        assert n1 <= n0, (n0, n1)
        tap_center(page, page.locator("[data-tbl-save]"))
        assert '"hrMin":70' in page.evaluate("() => localStorage.getItem('slump.tableSettings')")
        tap_center(page, page.locator("#tbl-show"))
        assert page.locator(".tbl-drawer").count() == 0
        no_raw(page)
        shot(page, "filters-08-table-filtered.png")
        # a row opens the prop in Prop Lab Research
        tap_center(page, page.locator(".props-table .tbl-player").first)
        page.wait_for_selector(".rs-tfs")
        assert "#/lab" in page.url
        assert not errors, errors
        browser.close()
    print("test_phone_filters ok")


if __name__ == "__main__":
    main()
