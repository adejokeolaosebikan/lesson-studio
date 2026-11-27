import type { CSSProperties } from "react";

// A slide template ("theme"): the colours, fonts, wordmark and footer that make slides look like a brand.
// The slide component draws everything from these values through CSS variables, so changing the theme changes every
// slide, thumbnail and video frame at once. Found42 is just the built-in default.

/** Fonts a template may use. Limited on purpose: the video maker draws slides in its own browser, so every font must be one the app loads itself. */
export const FONTS = {
  montserrat: { label: "Montserrat", css: "var(--font-montserrat), 'Montserrat', sans-serif" },
  opensans: { label: "Open Sans", css: "var(--font-opensans), 'Open Sans', sans-serif" },
  inter: { label: "Inter", css: "var(--font-inter), 'Inter', sans-serif" },
  poppins: { label: "Poppins", css: "var(--font-poppins), 'Poppins', sans-serif" },
  lato: { label: "Lato", css: "var(--font-lato), 'Lato', sans-serif" },
  roboto: { label: "Roboto", css: "var(--font-roboto), 'Roboto', sans-serif" },
  nunito: { label: "Nunito", css: "var(--font-nunito), 'Nunito', sans-serif" },
  raleway: { label: "Raleway", css: "var(--font-raleway), 'Raleway', sans-serif" },
  playfair: { label: "Playfair Display", css: "var(--font-playfair), 'Playfair Display', serif" },
  merriweather: { label: "Merriweather", css: "var(--font-merriweather), 'Merriweather', serif" },
} as const;
export type FontId = keyof typeof FONTS;
export const FONT_IDS = Object.keys(FONTS) as FontId[];

export type ThemeColors = {
  /** The accent: discs, bullets, highlighted words. */
  primary: string;
  /** Dark panels and the main heading colour. */
  dark: string;
  /** Light panels behind cards. */
  panel: string;
  /** Body text. */
  text: string;
  /** Quiet text (subtitles, tags). */
  muted: string;
  /** Subtitle colour on a dark panel. */
  onDarkMuted: string;
  /** Card borders and dividers. */
  line: string;
};

export type Theme = {
  name: string;
  colors: ThemeColors;
  headingFont: FontId;
  bodyFont: FontId;
  /** The wordmark is written in two parts; the second is drawn in the accent colour (Found42: "FOUND" + "42"). */
  wordmark: { lead: string; accent: string };
  /** A logo to show instead of the wordmark: a small image stored right in the template (a data address), or an https address. */
  logoUrl?: string;
  footerText: string;
};

export const DEFAULT_THEME: Theme = {
  name: "Found42",
  colors: { primary: "#C42323", dark: "#000000", panel: "#F2F2F2", text: "#333333", muted: "#6B6B6B", onDarkMuted: "#E7A0A0", line: "#E6E6E6" },
  headingFont: "montserrat",
  bodyFont: "opensans",
  wordmark: { lead: "FOUND", accent: "42" },
  footerText: "Confidential & Proprietary • Found42 © 2026",
};

/** The CSS variable each colour is drawn with. The slide uses `var(--t-primary)` and so on, never a literal colour. */
export const COLOR_VARS: Record<keyof ThemeColors, string> = {
  primary: "--t-primary", dark: "--t-dark", panel: "--t-panel", text: "--t-text", muted: "--t-muted", onDarkMuted: "--t-on-dark-muted", line: "--t-line",
};

/** The variables to put on the slide's outer element. */
export function themeVars(theme: Theme): CSSProperties {
  const vars: Record<string, string> = { "--t-head": FONTS[theme.headingFont].css, "--t-body": FONTS[theme.bodyFont].css };
  for (const k of Object.keys(COLOR_VARS) as (keyof ThemeColors)[]) vars[COLOR_VARS[k]] = theme.colors[k];
  return vars as CSSProperties;
}

const HEX = /^#[0-9a-fA-F]{6}$/;
/** A hidden safety bound only (so one saved template can never be enormous). Nothing in the form shows or enforces a lower limit. */
export const MAX_WORDMARK = 200;
export const MAX_LOGO_CHARS = 250_000;
/** Only an embedded png, jpeg, webp or svg image, or an https address. Never a script or a local file. */
export const isSafeLogo = (v: unknown): v is string =>
  typeof v === "string" && ((v.length <= MAX_LOGO_CHARS && /^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(v)) || /^https:\/\/[^\s"'<>]{1,500}$/.test(v));
const clip = (v: unknown, max: number, fallback: string) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : fallback);

/**
 * Turns anything (a saved template, a form, an imported file) into a safe theme: only real 6-digit colours, only known
 * fonts, short text. Whatever is missing or invalid falls back to the default, so a bad value can never break a slide.
 */
export function normalizeTheme(raw: unknown, base: Theme = DEFAULT_THEME): Theme {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const c = (r.colors && typeof r.colors === "object" ? r.colors : {}) as Record<string, unknown>;
  const colors = { ...base.colors };
  for (const k of Object.keys(colors) as (keyof ThemeColors)[]) {
    const v = c[k];
    if (typeof v === "string" && HEX.test(v.trim())) colors[k] = v.trim().toUpperCase();
  }
  const font = (v: unknown, fallback: FontId): FontId => (typeof v === "string" && v in FONTS ? (v as FontId) : fallback);
  const w = (r.wordmark && typeof r.wordmark === "object" ? r.wordmark : {}) as Record<string, unknown>;
  return {
    name: clip(r.name, 60, base.name),
    colors,
    headingFont: font(r.headingFont, base.headingFont),
    bodyFont: font(r.bodyFont, base.bodyFont),
    wordmark: { lead: clip(w.lead, MAX_WORDMARK, base.wordmark.lead), accent: typeof w.accent === "string" ? w.accent.trim().slice(0, 12) : base.wordmark.accent },
    footerText: typeof r.footerText === "string" ? r.footerText.trim().slice(0, 120) : base.footerText,
    ...(isSafeLogo(r.logoUrl) ? { logoUrl: r.logoUrl } : base.logoUrl ? { logoUrl: base.logoUrl } : {}),
  };
}
