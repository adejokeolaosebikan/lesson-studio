import { describe, expect, it } from "vitest";
import { collapseSpaces, containRect, fontName, intersect, lineSpacing, parseColor, rotationFromMatrix, safeFileName, toInches } from "./pptx-export-helpers";

describe("parseColor", () => {
  it("reads the colours a browser reports", () => {
    expect(parseColor("rgb(63, 115, 236)")).toEqual({ hex: "3F73EC", transparency: 0 });
    expect(parseColor("rgba(0, 0, 0, 0.35)")).toEqual({ hex: "000000", transparency: 0.65 });
    expect(parseColor("rgb(255 255 255 / 30%)")).toEqual({ hex: "FFFFFF", transparency: 0.7 });
    expect(parseColor("color(srgb 1 0 0 / 0.5)")).toEqual({ hex: "FF0000", transparency: 0.5 });
    expect(parseColor("#abc")).toEqual({ hex: "AABBCC", transparency: 0 });
    expect(parseColor("transparent")?.transparency).toBe(1);
  });
  it("gives null for anything else", () => {
    expect(parseColor("")).toBeNull();
    expect(parseColor(undefined)).toBeNull();
    expect(parseColor("var(--t-primary)")).toBeNull();
  });
});

describe("fontName", () => {
  it("recognises the app's fonts however the browser spells them", () => {
    expect(fontName('__Open_Sans_a1b2c3, "__Open_Sans_Fallback_a1b2c3", sans-serif')).toBe("Open Sans");
    expect(fontName("openSans, sans-serif")).toBe("Open Sans");
    expect(fontName('"montserrat", "montserrat Fallback"')).toBe("Montserrat");
    expect(fontName("__Plus_Jakarta_Sans_x1")).toBe("Plus Jakarta Sans");
    expect(fontName("playfair, serif")).toBe("Playfair Display");
  });
  it("keeps an unknown font's own name, and uses Arial when there is none", () => {
    expect(fontName("Comic Neue, cursive")).toBe("Comic Neue");
    expect(fontName("sans-serif")).toBe("Arial");
    expect(fontName("")).toBe("Arial");
  });
});

describe("rotationFromMatrix", () => {
  it("finds the turn", () => {
    expect(rotationFromMatrix("none")).toBe(0);
    expect(rotationFromMatrix("matrix(1, 0, 0, 1, 0, 0)")).toBe(0);
    expect(rotationFromMatrix("matrix(0, 1, -1, 0, 0, 0)")).toBe(90);
    expect(rotationFromMatrix("matrix(0, -1, 1, 0, 0, 0)")).toBe(270);
    expect(rotationFromMatrix("matrix(-1, 0, 0, -1, 0, 0)")).toBe(180);
  });
});

describe("geometry", () => {
  it("converts points to inches (72 to the inch)", () => {
    expect(toInches(72)).toBe(1);
    expect(toInches(960)).toBeCloseTo(13.3333, 3);
  });
  it("fits a picture inside its box without stretching it", () => {
    expect(containRect({ x: 0, y: 0, w: 400, h: 400 }, 1600, 900)).toEqual({ x: 0, y: 87.5, w: 400, h: 225 });
    expect(containRect({ x: 10, y: 10, w: 100, h: 50 }, 0, 0)).toEqual({ x: 10, y: 10, w: 100, h: 50 });
  });
  it("finds where two boxes overlap", () => {
    expect(intersect({ x: 0, y: 0, w: 100, h: 100 }, { x: 50, y: 60, w: 100, h: 100 })).toEqual({ x: 50, y: 60, w: 50, h: 40 });
    expect(intersect({ x: 0, y: 0, w: 10, h: 10 }, { x: 20, y: 20, w: 10, h: 10 })).toBeNull();
  });
  it("turns CSS line height into PowerPoint line spacing", () => {
    expect(lineSpacing(24.3, 18)).toBeCloseTo(1.13, 2);
    expect(lineSpacing(null, 18)).toBe(1);
  });
});

describe("text and names", () => {
  it("collapses spaces the way a browser shows them", () => {
    expect(collapseSpaces("a \n  b", false)).toBe("a b");
    expect(collapseSpaces("a  b\nc", true)).toBe("a b\nc");
  });
  it("makes a safe file name", () => {
    expect(safeFileName('Run: the "Stress-Test"?', "pptx")).toBe("Run the Stress-Test.pptx");
    expect(safeFileName("   ", "pdf")).toBe("lesson.pdf");
  });
});
