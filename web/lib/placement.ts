// After a screenshot lands on a slide that asked for one, the AI looks at it once and says where the thing to point at is.
// This file turns that answer into: a safe box, a suggested zoom (crop), and an arrow whose tip sits on the thing.
// It only suggests. The crop never changes the file, and the arrow stays draggable. Pure functions, all tested.
import { cropExtra, normalizeCrop, type Crop, type Extra } from "@/lib/extras";

/** A box as fractions of the whole picture (0 to 1). */
export type Box = { x: number; y: number; w: number; h: number };

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/**
 * The AI's answer turned into a box, or null when it didn't find the thing or the answer makes no sense.
 * The answer is {"found": true, "box": [top, left, bottom, right]} with each number from 0 to 1000 of the picture's size.
 */
export function parseTarget(raw: unknown): Box | null {
  const one = Array.isArray(raw) && raw.length === 1 && raw[0] && typeof raw[0] === "object" ? raw[0] : raw; // a single answer wrapped in a list
  if (!one || typeof one !== "object") return null;
  const o = one as Record<string, unknown>;
  if (o.found === false) return null;
  const b = o.box ?? o.box_2d;
  if (!Array.isArray(b) || b.length !== 4 || !b.every((n) => typeof n === "number" && Number.isFinite(n))) return null;
  const [top, left, bottom, right] = (b as number[]).map((n) => clamp01(n / 1000));
  const w = right - left, h = bottom - top;
  if (w < 0.01 || h < 0.01) return null; // too small to be a real thing, or the corners were the wrong way round
  if (w * h > 0.8) return null; // "the whole picture" is not something to point at
  return { x: r3(left), y: r3(top), w: r3(w), h: r3(h) };
}

const MIN_ZOOM_SIDE = 0.3; // never zoom in tighter than 30% of the picture, so the thing keeps its surroundings
const PAD = 3; // the zoomed view is about three times the size of the thing
const MAX_SHAPE = 2.4; // keep the cropped picture between 2.4 times wider than tall and 2.4 times taller than wide

/**
 * Where to zoom in so the thing is easy to read but still in context: the thing plus generous space around it, never tighter
 * than a third of the picture, and in a shape that fits a slide. Null when zooming would barely change the picture.
 * `aspect` is the whole picture's width divided by its height.
 */
export function suggestCrop(target: Box, aspect: number): Crop | null {
  if (!(aspect > 0)) return null;
  let w = Math.min(1, Math.max(target.w * PAD, MIN_ZOOM_SIDE));
  let h = Math.min(1, Math.max(target.h * PAD, MIN_ZOOM_SIDE));
  // On screen, width is w * aspect and height is h: keep that ratio sensible.
  const ratio = (w * aspect) / h;
  if (ratio > MAX_SHAPE) h = Math.min(1, (w * aspect) / MAX_SHAPE);
  else if (ratio < 1 / MAX_SHAPE) w = Math.min(1, (h / MAX_SHAPE) / aspect);
  if (w * h > 0.7) return null;
  const cx = target.x + target.w / 2, cy = target.y + target.h / 2;
  const x = Math.min(1 - w, Math.max(0, cx - w / 2)), y = Math.min(1 - h, Math.max(0, cy - h / 2));
  return normalizeCrop({ x, y, w, h }) ?? null;
}

/** Where a spot in the picture ends up on the slide, given the picture's frame and its crop. */
export function pointOnSlide(spot: { x: number; y: number }, frame: { x: number; y: number; w: number; h: number }, crop?: Crop): { x: number; y: number } {
  const c = crop ?? { x: 0, y: 0, w: 1, h: 1 };
  return { x: frame.x + ((spot.x - c.x) / c.w) * frame.w, y: frame.y + ((spot.y - c.y) / c.h) * frame.h };
}

const SLIDE_W = 960, SLIDE_H = 540;
export const ARROW_SIZE = 90;
// The arrow is drawn in a 100 x 100 box with its tip near the top-left, 8 from each edge, and its tail at the opposite corner.
const TIP = 0.08 - 0.5, TAIL = 0.9 - 0.5; // offsets from the box's centre, as a fraction of its size

const turned = (dx: number, dy: number, degrees: number) => {
  const a = (degrees * Math.PI) / 180;
  return { x: dx * Math.cos(a) - dy * Math.sin(a), y: dx * Math.sin(a) + dy * Math.cos(a) };
};

/**
 * An arrow box (and the turn it needs) whose tip is on `tip`. It points up-left by default, so its tail trails down-right; if
 * that would run off the slide it is turned a quarter at a time until the whole arrow fits.
 */
export function arrowFor(tip: { x: number; y: number }, size = ARROW_SIZE): { x: number; y: number; w: number; h: number; turn: number } {
  let best = { x: 0, y: 0, turn: 0, off: Infinity };
  for (const turn of [0, 90, 270, 180]) {
    const t = turned(TIP * size, TIP * size, turn);
    const cx = tip.x - t.x, cy = tip.y - t.y;
    const tail = turned(TAIL * size, TAIL * size, turn);
    const off = Math.max(0, -(cx + tail.x), cx + tail.x - SLIDE_W, -(cy + tail.y), cy + tail.y - SLIDE_H);
    if (off < best.off) best = { x: cx - size / 2, y: cy - size / 2, turn, off };
    if (off === 0) break;
  }
  return { x: Math.round(best.x * 10) / 10, y: Math.round(best.y * 10) / 10, w: size, h: size, turn: best.turn };
}

type HasExtras = { extras?: Extra[] };

/**
 * The slide with its picture zoomed on the thing (or showing everything, when `zoom` is false) and the arrow's tip on the thing.
 * Nothing happens if the picture or the arrow is no longer on the slide.
 */
export function placeOnTarget<T extends HasExtras>(
  section: T, imageId: string, arrowId: string, target: Box, aspect: number, zoom: boolean,
  /** The band of the slide the picture sits in (top, height in points). A slide with a title leaves the top for it. */
  area: { top: number; height: number; left?: number; width?: number } = { top: 0, height: 480 },
): T {
  const picture = section.extras?.find((e) => e.id === imageId && e.type === "image");
  const arrow = section.extras?.find((e) => e.id === arrowId && e.type === "mark");
  if (!picture || !arrow) return section;

  const crop = zoom ? suggestCrop(target, aspect) ?? undefined : undefined;
  let cropped = cropExtra(picture, crop);
  const left = area.left ?? 0, width = area.width ?? SLIDE_W;
  // A zoomed picture can come out taller or wider than the space it goes in: shrink it, keeping its shape.
  const fit = Math.min(1, width / cropped.w, area.height / cropped.h);
  if (fit < 1) cropped = { ...cropped, w: Math.round(cropped.w * fit * 10) / 10, h: Math.round(cropped.h * fit * 10) / 10 };
  const frame = { ...cropped, x: Math.round(left + (width - cropped.w) / 2), y: Math.round(area.top + (area.height - cropped.h) / 2) };
  // The tip goes low in the thing's middle, so the arrow sits below it instead of covering it.
  const spot = { x: target.x + target.w / 2, y: target.y + target.h * 0.8 };
  const at = arrowFor(pointOnSlide(spot, frame, crop));
  return {
    ...section,
    extras: section.extras!.map((e) => (e.id === imageId ? frame : e.id === arrowId ? { ...e, ...at } : e)),
  };
}
