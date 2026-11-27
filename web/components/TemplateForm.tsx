"use client";

import { useActionState, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, FileUp, Palette } from "lucide-react";
import { importPptx, saveTemplate, type ImportState, type TemplateState } from "@/app/(app)/templates/actions";
import Slide from "@/components/slide/Slide";
import SubmitButton from "@/components/SubmitButton";
import { normalizeSection } from "@/lib/ai/prompts";
import type { PptxLook } from "@/lib/pptx-theme";
import { COLOR_VARS, FONT_IDS, FONTS, isSafeLogo, MAX_LOGO_CHARS, type FontId, type Theme, type ThemeColors } from "@/lib/theme";

const input = "h-10 w-full rounded-xl border border-line bg-white px-3 text-sm outline-none focus:border-blue disabled:opacity-50";
const label = "grid gap-1 text-sm font-semibold";

// What the preview shows: a cover and a cards slide, so colours, both fonts, the wordmark and the footer are all visible.
const SAMPLE = [
  normalizeSection({ design: "cover", heading: "Your brand lesson", points: ["A short subtitle goes here"], narration: "" }),
  normalizeSection({
    design: "cards", heading: "How your slides will look", subtitle: "Colours, fonts and logo come from this template",
    cards: [{ title: "Clear", body: "Short, readable text on every slide." }, { title: "On brand", body: "Your colours and fonts, every time." }, { title: "Quick", body: "Pick it once, use it on any lesson." }],
    narration: "",
  }),
];

const COLOR_LABELS: Record<keyof ThemeColors, string> = {
  primary: "Accent", dark: "Dark panels and headings", text: "Body text", muted: "Quiet text", panel: "Light panels", line: "Card borders", onDarkMuted: "Subtitle on dark",
};

