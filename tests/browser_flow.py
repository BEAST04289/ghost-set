"""The invite and share-back journey in a real browser, as two separate friends.

    pip install playwright && playwright install chromium
    python tests/browser_flow.py [screenshot-folder]
"""
import os
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parent.parent
SHOTS = Path(sys.argv[1] if len(sys.argv) > 1 else ROOT / "screenshots")
BASE = "http://localhost:8765/"
PHONE = {"viewport": {"width": 390, "height": 844}, "device_scale_factor": 2, "is_mobile": True, "has_touch": True}
# Stands in for the phone's own share sheet, which a test browser does not have.
SHARE_STUB = "window.shared = []; navigator.share = async (data) => { window.shared.push(data); };"


def shot(page, name):
    page.wait_for_timeout(450)  # let the entry animations finish
    page.screenshot(path=SHOTS / f"{name}.png")


def friend(browser, errors, native=False, **extra):
    context = browser.new_context(**{**PHONE, **extra})
    context.grant_permissions(["clipboard-read", "clipboard-write"], origin=BASE.rstrip("/"))
    context.add_init_script(SHARE_STUB if native else "Object.defineProperty(navigator, 'share', { value: undefined });")
    page = context.new_page()
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: m.type == "error" and "api/coach" not in m.text and errors.append(m.text))
    return context, page


def button(page, name):
    return page.get_by_role("button", name=name, exact=True)


def journey(browser):
    errors = []
    _, asha = friend(browser, errors)
    asha.goto(BASE)
    expect(asha.locator("h1")).to_have_text("Move together, whenever you’re free.")
    expect(button(asha, "Add a friend")).to_be_in_viewport()
    expect(button(asha, "Start solo")).to_be_in_viewport()
    assert "Riya" not in asha.locator("body").inner_text()
    shot(asha, "1-first-visit")

    # Keyboard and screen readers: the page behind the sheet is off, focus comes back.
    button(asha, "Add a friend").click()
    assert asha.evaluate("document.getElementById('screen').inert && document.getElementById('nav').inert")
    asha.keyboard.press("Escape")
    expect(button(asha, "Add a friend")).to_be_focused()

    button(asha, "Add a friend").click()
    asha.get_by_label("Name your friend will see").fill("Shaurya")
    shot(asha, "2-add-a-friend")
    button(asha, "Copy link").click()
    expect(asha.locator("#toast")).to_have_text("Link copied")
    invite = asha.evaluate("navigator.clipboard.readText()")
    assert invite.startswith(BASE + "#s=")
    shot(asha, "3-sharing")

    # Opening your own link.
    asha.goto(invite)
    expect(asha.locator("#toast")).to_contain_text("your own link")
    assert asha.evaluate("Object.keys(state.board).length") == 0

    # The second friend: a separate browser with a phone share sheet.
    ben_context, ben = friend(browser, errors, native=True)
    ben.goto(invite)
    expect(ben.locator("h1")).to_have_text("Shaurya invited you.")
    expect(button(ben, "Start the set")).to_be_in_viewport()
    expect(button(ben, "Share back with Shaurya")).to_be_in_viewport()
    shot(ben, "4-received-invitation")
    ben.reload()
    expect(ben.locator("h1")).to_have_text("Shaurya invited you.")
    assert ben.evaluate("state.inbox.length") == 1 and ben.evaluate("state.steps") == 0

    button(ben, "Share back with Shaurya").click()
    ben.get_by_label("Name your friend will see").fill("Aditi")
    shot(ben, "5-share-back")
    ben.get_by_label("Name your friend will see").press("Enter")
    expect(ben.locator("#toast")).to_contain_text("When Shaurya opens your link")
    reply = ben.evaluate("window.shared[0].url")

    expect(asha.locator("#toast")).not_to_have_class("show", timeout=6000)
    asha.goto(reply)
    expect(asha.locator("h1")).to_have_text("Aditi shared back.")
    asha.locator("#nav button", has_text="Trail").click()
    asha.get_by_role("tab", name="Friends").click()
    expect(asha.locator(".rank", has_text="Aditi")).to_be_visible()
    asha.reload()
    assert asha.evaluate("Object.keys(state.board).join()") == "Aditi"

    # Ben really does the set, then sends a real result back.
    ben.evaluate("window.SPEED = 30")
    button(ben, "Start the set").click()
    expect(button(ben, "Share back with Shaurya")).to_be_visible(timeout=30000)
    assert ben.evaluate("state.steps") > 0
    button(ben, "Share back with Shaurya").click()
    result_link = ben.evaluate("""() => new URL(document.querySelector('#sheet a').href).searchParams.get('text').split(' ').pop()""")
    asha.goto(result_link)
    expect(asha.locator("h1")).to_have_text("Aditi shared back.")
    assert asha.evaluate("state.shared.Aditi") > 0
    asha.locator("#nav button", has_text="Trail").click()
    asha.get_by_role("tab", name="Friends").click()
    expect(asha.locator(".rank", has_text="Aditi")).to_contain_text("1 day")
    expect(asha.locator("#toast")).not_to_have_class("show", timeout=6000)
    shot(asha, "6-friends-board")
    asha.locator("#nav button", has_text="Today").click()

    # Offline: the saved app still opens, link and all.
    ben.evaluate("navigator.serviceWorker.ready.then(() => 1)")
    ben.reload()
    ben.wait_for_load_state("networkidle")
    ben_context.set_offline(True)
    ben.reload()
    expect(ben.locator("#screen h1")).to_be_visible()
    assert ben.evaluate("Object.keys(state.board).join()") == "Shaurya"
    ben_context.set_offline(False)

    # Smallest common phone, reduced motion, longest names.
    _, tiny = friend(browser, errors, viewport={"width": 320, "height": 568}, reduced_motion="reduce")
    tiny.goto(BASE)
    expect(button(tiny, "Add a friend")).to_be_in_viewport(ratio=1)
    shot(tiny, "small-first-visit")
    long_link = asha.evaluate("setLink({from: 'WWWWWWWWWWWWWWWW', moves: [['march', 15, 10]], invite: true, paced: true, t: 0})")
    asha.evaluate("state.id = 'someoneelse'")
    tiny.goto(long_link)
    expect(tiny.locator("h1")).to_contain_text("WWWWWWWWWWWWWWWW")
    assert tiny.evaluate("document.getElementById('screen').scrollWidth <= document.getElementById('screen').clientWidth")
    expect(button(tiny, "Start the set")).to_be_in_viewport(ratio=1)
    shot(tiny, "small-long-name")
    button(tiny, "Share back with WWWWWWWWWWWWWWWW").click()
    shot(tiny, "small-sheet")
    expect(button(tiny, "Copy link")).to_be_in_viewport(ratio=1)

    assert not errors, errors


def main():
    SHOTS.mkdir(parents=True, exist_ok=True)
    server = subprocess.Popen([sys.executable, str(ROOT / "dev_server.py")], env={**os.environ, "PORT": "8765"},
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(50):
            try:
                urllib.request.urlopen(BASE, timeout=1)
                break
            except OSError:
                time.sleep(0.1)
        with sync_playwright() as p:
            browser = p.chromium.launch()
            journey(browser)
            browser.close()
    finally:
        server.terminate()
    print("PASS two friends: invite, share back, board, real set, refresh, offline, small screen")


if __name__ == "__main__":
    main()
