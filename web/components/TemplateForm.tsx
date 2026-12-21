"use client";

import { useActionState, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, FileUp, Palette } from "lucide-react";
import { importPptx, saveTemplate, type ImportState, type TemplateState } from "@/app/(app)/templates/actions";
import Slide from "@/components/slide/Slide";
import { normalizeSection } from "@/lib/ai/prompts";
import type { PptxLook } from "@/lib/pptx-theme";
import { COLOR_VARS, FONT_IDS, FONTS, isSafeLogo, MAX_LOGO_CHARS, type FontId, type Theme, type ThemeColors } from "@/lib/theme";

const input = "account-field";
const label = "account-label";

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
      <div className="template-color">
        <label className="relative size-11 cursor-pointer rounded-lg border border-line" style={{ background: value }}>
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
  return <section className="account-panel grid gap-4"><h2 className="text-base font-bold">{title}</h2>{children}</section>;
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
  const [view, setView] = useState<"edit" | "preview">("edit");
  const viewNav = useRef<HTMLDivElement>(null);
  const settingsButton = useRef<HTMLButtonElement>(null);
  const previewButton = useRef<HTMLButtonElement>(null);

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
        <div className="template-options">
          <form ref={importForm} action={doImport} className="account-panel grid content-start gap-3">
            <span className="grid size-11 place-items-center rounded-lg border border-line bg-card text-blue"><FileUp size={22} aria-hidden /></span>
            <h2 className="text-lg font-bold">Import from PowerPoint</h2>
            <p className="text-sm text-muted">Copy the colours, fonts, and logo from a .pptx file. You can adjust the result before saving.</p>
            <label className={`account-button relative ${importing ? "opacity-60" : ""}`} data-variant="primary">
              {importing ? <><span aria-hidden className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" /> Reading your file…</> : "Choose a .pptx file"}
              <input
                type="file" name="file" className="template-file" aria-label="PowerPoint file" disabled={importing}
                accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation"
                onChange={(e) => { if (e.target.files?.length) importForm.current?.requestSubmit(); }}
              />
            </label>
          </form>
          <div className="account-panel grid content-start gap-3">
            <span className="grid size-11 place-items-center rounded-lg border border-line bg-card text-blue"><Palette size={22} aria-hidden /></span>
            <h2 className="text-lg font-bold">Design a template</h2>
            <p className="text-sm text-muted">Set your colours, fonts, and logo, then check them on two sample slides.</p>
            <button type="button" onClick={() => setMode("form")} className="account-button">Choose colours and fonts</button>
          </div>
        </div>
        {importState?.error && <p role="alert" className="account-status" data-tone="error">{importState.error}</p>}
      </div>
    );
  }

  const imported = source === "pptx" && Boolean(applied);

  return (
    <div className="template-workspace">
      <div className="template-editor" data-view={view}>
        <div ref={viewNav} className="template-switch account-tabs" role="group" aria-label="Template workspace">
          <button type="button" ref={settingsButton} aria-pressed={view === "edit"} onClick={() => setView("edit")}>Settings</button>
          <button type="button" ref={previewButton} aria-pressed={view === "preview"} onClick={() => setView("preview")}>Preview</button>
        </div>
        <div className="template-settings">
          {importable && !id && (
            <button type="button" onClick={() => { setMode("choose"); setView("edit"); }} className="account-button w-fit"><ArrowLeft size={16} aria-hidden /> Template setup</button>
          )}
          {imported && (
            <div role="status" className="account-status" data-tone="success">
              <strong>We&apos;ve copied your brand from “{applied?.name}”.</strong> Check the preview, then save. You can fine-tune anything below.
              {notes.length > 0 && <ul className="mt-1 list-disc pl-5 text-muted">{notes.map((n) => <li key={n}>{n}</li>)}</ul>}
            </div>
          )}

          <form action={save} className="grid gap-5">
            {id && <input type="hidden" name="id" value={id} />}
            <input type="hidden" name="source" value={source} />
            <input type="hidden" name="theme" value={JSON.stringify(theme)} />

            <div className="account-panel">
              <label className={label}>
                Template name
                <input name="name" className={input} value={name} maxLength={60} required onChange={(e) => { setName(e.target.value); set({ name: e.target.value }); }} />
              </label>
            </div>

            <details key={imported ? "imported" : "manual"} open={!imported} className="grid gap-4">
              <summary className="cursor-pointer rounded-lg border border-line bg-card px-4 py-3 text-sm font-semibold hover:bg-blue-soft">Colours, fonts, and logo</summary>
              <div className="mt-4 grid min-w-0 gap-4">
                <Box title="Colours">
                  <div className="template-fields">
                    {(Object.keys(COLOR_VARS) as (keyof ThemeColors)[]).map((k) => <Colour key={k} name={COLOR_LABELS[k]} value={theme.colors[k]} onChange={colour(k)} />)}
                  </div>
                </Box>

                <Box title="Fonts">
                  <div className="template-fields">
                    <FontSelect name="Headings" value={theme.headingFont} onChange={(f) => set({ headingFont: f })} />
                    <FontSelect name="Body text" value={theme.bodyFont} onChange={(f) => set({ bodyFont: f })} />
                  </div>
                </Box>

                <Box title="Logo, wordmark and footer">
                  <div className="template-fields">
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
                      <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" aria-label="Logo file" onChange={(e) => onLogo(e.target.files?.[0])} className="w-full min-w-0 text-sm file:mr-3 file:min-h-11 file:rounded-lg file:border file:border-line file:bg-card file:px-3 file:text-sm file:font-semibold file:text-ink hover:file:bg-blue-soft" />
                      {theme.logoUrl && <button type="button" className="account-button" onClick={() => setTheme((t) => ({ ...t, logoUrl: undefined }))}>Remove logo</button>}
                    </div>
                    {logoError && <p role="alert" className="account-status" data-tone="error">{logoError}</p>}
                  </div>
                </Box>
              </div>
            </details>
            {saveState?.error && <p role="alert" className="account-status" data-tone="error">{saveState.error}</p>}
            <div className="flex flex-wrap justify-between gap-3">
              <button className="account-button template-switch" type="button" onClick={() => {
                setView("preview");
                viewNav.current?.scrollIntoView({ block: "nearest" });
                previewButton.current?.focus();
              }}>See preview</button>
              <button className="account-button ml-auto" data-variant="primary" disabled={saving || !name.trim()} type="submit">
                {saving ? "Saving…" : id ? "Save changes" : "Save template"}
              </button>
            </div>
          </form>
        </div>

        <section className="template-preview account-panel" aria-label="Preview">
          <h2 className="font-semibold">Slide preview</h2>
          {SAMPLE.map((s, i) => (
            <div key={i} className="template-sample"><Slide content={s} page={i + 1} theme={theme} /></div>
          ))}
          <button type="button" className="account-button template-switch w-fit" onClick={() => {
            setView("edit");
            settingsButton.current?.focus();
          }}>Back to settings</button>
        </section>
      </div>
    </div>
  );
}
