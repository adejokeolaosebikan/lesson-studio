"""Render synthetic lessons through the real worker. Run from worker/ with APP_URL and RENDER_TOKEN set."""
import argparse
import base64
import json
import os
from pathlib import Path

from playwright.sync_api import sync_playwright

from render.pipeline import make_video


def branches(title, speech, *pairs, **settings):
    return dict(design="cards", heading=title, narration=speech, points=[],
                cards=[dict(title=k, body=v) for k, v in pairs], **settings)


def revision(title, speech, before, after, **settings):
    return branches(title, speech, ("Before", before), ("After", after), **settings)


def walkthrough():
    """Capture a real local interaction. Only the fixture has access to this blank browser."""
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True)
        page = browser.new_page(viewport={"width": 1200, "height": 440})
        page.route("**/*", lambda route: route.abort())
        page.set_content("""<style>
        body{background:#f5f6fa;color:#182741;font:30px system-ui;margin:36px}
        header,article{display:flex;justify-content:space-between;align-items:center}
        button{font:600 26px system-ui;color:white;background:#184ea7;border:none;padding:15px 24px;border-radius:10px}
        article{padding:20px 28px;margin-top:12px;background:white;border-radius:12px}
        </style><header><b>Garden rota</b><button onclick="jobs.append(...Array.from(jobs.children).reverse());this.textContent='Sorted'">Sort by priority</button></header>
        <main id="jobs"><article>Clean tools <span>3 · Lin</span></article>
        <article>Label seeds <span>2 · Jo</span></article><article><span>Water herbs</span> <span>1 · Sam</span></article></main>""")
        for i, (target, heading, line, narration) in enumerate([
            ("Sort by priority", "Sort the garden rota", "Keep each job with its owner.",
             "Select Sort by priority to put the most urgent job first."),
            ("Water herbs", "Verify the first row", "Priority one belongs to Sam.",
             "Water herbs moved to the top. Sam is still responsible for that job."),
        ]):
            el = page.get_by_text(target, exact=True)
            assert el.count() == 1 and el.is_visible()
            box = el.bounding_box()
            assert box and (i == 0 or box["y"] < 170)
            src = "data:image/png;base64," + base64.b64encode(page.screenshot()).decode()
            scale = .53
            yield dict(design="bullets", heading=heading, points=[], targetLabel=target, narration=narration,
                       beatSound="click", extras=[
                           dict(id="i-demo", type="image", x=162, y=133, w=1200*scale, h=440*scale, src=src),
                           dict(id="m-demo", type="mark", mark="ring", x=162+box["x"]*scale,
                                y=133+box["y"]*scale, w=box["width"]*scale, h=box["height"]*scale),
                           dict(id="t-demo", type="text", x=162, y=390, w=700, h=50, text=line)])
            if not i:
                el.click()
        browser.close()


