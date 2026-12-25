"""Phone: Quick proj / ex-blowout / top note on cards, the Scouting card on the player page, Rewind helper, Glossary, Tracker.

Needs the local static server on 8520 and the gitignored fixtures app/.local/feed.json and app/.local/rewind.json.gz.
"""
from __future__ import annotations

import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_phone_app import BASE, IPHONE, SHOTS, clean, load_fixture, nav, shot, tap_center  # noqa: E402


def open_more(page, label):
    nav(page, "More")
    tap_center(page, page.locator(".menu-item", has_text=label))


def main():
    SHOTS.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True, args=["--no-sandbox"])
        ctx = browser.new_context(**IPHONE)
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(BASE, wait_until="domcontentloaded")
        page.evaluate("() => { localStorage.clear(); window.__rwFixtureUrl = './.local/rewind.json.gz'; }")
        page.reload(wait_until="domcontentloaded")
        page.evaluate("() => { window.__rwFixtureUrl = './.local/rewind.json.gz'; }")
        load_fixture(page)
        page.wait_for_selector(".card")

        # board cards (NBA): Model + Quick proj, the ex-blowout line, a note
        page.evaluate("() => { document.querySelector('[data-set-sport=\"NBA\"]') && document.querySelector('[data-set-sport=\"NBA\"]').click(); }")
        page.wait_for_timeout(300)
        text = clean(page)
        assert "Quick" in text and "Ex-blowout avg" in text and "unproven" in text, "card extras missing"
        assert page.locator(".card-scout").count() > 0 and page.locator(".card-proj").count() > 0
        assert page.locator(".card-note").count() > 0
        shot(page, "board-scout.png")

        # player page: Scouting card with its four blocks
        key = page.evaluate("() => (document.querySelector('.card-scout') ? document.querySelector('.card-scout').closest('.card') : document.querySelector('.card[data-open-player]')).dataset.openPlayer")
        page.evaluate("(k) => { location.hash = '#/player/' + encodeURIComponent(k); }", key)
        page.wait_for_selector(".scout-det")
        text = clean(page)
        for w in ("Scouting", "Blowout-adjusted average", "Pregame notes", "history", "Teammate on/off", "Quick proj"):
            assert w.lower() in text.lower(), w
        box = page.locator(".scout-det summary").first.bounding_box()
        assert box["height"] >= 44
        shot(page, "player-scout.png", full=True)

        # Rewind helper
        open_more(page, "Rewind helper")
        page.wait_for_selector(".rw-phone")
        rounds = [("Brandon Ingram", "2020-2025", "22.8", "Med", "Elite", "High"), ("LaMarcus Aldridge", "2010-2015", "22.3", "Fast", "Med", "High"),
                  ("Andre Iguodala", "2005-2010", "17.2", "Fast", "Med", "High"), ("Kevin Martin", "2005-2010", "19.9", "Fast", "Weak", "Med")]
        page.fill("[data-rw=line]", "16.5")
        for i, (n, sp, av, pace, de, mi) in enumerate(rounds):
            page.fill(f"[data-rw=player][data-i='{i}']", n)
            page.fill(f"[data-rw=spanText][data-i='{i}']", sp)
            page.fill(f"[data-rw=avg][data-i='{i}']", av)
            page.click(f"[data-rw-pill=pace][data-i='{i}'][data-val='{pace}']")
            page.click(f"[data-rw-pill=def][data-i='{i}'][data-val='{de}']")
            page.click(f"[data-rw-pill=min][data-i='{i}'][data-val='{mi}']")
        shot(page, "rewind-form.png", full=True)
        page.wait_for_selector(".rw-results", timeout=15000)
        tap_center(page, page.locator("[data-rw-go]"))
        page.wait_for_selector(".rw-results", timeout=15000)
        text = clean(page)
        badges = page.locator(".rw-results .rw-badge").all_inner_texts()
        assert badges == ["Top 2"] * 2 and "estimates" in text.lower() and "guesses until calibrated" in text
        assert "17/17" in text and "13/14" in text and "19/24" in text and "5/8" in text, "screenshot-round hit rates"
        assert page.locator(".rw-sticky .rw-badge").count() == 2
        shot(page, "rewind-results.png", full=True)

        # Glossary
        open_more(page, "Help & Glossary")
        page.wait_for_selector("#glossary-input")
        page.fill("#glossary-input", "blowout")
        page.wait_for_timeout(300)
        text = clean(page)
        assert "Blowout-adjusted average" in text
        page.fill("#glossary-input", "")
        page.wait_for_timeout(300)
        text = clean(page)
        for t in ("Quick proj", "Rewind helper", "Teammate on/off"):
            assert t in text, t
        shot(page, "glossary.png")

        # Tracker screen opens
        open_more(page, "Tracker")
        page.wait_for_timeout(300)
        clean(page)
        assert not errors, errors
        browser.close()
    print("test_phone_scouting_rewind ok")


if __name__ == "__main__":
    main()
