import { describe, expect, it } from "vitest";
import { DEFAULT_THEME, FONT_IDS, isSafeLogo, normalizeTheme, themeVars } from "./theme";

describe("themeVars", () => {
  it("gives the Found42 look by default, exactly as it was hard-coded before", () => {
    const v = themeVars(DEFAULT_THEME) as Record<string, string>;
    expect(v["--t-primary"]).toBe("#C42323");
    expect(v["--t-dark"]).toBe("#000000");
    expect(v["--t-panel"]).toBe("#F2F2F2");
    expect(v["--t-text"]).toBe("#333333");
    expect(v["--t-muted"]).toBe("#6B6B6B");
    expect(v["--t-on-dark-muted"]).toBe("#E7A0A0");
    expect(v["--t-line"]).toBe("#E6E6E6");
    expect(v["--t-head"]).toContain("Montserrat");
    expect(v["--t-body"]).toContain("Open Sans");
  });
});

describe("normalizeTheme", () => {
  it("returns the default for nonsense", () => {
    expect(normalizeTheme(null)).toEqual(DEFAULT_THEME);
    expect(normalizeTheme("red")).toEqual(DEFAULT_THEME);
    expect(normalizeTheme(42)).toEqual(DEFAULT_THEME);
  });

  it("accepts good colours, upper-cases them and ignores bad ones", () => {
    const t = normalizeTheme({ colors: { primary: "#1a73e8", dark: "red", panel: "url(javascript:1)", text: "#12345" } });
    expect(t.colors.primary).toBe("#1A73E8");
    expect(t.colors.dark).toBe(DEFAULT_THEME.colors.dark);
    expect(t.colors.panel).toBe(DEFAULT_THEME.colors.panel);
    expect(t.colors.text).toBe(DEFAULT_THEME.colors.text);
  });

  it("only allows fonts the app loads", () => {
    expect(normalizeTheme({ headingFont: "opensans" }).headingFont).toBe("opensans");
    expect(normalizeTheme({ headingFont: "Comic Sans; background:url(x)" }).headingFont).toBe("montserrat");
  });

  it("limits text and keeps an empty accent", () => {
    const t = normalizeTheme({ name: "x".repeat(200), wordmark: { lead: "ACME", accent: "" }, footerText: "y".repeat(500) });
    expect(t.name).toHaveLength(60);
    expect(t.wordmark).toEqual({ lead: "ACME", accent: "" });
    expect(t.footerText).toHaveLength(120);
  });
});

describe("logos", () => {
  it("accepts a small embedded image or an https address only", () => {
    expect(isSafeLogo("data:image/png;base64,iVBORw0KGgo=")).toBe(true);
    expect(isSafeLogo("https://example.com/logo.svg")).toBe(true);
    expect(isSafeLogo("javascript:alert(1)")).toBe(false);
    expect(isSafeLogo("http://example.com/logo.png")).toBe(false);
    expect(isSafeLogo("data:text/html;base64,AAAA")).toBe(false);
    expect(isSafeLogo("data:image/png;base64," + "A".repeat(300_000))).toBe(false);
    expect(isSafeLogo(5)).toBe(false);
  });
  it("normalizeTheme keeps a good logo and drops a bad one", () => {
    const good = "data:image/png;base64,iVBORw0KGgo=";
    expect(normalizeTheme({ logoUrl: good }).logoUrl).toBe(good);
    expect(normalizeTheme({ logoUrl: "javascript:1" }).logoUrl).toBeUndefined();
  });
});

describe("fonts", () => {
  it("offers a handful of well-known fonts, each with a fallback", () => {
    expect(FONT_IDS.length).toBeGreaterThanOrEqual(8);
    expect(normalizeTheme({ headingFont: "playfair", bodyFont: "inter" })).toMatchObject({ headingFont: "playfair", bodyFont: "inter" });
  });
});
