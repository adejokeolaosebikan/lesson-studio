"""Read-only layout checks against a development server (worker Playwright, Chrome).

Run python web/scripts/check-responsive.py http://localhost:3000 for public
and bundled dev-preview pages. --workspace requires a signed-in test workspace
with lessons, optionally via --storage-state. Use only synthetic data for
--screenshots. --editor and --library accept local paths to a fixture with a
loaded cut and to a single-version VideoLibrary respectively.
"""

import argparse
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


SIZES = [(320, 568), (390, 844), (768, 1024), (1024, 768), (1440, 940)]
BOUNDARIES = [(568, 320), (739, 800), (740, 800), (900, 600), (912, 600),
              (959, 720), (960, 720), (1099, 700), (1100, 700), (1920, 1080)]


def fit(page, path):
    width = page.evaluate("document.documentElement.scrollWidth")
    assert width <= page.viewport_size["width"], (path, page.viewport_size, width)


def resize(page, size):
    page.set_viewport_size(dict(zip(("width", "height"), size)))
    page.evaluate("new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")


def workspace(page, path):
    link = page.locator('[data-tour="nav-lessons"]')
    expect(link).to_be_visible()
    assert link.evaluate("""a => a.offsetHeight >= 44 && a.innerText.includes('Lessons')
        && getComputedStyle(a.querySelector('span')).opacity === '1'""")
    expect(page.locator(".studio-nav a[aria-current]:visible")).to_have_count(1)
    if path == "/new" and page.viewport_size["height"] >= 568:
        box = page.locator('textarea[name="prompt"]').bounding_box()
        assert box["y"] + box["height"] < page.viewport_size["height"], box
    page.evaluate("window.scrollTo(0, document.body.scrollHeight)")
    assert page.locator(".studio-page footer a").last.evaluate("""a => {
        const nav = document.querySelector('.studio-nav nav')
        const bottom = getComputedStyle(nav).position === 'fixed'
            ? nav.getBoundingClientRect().top : innerHeight
        return a.getBoundingClientRect().bottom <= bottom + 1
    }"""), (path, page.viewport_size)
    page.evaluate("window.scrollTo(0, 0)")


def interactions(page, path, sizes):
    if path == "/lessons":
        field = page.get_by_label("Search lessons")
        field.fill("unmatched" * 20)
        expect(page.get_by_role("heading", name="0 results")).to_be_visible()
        for size in reversed(sizes):
            resize(page, size)
            fit(page, path)
            expect(field).to_have_value("unmatched" * 20)
        field.press("Escape")
        expect(field).to_be_focused()
        expect(page.locator(".lesson-row").first).to_be_visible()
    elif path == "/dev-preview/template-form":
        resize(page, SIZES[0])
        page.get_by_role("button", name="Choose colours and fonts").click()
        name = page.get_by_label("Template name")
        name.fill("Narrow screen test")
        fit(page, path)
        page.get_by_role("button", name="Preview", exact=True).click()
        page.get_by_role("button", name="Back to settings").click()
        expect(name).to_have_value("Narrow screen test")
        fit(page, path)
    elif path == "/dev-preview/slides-editor":
        resize(page, SIZES[0])
        page.get_by_role("combobox", name="Zoom", exact=True).select_option("50")
        page.locator('.slides-workbench__stage [data-el="heading"]').first.tap()
        tools = page.get_by_role("toolbar", name="Text formatting")
        ask = tools.get_by_role("button", name="Ask the AI about this")
        ask.tap()
        expect(page.get_by_label("What should change?")).to_be_focused()
        page.keyboard.press("Escape")
        expect(ask).to_be_focused()
        page.keyboard.press("Escape")
        expect(page.get_by_role("button", name="Add slide", exact=True)).to_have_count(1)
        toggle = page.get_by_role("button", name="Properties panel")
        assert toggle.bounding_box()["height"] >= 44
        toggle.click()
        expect(toggle).to_have_attribute("aria-expanded", "false")
        toggle.click()
        page.get_by_role("button", name="Slide 4: Recap").click()
        expect(page.get_by_label("Slide title", exact=True)).to_have_value("Recap")
        fit(page, path)
    elif path == "/login":
        page.get_by_role("button", name="Show password").click()
        expect(page.get_by_label("Password", exact=True)).to_have_attribute("type", "text")


