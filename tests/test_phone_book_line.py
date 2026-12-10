"""Phone player page: desktop line picker (type / 0.5 step / Reset) and the edited line on a slip leg."""
from __future__ import annotations

import re
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_phone_app import BASE, FIXTURE, IPHONE, SHOTS, clean, load_fixture, shot, tap_center  # noqa: E402

RAW = re.compile(r"\w+_\w+")


def main():
    SHOTS.mkdir(parents=True, exist_ok=True)
    assert FIXTURE.exists(), f"missing fixture {FIXTURE}"
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True, args=["--no-sandbox"])
        ctx = browser.new_context(**IPHONE)
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(BASE, wait_until="domcontentloaded")
        page.evaluate("() => localStorage.clear()")
        page.reload(wait_until="domcontentloaded")
        load_fixture(page)
        page.wait_for_selector(".card")

        # Open a player with a real line and a model curve.
        page.evaluate("() => { location.hash = '#/player/NBA%7Cjayson%20tatum'; }")
        page.wait_for_selector(".alt-picker")
        page.wait_for_timeout(200)
        text = clean(page)
        raw = sorted(set(RAW.findall(text)))
        assert not raw, f"raw keys on player page: {raw}"
        assert page.locator(".alt-picker").count() >= 1
        assert page.locator(".alt-input").count() >= 1
        assert "unproven" in text.lower() or "Model" in text
        assert page.locator(".prop-edge").count() >= 1

        for sel in (".alt-step[data-alt-step='-0.5']", ".alt-step[data-alt-step='0.5']", ".alt-input"):
            box = page.locator(sel).first.bounding_box()
            assert box and box["width"] >= 44 and box["height"] >= 44, f"{sel} too small: {box}"

        posted = float(page.locator(".alt-input").first.input_value())
        hit0 = page.locator(".prop .side-btn").first.inner_text()
        # Step the first prop's line up 0.5 (same desktop picker).
        tap_center(page, page.locator(".alt-step[data-alt-step='0.5']").first)
        page.wait_for_timeout(250)
        edited = float(page.locator(".alt-input").first.input_value())
        assert abs(edited - (posted + 0.5)) < 1e-9, (posted, edited)
        assert page.locator(".alt-reset").count() >= 1
        reset_box = page.locator(".alt-reset").first.bounding_box()
        assert reset_box and reset_box["width"] >= 44 and reset_box["height"] >= 44
        hit1 = page.locator(".prop .side-btn").first.inner_text()
        assert str(edited) in hit1 or f"{edited:g}" in hit1.replace(".0", "")
        # Guarded over/under % (and often the score) should move with the line.
        assert hit0 != hit1, (hit0, hit1)
        alt = page.evaluate("() => { const p = [...document.querySelectorAll('[data-alt-prop]')]; const id = p[0].dataset.altProp; return window.S.state.altSel[id]; }")
        assert alt and abs(alt["line"] - edited) < 1e-9

        shot(page, "book-line-player.png", full=True)

        # Type a further half-point (desktop snaps to 0.5).
        typed = posted + 1.5
        inp = page.locator(".alt-input").first
        inp.click()
        inp.fill(str(typed))
        inp.press("Enter")
        page.wait_for_timeout(250)
        assert abs(float(page.locator(".alt-input").first.input_value()) - typed) < 1e-9

        # Add the current More/Less (first available side) to the slip.
        tap_center(page, page.locator(".prop .side-btn").first)
        page.wait_for_timeout(250)
        assert page.evaluate("() => window.SlumpApp.state.slip.length") >= 1
        leg = page.evaluate("() => window.SlumpApp.state.slip[0]")
        assert abs((leg.get("line") or posted) - typed) < 1e-9, leg

        page.evaluate("() => { location.hash = '#/slip'; }")
        page.wait_for_selector(".leg")
        page.wait_for_timeout(200)
        slip = clean(page)
        assert str(typed) in slip or f"{typed:g}" in slip
        assert "Jayson Tatum" in slip or "Tatum" in slip
        shot(page, "book-line-slip.png", full=True)

        # Reset returns to the posted line (memory only, like desktop; the slip leg keeps the typed line).
        page.evaluate("() => { location.hash = '#/player/NBA%7Cjayson%20tatum'; }")
        page.wait_for_selector(".alt-reset")
        tap_center(page, page.locator(".alt-reset").first)
        page.wait_for_timeout(250)
        assert abs(float(page.locator(".alt-input").first.input_value()) - posted) < 1e-9
        assert page.locator(".alt-reset").count() == 0 or page.evaluate(
            "() => { const p = [...document.querySelectorAll('[data-alt-prop]')]; const id = p[0].dataset.altProp; return !window.S.state.altSel[id]; }"
        )

        assert not errors, errors
        print("ok: book-line picker, rates, slip, reset")


if __name__ == "__main__":
    main()