def lessons():
    yield "water", "Where does rain go?", "Follow a drop after a storm.", [
        branches("Paths after rain", "Runoff flows downhill. Infiltration carries water into soil. Evaporation returns water to the air.",
                 ("Runoff", "Water flows into streams."), ("Infiltration", "Water enters the soil."),
                 ("Evaporation", "Liquid water becomes vapor.")),
        revision("Follow the water", "Before, the claim allowed just one path. After the correction, there are several possibilities.",
                 "All rain flows into rivers.", "Some rain flows into rivers. Some soaks into soil."),
        dict(design="steps", heading="Observe the next storm", points=[], narration="Compare a patch of grass with pavement. Where does water collect?",
             cards=[dict(body="Find a grassy patch and a paved path."), dict(body="Look for puddles after rain.")])]
    yield "garden", "Plan a garden shift", "Use the rota to find the first job.", [
        branches("Read the rota", "The job tells you what to do. Priority sets the order. The owner takes responsibility.",
                 ("Job", "What needs doing?"), ("Priority", "Which job comes first?"), ("Owner", "Who will do it?")),
        *walkthrough(),
        revision("Write the handoff", "Before, nobody knew who should act. After the edit, Sam knows which job comes first.",
                 "Do the garden work.", "Sam will water the herbs first.", beatSound="chime")]
    yield "library", "Which branch grew faster?", "Compare two weeks of library visits.", [
        branches("Weekly visits", "North grew from twenty to thirty five visits. South grew from forty eight to fifty five.",
                 ("North", "20 → 35 visits"), ("South", "48 → 55 visits"), focusX=75, travel=.85, ease="linear"),
        revision("Compare the gains", "Before, the answer used total visits. After subtracting, North wins by gaining fifteen visits.",
                 "South grew more because 55 is larger.", "North gained 15 visits. South gained 7.") ]
    yield "queue", "Trace a Python queue", "Watch a pair of items enter and leave a queue.", [
        revision("Append on the right", "Before the append, red comes before blue. After appending gold, it is last.",
                 'deque(["red", "blue"])', 'deque(["red", "blue", "gold"])'),
        revision("Remove from the left", "Before removal, red is first. After popping red, blue becomes first.",
                 'deque(["red", "blue", "gold"])', 'deque(["blue", "gold"])'),
        branches("Check the result", "The return value is red. The remaining queue starts with blue.",
                 ("Return value", '“red”'), ("Remaining queue", '“blue”, “gold”'))]
    yield "limits", "Test difficult layouts", "Check what happens when a cue cannot be trusted.", [
        branches("Repeated anchors", "Check the draft. Check the final version. Check the date before sharing.",
                 ("Check", "First draft"), ("Check", "Final version")),
        revision("Keep the room ID", "Before, the room is unknown. After, read the exact room number.",
                 "القاعة غير محددة", "القاعة LAB-12", travel=.35),
        branches("Overflow test", "The first panel is deliberately dense. Keep the original if an animated row will not fit.",
                 ("Detailed description", "A deliberately long description with many substantial words fills the available space and tests whether the proposed layout remains readable."),
                 ("Second panel", "Short example."), ("Last panel", "Short example.")),
        dict(design="bullets", points=["No confirmed target"], heading="No screenshot",
             treatment="guide", narration="Without a screenshot, keep the original instructions visible.")]


