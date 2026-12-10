"""Phone PWA smoke at iPhone size with real touch taps, plus desktop width.

Needs a local static server on 8520 serving the repo root and a local, gitignored
fixture at app/.local/feed.json (a copy of the desktop feed). Never commit the fixture.
"""
from __future__ import annotations

import os

from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SHOTS = Path("/workspace/redesign-shots/phone-app")
FIXTURE = ROOT / "app" / ".local" / "feed.json"
BASE = os.environ.get("PHONE_APP_BASE", "http://127.0.0.1:8520/app/")
IPHONE = dict(
    viewport={"width": 390, "height": 844}, device_scale_factor=3, is_mobile=True, has_touch=True,
    user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
)
DESKTOP = dict(viewport={"width": 1440, "height": 900})


def load_fixture(page):
    page.wait_for_function("() => window.SlumpApp && window.SlumpApp.loadFeedObject")
    page.evaluate("() => fetch('./.local/feed.json').then(r => r.json()).then(f => window.SlumpApp.loadFeedObject(f))")
    page.wait_for_timeout(300)


def clean(page):
    text = page.inner_text("body")
    for bad in ("undefined", "NaN", "None", "[object Object]", "null"):
        assert bad not in text, f"{bad!r} painted on {page.url}"
    assert page.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 1"), f"horizontal scroll on {page.url}"
    return text


