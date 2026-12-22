import type { SlideContent } from "./designs";
import type { Extra } from "./extras";

export const actions = {
  show: "Reveal",
  click: "Click",
  focus: "Spotlight",
  type: "Type",
  drag: "Select range",
  move: "Move arrow",
  confirm: "Confirm",
};
export type Action = keyof typeof actions;
export type Step = {
  picture: string;
  label: string;
  anchor: string;
  action: Action;
  // Coordinates are percentages of the original capture, independent of output size.
  x: number;
  y: number;
  endX: number;
  endY: number;
  zoom: number;
  fieldColor?: string;
};
export type Tour = { steps: Step[] };
export const maxSteps = 8;
type Content = SlideContent & { targetLabel?: string; tour?: Tour; treatment?: string };

export function pictures(scene: SlideContent) {
  const extras = scene.extras ?? [];
  // Reframing a protected picture could expose content behind a mask or outside a crop.
  if (extras.some((e) => e.mark === "blur" || e.crop || scene.overrides?.["x." + e.id]?.hidden)) return [];
  return extras.filter((e) => e.type === "image" && e.src);
}

export function newStep(image: Extra, label = ""): Step {
  return { picture: image.id, label, anchor: "", action: "show", x: 50, y: 50, endX: 80, endY: 50, zoom: 1 };
}

export function readTour(raw: unknown, scene: SlideContent): Tour | undefined {
  if (
    !raw ||
    typeof raw !== "object" ||
    !("steps" in raw) ||
    !Array.isArray(raw.steps) ||
    !raw.steps.length ||
    raw.steps.length > maxSteps
  )
    return;
  const images = pictures(scene);
  const steps: Step[] = [];
  for (const s of raw.steps) {
    if (
      !s ||
      typeof s.action !== "string" ||
      !Object.hasOwn(actions, s.action) ||
      !images.some((e) => e.id === s.picture) ||
      typeof s.label !== "string" ||
      s.label.length > 48 ||
      typeof s.anchor !== "string" ||
      s.anchor.length > 100 ||
      ![s.x, s.y, s.endX, s.endY].every((v) => Number.isFinite(v) && v >= 0 && v <= 100) ||
      (s.action === "type" && (s.endX <= s.x || s.endY <= s.y)) ||
      (s.fieldColor !== undefined &&
        (typeof s.fieldColor !== "string" || !/^#[0-9a-f]{6}$/i.test(s.fieldColor))) ||
      !Number.isFinite(s.zoom) ||
      s.zoom < 1 ||
      s.zoom > 3
    )
      return;
    const { picture, action, label, anchor, x, y, endX, endY, zoom, fieldColor } = s;
    steps.push({ picture, action, label, anchor, x, y, endX, endY, zoom, fieldColor });
  }
  return { steps };
}

// The screens-first writer supplies a checked target. Derive the cursor from the
// actual arrow tip, so moving the mark changes the tour without stale coordinates.
export function automaticTour(scene: Content): Tour | undefined {
  if (scene.design !== "bullets" || scene.points?.length || Object.keys(scene.overrides ?? {}).length) return;
  const images = pictures(scene);
  const extras = scene.extras ?? [];
  if (images.length >= 2 && images.length <= maxSteps && images.length === extras.length) {
    return { steps: images.map((image) => newStep(image)) };
  }
  const [image] = images;
  const arrow = extras.find((e) => e.mark === "arrow");
  const caption = extras.find((e) => e.type === "text")?.text;
  const count = scene.narration?.trim().split(/\s+/).length ?? 0;
  if (
    !image ||
    images.length !== 1 ||
    !arrow ||
    (caption?.length ?? 0) > 48 ||
    (!caption && count < 5) ||
    extras.length !== (caption ? 3 : 2) ||
    !scene.targetLabel ||
    scene.targetLabel.length > 48
  )
    return;
  const r = ((arrow.turn ?? 0) * Math.PI) / 180;
  const d = -0.42 * Math.min(arrow.w, arrow.h);
  const x = (100 * (arrow.x + arrow.w / 2 + d * (Math.cos(r) - Math.sin(r)) - image.x)) / image.w;
  const y = (100 * (arrow.y + arrow.h / 2 + d * (Math.cos(r) + Math.sin(r)) - image.y)) / image.h;
  if (Math.min(x, y) < 0 || Math.max(x, y) > 100) return;
  return {
    steps: [
      newStep(image, caption),
      { ...newStep(image, scene.targetLabel), action: "focus", x, y, zoom: 1.55, anchor: scene.targetLabel },
    ],
  };
}

export function tourFor(scene: Content) {
  return scene.treatment === "walkthrough" ? readTour(scene.tour, scene) : automaticTour(scene);
}
