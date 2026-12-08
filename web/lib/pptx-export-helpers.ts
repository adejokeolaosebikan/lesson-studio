// Small, pure conversions the PowerPoint export needs. The export itself reads the slides the browser has already drawn
// (components/ExportView.tsx, lib/pptx-export.ts); these turn what it reads into what a .pptx file wants. All tested.

/** A CSS colour as a 6-digit hex (no #) and how see-through it is (0 = solid, 1 = invisible). Null when it can't be read. */
export function parseColor(css: string | null | undefined): { hex: string; transparency: number } | null {
  if (!css) return null;
  const c = css.trim().toLowerCase();
  if (c === "transparent") return { hex: "FFFFFF", transparency: 1 };
  const hex2 = (n: number) => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, "0").toUpperCase();
  // rgb(10, 20, 30) / rgba(10, 20, 30, 0.5) / rgb(10 20 30 / 50%)
  let m = c.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+)(%?))?\s*\)$/);
  if (m) {
    const a = m[4] === undefined ? 1 : m[5] ? Number(m[4]) / 100 : Number(m[4]);
    return { hex: hex2(+m[1]) + hex2(+m[2]) + hex2(+m[3]), transparency: Math.round((1 - Math.min(1, Math.max(0, a))) * 100) / 100 };
  }
  // color(srgb 0.1 0.2 0.3 / 0.5): what the browser can report for mixed colours
  m = c.match(/^color\(\s*srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+)(%?))?\s*\)$/);
  if (m) {
    const a = m[4] === undefined ? 1 : m[5] ? Number(m[4]) / 100 : Number(m[4]);
    return { hex: hex2(+m[1] * 255) + hex2(+m[2] * 255) + hex2(+m[3] * 255), transparency: Math.round((1 - Math.min(1, Math.max(0, a))) * 100) / 100 };
  }
  m = c.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/);
  if (m) {
    const h = m[1].length === 3 ? m[1].split("").map((x) => x + x).join("") : m[1];
    return { hex: h.toUpperCase(), transparency: 0 };
  }
  return null;
}

const KNOWN_FONTS: [string, string][] = [
  ["montserrat", "Montserrat"], ["opensans", "Open Sans"], ["plusjakarta", "Plus Jakarta Sans"], ["jakarta", "Plus Jakarta Sans"], ["inter", "Inter"],
  ["poppins", "Poppins"], ["lato", "Lato"], ["roboto", "Roboto"], ["nunito", "Nunito"], ["raleway", "Raleway"],
  ["playfair", "Playfair Display"], ["merriweather", "Merriweather"],
];

/**
 * The font a slide used, as a name PowerPoint and Google Slides know. The browser reports app fonts with made-up names
 * ("__Open_Sans_a1b2c3", "openSans"), so the name is matched loosely against the fonts a template may use.
 */
export function fontName(family: string | null | undefined): string {
  const first = (family ?? "").split(",")[0].replace(/["']/g, "").trim();
  const flat = first.toLowerCase().replace(/[^a-z0-9]/g, "");
  for (const [key, name] of KNOWN_FONTS) if (flat.includes(key)) return name;
  return first && !/^(sans-serif|serif|system-ui|ui-sans-serif)$/i.test(first) ? first : "Arial";
}

/** The turn, in degrees (0 to 359), of a CSS `matrix(a, b, c, d, e, f)`; 0 for no transform. */
export function rotationFromMatrix(transform: string | null | undefined): number {
  const m = (transform ?? "").match(/^matrix\(\s*([-\d.e]+)[\s,]+([-\d.e]+)/);
  if (!m) return 0;
  const deg = (Math.atan2(Number(m[2]), Number(m[1])) * 180) / Math.PI;
  return Math.round(((deg % 360) + 360) % 360 * 10) / 10;
}

/** The slide is 960 points wide and a PowerPoint widescreen slide is 13.333 inches wide: 72 points to the inch. */
export const SLIDE_INCHES = { w: 960 / 72, h: 540 / 72 };
export const toInches = (points: number): number => Math.round((points / 72) * 10000) / 10000;

export type Rect = { x: number; y: number; w: number; h: number };

/** Where a picture of the given shape actually sits inside a box that shows it whole (CSS `object-fit: contain`). */
export function containRect(box: Rect, natW: number, natH: number): Rect {
  if (!(natW > 0) || !(natH > 0)) return box;
  const k = Math.min(box.w / natW, box.h / natH);
  const w = natW * k, h = natH * k;
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}

/** The overlap of two boxes, or null when they don't touch. */
export function intersect(a: Rect, b: Rect): Rect | null {
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
  const r = Math.min(a.x + a.w, b.x + b.w), btm = Math.min(a.y + a.h, b.y + b.h);
  return r - x > 0.5 && btm - y > 0.5 ? { x, y, w: r - x, h: btm - y } : null;
}

/** Spacing between lines as PowerPoint wants it: a multiple of the font's normal line (about 1.2 times its size). */
export function lineSpacing(lineHeightPx: number | null, fontSizePx: number): number {
  if (!lineHeightPx || !(fontSizePx > 0)) return 1;
  return Math.round((lineHeightPx / (fontSizePx * 1.2)) * 100) / 100;
}

/** CSS whitespace the way a browser shows it: runs of spaces and line breaks become one space (unless the text keeps its breaks). */
export function collapseSpaces(text: string, keepBreaks: boolean): string {
  return keepBreaks ? text.replace(/[ \t]+/g, " ") : text.replace(/\s+/g, " ");
}

/** A file name for the download: the lesson's title with anything a file system dislikes removed. */
export function safeFileName(title: string, ext: string): string {
  const base = title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, 80) || "lesson";
  return `${base}.${ext}`;
}
