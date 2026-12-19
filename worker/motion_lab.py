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


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("out", type=Path)
    args = cli.parse_args()
    for name, title, introduction, slides in lessons():
        plan = dict(title=title, settings=dict(voice="af_heart", speed="faster" if name == "library" else "normal",
                                               captions=name != "queue", music=True),
                    sections=[dict(design="cover", heading=title, narration=introduction, points=[introduction]), *slides])
        folder = args.out / name
        result = make_video(plan, str(folder), os.environ["APP_URL"], os.environ["RENDER_TOKEN"])
        (folder / "result.json").write_text(json.dumps(result, indent=2))
        print(name, result["seconds"], [c["animation"]["kind"] for c in result["chapters"]], flush=True)


if __name__ == "__main__":
    main()
