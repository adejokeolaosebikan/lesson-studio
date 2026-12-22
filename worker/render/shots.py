"""Photographs each slide picture with Chrome.

The slides are drawn by the web app (the same component the editor shows), so the video looks exactly like what the user
approved. The app has a hidden page, /render/slide, that draws whatever slide it is told to; this file tells it, one
picture at a time, and takes a screenshot at twice the video's size.
"""
from __future__ import annotations

import io
import os
import re
from collections.abc import Callable

import numpy as np
from PIL import Image
from playwright.sync_api import Error as PlaywrightError
from playwright.sync_api import sync_playwright

from .config import H, SHOT_SCALE, W
from .layers import Layer, cut_layers
from .states import State, motion_key, scene_timing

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

                    layers_out[state.page - 1] = cut_layers(shot, state.layers, motion_key(state.content), os.path.join(out_dir, f"layer{state.page}_"))
                cards = state.content.get("cards") or []
                if focus_out is not None and cards and scene_timing(state.content) and (state.reveal or 0) >= len(cards):
                    # every card is in place now: ask the page where each one sits, so the camera can glide to it
                    found = page.evaluate("() => Object.fromEntries([...document.querySelectorAll('[data-focus]')].map(e => { const r = e.getBoundingClientRect(); return [e.dataset.focus, [r.x, r.y, r.width, r.height]]; }))")
                    focus_out[state.page - 1] = {int(k): (v[0] / W, v[1] / H, v[2] / W, v[3] / H) for k, v in found.items()}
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
    return paths