def showcase():
    """Original teaching sequences. Each key is also the expected animation."""
    def scene(kind, title, speech, *pairs):
        return branches(title, speech, *pairs, treatment=kind)

    yield "harvest", "Read a harvest report", "How much fruit did the garden produce?", [
        scene("bars", "Weigh the three crops", "Apples led with forty kilos. Pears came next with thirty. Plums added ten more.",
              ("Apples", "40 kg"), ("Pears", "30 kg"), ("Plums", "10 kg")),
        scene("equation", "Find the total weight", "First, combine apples and pears. Next, add the plums. The result is eighty kilos.",
              ("First", "40 + 30 = 70"), ("Next", "70 + 10 = 80"), ("Result", "80 kg")),
        scene("share", "How much came from apples?", "Apples account for half. Pears make up thirty seven and a half percent. Plums supply the remainder.",
              ("Apples", "50%"), ("Pears", "37.5%"), ("Plums", "12.5%")),
        scene("trend", "Compare weekly totals", "The previous week brought thirty five kilos. Last week brought fifty. This week reached eighty.",
              ("Previous week", "35 kg"), ("Last week", "50 kg"), ("This week", "80 kg")),
    ]
    yield "stock", "Reconcile the stockroom", "Track one delivery and check the shelves.", [
        scene("waterfall", "Follow the change in stock", "Opening stock is fifty boxes. Delivery adds thirty. Dispatch takes away twenty.",
              ("Opening", "50"), ("Delivery", "+30"), ("Dispatch", "−20")),
        scene("recall", "Try it from memory", "Question. How many boxes remain after the delivery and dispatch? Answer. Sixty boxes remain.",
              ("Question", "How many boxes remain?"), ("Answer", "50 + 30 − 20 = 60 boxes")),
        scene("gauge", "Check each shelf separately", "Canvas is half full. Paper is almost full. Ink has a quarter of its space in use.",
              ("Canvas", "50%"), ("Paper", "90%"), ("Ink", "25%")),
        scene("decision", "Choose the next action", "If space is available, store the next box. If full, ask the supervisor for another shelf.",
              ("Available", "Store the box on its shelf."), ("Full", "Ask for another shelf.")),
    ]
    yield "print", "Print a two-color poster", "Build a print one layer at a time.", [
        scene("stack", "Build from the paper up", "Paper forms the base. Blue creates the sky. Red adds a bold title.",
              ("Paper", "Start with a clean sheet."), ("Blue", "Print the sky."), ("Red", "Add the title.")),
        scene("process", "Align the second color", "Mark two corners. Place the sheet against the marks. Print the title in red.",
              ("Mark", "Set two corner guides."), ("Place", "Line up the sheet."), ("Print", "Apply the red layer.")),
        scene("cycle", "Repeat for each proof", "Inspect the edges. Adjust the guides. Print another proof and return to the beginning.",
              ("Inspect", "Look for gaps."), ("Adjust", "Move the guides."), ("Print", "Make a fresh proof.")),
        scene("compare", "Judge the alignment", "Aligned edges look crisp. Offset edges leave an unwanted fringe.",
              ("Aligned", "Both layers meet at the intended edge."), ("Offset", "A strip of paper shows between colors.")),
    ]
    yield "review", "Prepare a release note", "Follow the edit from a vague request to a release.", [
        scene("dialogue", "Clarify the request", "Mia asks when the draft is due. Lee needs it on Friday. Mia agrees to send it by noon.",
              ("Mia", "When do you need the draft?"), ("Lee", "Friday, please."), ("Mia", "I’ll send it by noon.")),
        scene("rewrite", "Make the promise explicit", "Before, the request was vague. After the revision, it names a person and a time.",
              ("Before", "Send the draft soon."), ("After", "Mia will send the draft by noon on Friday.")),
        scene("timeline", "Schedule the review", "Friday is the handoff. Monday is for feedback. Tuesday is the release.",
              ("Friday", "Mia sends the draft."), ("Monday", "Lee returns feedback."), ("Tuesday", "Publish the note.")),
        scene("terminal", "Check the tracked file", "Status lists changed files. Diff shows unstaged edits. Log shows the last saved commit.",
              ("Status", "git status --short"), ("Diff", "git diff -- note.md"), ("Log", "git log -1 -- note.md")),
    ]
    yield "rota", "Coordinate a garden shift", "Find the urgent task and check the handoff.", [
        scene("map", "Read the rota", "Job describes the work. Priority sets the order. Owner tells you who is responsible.",
              ("Job", "What needs doing?"), ("Priority", "Which job comes first?"), ("Owner", "Who will do it?")),
        *[dict(s, treatment="guide") for s in walkthrough()],
        scene("spotlight", "Read the handoff closely", "The name is Sam. The task is watering herbs. The time is before noon.",
              ("Name", "Sam"), ("Task", "Water the herbs"), ("Time", "Before noon")),
        scene("checklist", "Confirm the assignment", "Confirm the owner. Match the job to the first row. Finally, record the deadline.",
              ("Owner", "Sam"), ("Job", "Water the herbs"), ("Deadline", "Before noon")),
    ]


