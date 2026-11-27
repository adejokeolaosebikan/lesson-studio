// Things a person adds to a slide on top of the template's layout: text boxes and shapes (images come later).
// Each has a name (`x.t-ab12`) so it can be selected, moved and styled like any other element. Pure functions, tested.

export const EXTRA_TYPES = ["text", "shape", "image"] as const;
export type ExtraType = (typeof EXTRA_TYPES)[number];
export const SHAPES = ["rect", "ellipse"] as const;
export type ShapeKind = (typeof SHAPES)[number];

export type Extra = {
  id: string;
  type: ExtraType;
  /** Where it starts and how big it is, in template points (the slide is 960 x 540). */
  x: number; y: number; w: number; h: number;
  text?: string;
  shape?: ShapeKind;
  /** Images: the address of the picture and its description for screen readers. */
  src?: string;
  alt?: string;
};

export const MAX_EXTRAS = 12;
const PREFIX: Record<ExtraType, string> = { text: "t", shape: "s", image: "i" };
const ID = /^[tsi]-[a-z0-9]{4,8}$/;

export const extraKey = (e: Pick<Extra, "id">) => `x.${e.id}`;
export const isExtraKey = (k: string) => /^x\.[tsi]-[a-z0-9]{4,8}$/.test(k);
export const extraTypeOfKey = (k: string): ExtraType | null => (isExtraKey(k) ? EXTRA_TYPES.find((t) => PREFIX[t] === k[2]) ?? null : null);

const clamp = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.round(Math.min(max, Math.max(min, v)) * 10) / 10 : fallback;

/** A new element with a sensible size, near the middle of the slide. `random` is passed in so tests are predictable. */
export function newExtra(type: ExtraType, taken: string[], random: () => number = Math.random, shape: ShapeKind = "rect"): Extra {
  let id = "";
  do id = `${PREFIX[type]}-${Math.floor(random() * 36 ** 4).toString(36).padStart(4, "0")}`;
  while (taken.includes(id));
  if (type === "text") return { id, type, x: 330, y: 220, w: 300, h: 40, text: "New text" };
  if (type === "image") return { id, type, x: 340, y: 160, w: 280, h: 200 };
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
    if (type === "image") {
      // Only pictures from our own storage or the web over https; never a script or a local file.
      if (typeof o.src === "string" && /^https:\/\/[^\s"'<>]{1,500}$/.test(o.src)) e.src = o.src;
      else continue;
      e.alt = typeof o.alt === "string" ? o.alt.slice(0, 200) : "";
    }
    out.push(e);
  }
  return out.length ? out : undefined;
}
