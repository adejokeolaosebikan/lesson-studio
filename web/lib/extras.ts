// Things a person adds to a slide on top of the template's layout: text boxes, shapes, pictures, and marks for a screenshot
// (an arrow or ring that points at the right spot, and a blur that hides something private).
// Each has a name (`x.t-ab12`) so it can be selected, moved and styled like any other element. Pure functions, tested.

export const EXTRA_TYPES = ["text", "shape", "image", "mark"] as const;
export type ExtraType = (typeof EXTRA_TYPES)[number];
export const SHAPES = ["rect", "ellipse"] as const;
export type ShapeKind = (typeof SHAPES)[number];
export const MARKS = ["arrow", "ring", "blur"] as const;
export type MarkKind = (typeof MARKS)[number];

export type Crop = { x: number; y: number; w: number; h: number };
/** The smallest part of a picture that can be kept (one twentieth of each side). */
export const MIN_CROP = 0.05;

/** Pictures the person uploaded live in private storage and are shown through the app, at an address like this. */
export const IMAGE_PATH = /^\/api\/slide-image\/[0-9a-f-]{36}\/[0-9a-f-]{36}\/[A-Za-z0-9_-]{4,40}\.(?:webp|png|jpg)$/;

export type Extra = {
  id: string;
  type: ExtraType;
  /** Where it starts and how big it is, in template points (the slide is 960 x 540). */
  x: number; y: number; w: number; h: number;
  text?: string;
  shape?: ShapeKind;
  /** Marks: which one, and for an arrow the angle it is turned to, in degrees (a multiple of 45; 0 points up and left). */
  mark?: MarkKind;
  turn?: number;
  /** Images: the part of the picture that shows, as fractions of the whole picture (the picture itself is never changed). */
  crop?: Crop;
  /** Images: the address of the picture and its description for screen readers. */
  src?: string;
  alt?: string;
};

export const MAX_EXTRAS = 12;
const PREFIX: Record<ExtraType, string> = { text: "t", shape: "s", image: "i", mark: "m" };
const ID = /^[tsim]-[a-z0-9]{4,8}$/;

export const extraKey = (e: Pick<Extra, "id">) => `x.${e.id}`;
export const isExtraKey = (k: string) => /^x\.[tsim]-[a-z0-9]{4,8}$/.test(k);
export const extraTypeOfKey = (k: string): ExtraType | null => (isExtraKey(k) ? EXTRA_TYPES.find((t) => PREFIX[t] === k[2]) ?? null : null);

const clamp = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.round(Math.min(max, Math.max(min, v)) * 10) / 10 : fallback;

/** A new element with a sensible size, near the middle of the slide. `random` is passed in so tests are predictable. */
export function newExtra(type: ExtraType, taken: string[], random: () => number = Math.random, shape: ShapeKind = "rect", mark: MarkKind = "arrow"): Extra {
  let id = "";
  do id = `${PREFIX[type]}-${Math.floor(random() * 36 ** 4).toString(36).padStart(4, "0")}`;
  while (taken.includes(id));
  if (type === "text") return { id, type, x: 330, y: 220, w: 300, h: 40, text: "New text" };
  if (type === "image") return { id, type, x: 340, y: 160, w: 280, h: 200 };
  if (type === "mark") {
    if (mark === "arrow") return { id, type, x: 440, y: 230, w: 90, h: 90, mark, turn: 0 };
    if (mark === "ring") return { id, type, x: 380, y: 200, w: 200, h: 110, mark };
    return { id, type, x: 380, y: 220, w: 220, h: 50, mark };
  }
  return { id, type, x: 400, y: 190, w: 160, h: 160, shape };
}

