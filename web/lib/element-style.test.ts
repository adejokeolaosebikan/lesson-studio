import { describe, expect, it } from "vitest";
import { cleanStyle, describeElement, isElementKey, normalizeOverrides, setOverride, stepScale } from "./element-style";

describe("isElementKey", () => {
  it("accepts the names the slide uses", () => {
    for (const k of ["heading", "subtitle", "note", "tip", "cards.2", "points.0", "cards.1.title", "cards.2.body", "cards.0.icon", "cards.1.items.3"]) expect(isElementKey(k)).toBe(true);
  });
  it("rejects anything else", () => {
    for (const k of ["", "cards", "cards.x.title", "__proto__", "cards.1.items", "heading.0", "constructor"]) expect(isElementKey(k)).toBe(false);
    expect(isElementKey(5)).toBe(false);
  });
});

describe("cleanStyle", () => {
  it("clamps numbers and drops values that equal the original", () => {
    expect(cleanStyle({ dx: 5000, dy: -9000, scale: 1 })).toEqual({ dx: 960, dy: -540 });
    expect(cleanStyle({ scale: 99 })).toEqual({ scale: 3 });
    expect(cleanStyle({ w: 1 })).toEqual({ w: 20 });
  });
  it("accepts only real hex colours and known icons", () => {
    expect(cleanStyle({ color: "#abcdef" })).toEqual({ color: "#ABCDEF" });
    expect(cleanStyle({ color: "red", icon: "not-an-icon" })).toBeNull();
    expect(cleanStyle({ icon: "rocket" })).toEqual({ icon: "rocket" });
  });
  it("ignores junk", () => {
    expect(cleanStyle(null)).toBeNull();
    expect(cleanStyle([1])).toBeNull();
    expect(cleanStyle({ dx: "far", hidden: "yes" })).toBeNull();
    expect(cleanStyle({ dx: NaN })).toBeNull();
  });
});

describe("text decoration", () => {
  it("keeps italic and underline only when on", () => {
    expect(cleanStyle({ italic: true, underline: true })).toEqual({ italic: true, underline: true });
    expect(cleanStyle({ italic: false, underline: "yes" })).toBeNull();
  });
});

describe("box styles", () => {
  it("keeps good values and clamps the rest", () => {
    expect(cleanStyle({ fill: "#ffffff", opacity: 0.456, radius: 999, borderColor: "#e6e6e6", borderWidth: 99, shadow: "strong", h: 5 }))
      .toEqual({ fill: "#FFFFFF", opacity: 0.46, radius: 200, borderColor: "#E6E6E6", borderWidth: 20, shadow: "strong", h: 10 });
  });
  it("drops full opacity and unknown shadows", () => {
    expect(cleanStyle({ opacity: 1 })).toBeNull();
    expect(cleanStyle({ shadow: "huge" })).toBeNull();
    expect(cleanStyle({ radius: 0, borderWidth: 0 })).toEqual({ radius: 0, borderWidth: 0 });
  });
});

describe("normalizeOverrides", () => {
  it("keeps good entries and drops unknown names and empty styles", () => {
    const out = normalizeOverrides({ heading: { color: "#112233" }, bogus: { dx: 3 }, note: {}, "cards.0.icon": { icon: "star" } });
    expect(out).toEqual({ heading: { color: "#112233" }, "cards.0.icon": { icon: "star" } });
  });
  it("returns undefined when nothing is left", () => {
    expect(normalizeOverrides({ bogus: { dx: 1 } })).toBeUndefined();
    expect(normalizeOverrides("x")).toBeUndefined();
  });
});

describe("setOverride", () => {
  it("adds, merges and does not change the input", () => {
    const a = setOverride(undefined, "heading", { color: "#112233" });
    const b = setOverride(a, "heading", { bold: true });
    expect(b).toEqual({ heading: { color: "#112233", bold: true } });
    expect(a).toEqual({ heading: { color: "#112233" } });
  });
  it("removes one setting when given undefined", () => {
    const a = setOverride({ heading: { color: "#112233", bold: true } }, "heading", { color: undefined });
    expect(a).toEqual({ heading: { bold: true } });
  });
  it("removes the element, then the whole object, when nothing is left", () => {
    expect(setOverride({ heading: { bold: true }, note: { bold: true } }, "heading", null)).toEqual({ note: { bold: true } });
    expect(setOverride({ heading: { bold: true } }, "heading", null)).toBeUndefined();
    expect(setOverride({ heading: { dx: 4 } }, "heading", { dx: 0 })).toBeUndefined();
  });
  it("ignores an unknown element", () => {
    const cur = { heading: { bold: true } };
    expect(setOverride(cur, "nope", { bold: true })).toBe(cur);
  });
});

describe("describeElement", () => {
  it("names things the way a person would", () => {
    expect(describeElement("heading")).toEqual({ label: "Slide title", kind: "text" });
    expect(describeElement("cards.1.icon")).toEqual({ label: "Card 2 icon", kind: "icon" });
    expect(describeElement("cards.0.items.2")).toEqual({ label: "Card 1 item 3", kind: "text" });
    expect(describeElement("points.0")).toEqual({ label: "Bullet 1", kind: "text" });
    expect(describeElement("cards.1")).toEqual({ label: "Card 2", kind: "box" });
    expect(describeElement("tip")).toEqual({ label: "Tip bar", kind: "box" });
  });
});

describe("stepScale", () => {
  it("steps up and down and stays in range", () => {
    expect(stepScale(undefined, 1)).toBe(1.1);
    expect(stepScale(1, -1)).toBe(0.9);
    expect(stepScale(1.1, 1)).toBe(1.2);
    expect(stepScale(3, 1)).toBe(3);
    expect(stepScale(0.5, -1)).toBe(0.5);
  });
});

describe("every kind of element a person can add can be styled", () => {
  // Moving, resizing and recolouring all go through these two functions, and both silently ignore a name they don't know.
  // An arrow, ring or blur used to be refused here, so dragging them did nothing.
  it.each(["x.t-ab12", "x.s-ab12", "x.i-ab12", "x.m-ab12"])("accepts %s", (key) => {
    expect(isElementKey(key)).toBe(true);
    expect(setOverride(undefined, key, { dx: 10, dy: 5 })).toEqual({ [key]: { dx: 10, dy: 5 } });
    expect(normalizeOverrides({ [key]: { dx: 10 } })).toEqual({ [key]: { dx: 10 } });
  });
  it("still refuses a name that isn't an element", () => {
    expect(isElementKey("x.z-ab12")).toBe(false);
    expect(setOverride(undefined, "x.z-ab12", { dx: 10 })).toBeUndefined();
  });
});

describe("rotate", () => {
  it("is kept as a whole-turn-safe angle, and dropped when it is no turn at all", () => {
    expect(cleanStyle({ rotate: 90 })).toEqual({ rotate: 90 });
    expect(cleanStyle({ rotate: -90 })).toEqual({ rotate: 270 });
    expect(cleanStyle({ rotate: 450 })).toEqual({ rotate: 90 });
    expect(cleanStyle({ rotate: 360 })).toBeNull();
    expect(cleanStyle({ rotate: "90" })).toBeNull();
  });
});
