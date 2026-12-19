"""Opt-in production browser and real speech check. Run after building web/."""
import hashlib
import io
import json
import os
from pathlib import Path
import secrets
import socket
import sqlite3
import subprocess
import sys
import tempfile
import time
from urllib.request import urlopen
import uuid
import zipfile

from playwright.sync_api import sync_playwright

WEB = Path(__file__).resolve().parents[2] / "web"
FRESH = "--fresh" in sys.argv
QWEN = "--qwen" in sys.argv
ROOT = Path(tempfile.mkdtemp(prefix="lesson-cut-"))
print("Evidence", ROOT, flush=True)


def seed(db):
    user, lesson = str(uuid.uuid4()), str(uuid.uuid4())
    token = secrets.token_hex()
    db.execute("INSERT INTO accounts(id,email,password_hash,approved) VALUES(?,?,?,1)", (user, "editor@example.test", "x"))
    db.execute("INSERT INTO sessions VALUES(?,?,?)", (hashlib.sha256(token.encode()).hexdigest(), user, int(time.time()+3600)*1000))
    plan = dict(title="Review a shared draft", objective="Review a draft.", approved=True, sections=[
        dict(heading="Review a shared draft", design="cover", points=["Choose the line that needs attention"],
             narration="Start with a shared draft. Choose one sentence."),
        dict(heading="Leave a clear comment", design="steps", points=[],
             cards=[dict(title="Suggest", body="Suggest a change.", items=[]), dict(title="Check", body="Check the result.", items=[])],
             narration="Suggest a change. Then check the result.")])
    body = dict(stage="video", title=plan["title"], plan=plan, plan_rev=1,
                settings=dict(speed="normal", durationSec=30, captions=True))
    if QWEN:
        body["settings"]["voice"] = "qwen_ryan"
    db.execute("INSERT INTO lessons VALUES(?,?,?,datetime('now'),datetime('now'))", (lesson, user, json.dumps(body)))
    db.commit()
    return lesson, token, plan


def render(db, count):
    for _ in range(240):
        videos = db.execute("SELECT body FROM entries WHERE kind='video' ORDER BY rowid").fetchall()
        failure = db.execute("SELECT body FROM entries WHERE kind='job' AND state='error'").fetchone()
        assert not failure, json.loads(failure[0])["message"]
        if len(videos) == count:
            item = json.loads(videos[-1][0])
            print("Video", count, item["seconds"], item["voice"], flush=True)
            for chapter in item["chapters"]:
                words = chapter["words"]
                assert words and max(chapter["peaks"]) > 0
                assert all(chapter["start"] <= w["start"] < w["end"] <= chapter["end"] for w in words)
                print(chapter["start"], chapter["end"], chapter["voice"], chapter["estimated"], words, flush=True)
            return item
        time.sleep(1)
    raise AssertionError("Video never arrived")


