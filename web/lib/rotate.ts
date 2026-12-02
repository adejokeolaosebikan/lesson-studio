// The maths for turning an element by dragging a handle. Angles are in degrees, 0 = pointing up, going clockwise.

/** Any angle as a number from 0 up to (not including) 360, to one decimal place. */
export function normalizeAngle(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  return (((Math.round(deg * 10) / 10) % 360) + 360) % 360;
}

/** The direction from the centre (cx, cy) towards the point (x, y): 0 = straight up, 90 = right, 180 = down. Screen coordinates (y grows downward). */
export function pointerAngle(cx: number, cy: number, x: number, y: number): number {
  return normalizeAngle((Math.atan2(x - cx, -(y - cy)) * 180) / Math.PI);
}

/**
 * The turn to give an element so it faces the pointer. `rest` is the direction the element faces when not turned
 * (an arrow is drawn pointing up and to the left, which is -45). `snap` rounds to 15 degrees, for a clean angle.
 */
export function rotationFor(cx: number, cy: number, x: number, y: number, rest = 0, snap = false): number {
  const a = pointerAngle(cx, cy, x, y) - rest;
  return normalizeAngle(snap ? Math.round(a / 15) * 15 : a);
}
