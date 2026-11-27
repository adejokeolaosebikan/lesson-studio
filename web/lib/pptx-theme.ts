// Reads the look out of an uploaded PowerPoint (.pptx): its colour scheme, its fonts and its logo.
// It does NOT copy slide layouts (those are drawn by our five designs); it restyles them. Pure apart from reading the zip.
import JSZip from "jszip";
import { DEFAULT_THEME, FONTS, isSafeLogo, normalizeTheme, type FontId, type Theme } from "@/lib/theme";

export const MAX_PPTX_BYTES = 15 * 1024 * 1024;
const MAX_LOGO_BYTES = 150 * 1024;

// ---------- colour helpers ----------

const toRgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
const toHex = (c: number[]) => "#" + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("").toUpperCase();

/** `amount` of the way from colour a towards colour b (0 = a, 1 = b). */
export function mix(a: string, b: string, amount: number): string {
  const x = toRgb(a), y = toRgb(b);
  return toHex(x.map((v, i) => v + (y[i] - v) * amount));
}

/** How light a colour looks, 0 (black) to 1 (white). */
export function lightness(hex: string): number {
  const [r, g, b] = toRgb(hex);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

// ---------- reading the file ----------

export type PptxLook = {
  name: string;
  theme: Theme;
  /** Plain-language notes about anything that couldn't be copied exactly, shown to the person before they save. */
  notes: string[];
};

/** A short wordmark from a file or deck name: its first word, in capitals ("PeakSpan Analyst Training Deck" becomes "PEAKSPAN"). */
export function shortWordmark(name: string): string {
  const first = name.trim().split(/[\s\-_–—:|(]+/).find((w) => /[A-Za-z0-9]/.test(w)) ?? "";
  return first.toUpperCase().slice(0, 14);
}

const norm = (v: string) => v.toLowerCase().replace(/[^a-z]/g, "");

/** The closest font we offer for a font name from the file, or null when there isn't one. */
export function fontFromName(name: string | undefined): FontId | null {
  if (!name) return null;
  const n = norm(name);
  for (const id of Object.keys(FONTS) as FontId[]) {
    const label = norm(FONTS[id].label);
    if (n === label || n.startsWith(label)) return id;
  }
  if (/segoe|calibri|arial|helvetica|verdana|tahoma|aptos/.test(n)) return "opensans";
  if (/georgia|times|cambria|garamond|palatino|book/.test(n)) return "merriweather";
  return null;
}

/** One colour from the theme's colour scheme: <a:accent1><a:srgbClr val="C42323"/></a:accent1> (or a system colour). */
function schemeColor(xml: string, slot: string): string | null {
  const block = xml.match(new RegExp(`<a:${slot}>([\\s\\S]*?)</a:${slot}>`));
  if (!block) return null;
  const v = block[1].match(/<a:srgbClr[^>]*\bval="([0-9a-fA-F]{6})"/) ?? block[1].match(/<a:sysClr[^>]*\blastClr="([0-9a-fA-F]{6})"/);
  return v ? `#${v[1].toUpperCase()}` : null;
}

function fontOf(xml: string, which: "majorFont" | "minorFont"): string | undefined {
  return xml.match(new RegExp(`<a:${which}>[\\s\\S]*?<a:latin[^>]*\\btypeface="([^"]+)"`))?.[1];
}

const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", svg: "image/svg+xml" };

/**
 * Builds a template look from the bytes of a .pptx. Throws a plain-language Error when the file isn't a usable PowerPoint.
 * Colours: accent 1 becomes the accent, the dark/light slots become the dark colour, panels and text. Fonts: the heading and
 * body fonts, matched to the closest one we offer. Logo: the first small picture on the slide master.
 */
export async function themeFromPptx(data: ArrayBuffer | Uint8Array, fileName = ""): Promise<PptxLook> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(data);
  } catch {
    throw new Error("That file isn't a PowerPoint (.pptx). Save it as .pptx from PowerPoint and try again.");
  }
  const themePath = Object.keys(zip.files).filter((p) => /^ppt\/theme\/theme\d+\.xml$/.test(p)).sort()[0];
  if (!themePath) throw new Error("That file has no colour theme in it. Is it a PowerPoint presentation?");
  const xml = await zip.files[themePath].async("string");
  const notes: string[] = [];

  const c = (slot: string) => schemeColor(xml, slot);
  const accent = c("accent1");
  const dk1 = c("dk1"), dk2 = c("dk2"), lt2 = c("lt2");
  if (!accent) notes.push("The file has no accent colour, so the default red was kept.");

  const primary = accent ?? DEFAULT_THEME.colors.primary;
  const dark = dk1 && lightness(dk1) < 0.35 ? dk1 : dk2 && lightness(dk2) < 0.35 ? dk2 : DEFAULT_THEME.colors.dark;
  const text = dk2 && lightness(dk2) < 0.4 ? dk2 : mix(dark, "#FFFFFF", 0.2);
  const panel = lt2 && lightness(lt2) > 0.85 ? lt2 : DEFAULT_THEME.colors.panel;

  const headRaw = fontOf(xml, "majorFont"), bodyRaw = fontOf(xml, "minorFont");
  const headingFont = fontFromName(headRaw) ?? DEFAULT_THEME.headingFont;
  const bodyFont = fontFromName(bodyRaw) ?? DEFAULT_THEME.bodyFont;
  for (const [raw, used] of [[headRaw, headingFont], [bodyRaw, bodyFont]] as const) {
    if (raw && fontFromName(raw) === null) notes.push(`The font “${raw}” isn't available here, so ${FONTS[used].label} is used instead.`);
  }

  // Logo: a small picture the slide master uses.
  let logoUrl: string | undefined;
  const relsPath = "ppt/slideMasters/_rels/slideMaster1.xml.rels";
  const rels = zip.files[relsPath] ? await zip.files[relsPath].async("string") : "";
  const targets = [...rels.matchAll(/Target="([^"]+)"[^>]*\/>/g)].map((m) => m[1]).filter((t) => /media\//.test(t));
  for (const target of targets) {
    const path = "ppt/" + target.replace(/^(\.\.\/)+/, "");
    const ext = path.split(".").pop()?.toLowerCase() ?? "";
    const file = zip.files[path];
    if (!file || !MIME[ext]) continue;
    const bytes = await file.async("uint8array");
    if (bytes.length > MAX_LOGO_BYTES) { notes.push("The logo in the file is too large to embed (over 150 KB), so no logo was copied. You can add a smaller one yourself."); continue; }
    const uri = `data:${MIME[ext]};base64,${Buffer.from(bytes).toString("base64")}`;
    if (isSafeLogo(uri)) { logoUrl = uri; break; }
  }
  if (!logoUrl && !targets.length) notes.push("No logo was found on the slide master. You can add one yourself.");

  const themeName = xml.match(/<a:theme\b[^>]*\bname="([^"]*)"/)?.[1];
  const base = fileName.replace(/\.pptx$/i, "").trim();
  const name = (base || themeName || "Imported template").slice(0, 60);

  const theme = normalizeTheme({
    name,
    colors: {
      primary, dark, text, panel,
      muted: mix(text, "#FFFFFF", 0.4),
      onDarkMuted: mix(primary, "#FFFFFF", 0.55),
      line: mix(panel, "#000000", 0.08),
    },
    headingFont, bodyFont,
    wordmark: { lead: shortWordmark(name), accent: "" },
    footerText: name,
    ...(logoUrl ? { logoUrl } : {}),
  });
  return { name, theme, notes };
}
