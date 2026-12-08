// Turns the slides the browser has drawn into an editable PowerPoint file (which Google Slides also opens).
//
// It reads the finished slide on screen instead of re-implementing every layout: each box with a colour becomes a shape, each
// piece of text becomes a real text box (font, size, colour and position taken from what the browser worked out), pictures
// keep their crop, and arrows and icons are kept as pictures. So every design, every edit and everything an author added comes
// across without code per design. The narration goes in the speaker notes. Runs in the browser only.
import type PptxGenJS from "pptxgenjs";
import {
  collapseSpaces, containRect, fontName, intersect, lineSpacing, parseColor, rotationFromMatrix, toInches, type Rect,
} from "@/lib/pptx-export-helpers";

export type ExportSlide = { /** The drawn slide: its outermost 960-wide box. */ root: HTMLElement; /** What the voiceover says; becomes the speaker notes. */ notes: string };
export type ExportResult = { blob: Blob; /** Things that couldn't be carried over, in plain words. */ warnings: string[] };

type Ctx = { pptx: PptxGenJS; slide: ReturnType<PptxGenJS["addSlide"]>; origin: DOMRect; scale: number; root: HTMLElement; warnings: string[]; images: Map<string, Promise<ImageBitmap | null>> };
type Run = { text: string; options: Record<string, unknown> };

const SLIDE = { w: 960, h: 540 };
const INLINE_TAGS = new Set(["SPAN", "B", "STRONG", "I", "EM", "U", "A", "SMALL", "MARK", "BR", "SUB", "SUP"]);

export async function buildPptx(slides: ExportSlide[], title: string): Promise<ExportResult> {
  const { default: Pptx } = await import("pptxgenjs");
  const pptx = new Pptx();
  pptx.layout = "LAYOUT_WIDE"; // 13.33 x 7.5 inches, the 16:9 slide
  pptx.title = title;
  const warnings: string[] = [];
  const images = new Map<string, Promise<ImageBitmap | null>>();
  for (const s of slides) {
    const slide = pptx.addSlide();
    const origin = s.root.getBoundingClientRect();
    const ctx: Ctx = { pptx, slide, origin, scale: SLIDE.w / origin.width, root: s.root, warnings, images };
    const bg = parseColor(getComputedStyle(s.root).backgroundColor);
    slide.background = { color: bg && bg.transparency < 1 ? bg.hex : "FFFFFF" };
    for (const child of Array.from(s.root.children)) await walk(child, ctx, 1);
    if (s.notes.trim()) slide.addNotes(s.notes.trim());
  }
  const blob = (await pptx.write({ outputType: "blob" })) as Blob;
  return { blob, warnings: [...new Set(warnings)] };
}

// ---------- geometry ----------

const rel = (r: DOMRect, c: Ctx): Rect => ({ x: (r.left - c.origin.left) * c.scale, y: (r.top - c.origin.top) * c.scale, w: r.width * c.scale, h: r.height * c.scale });

/** An element's box on the slide in points, and how far it is turned. A turned element's own size is used, not its bounding box. */
function boxOf(el: Element, cs: CSSStyleDeclaration, c: Ctx): { rect: Rect; rotate: number } {
  const bounds = el.getBoundingClientRect();
  const rotate = rotationFromMatrix(cs.transform);
  if (!rotate) return { rect: rel(bounds, c), rotate: 0 };
  const w = el instanceof HTMLElement ? el.offsetWidth : parseFloat(cs.width) || bounds.width;
  const h = el instanceof HTMLElement ? el.offsetHeight : parseFloat(cs.height) || bounds.height;
  const cx = bounds.left + bounds.width / 2, cy = bounds.top + bounds.height / 2;
  return { rect: rel(new DOMRect(cx - w / 2, cy - h / 2, w, h), c), rotate };
}

const onSlide = (r: Rect) => r.x < SLIDE.w && r.y < SLIDE.h && r.x + r.w > 0 && r.y + r.h > 0 && r.w > 0.2 && r.h > 0.2;
const inch = (r: Rect) => ({ x: toInches(r.x), y: toInches(r.y), w: toInches(r.w), h: toInches(r.h) });

// ---------- the walk ----------

