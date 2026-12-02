// Per-element styling on a slide: moving, resizing, recolouring, changing an icon, hiding. Stored on the slide as plain data
// (`overrides`, keyed by the element's name), so the editor, the thumbnails and the video all draw the same result.
// Pure functions only, so every rule here is tested.
import { normalizeAngle } from "@/lib/rotate";

/** Icons a user can pick for a card's round badge. The first six are the template's own, in their original order. */
export const ICON_IDS = [
  "lightbulb", "search", "users", "check", "star", "zap",
  "heart", "rocket", "shield", "target", "book", "clock", "message", "trophy", "flag", "globe", "lock", "thumbs-up", "trending-up", "graduation",
] as const;
export type IconId = (typeof ICON_IDS)[number];
export const isIconId = (v: unknown): v is IconId => typeof v === "string" && (ICON_IDS as readonly string[]).includes(v);

export type ElementStyle = {
  /** Distance moved from the template position, in template points (the slide is 960 x 540). */
  dx?: number;
  dy?: number;
  /** A new width in template points, for text that should wrap sooner or later. */
  w?: number;
  /** Text size as a multiple of the original (1 = unchanged). */
  scale?: number;
  /** A text colour, or the fill of a round badge. */
  color?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  /** Which icon a round badge shows. */
  icon?: IconId;
  /** Taken off the slide. The element stays in the data so it can be brought back. */
  hidden?: boolean;
  // The next fields apply to boxes (a card, the tip bar), not to text.
  /** A new height in template points. */
  h?: number;
  fill?: string;
  /** 0 (invisible) to 1. */
  opacity?: number;
  /** Corner roundness in template points. */
  radius?: number;
  borderColor?: string;
  /** Border thickness in template points; 0 removes the border. */
  borderWidth?: number;
  shadow?: Shadow;
  /** Turned clockwise by this many degrees (0 to 359). Pictures, shapes, arrows, rings and blurs. */
  rotate?: number;
};
export const SHADOWS = ["none", "soft", "strong"] as const;
export type Shadow = (typeof SHADOWS)[number];
export type Overrides = Record<string, ElementStyle>;

export const SLIDE_W = 960;
export const SLIDE_H = 540;
export const SCALE_MIN = 0.5;
export const SCALE_MAX = 3;
const MAX_KEYS = 60;
const HEX = /^#[0-9a-fA-F]{6}$/;

/** Names an element can have: heading, subtitle, note, tip (the tip bar), points.N, cards.K (a whole card), cards.K.title|body|icon, cards.K.items.N. */
const KEY = /^(heading|subtitle|note|tip|x\.[tsim]-[a-z0-9]{4,8}|points\.\d{1,2}|cards\.\d{1,2}|cards\.\d{1,2}\.(title|body|icon)|cards\.\d{1,2}\.items\.\d{1,2})$/;
export const isElementKey = (k: unknown): k is string => typeof k === "string" && KEY.test(k);

const num = (v: unknown, min: number, max: number, places = 1): number | undefined => {
  if (typeof v !== "number" || !Number.isFinite(v)) return undefined;
  const f = 10 ** places;
  return Math.round(Math.min(max, Math.max(min, v)) * f) / f;
};

/** One element's style, kept only where it differs from the original, with every value forced into a safe range. */
export function cleanStyle(raw: unknown): ElementStyle | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const out: ElementStyle = {};
  const dx = num(r.dx, -SLIDE_W, SLIDE_W), dy = num(r.dy, -SLIDE_H, SLIDE_H);
  if (dx) out.dx = dx;
  if (dy) out.dy = dy;
  const w = num(r.w, 20, SLIDE_W);
  if (w !== undefined) out.w = w;
  const scale = num(r.scale, SCALE_MIN, SCALE_MAX);
  if (scale !== undefined && scale !== 1) out.scale = scale;
  if (typeof r.color === "string" && HEX.test(r.color.trim())) out.color = r.color.trim().toUpperCase();
  if (typeof r.bold === "boolean") out.bold = r.bold;
  if (r.italic === true) out.italic = true;
  if (r.underline === true) out.underline = true;
  if (isIconId(r.icon)) out.icon = r.icon;
  if (r.hidden === true) out.hidden = true;
  const h = num(r.h, 10, SLIDE_H);
  if (h !== undefined) out.h = h;
  if (typeof r.fill === "string" && HEX.test(r.fill.trim())) out.fill = r.fill.trim().toUpperCase();
  const opacity = num(r.opacity, 0, 1, 2);
  if (opacity !== undefined && opacity !== 1) out.opacity = opacity;
  const radius = num(r.radius, 0, 200);
  if (radius !== undefined) out.radius = radius;
  if (typeof r.borderColor === "string" && HEX.test(r.borderColor.trim())) out.borderColor = r.borderColor.trim().toUpperCase();
  const bw = num(r.borderWidth, 0, 20);
  if (bw !== undefined) out.borderWidth = bw;
  if ((SHADOWS as readonly string[]).includes(r.shadow as string)) out.shadow = r.shadow as Shadow;
  if (typeof r.rotate === "number") { const a = normalizeAngle(r.rotate); if (a) out.rotate = a; }
  return Object.keys(out).length ? out : null;
}

