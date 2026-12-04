"""Phone PWA smoke: every main screen at iPhone size, and a real touch tap on a card."""
from __future__ import annotations

import json
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SHOTS = Path("/workspace/redesign-shots/phone-app")
FIXTURE = Path("/tmp/gb48-phone/fixture-feed.json")
BASE = "http://127.0.0.1:8520/app/"
IPHONE = dict(
    viewport={"width": 390, "height": 844},
    device_scale_factor=3,
    is_mobile=True,
    has_touch=True,
    user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
)
DESKTOP = dict(viewport={"width": 1440, "height": 900})


def load_fixture(page):
    feed = json.loads(FIXTURE.read_text())
    page.evaluate("(f) => window.SlumpApp.loadFeedObject(f)", feed)
    page.wait_for_timeout(400)


def assert_no_junk(text: str):
    low = text.lower()
    assert "traceback" not in low
    assert "uncaught" not in low
    assert "undefined" not in text
    assert "None" not in text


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
        page.wait_for_function("() => window.SlumpApp && window.SlumpApp.loadFeedObject")
        load_fixture(page)
        page.wait_for_selector(".card")
        body = page.inner_text("body")
        assert "Slump" in body
        assert page.locator(".card").count() >= 4
        assert_no_junk(body)
        page.screenshot(path=str(SHOTS / "iphone-board.png"), full_page=False)

        # One-tap the first card at its center with the touch screen (not click).
        box = page.locator(".card").first.bounding_box()
        assert box and box["width"] > 40 and box["height"] > 40
        page.touchscreen.tap(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
        page.wait_for_timeout(500)
        assert page.locator(".side-btn").count() >= 2, "player detail did not open from a card tap"
        assert "guarded" in (page.inner_text("body") or "")
        page.screenshot(path=str(SHOTS / "iphone-player.png"), full_page=False)

        # Add a More leg, then open the slip.
        page.locator(".side-btn").first.tap()
        page.wait_for_timeout(200)
        page.locator(".nav-btn", has_text="Slip").tap()
        page.wait_for_timeout(400)
        body = page.inner_text("body")
        assert "Slip" in body
        assert "Onyx Odds" in body
        assert "None" not in body
        assert "More" in body or "Less" in body
        assert "Legs" in body and "0" not in page.locator(".summary").inner_text()
        page.screenshot(path=str(SHOTS / "iphone-slip.png"), full_page=False)

        page.locator(".nav-btn", has_text="Settings").tap()
        page.wait_for_timeout(300)
        body = page.inner_text("body")
        assert "GitHub token" in body
        assert "Contents: Read" in body
        page.screenshot(path=str(SHOTS / "iphone-settings.png"), full_page=False)

        page.locator(".nav-btn", has_text="Board").tap()
        page.wait_for_timeout(300)
        page.locator("button", has_text="Filters").tap()
        page.wait_for_selector(".sheet")
        page.screenshot(path=str(SHOTS / "iphone-filters.png"), full_page=False)
        page.locator("button", has_text="Done").tap()

        ctx.close()

        desk = browser.new_context(**DESKTOP)
        dpage = desk.new_page()
        dpage.goto(BASE, wait_until="domcontentloaded")
        dpage.wait_for_function("() => window.SlumpApp && window.SlumpApp.loadFeedObject")
        feed = json.loads(FIXTURE.read_text())
        dpage.evaluate("(f) => window.SlumpApp.loadFeedObject(f)", feed)
        dpage.wait_for_selector(".card")
        dpage.screenshot(path=str(SHOTS / "desktop-board.png"), full_page=False)
        desk.close()
        browser.close()

        if errors:
            raise SystemExit("page errors: " + " | ".join(errors))
        print("test_phone_app ok")


if __name__ == "__main__":
    main()