/** Anything (saved data, an AI answer) turned into a safe list: known types, bounded numbers, short text, at most 12. */
export function normalizeExtras(raw: unknown): Extra[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: Extra[] = [];
  for (const r of raw.slice(0, MAX_EXTRAS)) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const type = EXTRA_TYPES.find((t) => t === o.type);
    if (!type || typeof o.id !== "string" || !ID.test(o.id) || out.some((e) => e.id === o.id)) continue;
    const e: Extra = { id: o.id, type, x: clamp(o.x, -200, 960, 100), y: clamp(o.y, -200, 540, 100), w: clamp(o.w, 20, 960, 200), h: clamp(o.h, 10, 540, 100) };
    if (type === "text") e.text = typeof o.text === "string" ? o.text.slice(0, 300) : "";
    if (type === "shape") e.shape = SHAPES.find((s) => s === o.shape) ?? "rect";
    if (type === "mark") {
      e.mark = MARKS.find((m) => m === o.mark) ?? "arrow";
      if (e.mark === "arrow") e.turn = ((Math.round(clamp(o.turn, 0, 360, 0) / 45) * 45) % 360 + 360) % 360;
    }
    if (type === "image") {
      // Only pictures from our own private storage (through the app) or the web over https; never a script or a local file.
      if (typeof o.src === "string" && (IMAGE_PATH.test(o.src) || /^https:\/\/[^\s"'<>]{1,500}$/.test(o.src))) e.src = o.src;
      else continue;
      e.alt = typeof o.alt === "string" ? o.alt.slice(0, 200) : "";
      const crop = normalizeCrop(o.crop);
      if (crop) e.crop = crop;
    }
    out.push(e);
  }
  return out.length ? out : undefined;
}

/** A picture element sized to fit the slide's middle area (without stretching it) and centred. `natW` and `natH` are the picture's own size. */
export function imageExtra(src: string, natW: number, natH: number, alt: string, taken: string[], random: () => number = Math.random, into?: { x: number; y: number; w: number; h: number }): Extra {
  const base = newExtra("image", taken, random);
  if (into) {
    const k = natW > 0 && natH > 0 ? Math.min(into.w / natW, into.h / natH) : 1;
    const w = Math.max(40, Math.round(natW * k)), h = Math.max(30, Math.round(natH * k));
    return { ...base, src, alt: alt.slice(0, 200), w, h, x: Math.round(into.x + (into.w - w) / 2), y: Math.round(into.y + (into.h - h) / 2) };
  }
  const maxW = 640, maxH = 340;
  const scale = natW > 0 && natH > 0 ? Math.min(maxW / natW, maxH / natH) : 1;
  const w = Math.max(40, Math.round(natW * scale)), h = Math.max(30, Math.round(natH * scale));
  return { ...base, src, alt: alt.slice(0, 200), w, h, x: Math.round((960 - w) / 2), y: Math.round((480 - h) / 2) };
}

/** A crop kept inside the picture and not too small. Undefined when it would show the whole picture (so there is nothing to store). */
export function normalizeCrop(raw: unknown): Crop | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const o = raw as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : NaN);
  const [x0, y0, w0, h0] = [num(o.x), num(o.y), num(o.w), num(o.h)];
  if ([x0, y0, w0, h0].some(Number.isNaN)) return undefined;
  const x = Math.min(Math.max(x0, 0), 1 - MIN_CROP), y = Math.min(Math.max(y0, 0), 1 - MIN_CROP);
  const w = Math.min(Math.max(w0, MIN_CROP), 1 - x), h = Math.min(Math.max(h0, MIN_CROP), 1 - y);
  const r = (n: number) => Math.round(n * 1000) / 1000;
  if (x < 0.001 && y < 0.001 && w > 0.999 && h > 0.999) return undefined;
  return { x: r(x), y: r(y), w: r(w), h: r(h) };
}

/**
 * The picture element with a new crop (or none). The element's shape follows the cropped part, so the picture isn't
 * squashed or stretched: it keeps its width, and its height changes. Always works from the whole picture's shape, so
 * cropping again never compounds.
 */
export function cropExtra(e: Extra, crop: Crop | undefined): Extra {
  const next = normalizeCrop(crop);
  const full = (e.w / e.h) * ((e.crop?.h ?? 1) / (e.crop?.w ?? 1)); // width / height of the whole picture
  const aspect = next ? full * (next.w / next.h) : full;
  let w = e.w, h = e.w / aspect;
  if (h > 420) { h = 420; w = h * aspect; }
  const out: Extra = { ...e, w: Math.round(w * 10) / 10, h: Math.round(h * 10) / 10 };
  if (next) out.crop = next; else delete out.crop;
  return out;
}