def tour(page, base):
    resize(page, SIZES[0])
    page.goto(base + "/?tour=1")
    page.add_style_tag(content="nextjs-portal { display:none!important }")
    dialog = page.get_by_role("dialog", name="Quick tour")
    forward = dialog.get_by_role("button", name="Next")
    expect(forward).to_be_focused()
    for size in [(568, 320), (320, 568), (768, 1024), (1440, 940)]:
        resize(page, size)
        expect(forward).to_be_in_viewport(ratio=1)
        assert forward.bounding_box()["height"] >= 44
        forward.press("Enter")
    page.keyboard.press("Escape")
    expect(dialog).to_have_count(0)
    print("Tour forward focus, rotation, 44px target and Escape passed")


def check(browser, options):
    public = ["/login", "/signup", "/terms", "/privacy", "/dev-preview/first-visit",
              "/dev-preview/template-form", "/dev-preview/slides-editor", "/dev-preview/status"]
    private = ["/", "/lessons", "/new", "/templates", "/templates/new", "/profile",
               "/profile/writing-model", "/notifications", "/usage"] if options.workspace else []
    sizes = SIZES + (BOUNDARIES if options.fresh else [])
    for path in public + private + list(filter(None, [options.editor, options.library])):
        page = browser.new_page(storage_state=options.storage_state if path in private else None,
                                has_touch=True, reduced_motion="reduce" if options.fresh else "no-preference")
        page.set_default_timeout(10000)
        errors = []
        page.on("pageerror", lambda err: errors.append(str(err)))
        page.add_init_script('localStorage.setItem("lesson-studio-tour-done","1")')
        response = page.goto(options.base + path, timeout=30000)
        assert response.ok and urlsplit(page.url).path == path, (path, response.status, page.url)
        page.add_style_tag(content="nextjs-portal { display:none!important }")
        page.evaluate("document.fonts.ready")
        if path in (options.editor, options.library):
            video = page.locator("video").first
            video.evaluate("v => { v.preload = 'auto'; v.currentTime = 1.5 }")
            page.wait_for_function("document.querySelector('video').readyState >= 2 && !document.querySelector('video').seeking")
        for size in sizes:
            resize(page, size)
            fit(page, path)
            if path in private:
                workspace(page, path)
            if path == options.library:
                expect(page.get_by_role("link", name="Download MP4")).to_have_count(1)
            if path == options.editor:
                assert page.locator(".cut .transport").evaluate(
                    "e => e.getBoundingClientRect().bottom <= innerHeight + 1"), size
            if options.screenshots and size in SIZES:
                page.screenshot(path=options.screenshots / f'{path.strip("/").replace("/", "-").removeprefix("dev-preview-") or "home"}{size[0]}.png',
                                animations="disabled")
        interactions(page, path, sizes)
        if path == "/":
            if page.locator(".resume-card").count():
                resize(page, SIZES[0])
                page.locator(".resume-card").first.click()
                expect(page.locator("#lesson-work")).to_be_focused()
                offset = page.locator("#lesson-work").bounding_box()["y"]
                assert offset <= 20 or page.evaluate("innerHeight + scrollY >= document.body.scrollHeight - 1")
                print("Resume focused workspace at y", round(offset))
            tour(page, options.base)
        assert not errors, (path, errors)
        print("PASS", path, len(sizes), "sizes", flush=True)
        page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("base", type=lambda value: value.rstrip("/"))
    parser.add_argument("--screenshots", type=Path)
    parser.add_argument("--storage-state", type=Path)
    parser.add_argument("--workspace", action="store_true")
    parser.add_argument("--fresh", action="store_true")
    parser.add_argument("--editor")
    parser.add_argument("--library")
    args = parser.parse_args()
    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel="chrome")
        check(chrome, args)
        chrome.close()