def verify_frames(result):
    """Check visible change during each cue after encoding, outside the caption band."""
    import subprocess
    import numpy as np

    targets = []
    for chapter in result["chapters"][1:]:
        animation = chapter["animation"]
        for start, duration in zip(animation["starts"], animation["durations"], strict=True):
            targets.append((animation["kind"], round(start * 30), round((start + duration) * 30)))
    command = ["ffmpeg", "-v", "error", "-xerror", "-i", result["mp4"], "-an", "-vf",
               "crop=1920:840:0:0,scale=480:210", "-pix_fmt", "gray", "-f", "rawvideo", "-"]
    wanted = {frame for _, a, b in targets for frame in (a, b)}
    frames = {}
    with subprocess.Popen(command, stdout=subprocess.PIPE) as ff:
        index = 0
        while data := ff.stdout.read(480 * 210):
            if index in wanted:
                frames[index] = np.frombuffer(data, dtype=np.uint8).astype(np.int16)
            index += 1
        if ff.wait():
            raise RuntimeError("Could not decode lesson")
    for kind, a, b in targets:
        if np.count_nonzero(np.abs(frames[a] - frames[b]) > 24) < 12:
            raise AssertionError(("No visible change during cue", kind, a, b))
    print(f"{index} decoded frames, {len(targets)} visible cue changes", flush=True)


def verify_export(slides, result):
    for slide, chapter in zip(slides, result["chapters"][1:], strict=True):
        motion = chapter["animation"]
        if motion["kind"] != slide["treatment"]:
            raise AssertionError((slide["heading"], motion))
        expected = len(slide.get("cards") or []) or 1
        if len(motion["starts"]) != expected:
            raise AssertionError(f"Missing reveal in {slide['heading']}")
        end = chapter["start"]
        for start, length in zip(motion["starts"], motion["durations"], strict=True):
            if start < end - .002 or length <= 0 or start + length > chapter["stop"] + .002:
                raise AssertionError(f"Reveal outside speech in {slide['heading']}")
            end = start + length
    verify_frames(result)


# Deliberately different domains and data distributions from the teaching scripts.
# Each body is displayed verbatim. Use numbered-list for more than three rows.
ALTERNATES = {
    "bars": [("Lake", "−8 °C"), ("Hill", "0 °C"), ("Coast", "6 °C")],
    "trend": [("晨", "7"), ("午", "7"), ("晚", "3")],
    "waterfall": [("Start", "14 L"), ("Use", "-18 L"), ("Refill", "+4 L")],
    "gauge": [("A", "0%"), ("B", "25%"), ("C", "50%"), ("D", "75%"), ("E", "100%")],
    "share": [("Open", "87.5%"), ("Closed", "12.5%")],
    "compare": [("Indoor", "Diffused light"), ("Outdoor", "Direct sunlight")],
    "process": [("", body) for body in ("Peel", "Slice", "Layer", "Bake", "Rest")],
    "cycle": [("Read", "Review the draft."), ("Revise", "Apply feedback.")],
    "timeline": [("1996", "Start"), ("1999", "Prototype"), ("2020", "Archive")],
    "stack": [(name, f"Layer {i+1}") for i, name in enumerate(["Stone", "Sand", "Clay", "Silt", "Soil"])],
    "decision": [("Small", "Locker"), ("Medium", "Shelf"), ("Large", "Pallet")],
    "checklist": [("Hinge", "✓ fitted"), ("Lock", "✓ tested")],
    "dialogue": [("ليلى", "أين اللقاء؟"), ("سلمى", "القاعة LAB-12")],
    "terminal": [("Query", 'SELECT "Δ" AS value;'), ("Result", "Δ")],
    "equation": [("Area", "A = π × r²"), ("Radius", "A = π × 3²"), ("Exact", "A = 9π")],
    "spotlight": [("Line 1", "Keep the key."), ("Line 2", "Keep the key.")],
    "recall": [("Prompt", "¿Cómo se dice gato?"), ("Response", "Cat")],
    "rewrite": [("Before", "القاعة غير محددة"), ("After", "القاعة LAB-12")],
    "map": [("Left", "Keyboard"), ("Right", "Trackpad")],
}


