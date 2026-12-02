// Screenshot requests. When a slide teaches "go here and click this", the AI says which screenshot would help, so the
// author is told what to capture instead of having to think of it. A request is "done" once the slide has a picture on it.
// Requests live only in the editor: they never appear in the video.

export type Shot = {
  /** What the screenshot should show: "The Settings page with Skills open". */
  capture: string;
  /** The thing to point at: "the Upload skill button". */
  point: string;
  /** The author decided this slide doesn't need one. */
  skipped?: boolean;
};

type HasShot = { shot?: Shot; extras?: { type: string }[] };

/** Anything (saved data, an AI answer) turned into a safe request, or undefined if it has no usable text. */
export function normalizeShot(raw: unknown): Shot | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const o = raw as Record<string, unknown>;
  const capture = typeof o.capture === "string" ? o.capture.replace(/\s+/g, " ").trim().slice(0, 200) : "";
  if (!capture) return undefined;
  const point = typeof o.point === "string" ? o.point.replace(/\s+/g, " ").trim().slice(0, 120) : "";
  return { capture, point, ...(o.skipped === true ? { skipped: true } : {}) };
}

export type ShotState = "none" | "needed" | "done" | "skipped";

/** Where a slide stands: no request, waiting for a picture, has one, or the author skipped it. */
export function shotState(section: HasShot): ShotState {
  if (!section.shot) return "none";
  if (section.extras?.some((e) => e.type === "image")) return "done";
  return section.shot.skipped ? "skipped" : "needed";
}

export type ShotSummary = { total: number; done: number; needed: number; missing: { index: number; capture: string; point: string }[] };

/** Counts across the whole lesson, for the checklist. Skipped slides don't count as missing, and aren't in the total. */
export function summarizeShots(sections: HasShot[]): ShotSummary {
  const missing: ShotSummary["missing"] = [];
  let total = 0, done = 0;
  sections.forEach((s, index) => {
    const st = shotState(s);
    if (st === "none" || st === "skipped") return;
    total++;
    if (st === "done") done++;
    else missing.push({ index, capture: s.shot!.capture, point: s.shot!.point });
  });
  return { total, done, needed: missing.length, missing };
}

/** The slide with its screenshot request skipped, or asked for again. Slides with no request are left alone. */
export function setShotSkipped<T extends HasShot>(section: T, skipped: boolean): T {
  if (!section.shot) return section;
  const { skipped: _s, ...rest } = section.shot;
  void _s;
  return { ...section, shot: skipped ? { ...rest, skipped: true } : rest };
}
