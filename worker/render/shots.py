"""Photographs each slide picture with Chrome.

The slides are drawn by the web app (the same component the editor shows), so the video looks exactly like what the user
approved. The app has a hidden page, /render/slide, that draws whatever slide it is told to; this file tells it, one
picture at a time, and takes a screenshot at twice the video's size.
"""
from __future__ import annotations

import io
import json
import os
import re
from collections.abc import Callable

import numpy as np
from PIL import Image
from playwright.sync_api import Error as PlaywrightError
from playwright.sync_api import sync_playwright

from .config import FPS, H, SHOT_SCALE, W
from .layers import Layer, cut_layers
from .states import SCENE_DESIGNS, State

Progress = Callable[[str, float, str], None]


def _families(loaded: list[str]) -> set[str]:
    """Font names reduced to lowercase letters and digits so they can be searched.

    The browser spells the same font differently: '__Open_Sans_a1b2c3' in a production build, 'openSans' while the app
    runs in development. Both become 'opensansa1b2c3' / 'opensans', so a search for 'opensans' finds either."""
    return {re.sub(r"[^a-z0-9]", "", f.lower()) for f in loaded}


def take_shots(
    states: list[State],
    app_url: str,
    token: str,
    out_dir: str,
    on_progress: Progress | None = None,
    load_timeout_ms: int = 180_000,
    focus_out: dict[int, dict[int, tuple[float, float, float, float]]] | None = None,
    layers_out: dict[int, list[Layer | None]] | None = None,
) -> list[str]:
    """Saves state{n}.png (n from 0) for every picture and returns the paths in order."""
    os.makedirs(out_dir, exist_ok=True)
    paths = [os.path.join(out_dir, f"state{n}.png") for n in range(len(states))]
    url = f"{app_url.rstrip('/')}/render/slide"

    with sync_playwright() as p:
        try:
            browser = p.chromium.launch(channel="chrome", headless=True)  # the Chrome already on this PC
        except PlaywrightError:
            browser = p.chromium.launch(headless=True)  # or Playwright's own, if `playwright install chromium` was run
        try:
            ctx = browser.new_context(viewport={"width": W, "height": H}, device_scale_factor=SHOT_SCALE)
            page = ctx.new_page()
            # Attach the shared secret only to this navigation, never a URL or asset.
            page.route(url, lambda r: r.continue_(headers={**r.request.headers, "x-render-token": token}), times=1)
            resp = page.goto(url, wait_until="load", timeout=load_timeout_ms)
            if resp is None or resp.status != 200:
                raise RuntimeError(f"The app's slide page answered {resp.status if resp else 'nothing'}. Is the app running at {app_url}, and does RENDER_TOKEN match?")
            page.wait_for_function("window.__renderReady === true", timeout=load_timeout_ms)

            # Keep the approved slide photographs as the fallback. Only sample the
            # moving part of each reveal, never the full narration or its pauses.
            for n, state in enumerate(states):
                page.evaluate("(r) => window.__renderSlide(r)", state.request())
                page.evaluate("document.fonts.ready.then(() => true)")
                page.screenshot(path=paths[n], clip={"x": 0, "y": 0, "width": W, "height": H})
                if state.layers and layers_out is not None:
                    def shot(k: int, colour: str, state=state) -> np.ndarray:
                        req = state.request()
                        req["content"] = {**state.content, "background": "#FFFFFF" if colour == "white" else "#000000"}
                        req["reveal"] = k
                        page.evaluate("(r) => window.__renderSlide(r)", req)
                        page.evaluate("document.fonts.ready.then(() => true)")
                        png = page.screenshot(clip={"x": 0, "y": 0, "width": W, "height": H}, type="png")
                        return np.asarray(Image.open(io.BytesIO(png)).convert("RGB"))

                    layers_out[state.page - 1] = cut_layers(shot, state.layers, state.content.get("design", ""), os.path.join(out_dir, f"layer{state.page}_"))
                cards = state.content.get("cards") or []
                if focus_out is not None and cards and state.content.get("design") in SCENE_DESIGNS and (state.reveal or 0) >= len(cards):
                    # every card is in place now: ask the page where each one sits, so the camera can glide to it
                    found = page.evaluate("() => Object.fromEntries([...document.querySelectorAll('[data-focus]')].map(e => { const r = e.getBoundingClientRect(); return [e.dataset.focus, [r.x, r.y, r.width, r.height]]; }))")
                    focus_out[state.page - 1] = {int(k): (v[0] / W, v[1] / H, v[2] / W, v[3] / H) for k, v in found.items()}
                if state.content.get("treatment") == "walkthrough" or (state.page > 1 and state.content.get("design") not in SCENE_DESIGNS and state.content.get("design") != "cover"):
                    _poses(page, state, paths[n])
                if on_progress:
                    on_progress("shots", (n + 1) / len(states), f"Photographed picture {n + 1} of {len(states)}")

            # A video drawn in a fallback font would look wrong in subtle ways, so check the real ones loaded.
            loaded = _families(page.evaluate("[...document.fonts].filter(f => f.status === 'loaded').map(f => f.family)"))
            needs_open_sans = any(s.content.get("design") != "cover" for s in states)
            missing = [name for name, needed in (("montserrat", True), ("opensans", needs_open_sans)) if needed and not any(name in f for f in loaded)]
            if missing:
                raise RuntimeError(f"The slide fonts didn't load ({', '.join(missing)}). The video would use the wrong typeface.")
        finally:
            browser.close()
    # A single bad pose disqualifies the entire scene.
    failed = {s.page: s.reason for s in states if s.reason}
    for state in states:
        if state.content.get("treatment") == "walkthrough" and (state.page in failed or state.kind != "walkthrough"):
            raise ValueError(f"Slide {state.page} cannot show the walkthrough. Check picture targets and shorten labels.")
        if state.content.get("treatment") == "table" and (state.page in failed or state.kind != "table"):
            raise RuntimeError(f"Slide {state.page} cannot show the complete table. Check its headers, row labels and values.")
        if state.page in failed:
            state.kind, state.reason = "classic", failed[state.page]
    return paths


