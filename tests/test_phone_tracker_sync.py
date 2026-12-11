"""Phone tracker sync (1.8.5): slips save here first, merge with the shared tracker file on the private data branch
(GitHub Contents API, mocked here), queue offline, pull on a second phone, removals travel, read-only token explained.
Needs the local static server on 8520 (python3 -m http.server 8520 from the repo root)."""
from __future__ import annotations

import base64
import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_phone_app import BASE, IPHONE  # noqa: E402


def leg(p):
    return {"sport": "NBA", "pk": p, "player": p, "team": "MIA", "opp": None, "stat": "PTS", "line": 20.5, "side": "over",
            "date": "2026-12-10", "actual": None, "result": "pending"}


def slip(i, created, **o):
    d = {"id": i, "date": "2026-12-10", "app": "Chalkboard", "type": "power", "stake": 5, "mult": 5, "created": created, "legs": [leg("a"), leg("b")]}
    d.update(o)
    return d


class Hub:
    """Fake GitHub Contents endpoint for data/tracker/ledger.json (shared by every phone in the test)."""
    def __init__(self):
        self.sha = None; self.text = None; self.puts = 0; self.perm = "write"; self.down = False; self.bodies = []

    def attach(self, page):
        def route(r):
            req = r.request
            h = {"access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,PUT,OPTIONS"}
            if "contents/data/tracker/ledger.json" not in req.url:
                return r.fulfill(status=404, headers=h, body="{}")
            if req.method == "OPTIONS":
                return r.fulfill(status=204, headers=h)
            if self.down:
                return r.abort("internetdisconnected")
            if req.method == "GET":
                if not self.sha:
                    return r.fulfill(status=404, headers=h, body="{}")
                return r.fulfill(status=200, headers=h, content_type="application/json",
                                 body=json.dumps({"sha": self.sha, "content": base64.b64encode(self.text.encode()).decode()}))
            self.bodies.append(req.post_data)
            b = json.loads(req.post_data)
            if self.perm == "read":
                return r.fulfill(status=403, headers=h, body="{}")
            if (self.sha or None) != b.get("sha"):
                return r.fulfill(status=409, headers=h, body="{}")
            self.text = base64.b64decode(b["content"]).decode(); self.puts += 1; self.sha = f"s{self.puts}"
            r.fulfill(status=200, headers=h, content_type="application/json", body="{}")
        page.route("https://api.github.com/**", route)

    def ids(self):
        return [s["id"] for s in json.loads(self.text)["slips"]] if self.text else []


def phone(b, hub, seed):
    ctx = b.new_context(**IPHONE)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("dialog", lambda d: d.accept())
    PAGES.append(page)
    hub.attach(page)
    page.goto(BASE, wait_until="domcontentloaded")
    page.evaluate("(s) => { localStorage.clear(); localStorage.setItem('slump.githubToken', 'tok'); if (s) localStorage.setItem('slump.ledger', JSON.stringify(s)); }", seed)
    page.reload(wait_until="domcontentloaded")
    page.wait_for_function("() => window.SlumpApp && window.SlumpApp.loadFeedObject")
    page.evaluate("() => window.SlumpApp.loadFeedObject({ board_date: '2026-12-10', props: [], games: [], players: {}, tracker: { rows: [] } })")
    return ctx, page, errors


def open_tracker(page):
    page.goto(BASE + "#/more")
    page.wait_for_selector(".menu-item")
    page.locator(".menu-item").filter(has_text="Tracker").first.tap()
    page.wait_for_selector("#tk-sync")


def ledger(page):
    return page.evaluate("() => JSON.parse(localStorage.getItem('slump.ledger') || '[]')")


PAGES = []


def wait_until(fn, ms=15000):
    # pump the browser's events (route handlers run there) while polling
    for _ in range(ms // 200):
        if fn():
            return True
        PAGES[0].wait_for_timeout(200)
    return False


def main():
    hub = Hub()
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx1, p1, e1 = phone(b, hub, [slip("CB-1", "2026-12-01T10:00:00Z"), slip("CB-2", "2026-12-02T10:00:00Z")])
        assert wait_until(lambda: hub.ids() == ["CB-1", "CB-2"]), "existing slips did not migrate to the shared file: %r" % hub.ids()
        assert "tok" not in (hub.text or "") and json.loads(hub.bodies[0])["branch"] == "data"
        open_tracker(p1)
        assert wait_until(lambda: "Synced" in p1.inner_text("#tk-sync")), p1.inner_text("#tk-sync")

        # second phone with one of the same slips and one new: merged, no duplicates
        ctx2, p2, e2 = phone(b, hub, [slip("CB-2", "2026-12-02T10:00:00Z"), slip("CB-3", "2026-12-03T10:00:00Z")])
        assert wait_until(lambda: sorted(s["id"] for s in ledger(p2)) == ["CB-1", "CB-2", "CB-3"]), [s["id"] for s in ledger(p2)]
        assert wait_until(lambda: hub.ids() == ["CB-1", "CB-2", "CB-3"]), hub.ids()

        # offline: save on phone 2 (edit a payout) is kept locally and queued
        open_tracker(p2)
        hub.down = True
        p2.evaluate("() => { const xs = JSON.parse(localStorage.getItem('slump.ledger')); xs[0].payout = 25; Tracker.store(xs); }")
        p2.tap("[data-tk-sync]")
        assert wait_until(lambda: "waiting to sync" in p2.inner_text("#tk-sync").lower()), p2.inner_text("#tk-sync")
        assert [s.get("payout") for s in ledger(p2)][0] == 25
        hub.down = False
        p2.tap("[data-tk-sync]")
        assert wait_until(lambda: any(s.get("payout") == 25 for s in json.loads(hub.text)["slips"])), "queued edit never synced"

        # phone 1 refresh picks the edit up; a removal on phone 1 reaches phone 2
        p1.tap("[data-tk-sync]")
        assert wait_until(lambda: any(s.get("payout") == 25 for s in ledger(p1)))
        p1.evaluate("() => Tracker.store(Tracker.load().filter((s) => s.id !== 'CB-1'))")
        p1.tap("[data-tk-sync]")
        assert wait_until(lambda: "CB-1" not in hub.ids())
        p2.tap("[data-tk-sync]")
        assert wait_until(lambda: "CB-1" not in [s["id"] for s in ledger(p2)]), "removal did not reach the other phone"

        # a read-only token says what to do and keeps the slips
        hub.perm = "read"
        p2.evaluate("() => { const xs = JSON.parse(localStorage.getItem('slump.ledger')); xs[0].notes = 'x'; Tracker.store(xs); }")
        p2.tap("[data-tk-sync]")
        assert wait_until(lambda: "Contents: Read and write" in p2.inner_text("#tk-sync")), p2.inner_text("#tk-sync")
        assert not (e1 or e2), (e1, e2)
        b.close()
    print("test_phone_tracker_sync ok")


if __name__ == "__main__":
    main()