function Colour({ name, value, onChange }: { name: string; value: string; onChange: (hex: string) => void }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <div className={label}>
      <span>{name}</span>
      <div className="flex items-center gap-2">
        <label className="relative h-10 w-10 shrink-0 cursor-pointer overflow-hidden rounded-xl border border-line" style={{ background: value }}>
          <input type="color" aria-label={`${name}: pick a colour`} value={value} onChange={(e) => onChange(e.target.value.toUpperCase())} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
        </label>
        <input
          aria-label={`${name} (hex)`} className={input + " font-mono uppercase"} maxLength={7} value={text ?? value}
          onChange={(e) => { setText(e.target.value); if (/^#[0-9a-fA-F]{6}$/.test(e.target.value)) onChange(e.target.value.toUpperCase()); }}
          onBlur={() => setText(null)}
        />
      </div>
    </div>
  );
}

function FontSelect({ name, value, onChange }: { name: string; value: FontId; onChange: (id: FontId) => void }) {
  return (
    <label className={label}>
      {name}
      <select className={input} value={value} onChange={(e) => onChange(e.target.value as FontId)} style={{ fontFamily: FONTS[value].css }}>
        {FONT_IDS.map((id) => <option key={id} value={id}>{FONTS[id].label}</option>)}
      </select>
    </label>
  );
}

function Box({ title, children }: { title: string; children: ReactNode }) {
  return <section className="grid gap-4 rounded-3xl border border-line p-4 sm:p-5"><h2 className="text-base font-bold">{title}</h2>{children}</section>;
}

/**
 * The brand-kit form: name, colours, fonts, wordmark or logo, footer, with a live preview of two sample slides.
 * A PowerPoint can be imported to fill the form in; the person reviews it before anything is saved.
 */
export default function TemplateForm({ id, initial, importable }: { id?: string; initial: { name: string; theme: Theme; source: "form" | "pptx" }; importable: boolean }) {
  const [name, setName] = useState(initial.name);
  const [theme, setTheme] = useState<Theme>(initial.theme);
  const [source, setSource] = useState(initial.source);
  const [notes, setNotes] = useState<string[]>([]);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [saveState, save, saving] = useActionState<TemplateState, FormData>(saveTemplate, null);
  const [importState, doImport, importing] = useActionState<ImportState, FormData>(importPptx, null);
  const [applied, setApplied] = useState<PptxLook | null>(null);
  // New templates start by asking how the person wants to begin; editing one goes straight to the form.
  const [mode, setMode] = useState<"choose" | "form">(importable && !id ? "choose" : "form");
  const importForm = useRef<HTMLFormElement>(null);

  // When an import comes back, fill the form from it (once per result).
  const look = importState?.look;
  if (look && look !== applied) {
    setApplied(look);
    setName(look.name); setTheme(look.theme); setSource("pptx"); setNotes(look.notes); setLogoError(null); setMode("form");
  }

  const set = (patch: Partial<Theme>) => setTheme((t) => ({ ...t, ...patch }));
  const colour = (k: keyof ThemeColors) => (hex: string) => setTheme((t) => ({ ...t, colors: { ...t.colors, [k]: hex } }));

  const onLogo = (file: File | undefined) => {
    setLogoError(null);
    if (!file) return;
    if (!/^image\/(png|jpeg|webp|svg\+xml)$/.test(file.type)) { setLogoError("Use a PNG, JPEG, WebP or SVG picture."); return; }
    if (file.size > 150 * 1024) { setLogoError("That picture is over 150 KB. Use a smaller or simpler version."); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const uri = String(reader.result);
      if (uri.length <= MAX_LOGO_CHARS && isSafeLogo(uri)) set({ logoUrl: uri });
      else setLogoError("That picture couldn't be used. Try another.");
    };
    reader.onerror = () => setLogoError("That picture couldn't be read. Try another.");
    reader.readAsDataURL(file);
  };

  if (mode === "choose") {
    return (
      <div className="grid max-w-3xl gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <form ref={importForm} action={doImport} className="grid content-start gap-3 rounded-3xl border border-line p-5">
            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-blue-soft text-blue"><FileUp size={22} aria-hidden /></span>
            <h2 className="text-lg font-bold">Start from your PowerPoint</h2>
            <p className="text-sm text-muted">Choose a .pptx and we copy its colours, fonts and logo for you. Then you can change anything you like. Slide layouts aren&apos;t copied: your slides keep our five designs, drawn in your brand.</p>
            <label className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-2xl bg-blue px-6 py-3 text-sm font-bold text-white transition hover:bg-blue-deep ${importing ? "pointer-events-none opacity-60" : ""}`}>
              {importing ? <><span aria-hidden className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" /> Reading your file…</> : "Choose a .pptx file"}
              <input
                type="file" name="file" className="sr-only" aria-label="PowerPoint file" disabled={importing}
                accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation"
                onChange={(e) => { if (e.target.files?.length) importForm.current?.requestSubmit(); }}
              />
            </label>
          </form>
          <div className="grid content-start gap-3 rounded-3xl border border-line p-5">
            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-blue-soft text-blue"><Palette size={22} aria-hidden /></span>
            <h2 className="text-lg font-bold">Set it up yourself</h2>
            <p className="text-sm text-muted">Pick your colours and fonts, add a logo, and watch the preview change as you go. Takes a minute.</p>
            <button type="button" onClick={() => setMode("form")} className="inline-flex items-center justify-center rounded-2xl border border-line px-6 py-3 text-sm font-bold transition hover:bg-blue-soft">Choose colours and fonts</button>
          </div>
        </div>
        {importState?.error && <p role="alert" className="rounded-2xl bg-[#fde8e6] px-4 py-3 text-sm text-[#b0281f]">{importState.error}</p>}
      </div>
    );
  }

  const imported = source === "pptx" && Boolean(applied);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start">
      <div className="grid gap-5">
        {importable && !id && (
          <button type="button" onClick={() => setMode("choose")} className="inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-blue hover:underline"><ArrowLeft size={16} aria-hidden /> Start over</button>
        )}
        {imported && (
          <div role="status" className="rounded-2xl bg-[#e3f5ec] px-4 py-3 text-sm">
            <strong>We&apos;ve copied your brand from “{applied?.name}”.</strong> Check the preview, then save. You can fine-tune anything below.
            {notes.length > 0 && <ul className="mt-1 list-disc pl-5 text-muted">{notes.map((n) => <li key={n}>{n}</li>)}</ul>}
          </div>
        )}

        <form action={save} className="grid gap-5">
          {id && <input type="hidden" name="id" value={id} />}
          <input type="hidden" name="source" value={source} />
          <input type="hidden" name="theme" value={JSON.stringify(theme)} />

          <Box title="Name">
            <label className={label}>
              Template name
              <input name="name" className={input} value={name} maxLength={60} required onChange={(e) => { setName(e.target.value); set({ name: e.target.value }); }} />
            </label>
          </Box>

          <details key={imported ? "imported" : "manual"} open={!imported} className="group grid gap-5">
            <summary className="cursor-pointer rounded-2xl border border-line px-5 py-3 text-sm font-bold hover:bg-blue-soft group-open:hidden">Fine-tune colours, fonts and logo</summary>
          <Box title="Colours">
            <div className="grid gap-4 sm:grid-cols-2">
              {(Object.keys(COLOR_VARS) as (keyof ThemeColors)[]).map((k) => <Colour key={k} name={COLOR_LABELS[k]} value={theme.colors[k]} onChange={colour(k)} />)}
            </div>
          </Box>

          <Box title="Fonts">
            <div className="grid gap-4 sm:grid-cols-2">
              <FontSelect name="Headings" value={theme.headingFont} onChange={(f) => set({ headingFont: f })} />
              <FontSelect name="Body text" value={theme.bodyFont} onChange={(f) => set({ bodyFont: f })} />
            </div>
          </Box>

          <Box title="Logo, wordmark and footer">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={label}>Wordmark (first part)<input className={input} value={theme.wordmark.lead} onChange={(e) => set({ wordmark: { ...theme.wordmark, lead: e.target.value } })} /><span className="text-xs font-normal text-muted">A long wordmark is cut off with “…” where it runs out of room, in the footer especially. Check the preview.</span></label>
              <label className={label}>Wordmark (accent part)<input className={input} value={theme.wordmark.accent} maxLength={12} placeholder="optional" onChange={(e) => set({ wordmark: { ...theme.wordmark, accent: e.target.value } })} /></label>
            </div>
            <label className={label}>Footer line<input className={input} value={theme.footerText} maxLength={120} onChange={(e) => set({ footerText: e.target.value })} /></label>
            <div className="grid gap-2">
              <span className="text-sm font-semibold">Logo <span className="font-normal text-muted">(replaces the wordmark; PNG, JPEG, WebP or SVG, up to 150 KB)</span></span>
              <div className="flex flex-wrap items-center gap-3">
                {theme.logoUrl && (
                  // eslint-disable-next-line @next/next/no-img-element -- a small embedded picture, shown as is
                  <img src={theme.logoUrl} alt="Your logo" className="h-10 max-w-40 rounded-lg border border-line bg-white object-contain p-1" />
                )}
                <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" aria-label="Logo file" onChange={(e) => onLogo(e.target.files?.[0])} className="min-w-0 flex-1 text-sm file:mr-3 file:rounded-xl file:border file:border-line file:bg-white file:px-3 file:py-2 file:text-sm file:font-semibold hover:file:bg-blue-soft" />
                {theme.logoUrl && <button type="button" className="rounded-xl border border-line px-3 py-2 text-sm font-semibold hover:bg-blue-soft" onClick={() => setTheme((t) => ({ ...t, logoUrl: undefined }))}>Remove logo</button>}
              </div>
              {logoError && <p role="alert" className="text-sm text-[#b0281f]">{logoError}</p>}
            </div>
          </Box>

          </details>
          {saveState?.error && <p role="alert" className="rounded-2xl bg-[#fde8e6] px-4 py-3 text-sm text-[#b0281f]">{saveState.error}</p>}
          <div className="flex justify-end gap-3">
            <SubmitButton pending={saving} pendingText="Saving…" disabled={!name.trim()}>{id ? "Save changes" : "Save template"}</SubmitButton>
          </div>
        </form>
      </div>

      <div className="grid content-start gap-3 lg:sticky lg:top-6" aria-label="Preview">
        <p className="text-sm font-semibold">Preview</p>
        {SAMPLE.map((s, i) => (
          <div key={i} className="overflow-hidden rounded-2xl border border-line card-shadow"><Slide content={s} page={i + 1} theme={theme} /></div>
        ))}
        <p className="text-xs text-muted">Fonts and colours apply to every slide and to the finished video.</p>
      </div>
    </div>
  );
}