def alternate(slide):
    kind = slide["treatment"]
    if kind == "guide":
        return {**slide, "heading": "Confirm the highlighted target", "placement": -30}
    pairs = ALTERNATES[kind]
    return {**branches("Field notes · 03", slide["narration"], *pairs),
            "design": "numbered-list" if len(pairs) > 3 else "cards",
            "treatment": kind, "placement": -30}


def probe_scenes(out: Path, held_out=False):
    """Seek the production renderer in both directions independently of video encoding."""
    import io
    from PIL import Image, ImageChops

    out.mkdir(parents=True, exist_ok=True)
    slides = [s for _, _, _, group in showcase() for s in group]
    seen = set()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True)
        page = browser.new_page(viewport={"width": 1920, "height": 1080})
        url = os.environ["APP_URL"].rstrip("/") + "/render/slide"
        page.route(url, lambda r: r.continue_(headers={**r.request.headers,
                   "x-render-token": os.environ["RENDER_TOKEN"]}), times=1)
        if page.goto(url).status != 200:
            raise RuntimeError("The slide renderer is unavailable")
        page.wait_for_function("window.__renderReady === true")

        def draw(slide, beat):
            page.evaluate("r => window.__renderSlide(r)", {"page": 2, "content": slide, "beat": beat})
            page.eval_on_selector_all("#slide-root img", "els=>Promise.all(els.map(e=>e.decode()))")
            return page.locator("#slide-root [data-motion]").first.get_attribute("data-motion")

        for slide in slides:
            kind = slide["treatment"]
            slide = alternate(slide) if held_out else {**slide, "placement": 30}
            n = len(slide.get("cards") or []) or 1
            mid = n - (.72 if held_out else .5)
            frames = []
            for beat in (mid, n, 0, mid):
                actual = draw(slide, beat)
                if actual != kind:
                    raise AssertionError((kind, actual))
                if page.evaluate("""() => [...document.querySelectorAll('#slide-root [data-fit]')].some(
                    e => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 4)"""):
                    raise AssertionError(("overflow", kind, beat))
                frame = Image.open(io.BytesIO(page.screenshot(scale="css"))).convert("RGB")
                frames.append(frame)
                if beat == n or beat == mid:
                    suffix = "end" if beat == n else "mid"
                    frame.save(out / f"{kind}-{suffix}.jpg", quality=95)
            # A transformed ring can round a channel up or down by one level in Chrome.
            drift = ImageChops.difference(frames[0], frames[-1])
            if max(channel[1] for channel in drift.getextrema()) > 1 or any(
                    not ImageChops.difference(frames[i], frames[j]).getbbox()
                    for i, j in ((0, 1), (1, 2), (0, 2))):
                raise AssertionError(("unstable seek or motionless scene", kind))
            seen.add(kind)
            print(f"{kind}: 3 distinct frames, stable backward seek, labels fit", flush=True)
        if len(seen) != 20:
            raise AssertionError(seen)
        browser.close()


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("out", type=Path)
    cli.add_argument("--showcase", action="store_true", help="Render all twenty motion styles and check cue windows.")
    cli.add_argument("--probe", choices=["forward", "reverse"], help="Check seeking, fit and distinct frames instead of rendering.")
    args = cli.parse_args()
    if args.probe:
        probe_scenes(args.out, args.probe == "reverse")
        return
    for name, title, introduction, slides in (showcase() if args.showcase else lessons()):
        plan = dict(title=title, settings=dict(voice="kokoro:af_heart", speed="faster" if name == "library" else "normal",
                                               captions=name != "queue", music=True),
                    sections=[dict(design="cover", heading=title, narration=introduction, points=[introduction]), *slides])
        folder = args.out / name
        result = make_video(plan, str(folder), os.environ["APP_URL"], os.environ["RENDER_TOKEN"])
        (folder / "result.json").write_text(json.dumps(result, indent=2))
        if args.showcase:
            verify_export(slides, result)
        print(name, result["seconds"], [c["animation"]["kind"] for c in result["chapters"]], flush=True)


if __name__ == "__main__":
    main()