async function walk(el: Element, c: Ctx, parentOpacity: number): Promise<void> {
  const cs = getComputedStyle(el);
  if (cs.display === "none" || cs.visibility === "hidden") return;
  const opacity = parentOpacity * (cs.opacity === "" ? 1 : parseFloat(cs.opacity));
  if (!(opacity > 0.01)) return;

  const tag = el.tagName.toLowerCase();
  if (tag === "svg") { await addSvg(el as SVGElement, cs, c, opacity); return; }
  if (tag === "img") { await addImage(el as HTMLImageElement, cs, c, opacity); return; }
  if (!(el instanceof HTMLElement)) return;

  addBox(el, cs, c, opacity);

  if (el.textContent?.trim() && inlineOnly(el)) {
    const runs = runsOf(el, cs);
    if (runs.length) addText(c, runs, contentBox(el, cs, c), cs, opacity);
    return;
  }
  for (const node of Array.from(el.childNodes)) {
    if (node instanceof Element) await walk(node, c, opacity);
    else if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) {
      const range = document.createRange();
      range.selectNodeContents(node);
      const text = styleText(collapseSpaces(node.textContent, keepsBreaks(cs)).trim(), cs);
      addText(c, [{ text, options: runStyle(cs) }], rel(range.getBoundingClientRect(), c), cs, opacity);
    }
  }
}

/** True when everything inside is text or inline formatting, so the whole thing is one text box. */
function inlineOnly(el: Element): boolean {
  return Array.from(el.childNodes).every((n) => {
    if (n.nodeType === Node.TEXT_NODE) return true;
    if (!(n instanceof HTMLElement) || !INLINE_TAGS.has(n.tagName)) return false;
    return getComputedStyle(n).display === "inline" && inlineOnly(n);
  });
}

const keepsBreaks = (cs: CSSStyleDeclaration) => /pre/.test(cs.whiteSpace);

/** The text area of a box: its edge minus padding and border. */
function contentBox(el: HTMLElement, cs: CSSStyleDeclaration, c: Ctx): Rect {
  const r = rel(el.getBoundingClientRect(), c);
  const px = (v: string) => (parseFloat(v) || 0) * c.scale;
  const l = px(cs.paddingLeft) + px(cs.borderLeftWidth), t = px(cs.paddingTop) + px(cs.borderTopWidth);
  const rr = px(cs.paddingRight) + px(cs.borderRightWidth), b = px(cs.paddingBottom) + px(cs.borderBottomWidth);
  return { x: r.x + l, y: r.y + t, w: Math.max(1, r.w - l - rr), h: Math.max(1, r.h - t - b) };
}

// ---------- boxes (backgrounds, borders, shadows) ----------

function addBox(el: HTMLElement, cs: CSSStyleDeclaration, c: Ctx, opacity: number): void {
  const bg = parseColor(cs.backgroundColor);
  const filled = Boolean(bg && bg.transparency < 1);
  const bw = (parseFloat(cs.borderTopWidth) || 0) * c.scale;
  const bc = cs.borderTopStyle !== "none" ? parseColor(cs.borderTopColor) : null;
  const lined = bw > 0.2 && Boolean(bc && bc.transparency < 1);
  const blurred = [cs.backdropFilter, (cs as unknown as Record<string, string>).webkitBackdropFilter].some((f) => f && f !== "none");
  if (!filled && !lined && !blurred) return;

  const { rect, rotate } = boxOf(el, cs, c);
  if (!onSlide(rect)) return;
  const radius = cornerRadius(cs, rect, c);
  const round = Math.min(rect.w, rect.h) / 2;
  const type = radius >= round * 0.98 && Math.abs(rect.w - rect.h) / Math.max(rect.w, rect.h) < 0.05 ? "ellipse" : radius > 0.5 ? "roundRect" : "rect";
  const shape = c.pptx.ShapeType[type];

  // A blur over something private is a solid grey block: a real blur can't be carried across, and the thing must stay hidden.
  const fill = blurred ? { color: "BDBDBD", transparency: 0 } : filled ? { color: bg!.hex, transparency: Math.round((1 - (1 - bg!.transparency) * opacity) * 100) } : undefined;
  const shadow = shadowOf(cs.boxShadow, c);
  c.slide.addShape(shape, {
    ...inch(rect), ...(fill ? { fill } : {}), ...(lined ? { line: { color: bc!.hex, width: bw, transparency: Math.round((1 - (1 - bc!.transparency) * opacity) * 100) } } : {}),
    ...(type === "roundRect" ? { rectRadius: toInches(Math.min(radius, round)) } : {}), ...(rotate ? { rotate } : {}), ...(shadow && fill ? { shadow } : {}),
  });
}