def tap_center(page, loc):
    loc.evaluate("el => el.scrollIntoView({block: 'center', inline: 'nearest'})")
    page.wait_for_timeout(120)
    box = loc.bounding_box()
    assert box and box["width"] >= 44 and box["height"] >= 44, f"tap target too small: {box}"
    page.touchscreen.tap(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    page.wait_for_timeout(350)


def nav(page, label):
    tap_center(page, page.locator(".nav-btn", has_text=label))


def shot(page, name, full=False):
    page.screenshot(path=str(SHOTS / name), full_page=full)


def main():
    SHOTS.mkdir(parents=True, exist_ok=True)
    assert FIXTURE.exists(), f"missing local fixture {FIXTURE}"
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True, args=["--no-sandbox"])
        ctx = browser.new_context(**IPHONE)
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(BASE, wait_until="domcontentloaded")
        page.evaluate("() => { localStorage.clear(); }")
        page.reload(wait_until="domcontentloaded")
        load_fixture(page)

        page.wait_for_selector(".card")
        assert page.locator(".card").count() >= 4
        clean(page)
        shot(page, "iphone-board.png")

        tap_center(page, page.locator(".card").first)
        assert page.locator(".side-btn").count() >= 2, "player detail did not open from a card tap"
        assert "guarded" in clean(page)
        shot(page, "iphone-player.png", full=True)

        tap_center(page, page.locator(".side-btn").first)
        nav(page, "Slip")
        text = clean(page)
        assert "Onyx Odds" in text and page.locator(".leg").count() == 1
        shot(page, "iphone-slip.png")

        # Prop Lab: graph, shots, teammates, similar
        nav(page, "Prop Lab")
        page.wait_for_selector(".rs-tfs", timeout=8000)   # Research (desktop filters) is the first tab
        tap_center(page, page.locator("[data-lab-tab='graph']"))
        try:
            page.wait_for_selector(".lab-graph", timeout=8000)
        except Exception:
            print("DEBUG url", page.url)
            raise
        clean(page)
        shot(page, "iphone-lab-graph.png")
        tap_center(page, page.locator("[data-lab-tab=shots]"))
        page.wait_for_selector(".lab-court, .empty")
        text = clean(page)
        assert page.locator(".lab-court").count() == 1, "no shot chart for the top NBA prop"
        assert "Rank 1 = toughest defense" in text
        page.locator(".lab-court-wrap").scroll_into_view_if_needed()
        shot(page, "iphone-lab-shots.png", full=True)
        tap_center(page, page.locator("[data-lab-sz=opp]"))
        page.locator(".lab-court-wrap").scroll_into_view_if_needed()
        shot(page, "iphone-lab-shots-defense.png", full=True)
        tap_center(page, page.locator("[data-lab-tab=mates]"))
        clean(page)
        mates = page.locator("[data-lab-mate]")
        if mates.count():
            tap_center(page, mates.first)
            assert "Filtered games" in clean(page)
        shot(page, "iphone-lab-teammates.png")
        tap_center(page, page.locator("[data-lab-tab=similar]"))
        clean(page)
        shot(page, "iphone-lab-similar.png", full=True)

        # From a player page: open Embiid's lab if he is on the board
        page.goto(BASE + "#/player/" + "NBA%7Cjayson%20tatum", wait_until="domcontentloaded")
        load_fixture(page)
        link = page.locator("[data-open-lab]")
        if link.count():
            tap_center(page, link.first)
            page.wait_for_selector(".lab-body")
            assert "Jayson Tatum" in clean(page)
            tap_center(page, page.locator("[data-lab-tab=shots]"))
            page.locator(".lab-court-wrap").scroll_into_view_if_needed()
            shot(page, "iphone-lab-embiid-shots.png", full=True)

        nav(page, "More")
        text = clean(page)
        for label in ("Top Picks", "Game Lines", "Line movement", "Prop Lab"):
            assert label in text, label
        shot(page, "iphone-more.png")

        # Top Picks
        tap_center(page, page.locator(".menu-item", has_text="Top Picks"))
        page.wait_for_selector(".row-card")
        assert "guarded" in clean(page)
        shot(page, "iphone-top-picks.png")
        tap_center(page, page.locator("[data-tp-min='90']"))
        clean(page)
        tap_center(page, page.locator(".row-add").first)
        assert page.locator(".row-add.on").count() >= 1
        tap_center(page, page.locator(".row-main").first)
        assert page.locator(".side-btn").count() >= 2, "Top Picks row did not open the player"

        # Game Lines: NBA and NFL, open a game
        nav(page, "More")
        tap_center(page, page.locator(".menu-item", has_text="Game Lines"))
        page.wait_for_selector(".game")
        clean(page)
        shot(page, "iphone-game-lines.png")
        tap_center(page, page.locator(".game-head").first)
        page.wait_for_selector(".game-more")
        text = clean(page)
        assert "Game model" in text
        shot(page, "iphone-game-lines-open.png", full=True)
        nfl = page.locator("[data-gl-sport=NFL]")
        if nfl.count():
            tap_center(page, nfl)
            page.wait_for_selector(".game")
            clean(page)
            shot(page, "iphone-game-lines-nfl.png")
        mlb = page.locator("[data-gl-sport=MLB]")
        assert mlb.count() == 0 or page.locator(".game, .empty").count() >= 1

        # Line movement
        nav(page, "More")
        tap_center(page, page.locator(".menu-item", has_text="Line movement"))
        page.wait_for_selector(".row-card")
        text = clean(page)
        assert "→" in text and "data unavailable" not in text
        shot(page, "iphone-line-movement.png")
        more = page.locator("[data-lm-more]")
        if more.count():
            n0 = page.locator(".row-card").count()
            tap_center(page, more)
            assert page.locator(".row-card").count() > n0
        tap_center(page, page.locator("[data-lm-sport=NFL]"))
        clean(page)
        shot(page, "iphone-line-movement-nfl.png")

        # Tracker: save the slip with a typed payout, grade by hand, import sheet, backup and restore
        nav(page, "Slip")
        page.fill("#slip-payout", "3")
        page.locator("#slip-payout").blur()
        page.wait_for_timeout(200)
        page.fill("#slip-stake", "2")
        page.locator("#slip-stake").blur()
        page.wait_for_timeout(200)
        tap_center(page, page.locator("[data-save-slip]"))
        nav(page, "More")
        tap_center(page, page.locator(".menu-item", has_text="Tracker"))
        page.wait_for_selector("[data-tk-open]")
        text = clean(page)
        assert "Slips W-L-P" in text and "0-0-0" in text
        tap_center(page, page.locator("[data-tk-open]").first)
        for i in range(page.locator("[data-tk-res$='|hit']").count()):
            tap_center(page, page.locator("[data-tk-res$='|hit']").nth(i))
        text = clean(page)
        assert "1-0-0" in text and "$4.00" in text, "an all-hit slip at 3x on $2 should net $4.00"
        shot(page, "iphone-tracker-slip.png", full=True)
        tap_center(page, page.locator("[data-tk-import]"))
        text = clean(page)
        assert "Imported" in text and "sheet snapshot" in text
        tap_center(page, page.locator("[data-tk-grade]"))
        clean(page)
        shot(page, "iphone-tracker.png")
        n_before = page.evaluate("() => JSON.parse(localStorage.getItem('slump.ledger')).length")
        with page.expect_download() as dl:
            tap_center(page, page.locator("[data-tk-backup]"))
        backup = Path("/tmp/gb48-phone/tracker-backup-test.json")
        dl.value.save_as(str(backup))
        data = __import__("json").loads(backup.read_text())
        assert data["kind"] == "tracker-backup" and len(data["slips"]) == n_before
        assert "token" not in backup.read_text().lower().replace("tokens", "")
        page.evaluate("() => localStorage.setItem('slump.ledger', '[]')")
        page.evaluate("() => window.SlumpApp.render()")
        page.locator("[data-tk-restore=merge]").set_input_files(str(backup))
        page.wait_for_function(f"() => JSON.parse(localStorage.getItem('slump.ledger')).length === {n_before}")
        text = clean(page)
        assert f"Merged {n_before} new slip" in text
        page.locator("[data-tk-restore=merge]").set_input_files(str(backup))
        page.wait_for_timeout(300)
        assert "Merged 0 new slip" in clean(page)
        shot(page, "iphone-tracker-restored.png")
        bad = Path("/tmp/gb48-phone/not-a-backup.json"); bad.write_text("hello")
        page.locator("[data-tk-restore=merge]").set_input_files(str(bad))
        page.wait_for_timeout(300)
        assert "not a tracker backup" in clean(page)

        # stale "(your text)" price labels are renamed to the book
        assert page.evaluate("() => window.SlumpApp.state.feed.props.every(p => Object.values(p.sides||{}).every(s => !s || !/your text/i.test(s.price_label||'')))")

        # Ask: app analysis first, Gemini (mocked) on top; the key never reaches the page text or the URL
        fake_key = "AIzaSyFAKEKEYFORTESTS0123456789wxyz"
        seen = []
        def gemini(route, request):
            seen.append((request.url, request.headers.get("x-goog-api-key")))
            if request.method == "GET":
                return route.fulfill(status=200, content_type="application/json", body='{"models":[{"name":"a"},{"name":"b"}]}')
            if "gemini-4-hydrogen" in request.url:
                return route.fulfill(status=404, content_type="application/json", body='{"error":{"status":"NOT_FOUND","message":"model not found"}}')
            if "fail-auth" in (request.post_data or ""):
                return route.fulfill(status=400, content_type="application/json", body='{"error":{"status":"INVALID_ARGUMENT","message":"API key not valid"}}')
            body = {"candidates": [{"content": {"parts": [{"text": "App numbers vs book odds:\n- Projection is from the app, unproven.\nBottom line:\nModels are unproven. Analysis only, nothing is placed."}]},
                    "groundingMetadata": {"groundingChunks": [{"web": {"title": "espn.com"}}], "webSearchQueries": ["76ers news"]}}]}
            return route.fulfill(status=200, content_type="application/json", body=__import__("json").dumps(body))
        page.route("https://generativelanguage.googleapis.com/**", gemini)
        console = []
        page.on("console", lambda m: console.append(m.text))
        nav(page, "More")
        tap_center(page, page.locator(".menu-item", has_text="Ask"))
        page.wait_for_selector("[data-ask-suggest]")
        text = clean(page)
        assert "app analysis" in text and "Add a Gemini key" in text
        tap_center(page, page.locator("[data-ask-suggest=safest-2]"))
        text = clean(page)
        assert "Safest 2-pick list" in text and "All hit (if independent)" in text and page.locator(".ai-text").count() == 0
        shot(page, "iphone-ask-nokey.png", full=True)
        nav(page, "More")
        tap_center(page, page.locator(".menu-item", has_text="Settings"))
        page.fill("#gemini-key", fake_key)
        tap_center(page, page.locator("[data-gem-save]"))
        text = clean(page)
        assert "Key saved" in text and "…wxyz" in text and fake_key not in page.content()
        tap_center(page, page.locator("[data-gem-test]"))
        page.wait_for_function("() => document.body.innerText.includes('Key works')")
        shot(page, "iphone-settings-gemini.png", full=True)
        nav(page, "Board")
        page.goto(BASE + "#/player/" + "NBA%7Cjayson%20tatum", wait_until="domcontentloaded")
        load_fixture(page)
        page.wait_for_selector("[data-ask-prop]")
        tap_center(page, page.locator("[data-ask-prop]").first)
        page.wait_for_selector(".ai-text", timeout=15000)
        text = clean(page)
        assert "Tatum" in text and "app analysis" in text and "Gemini + Search" in text and "espn.com" in text
        assert "EV —" in text or "EV +" in text or "EV -" in text
        shot(page, "iphone-ask-prop.png", full=True)
        posts = [u for u, k in seen if ":generateContent" in u]
        assert any("gemini-4-hydrogen" in u for u in posts) and any("gemini-2.5-flash-lite" in u for u in posts), posts
        assert all(k == fake_key for _, k in seen) and not any(fake_key in u for u, _ in seen)
        # a game line and a game's injuries
        tap_center(page, page.locator("[data-ask-gl]").first)
        page.wait_for_selector(".ai-text", timeout=15000)
        text = clean(page)
        assert "game-model chance" in text or "no model read" in text
        tap_center(page, page.locator("[data-ask-suggest=injuries]"))
        page.wait_for_timeout(400)
        text = clean(page)
        assert "injury report (ESPN)" in text or "no one listed" in text
        assert "Saquon" not in text, "NFL injuries leaked into an NBA game"
        shot(page, "iphone-ask-injuries.png", full=True)
        # Gemini refusal falls back to the app's analysis
        page.fill("#ask-q", "fail-auth Embiid points")
        tap_center(page, page.locator("[data-ask-run]"))
        page.wait_for_selector(".ask-card.warn", timeout=15000)
        text = clean(page)
        assert "isn't valid" in text and "app analysis" in text and fake_key not in page.content()
        assert not any(fake_key in c for c in console)
        nav(page, "More")
        tap_center(page, page.locator(".menu-item", has_text="Settings"))
        tap_center(page, page.locator("[data-gem-remove]"))
        assert "No key yet" in clean(page)
        assert page.evaluate("() => localStorage.getItem('slump.geminiKey')") is None

        # Model check
        nav(page, "More")
        tap_center(page, page.locator(".menu-item", has_text="Model check"))
        text = clean(page)
        assert "Graded picks" in text and "Calibration" in text and "unproven" in text and page.locator(".mc-col").count() >= 5
        shot(page, "iphone-model-check.png", full=True)

        # Trends
        nav(page, "More")
        tap_center(page, page.locator(".menu-item", has_text="Trends"))
        page.wait_for_selector(".tr-card, .empty")
        text = clean(page)
        assert "Minimum hit rate" in text and page.locator(".tr-card").count() >= 3, "no trends cards"
        shot(page, "iphone-trends.png")
        tap_center(page, page.locator("[data-tl-rate='90']"))
        tap_center(page, page.locator("[data-tl-angle='h2h']"))
        clean(page)
        tap_center(page, page.locator("[data-tl-sport='NFL']"))
        text = clean(page)
        assert "Pace: data unavailable for NFL" in text
        shot(page, "iphone-trends-nfl.png")
        tap_center(page, page.locator("[data-tl-sport='NBA']"))
        tap_center(page, page.locator("[data-tl-rate='50']"))
        tap_center(page, page.locator(".tr-player").first)
        assert page.locator(".side-btn").count() >= 2, "trend player link did not open the player"

        # Cheat sheets
        nav(page, "More")
        tap_center(page, page.locator(".menu-item", has_text="Cheat sheets"))
        text = clean(page)
        assert "Prop streaks" in text
        shot(page, "iphone-cheats-streaks.png")
        tap_center(page, page.locator("[data-cs-tab='dvp']"))
        text = clean(page)
        assert "allowed to" in text and page.locator(".log tbody tr").count() >= 25
        shot(page, "iphone-cheats-dvp.png")
        tap_center(page, page.locator("[data-cs-tab='soft']"))
        clean(page)
        shot(page, "iphone-cheats-soft.png")
        tap_center(page, page.locator("[data-cs-tab='gaps']"))
        assert "data unavailable" in clean(page)

        # Calculators: typed math only, outputs update while typing
        nav(page, "More")
        tap_center(page, page.locator(".menu-item", has_text="Calculators"))
        text = clean(page)
        assert "Odds converter" in text and "Hedge" in text
        page.fill("[data-calc=conv_v]", "-110")
        out = page.locator("[data-calc-out=conv]").inner_text()
        assert "1.909" in out and "52.4%" in out, out
        page.fill("[data-calc=par_legs]", "-110, -110")
        page.fill("[data-calc=par_stake]", "10")
        out = page.locator("[data-calc-out=par]").inner_text()
        assert "$36.45" in out and "+264" in out, out
        page.fill("[data-calc=ev_prob]", "60")
        page.fill("[data-calc=ev_odds]", "-110")
        assert "+14.5%" in page.locator("[data-calc-out=ev]").inner_text() or "14.5" in page.locator("[data-calc-out=ev]").inner_text()
        page.fill("[data-calc=dv_odds]", "-120, +100")
        assert "Mul" in page.locator("[data-calc-out=dv]").inner_text()
        page.fill("[data-calc=roi_st]", "100"); page.fill("[data-calc=roi_ret]", "90")
        assert "-10.0%" in page.locator("[data-calc-out=roi]").inner_text()
        assert page.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 1")
        shot(page, "iphone-calculators.png", full=True)
        page.reload(wait_until="domcontentloaded"); load_fixture(page)
        assert page.input_value("[data-calc=conv_v]") == "-110", "calculator inputs should persist"

        # Game-line legs on the slip + typed payout table
        nav(page, "More")
        tap_center(page, page.locator(".menu-item", has_text="Game Lines"))
        tap_center(page, page.locator("[data-gl-open]").first)
        tap_center(page, page.locator("[data-toggle-gl*='|spread|']").first)
        tap_center(page, page.locator("[data-toggle-gl*='|total|over']").first)
        nav(page, "Slip")
        text = clean(page)
        assert page.locator(".leg").count() >= 3, text
        assert "game line" in text and "chance — (type the payout)" in text
        # book without a table: chance and EV stay "—" even with a typed multiplier
        tap_center(page, page.locator("[data-set-book='Onyx Odds']"))
        page.fill("#slip-payout", "3"); page.locator("#slip-payout").blur(); page.wait_for_timeout(200)
        text = clean(page)
        rows = page.locator(".summary .row").all_inner_texts()
        assert any("All-hit chance" in r and "—" in r for r in rows), rows
        assert any("EV if that payout is real" in r and "—" in r for r in rows), rows
        assert any("Multiplier used" in r and "3×" in r for r in rows), rows
        assert "A game-line leg has no chance" in text
        shot(page, "iphone-slip-gamelines.png", full=True)
        # typed payout table: saved on the phone, used for the multiplier
        page.fill("#slip-payout", ""); page.locator("#slip-payout").blur(); page.wait_for_timeout(200)
        tap_center(page, page.locator("[data-pay-edit]"))
        page.fill("[data-pay-field=power-3]", "5.5")
        page.fill("[data-pay-field=flex-3]", "3:2.25, 2:1.25")
        shot(page, "iphone-payout-editor.png", full=True)
        tap_center(page, page.locator("[data-pay-save]"))
        n_legs = page.locator(".leg").count()
        text = clean(page)
        if n_legs == 3:
            assert "Your table has 5.5× for 3 legs" in text
        assert page.evaluate("() => JSON.parse(localStorage.getItem('slump.userPayouts'))['Onyx Odds'].power['3']") == 5.5
        # save to tracker keeps game legs readable and pending
        tap_center(page, page.locator("[data-save-slip]"))
        nav(page, "More")
        tap_center(page, page.locator(".menu-item", has_text="Tracker"))
        tap_center(page, page.locator("[data-tk-open]").first)
        text = clean(page)
        assert "Over" in text and "Pending" in text
        saved_slip = page.evaluate("() => JSON.parse(localStorage.getItem('slump.ledger')).pop()")
        assert any(l["stat"] in ("SPREAD", "GAME_TOTAL") and l["est"] is None for l in saved_slip["legs"]), saved_slip
        page.evaluate("() => { const u = JSON.parse(localStorage.getItem('slump.userPayouts')); delete u['Onyx Odds']; localStorage.setItem('slump.userPayouts', JSON.stringify(u)); }")
        # feed rows that were hand-typed as slip legs are removed by Clear
        nav(page, "Slip")
        tap_center(page, page.locator("[data-clear-slip]"))

        nav(page, "More")
        tap_center(page, page.locator(".menu-item", has_text="Settings"))
        text = clean(page)
        assert "GitHub token" in text and "Contents: Read" in text
        shot(page, "iphone-settings.png")

        nav(page, "Board")
        tap_center(page, page.locator(".filters-row [data-tbl-open]"))
        page.wait_for_selector(".tbl-drawer")
        shot(page, "iphone-filters.png")
        tap_center(page, page.locator("[data-tbl-close]").first)
        tap_center(page, page.locator("[data-board-view='cards']"))
        ctx.close()

        desk = browser.new_context(**DESKTOP)
        d = desk.new_page()
        d.on("pageerror", lambda e: errors.append(str(e)))
        d.goto(BASE, wait_until="domcontentloaded")
        load_fixture(d)
        d.wait_for_selector(".card")
        clean(d)
        shot(d, "desktop-board.png")
        d.goto(BASE + "#/lab", wait_until="domcontentloaded")
        load_fixture(d)
        d.locator("[data-lab-tab=shots]").click()
        clean(d)
        shot(d, "desktop-lab-shots.png")
        desk.close()
        browser.close()
        if errors:
            raise SystemExit("page errors: " + " | ".join(errors))
        print("test_phone_app ok")


if __name__ == "__main__":
    main()