def exercise(page, origin, db):
    lesson, token, plan = seed(db)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("response", lambda r: print("HTTP", r.status, r.url) if r.status >= 400 else None)
    page.context.add_cookies([dict(name="studio_session", value=token, url=origin)])
    page.set_default_timeout(12000)
    page.goto(origin + "/lessons/" + lesson, wait_until="networkidle")
    button = lambda text: page.get_by_role("button", name=text, exact=True)
    assert not page.get_by_text("Edit video", exact=True).count()
    expected = "qwen_ryan" if QWEN else "af_heart"
    assert page.locator('input[name="voice"]:checked').input_value() == expected
    page.set_viewport_size({"width": 1440, "height": 900})
    page.locator('[role="radiogroup"]').screenshot(path=ROOT / "picker.png")
    button("Make the video").click()
    first = render(db, 1)
    assert first["voice"] == expected
    media = ROOT / "videos" / first["storage_path"]
    before = media.read_bytes()
    page.goto(origin + "/lessons/" + lesson + "?step=review", wait_until="networkidle")
    page.set_viewport_size({"width": 1440, "height": 900})
    page.screenshot(path=ROOT / "review.png", full_page=True)
    page.get_by_text("Edit video", exact=True).click()
    page.wait_for_selector(".wave")
    page.wait_for_function("document.querySelector('.cut video').readyState >= 2")
    for width in ([768, 1920, 390, 1440] if FRESH else [390, 1440]):
        page.set_viewport_size({"width": width, "height": 900})
        page.wait_for_timeout(250)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert page.locator(".cut").count() == 1
        page.screenshot(path=ROOT / f"editor-{width}.png", full_page=True)
    button("Play original").click()
    page.wait_for_function("document.querySelector('.cut video').currentTime > 1.4")
    button("Pause").click()
    button("Zoom in").click()
    button("Zoom out").click()
    button("Media").click()
    page.evaluate("""async () => {
           const clipboardData = new DataTransfer();
           const canvas = document.createElement("canvas");
           const ctx = canvas.getContext("2d");
           for (const color of ["blue", "green"]) {
               ctx.fillStyle = color;
               ctx.fillRect(0, 0, 255, 128);
               const blob = await new Promise(resolve => canvas.toBlob(resolve));
               clipboardData.items.add(new File([blob], color + ".png", {type: "image/png"}));
           }
           document.dispatchEvent(new ClipboardEvent("paste", {clipboardData, bubbles: true}));
       }""")
    button("Remove picture").first.wait_for()
    page.wait_for_function("!document.querySelector('.cut .panel input[type=file]').matches(':disabled')")
    assert button("Remove picture").count() == 2
    button("Undo").click()
    assert button("Remove picture").count() == 0
    print("Two images pasted, then removed together with one undo.", flush=True)
    button("Voice").click()
    if FRESH:
        page.get_by_label("Playhead").press("End")
        page.get_by_text("Closing card · Editing", exact=False).first.wait_for()
        button("Previous scene").click()
        button("Choose").click()
        assert page.locator(".cut textarea").input_value() == "Choose"
        button("Cancel").click()
        button("Media").click()
        page.locator(".cut input[type=file]").set_input_files(ROOT / "editor-390.png")
        button("Remove picture").wait_for()
        button("Remove picture").click()
        button("Voice").click()
        print("Closing card, word click and media round-trip passed", flush=True)
    bounds = page.locator(".wave").bounding_box()
    words = first["chapters"][0]["words"]
    duration = page.get_by_label("Original video").evaluate("v=>v.duration")
    x = lambda t: bounds["x"] + t / duration * bounds["width"]
    page.mouse.move(x(words[-3]["start"]+.03), bounds["y"]+15)
    page.mouse.down()
    page.mouse.move(x(words[-1]["end"]-.03), bounds["y"]+15, steps=10)
    page.mouse.up()
    area = page.locator(".cut textarea")
    assert area.input_value() == "Choose one sentence.", area.input_value()
    page.get_by_label("Level", exact=True).press("ArrowDown")
    page.get_by_label("Pitch", exact=True).press("ArrowUp")
    page.screenshot(path=ROOT / "selection.png")
    area.fill("Pick one sentence.")
    button("Replace passage").click()
    button("Undo").click()
    assert area.input_value().endswith("Choose one sentence.")
    button("Redo").click()
    assert area.input_value() == "Start with a shared draft. Pick one sentence."
    page.get_by_label("Pitch", exact=True).press("ArrowUp")
    page.get_by_label("Pace", exact=True).press("ArrowDown")
    button("Preview scene audio").click()
    page.get_by_label("Scene audition").wait_for(timeout=185000)
    assert page.locator(".cut audio").evaluate("a=>a.src.startsWith('blob:')")
    button("Next scene").click()
    button("Tweaks").click()
    page.get_by_label("Shake", exact=True).press("ArrowUp")
    page.get_by_label("Opening sound").select_option("chime")
    page.screenshot(path=ROOT / "tweaks.png")
    button("Mix").click()
    page.get_by_label("Music", exact=True).press("ArrowDown")
    button("Voice").click()
    button("Record").click()
    button("Stop").wait_for()
    assert button("Export new video").is_disabled()
    page.wait_for_timeout(600)
    button("Stop").click()
    button("Cancel").click()
    picker = page.locator(".cut input[type=file]")
    picker.set_input_files({"name": "bad.wav", "mimeType": "audio/wav", "buffer": b"not sound"})
    page.get_by_text("Choose readable audio", exact=False).wait_for()
    page.screenshot(path=ROOT / "bad-take.png")
    picker.set_input_files(ROOT / "work" / lesson / "voice2.wav")
    button("Use this recording").click()
    button("Use the AI voice").wait_for()
    page.get_by_label("Reduce noise").check()
    button("Save draft").click()
    page.get_by_text("Draft saved", exact=True).wait_for()
    page.reload(wait_until="networkidle")
    assert area.input_value().endswith("Pick one sentence.")
    button("Next scene").click()
    button("Use the AI voice").wait_for()
    button("Export new video").click()
    page.wait_for_url("**/lessons/**?step=review")
    second = render(db, 2)
    assert second["chapters"][0]["voice"] == expected
    assert second["chapters"][1]["voice"] == "Your own voice"
    assert second["source"]["sections"][0]["tones"] == [dict(first=5, end=8, pitch=.5, gain=-1)]
    assert second["source"]["sections"][0]["pitch"] == .5
    assert second["source"]["sections"][1]["cue"] == "chime"
    assert second["source"]["settings"]["musicLevel"] == 7
    assert "Pick" in [w["text"] for w in second["chapters"][0]["words"]]
    assert media.read_bytes() == before
    assert json.loads(db.execute("SELECT body FROM lessons").fetchone()[0])["plan"] == plan
    if FRESH:
        video, original = [row[0] for row in db.execute("SELECT id FROM entries WHERE kind='video' ORDER BY rowid DESC")]
        package = origin + "/api/handout/" + lesson + "?video="
        assert page.request.get(package + video).status == 409
        page.reload(wait_until="networkidle")
        form = page.locator("form").filter(has=page.locator(f'input[name=videoId][value="{video}"]'))
        with page.expect_response(lambda r: r.request.method == "POST" and "/lessons/" + lesson in r.url):
            form.get_by_role("button", name="Approve this one").click()
        assert page.request.get(package + original).status == 409
        response = page.request.get(package + video)
        assert response.ok
        with zipfile.ZipFile(io.BytesIO(response.body())) as files:
            guide = files.read("guide.txt").decode()
            assert "Pick one sentence." in guide and "Choose one sentence." not in guide
            assert files.read("lesson.mp4") == (ROOT / "videos" / second["storage_path"]).read_bytes()
            manifest = json.loads(files.read("manifest.json"))
            assert manifest["sha256"] == hashlib.sha256(files.read("lesson.mp4")).hexdigest()
            assert all(set(ch) == {"start", "voice"} for ch in manifest["chapters"])
        print("Verified approved guide, MP4, manifest and unapproved download rejection.", flush=True)
    assert not errors, errors
    print("Confirmed edited words, preview, recording override, unchanged original MP4 and lesson.", flush=True)