function cornerRadius(cs: CSSStyleDeclaration, rect: Rect, c: Ctx): number {
  const v = cs.borderTopLeftRadius || "0px";
  if (v.endsWith("%")) return (Math.min(rect.w, rect.h) * parseFloat(v)) / 100;
  return (parseFloat(v) || 0) * c.scale;
}

/** A soft drop shadow, as PowerPoint draws one. Hard outlines (no blur) and none at all give nothing. */
function shadowOf(css: string, c: Ctx): { type: "outer"; color: string; opacity: number; blur: number; offset: number; angle: number } | null {
  if (!css || css === "none") return null;
  const nums = Array.from(css.matchAll(/(-?[\d.]+)px/g)).map((m) => parseFloat(m[1]) * c.scale);
  if (nums.length < 3 || nums[2] <= 0) return null;
  return { type: "outer", color: "000000", opacity: 0.18, blur: Math.min(30, nums[2]), offset: Math.min(10, Math.abs(nums[1])), angle: 90 };
}

// ---------- text ----------

function styleText(text: string, cs: CSSStyleDeclaration): string {
  return cs.textTransform === "uppercase" ? text.toUpperCase() : cs.textTransform === "lowercase" ? text.toLowerCase() : text;
}

function runStyle(cs: CSSStyleDeclaration): Record<string, unknown> {
  const color = parseColor(cs.color);
  const size = parseFloat(cs.fontSize) || 16; // in browser pixels; addText brings it onto the slide (960 wide = 960 points)
  return {
    fontFace: fontName(cs.fontFamily), fontSize: Math.round(size * 10) / 10, color: color?.hex ?? "000000", bold: parseInt(cs.fontWeight, 10) >= 600,
    italic: cs.fontStyle === "italic", ...(cs.textDecorationLine.includes("underline") ? { underline: { style: "sng" } } : {}),
    ...(color && color.transparency > 0 ? { transparency: Math.round(color.transparency * 100) } : {}),
  };
}

/** The text of an element as styled runs: inline children (a coloured word, bold) keep their own look. */
function runsOf(el: HTMLElement, base: CSSStyleDeclaration): Run[] {
  const runs: Run[] = [];
  const keep = keepsBreaks(base);
  const visit = (node: Node, cs: CSSStyleDeclaration) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = styleText(collapseSpaces(node.textContent ?? "", keep), cs);
      if (text) runs.push({ text, options: runStyle(cs) });
    } else if (node instanceof HTMLElement) {
      if (node.tagName === "BR") { if (runs.length) runs[runs.length - 1].options.breakLine = true; return; }
      const inner = getComputedStyle(node);
      for (const child of Array.from(node.childNodes)) visit(child, inner);
    }
  };
  for (const child of Array.from(el.childNodes)) visit(child, base);
  if (runs.length) {
    runs[0].text = runs[0].text.trimStart();
    runs[runs.length - 1].text = runs[runs.length - 1].text.trimEnd();
  }
  return runs.filter((r) => r.text !== "" || r.options.breakLine);
}

function addText(c: Ctx, runs: Run[], area: Rect, cs: CSSStyleDeclaration, opacity: number): void {
  if (!onSlide(area)) return;
  // Runs were styled in browser pixels: bring them onto the slide's scale.
  const scaled = runs.map((r) => ({ text: r.text, options: { ...r.options, fontSize: Number(r.options.fontSize) * c.scale, ...(opacity < 1 ? { transparency: Math.round((1 - opacity) * 100) } : {}) } }));
  const align = cs.textAlign === "center" ? "center" : cs.textAlign === "right" || cs.textAlign === "end" ? "right" : "left";
  // A little extra width, because PowerPoint's text is never exactly as wide as the browser's, and a narrower box would wrap early.
  const extra = Math.max(4, area.w * 0.05);
  const w = Math.min(SLIDE.w, area.w + extra);
  const x = align === "right" ? area.x + area.w - w : align === "center" ? area.x + (area.w - w) / 2 : area.x;
  const fontPx = parseFloat(cs.fontSize) || 16;
  const lh = cs.lineHeight === "normal" ? null : parseFloat(cs.lineHeight);
  c.slide.addText(scaled as never, {
    ...inch({ x, y: area.y, w, h: area.h }), margin: 0, valign: "top", align, wrap: !/nowrap/.test(cs.whiteSpace),
    lineSpacingMultiple: lineSpacing(lh, fontPx), fit: "none",
  });
}

