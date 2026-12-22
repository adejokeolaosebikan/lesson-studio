"""Scene slides drawn from layers: each card is photographed once as a transparent picture and animated by arithmetic.

Why: the old way photographed every in-between step of every card (8 to 16 pictures a card) and played them as hard cuts,
which was slow to photograph and could only ever be as smooth as the pictures taken. Here a card is one picture with its
transparency, so the video maker can place it at any moment and any fraction of the way in, at the full 30 frames a second.

How a card becomes a layer: the slide is photographed with the cards so far, once on a white page and once on a black page.
Whatever changed between card k-1 and card k is card k. Its see-through-ness is how much the white and black photographs
differ there (a solid pixel looks the same on both), and its colour is the black photograph divided by that. Shadows come
out right because they are just very see-through dark pixels.
"""
from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass

import numpy as np
from PIL import Image

from .config import FOCUS_DIM

ENTER = 0.45      # seconds a card takes to arrive
SPOTLIGHT = 0.4   # seconds an explained card takes to fade back once the next card starts
PAD = 14          # pixels of margin kept around what changed (at photograph size), so soft shadows aren't clipped
WIPE = 0.8       # seconds a left-to-right reveal takes
SLIDE = 18        # how far (at 1920 wide) a card travels while arriving
WIPE_FOR = {"command", "flow:timeline", "compare:crossout"}     # designs (and looks) whose cards are revealed left to right, like typing
SIDE_FOR = {"compare"}     # designs whose cards come in from their own side


@dataclass
class Layer:
    path: str        # RGBA picture of just this card (straight, not pre-multiplied, colour)
    x: int           # where it sits on the full photograph, in photograph pixels
    y: int
    anim: str        # "up" (rises into place), "side-left" / "side-right" (slides in from that side) or "wipe" (left to right)


def ease_out(x: float) -> float:
    x = min(1.0, max(0.0, x))
    return 1 - (1 - x) ** 3


def _smooth(x: float) -> float:
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


def cut_layers(shot: Callable[[int, str], np.ndarray], cards: int, design: str, out_prefix: str) -> list[Layer | None]:
    """The layers for a slide with `cards` cards. `shot(k, colour)` returns the slide (uint8 RGB array) with the first k
    cards showing on a "white" or "black" page. Each layer is saved as `{out_prefix}{k}.png`."""
    out: list[Layer | None] = []
    prev = {c: shot(0, c) for c in ("white", "black")}
    for k in range(cards):
        cur = {c: shot(k + 1, c) for c in ("white", "black")}
        changed = np.zeros(cur["white"].shape[:2], dtype=bool)
        for c in ("white", "black"):
            changed |= np.abs(cur[c].astype(np.int16) - prev[c].astype(np.int16)).max(2) > 1
        ys, xs = np.nonzero(changed)
        if len(xs) == 0:
            out.append(None)  # this card added nothing visible (it can't be animated, so it is simply there from the start)
            prev = cur
            continue
        h, w = changed.shape
        x0, x1 = max(0, int(xs.min()) - PAD), min(w, int(xs.max()) + 1 + PAD)
        y0, y1 = max(0, int(ys.min()) - PAD), min(h, int(ys.max()) + 1 + PAD)
        white = cur["white"][y0:y1, x0:x1].astype(np.float32)
        black = cur["black"][y0:y1, x0:x1].astype(np.float32)
        mask = changed[y0:y1, x0:x1]
        alpha = np.clip(1 - (white - black).mean(2) / 255.0, 0, 1) * mask
        colour = np.where(alpha[..., None] > 0.004, black / np.maximum(alpha[..., None], 0.004), 0)
        rgba = np.dstack([np.clip(colour, 0, 255), alpha * 255]).round().astype(np.uint8)
        path = f"{out_prefix}{k}.png"
        Image.fromarray(rgba, "RGBA").save(path)
        centre = (x0 + x1) / 2
        anim = "wipe" if design in WIPE_FOR else ("side-left" if centre < w / 2 else "side-right") if design in SIDE_FOR else "up"
        out.append(Layer(path, x0, y0, anim))
        prev = cur
    return out


class LayerSlide:
    """A scene slide in the video: the empty slide, with each card laid on top as it arrives. Quacks like Picture."""

    def __init__(self, base_path: str, layers: list[Layer | None], times: list[float], start: float, end: float) -> None:
        self.base_path, self.layers, self.times, self.start, self.end = base_path, layers, times, start, end
        self._base: dict[tuple[int, int], Image.Image] = {}
        self._cut: dict[tuple[int, int, int], tuple[Image.Image, Image.Image, tuple[int, int]]] = {}
        self._full: tuple[int, int] | None = None

    def release(self) -> None:
        self._base.clear()
        self._cut.clear()

    def _size_of_photo(self) -> tuple[int, int]:
        if self._full is None:
            with Image.open(self.base_path) as im:
                self._full = im.size
        return self._full

    def _base_at(self, size: tuple[int, int]) -> Image.Image:
        if size not in self._base:
            with Image.open(self.base_path) as im:
                self._base[size] = im.convert("RGB").resize(size, Image.LANCZOS)
        return self._base[size]

    def _layer_at(self, k: int, size: tuple[int, int]) -> tuple[Image.Image, Image.Image, tuple[int, int]]:
        key = (k, *size)
        if key not in self._cut:
            layer = self.layers[k]
            assert layer is not None
            scale = size[0] / self._size_of_photo()[0]
            with Image.open(layer.path) as im:
                rgba = im.convert("RGBA")
            small = rgba.resize((max(1, round(rgba.width * scale)), max(1, round(rgba.height * scale))), Image.LANCZOS)
            self._cut[key] = (small.convert("RGB"), small.getchannel("A"), (round(layer.x * scale), round(layer.y * scale)))
        return self._cut[key]

    def opacity(self, k: int, t: float) -> float:
        """How strong card k is at time t: fades in as it arrives, and dims once the next card starts (the spotlight)."""
        a = ease_out((t - self.times[k]) / ENTER)
        if k + 1 < len(self.times):
            a *= 1 - FOCUS_DIM * _smooth((t - self.times[k + 1]) / SPOTLIGHT)
        return a

    def frame(self, t: float, size: tuple[int, int]) -> Image.Image:
        img = self._base_at(size).copy()
        for k, layer in enumerate(self.layers):
            if layer is None or t < self.times[k]:
                continue
            rgb, alpha, (px, py) = self._layer_at(k, size)
            p = (t - self.times[k]) / ENTER
            e = ease_out(p)
            op = self.opacity(k, t)
            if op <= 0.003:
                continue
            reach = SLIDE * size[0] / 1920 * (1 - e)
            dx, dy = 0, 0
            if layer.anim == "up":
                dy = round(reach)
            elif layer.anim == "side-left":
                dx = -round(reach)
            elif layer.anim == "side-right":
                dx = round(reach)
            mask = alpha.point([int(i * op + 0.5) for i in range(256)]) if op < 0.997 else alpha
            wiped = (t - self.times[k]) / WIPE
            if layer.anim == "wipe" and wiped < 1:
                mask = mask.copy()
                mask.paste(0, (round(rgb.width * _smooth(wiped)), 0, rgb.width, rgb.height))  # slower than the fade, like typing
            img.paste(rgb, (px + dx, py + dy), mask)
        return img

