import { expect, it } from "vitest";
import { buildCut, type Cut, type Scene } from "./cut";
import { DEFAULTS } from "./timing";
import { draftBeat, motionFor } from "./motion";
import { newStep, tourFor } from "./walkthrough";
import { attachScreens } from "./screens";
import { imageExtra } from "./extras";

const picture = imageExtra("https://example.test/a.png", 1000, 400, "", []);
const second = { ...picture, id: "i-9876", src: "https://example.test/b.png" };
const scene: Scene = {
  design: "bullets",
  heading: "Save",
  narration: "Look for the Save button.",
  points: [],
  extras: [picture, second],
};
const source: Cut = {
  title: "Save",
  objective: "",
  revision: 1,
  settings: { ...DEFAULTS, music: true },
  sections: [scene],
};
const steps = [newStep(picture), { ...newStep(second), anchor: "Save", action: "click" as const }];
const manual: Scene = { ...scene, treatment: "walkthrough", tour: { steps } };
const save = (s: Scene) =>
  buildCut(
    source,
    { ...source, sections: [s] },
    () => false,
    () => false,
  );

it("builds sequences from plain captures and retains masks, crops and manual layouts", () => {
  expect(motionFor(scene)).toBe("walkthrough");
  expect(motionFor({ ...scene, treatment: "classic" })).toBe("classic");
  expect(motionFor({ ...scene, points: ["Keep me"] })).toBe("classic");
  expect(motionFor({ ...scene, overrides: { heading: { dx: 1 } } })).toBe("classic");
  for (const extra of [
    { ...picture, crop: { x: 0, y: 0, w: 0.5, h: 0.5 } },
    { ...picture, type: "mark" as const, mark: "blur" as const },
  ]) {
    expect(motionFor({ ...scene, extras: [extra, second] })).toBe("classic");
    expect(save({ ...manual, extras: [extra, second] })).toBeNull();
  }
});

it("directs a verified screen around its actual arrow, preserving the author's caption", () => {
  const capture = {
    click: "Save",
    src: "test.png",
    ok: true,
    w: 960,
    h: 540,
    box: { x: 0.3, y: 0.5, w: 0.2, h: 0.1 },
  };
  const s = attachScreens(
    [scene, { ...scene, extras: undefined, screen: 1, caption: "Save the file." }],
    [capture],
  ).sections[1];
  const tour = tourFor(s)!;
  expect(tour.steps[0].label).toBe("Save the file.");
  expect(tour.steps[1].anchor).toBe("Save");
  expect(tour.steps[1].x).toBeCloseTo(40, 0);
  expect(tour.steps[1].y).toBeCloseTo(58, 0);
});

it("bounds stored actions, rejects stale or alien media and strips extra fields", () => {
  expect(save(manual)?.sections[0].tour).toEqual({ steps });
  for (const patch of [
    { picture: "i-stale" },
    { zoom: Infinity },
    { action: "bad" },
    { y: 101 },
    { anchor: "x".repeat(101) },
    { label: {} },
    { action: "type", endX: 5 },
    { endY: NaN },
  ]) {
    expect(save({ ...manual, tour: { steps: [{ ...steps[0], ...patch } as (typeof steps)[0]] } })).toBeNull();
  }
  expect(
    save({ ...manual, extras: [{ ...picture, src: "https://example.test/other.png" }, second] }),
  ).toBeNull();
  expect(save({ ...manual, tour: { steps: Array(9).fill(steps[0]) } })).toBeNull();
  expect(
    save({ ...manual, tour: { steps: steps.map((s) => ({ ...s, html: "ignore" })) } })?.sections[0].tour,
  ).toEqual({ steps });
});

it("seeks using the actual durations, including long typed passages", () => {
  const c = {
    start: 1,
    end: 10,
    voice: "",
    animation: { kind: "walkthrough", starts: [2, 8], durations: [4, 1] },
  };
  expect([9, 4, 1, 8.5].map((t) => draftBeat(manual, c, t, manual))).toEqual([2, 0.5, 0, 1.5]);
});

it("retains saved steps across style changes without forcing them onto another layout", () => {
  const switched = { ...manual, design: "cards", treatment: "auto" } as const;
  expect(motionFor(switched)).not.toBe("walkthrough");
  expect(motionFor({ ...switched, treatment: "walkthrough" })).toBe("walkthrough");
});

it("accepts a solid text field fill and rejects arbitrary CSS", () => {
  const fill = (fieldColor: string) =>
    save({ ...manual, tour: { steps: [{ ...steps[0], action: "type", fieldColor, endY: 75 }] } });
  expect(fill("#16171a")?.sections[0].tour?.steps[0].fieldColor).toBe("#16171a");
  expect(fill("url(foo)")).toBeNull();
});