// ---------- pictures ----------

function loadBitmap(src: string, c: Ctx): Promise<ImageBitmap | null> {
  let p = c.images.get(src);
  if (!p) {
    p = fetch(src, { credentials: "same-origin" }).then((r) => (r.ok ? r.blob() : Promise.reject(new Error("bad status")))).then((b) => createImageBitmap(b)).catch(() => null);
    c.images.set(src, p);
  }
  return p;
}

const dataUrl = (canvas: HTMLCanvasElement) => canvas.toDataURL("image/png");

async function addImage(img: HTMLImageElement, cs: CSSStyleDeclaration, c: Ctx, opacity: number): Promise<void> {
  const src = img.currentSrc || img.src;
  const bmp = await loadBitmap(src, c);
  if (!bmp) { c.warnings.push("A picture couldn't be copied into the file, so it was left out."); return; }

  const frame = rel(img.getBoundingClientRect(), c);
  // Where the whole picture sits (a picture fitted into its frame keeps its shape), then what of it is visible.
  const whole = cs.objectFit === "contain" ? containRect(frame, bmp.width, bmp.height) : frame;
  let visible: Rect | null = intersect(whole, { x: 0, y: 0, w: SLIDE.w, h: SLIDE.h });
  for (let p = img.parentElement; visible && p && p !== c.root.parentElement; p = p.parentElement) {
    if (getComputedStyle(p).overflow !== "visible") visible = intersect(visible, rel(p.getBoundingClientRect(), c));
  }
  if (!visible) return;

  // Cut out just the visible part at the picture's own resolution, so a crop in the app is a crop in the file.
  const k = Math.min(bmp.width / whole.w, 2400 / visible.w);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(visible.w * k));
  canvas.height = Math.max(1, Math.round(visible.h * k));
  const g = canvas.getContext("2d");
  if (!g) return;
  const sk = bmp.width / whole.w;
  g.drawImage(bmp, (visible.x - whole.x) * sk, (visible.y - whole.y) * sk, visible.w * sk, visible.h * sk, 0, 0, canvas.width, canvas.height);
  c.slide.addImage({ data: dataUrl(canvas), ...inch(visible), ...(opacity < 1 ? { transparency: Math.round((1 - opacity) * 100) } : {}) });
}

/** Arrows and icons: drawn once into a picture, with the colours the browser worked out, and turned as they were on the slide. */
async function addSvg(svg: SVGElement, cs: CSSStyleDeclaration, c: Ctx, opacity: number): Promise<void> {
  const { rect, rotate } = boxOf(svg, cs, c);
  if (!onSlide(rect)) return;
  const clone = svg.cloneNode(true) as SVGElement;
  inlineStyles(svg, clone);
  const w = parseFloat(cs.width) || svg.getBoundingClientRect().width, h = parseFloat(cs.height) || svg.getBoundingClientRect().height;
  clone.setAttribute("width", String(w * 3));
  clone.setAttribute("height", String(h * 3));
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.removeAttribute("style");
  try {
    const image = new Image();
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(clone))}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(w * 3); canvas.height = Math.round(h * 3);
    canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
    c.slide.addImage({ data: dataUrl(canvas), ...inch(rect), ...(rotate ? { rotate } : {}), ...(opacity < 1 ? { transparency: Math.round((1 - opacity) * 100) } : {}) });
  } catch {
    c.warnings.push("An arrow or icon couldn't be copied into the file, so it was left out.");
  }
}

/** Copies the colours the browser worked out onto the SVG itself, because a stand-alone SVG knows nothing about the page's CSS variables. */
function inlineStyles(from: Element, to: Element): void {
  const cs = getComputedStyle(from);
  for (const prop of ["fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "opacity", "fill-opacity", "stroke-opacity"]) {
    const v = cs.getPropertyValue(prop);
    if (v) to.setAttribute(prop, v);
  }
  to.removeAttribute("style");
  to.removeAttribute("class");
  const a = Array.from(from.children), b = Array.from(to.children);
  a.forEach((child, i) => { if (b[i]) inlineStyles(child, b[i]); });
}