/** Everything stored on a slide, made safe (unknown names dropped, values clamped). Undefined when nothing is left. */
export function normalizeOverrides(raw: unknown): Overrides | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: Overrides = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>).slice(0, MAX_KEYS)) {
    if (!isElementKey(key)) continue;
    const s = cleanStyle(value);
    if (s) out[key] = s;
  }
  return Object.keys(out).length ? out : undefined;
}

/**
 * Change one element's style. `patch` is merged over what is there (a value of undefined removes that setting);
 * `null` clears the element completely. Returns a new object, or undefined when nothing is styled any more.
 */
export function setOverride(current: Overrides | undefined, key: string, patch: Partial<ElementStyle> | null): Overrides | undefined {
  if (!isElementKey(key)) return current;
  const next: Overrides = { ...(current ?? {}) };
  if (patch === null) delete next[key];
  else {
    const merged = cleanStyle({ ...next[key], ...patch, ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v === undefined).map(([k]) => [k, null])) });
    if (merged) next[key] = merged;
    else delete next[key];
  }
  return Object.keys(next).length ? next : undefined;
}

/** A readable name and kind for an element, for the style bar and for screen readers. */
export function describeElement(key: string): { label: string; kind: "text" | "icon" | "box" } {
  if (/^x\.t-/.test(key)) return { label: "Text box", kind: "text" };
  if (/^x\.s-/.test(key)) return { label: "Shape", kind: "box" };
  if (/^x\.i-/.test(key)) return { label: "Image", kind: "box" };
  if (/^x\.m-/.test(key)) return { label: "Pointer", kind: "box" };
  const g = key.match(/^cards\.(\d+)$/);
  if (g) return { label: `Card ${Number(g[1]) + 1}`, kind: "box" };
  if (key === "tip") return { label: "Tip bar", kind: "box" };
  const m = key.match(/^cards\.(\d+)\.(title|body|icon|items)(?:\.(\d+))?$/);
  if (m) {
    const card = `Card ${Number(m[1]) + 1}`;
    if (m[2] === "icon") return { label: `${card} icon`, kind: "icon" };
    if (m[2] === "items") return { label: `${card} item ${Number(m[3]) + 1}`, kind: "text" };
    return { label: `${card} ${m[2] === "title" ? "title" : "text"}`, kind: "text" };
  }
  const p = key.match(/^points\.(\d+)$/);
  if (p) return { label: `Bullet ${Number(p[1]) + 1}`, kind: "text" };
  const names: Record<string, string> = { heading: "Slide title", subtitle: "Subtitle", note: "Tip" };
  return { label: names[key] ?? key, kind: "text" };
}

/** The next text size when the user steps it up or down: one tenth at a time, kept in range. */
export function stepScale(current: number | undefined, direction: 1 | -1): number {
  const c = Math.round((current ?? 1) * 10) / 10;
  return Math.min(SCALE_MAX, Math.max(SCALE_MIN, Math.round((c + direction * 0.1) * 10) / 10));
}

/** The elements currently hidden by the person's styling (they can't be clicked, so the editor lists them to bring back). */
export const hiddenKeys = (o: Overrides | undefined): string[] => Object.entries(o ?? {}).filter(([, v]) => v.hidden).map(([k]) => k);