def _poses(page, state: State, path: str):
    request = state.request()
    def draw(beat):
        page.evaluate("(r) => window.__renderSlide(r)", {**request, "beat": beat})

    draw(state.reveal or 0)
    page.evaluate("document.fonts.ready.then(() => true)")
    state.kind = page.locator("#slide-root [data-motion]").first.get_attribute("data-motion") or "classic"
    if state.kind == "walkthrough":
        state.anchors = json.loads(page.locator("#slide-root [data-tour]").get_attribute("data-tour"))
        # Check all text at the settled pose. The first pose hides pending panels.
        draw(len(state.anchors))
        page.evaluate("document.fonts.ready.then(() => true)")
    if state.kind == "classic":
        return
    # Check actual font metrics and line wrapping, including invisible rows, after layout.
    if page.evaluate("""() => [...document.querySelectorAll('#slide-root [data-fit]')].some(e =>
        e.scrollHeight > e.clientHeight + 4 || e.scrollWidth > e.clientWidth + 1)"""):
        state.reason = "Text would overflow the animated layout"
        return
    if state.kind == "walkthrough":
        # Every step owns its own pose sequence, including repeated interactions
        # with the same screenshot. Never resend the inlined media on each tick.
        count = round(state.content.get("travel", 1.) * FPS)
        page.evaluate("(r) => { window.tourRequest = r }", request)
        for k in range(len(state.anchors)):
            frames = []
            for i in range(count + 1):
                p = i / count
                if state.content.get("ease") != "linear":
                    p = p*p*(3-2*p)
                page.evaluate("(beat) => window.__renderSlide({...window.tourRequest,beat})", k+p)
                frame = f"{path}.{k}.{i}.jpg"
                page.screenshot(path=frame, scale="css", type="jpeg", quality=94)
                frames.append(frame)
            state.steps.append(frames)
        return
    if state.kind == "guide" and not page.evaluate("""() => {
        const image = document.querySelector('#slide-root [data-el][role=img], #slide-root img[data-el]');
        if (!image) return false;
        const r = image.getBoundingClientRect();
        return r.width >= 120 && r.height >= 72 && r.left >= 0 && r.top >= 0 &&
            r.bottom <= 1080 && r.right <= 1920;
    }"""):
        state.reason = "The marked screenshot is too small or outside the canvas"
        return
    if state.reveal == 0:
        return
    k = (state.reveal or 1) - 1
    count = round(state.content.get("travel", .6) * FPS)
    for i in range(count + 1):
        p = i / count
        if state.content.get("ease") != "linear":
            p = p*p*(3-2*p)
        draw(k + p)
        frame = f"{path}.{i}.jpg"
        page.screenshot(path=frame, scale="css", type="jpeg", quality=96)
        state.poses.append(frame)
