import { MIN_CROP, type Crop } from "@/lib/extras";

// The maths behind dragging a crop box. All numbers are fractions of the whole picture (0 to 1), so it works at any size.

export type DragMode = "move" | "n" | "s" | "e" | "w" | "nw" | "ne" | "sw" | "se";

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** The crop after dragging by (dx, dy) from `start`. A drag never leaves the picture and never makes the box smaller than the minimum. */
export function dragCrop(start: Crop, mode: DragMode, dx: number, dy: number): Crop {
  if (mode === "move") {
    return { ...start, x: clamp(start.x + dx, 0, 1 - start.w), y: clamp(start.y + dy, 0, 1 - start.h) };
  }
  let { x, y, w, h } = start;
  const right = start.x + start.w, bottom = start.y + start.h;
  if (mode.includes("w")) { x = clamp(start.x + dx, 0, right - MIN_CROP); w = right - x; }
  if (mode.includes("e")) { w = clamp(start.w + dx, MIN_CROP, 1 - start.x); }
  if (mode.includes("n")) { y = clamp(start.y + dy, 0, bottom - MIN_CROP); h = bottom - y; }
  if (mode.includes("s")) { h = clamp(start.h + dy, MIN_CROP, 1 - start.y); }
  return { x, y, w, h };
}

/** Which way a handle drags, in the order they are drawn. */
export const HANDLES: { mode: DragMode; style: { left: string; top: string }; cursor: string }[] = [
  { mode: "nw", style: { left: "0%", top: "0%" }, cursor: "nwse-resize" },
  { mode: "n", style: { left: "50%", top: "0%" }, cursor: "ns-resize" },
  { mode: "ne", style: { left: "100%", top: "0%" }, cursor: "nesw-resize" },
  { mode: "e", style: { left: "100%", top: "50%" }, cursor: "ew-resize" },
  { mode: "se", style: { left: "100%", top: "100%" }, cursor: "nwse-resize" },
  { mode: "s", style: { left: "50%", top: "100%" }, cursor: "ns-resize" },
  { mode: "sw", style: { left: "0%", top: "100%" }, cursor: "nesw-resize" },
  { mode: "w", style: { left: "0%", top: "50%" }, cursor: "ew-resize" },
];