def main():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = str(sock.getsockname()[1])
    origin = "http://127.0.0.1:" + port
    env = dict(os.environ, STUDIO_DATA_DIR=str(ROOT), STUDIO_ORIGIN=origin, PORT=port, AI_PROVIDER="mock",
               STUDIO_PYTHON=sys.executable, REQUIRE_APPROVAL="false")
    studio = subprocess.Popen(["node", "scripts/studio.mjs"], cwd=WEB, env=env)
    try:
        for _ in range(90):
            try:
                with urlopen(origin + "/login", timeout=3):
                    break
            except OSError:
                time.sleep(.5)
        db = sqlite3.connect(ROOT / "studio.sqlite")
        db.executescript((WEB / "lib/sqlite/schema.sql").read_text())
        with sync_playwright() as p:
            browser = p.chromium.launch(channel="chrome", headless=True,
                                        args=["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"])
            page = browser.new_page(reduced_motion="reduce" if FRESH else "no-preference")
            try:
                exercise(page, origin, db)
            except Exception:
                print(page.locator("body").inner_text()[-1800:])
                page.screenshot(path=ROOT / "failure.png", full_page=True)
                raise
            finally:
                browser.close()
        db.close()
    finally:
        studio.terminate()
        studio.wait(timeout=20)


if __name__ == "__main__":
    main()
