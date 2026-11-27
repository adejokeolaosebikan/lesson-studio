import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { fontFromName, lightness, mix, shortWordmark, themeFromPptx } from "./pptx-theme";

const THEME_XML = (accent = "1A73E8", major = "Montserrat", minor = "Calibri") => `<?xml version="1.0"?>
<a:theme xmlns:a="x" name="Acme Brand"><a:themeElements><a:clrScheme name="Acme">
<a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1>
<a:dk2><a:srgbClr val="1F2937"/></a:dk2><a:lt2><a:srgbClr val="F3F4F6"/></a:lt2>
<a:accent1><a:srgbClr val="${accent}"/></a:accent1></a:clrScheme>
<a:fontScheme name="f"><a:majorFont><a:latin typeface="${major}"/></a:majorFont><a:minorFont><a:latin typeface="${minor}"/></a:minorFont></a:fontScheme>
</a:themeElements></a:theme>`;

// A 1x1 transparent PNG.
const PNG = Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64"));

async function pptx(opts: { theme?: string; logo?: Uint8Array | null; skipTheme?: boolean } = {}) {
  const zip = new JSZip();
  if (!opts.skipTheme) zip.file("ppt/theme/theme1.xml", opts.theme ?? THEME_XML());
  if (opts.logo !== null) {
    zip.file("ppt/media/image1.png", opts.logo ?? PNG);
    zip.file("ppt/slideMasters/_rels/slideMaster1.xml.rels", `<Relationships><Relationship Id="rId1" Type="x/image" Target="../media/image1.png"/></Relationships>`);
  }
  return zip.generateAsync({ type: "uint8array" });
}

describe("colour helpers", () => {
  it("mixes and measures lightness", () => {
    expect(mix("#000000", "#FFFFFF", 0.5)).toBe("#808080");
    expect(mix("#102030", "#102030", 0.7)).toBe("#102030");
    expect(lightness("#000000")).toBe(0);
    expect(lightness("#FFFFFF")).toBeCloseTo(1, 5);
  });
});

describe("fontFromName", () => {
  it("matches fonts we offer and close relatives", () => {
    expect(fontFromName("Montserrat")).toBe("montserrat");
    expect(fontFromName("Open Sans Light")).toBe("opensans");
    expect(fontFromName("Calibri")).toBe("opensans");
    expect(fontFromName("Georgia")).toBe("merriweather");
    expect(fontFromName("Zapfino")).toBeNull();
    expect(fontFromName(undefined)).toBeNull();
  });
});

describe("themeFromPptx", () => {
  it("reads colours, fonts, name and logo", async () => {
    const look = await themeFromPptx(await pptx(), "Acme.pptx");
    expect(look.name).toBe("Acme");
    expect(look.theme.colors.primary).toBe("#1A73E8");
    expect(look.theme.colors.dark).toBe("#000000");
    expect(look.theme.colors.panel).toBe("#F3F4F6");
    expect(look.theme.headingFont).toBe("montserrat");
    expect(look.theme.bodyFont).toBe("opensans");
    expect(look.theme.logoUrl).toMatch(/^data:image\/png;base64,/);
    expect(look.notes).toEqual([]); // Calibri maps to Open Sans without a warning
  });

  it("explains a font it can't match", async () => {
    const look = await themeFromPptx(await pptx({ theme: THEME_XML("1A73E8", "Zapfino", "Zapfino") }));
    expect(look.theme.headingFont).toBe("montserrat");
    expect(look.notes.join(" ")).toContain("Zapfino");
  });

  it("skips a logo that is too big and says so", async () => {
    const big = new Uint8Array(200 * 1024);
    const look = await themeFromPptx(await pptx({ logo: big }));
    expect(look.theme.logoUrl).toBeUndefined();
    expect(look.notes.join(" ")).toContain("too large");
  });

  it("works without a logo", async () => {
    const look = await themeFromPptx(await pptx({ logo: null }));
    expect(look.theme.logoUrl).toBeUndefined();
    expect(look.notes.join(" ")).toContain("No logo");
  });

  it("rejects a file that isn't a zip, or has no theme", async () => {
    await expect(themeFromPptx(new TextEncoder().encode("not a pptx"))).rejects.toThrow(/isn't a PowerPoint/);
    await expect(themeFromPptx(await pptx({ skipTheme: true }))).rejects.toThrow(/no colour theme/);
  });

  it("always returns a safe theme", async () => {
    const look = await themeFromPptx(await pptx({ theme: THEME_XML("ZZZZZZ") }));
    expect(look.theme.colors.primary).toMatch(/^#[0-9A-F]{6}$/);
  });
});

describe("shortWordmark", () => {
  it("uses the first word, in capitals, and never a long title", () => {
    expect(shortWordmark("PeakSpan Analyst Training Deck - FOUND42 (v2)")).toBe("PEAKSPAN");
    expect(shortWordmark("  acme_brand  ")).toBe("ACME");
    expect(shortWordmark("Supercalifragilisticexpialidocious")).toHaveLength(14);
    expect(shortWordmark("")).toBe("");
  });
  it("is what an import uses", async () => {
    const look = await themeFromPptx(await pptx(), "PeakSpan Analyst Training Deck.pptx");
    expect(look.theme.wordmark.lead).toBe("PEAKSPAN");
  });
});
