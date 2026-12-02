"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Bold, EyeOff, Italic, Minus, Plus, RotateCcw, Trash2, Underline } from "lucide-react";
import { ICON_COMPONENTS } from "@/components/slide/icons";
import { describeElement, ICON_IDS, SHADOWS, type ElementStyle } from "@/lib/element-style";
import { DEFAULT_THEME, type Theme } from "@/lib/theme";

const field = "h-9 w-full rounded-xl border border-line bg-[#f4f5f7] px-3 text-sm outline-none focus:border-blue focus:bg-white disabled:opacity-50";
const iconBtn = "inline-flex h-9 min-w-9 items-center justify-center gap-1.5 rounded-xl border border-line bg-white px-2.5 text-xs font-semibold transition hover:bg-blue-soft disabled:cursor-not-allowed disabled:opacity-45";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-3 border-t border-line px-4 py-4 first:border-t-0">
      <h3 className="text-sm font-bold">{title}</h3>
      {children}
    </section>
  );
}
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[84px_minmax(0,1fr)] items-center gap-2">
      <span className="text-sm text-muted">{label}</span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** A number box that applies a value as soon as it is a valid number inside the allowed range. */
function Num({ value, min, max, step = 1, suffix, label, disabled, onChange }: { value: number | undefined; min: number; max: number; step?: number; suffix?: string; label: string; disabled?: boolean; onChange: (n: number) => void }) {
  return (
    <div className="relative">
      <input
        type="number" aria-label={label} className={field + (suffix ? " pr-9" : "")} min={min} max={max} step={step} disabled={disabled}
        value={value === undefined ? "" : Math.round(value * 100) / 100}
        onChange={(e) => { const n = e.target.valueAsNumber; if (Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n))); }}
      />
      {suffix && <span aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted">{suffix}</span>}
    </div>
  );
}

/** A colour: the template's own colours as swatches, plus any colour from the picker or typed as hex. */
function ColorField({ value, label, theme, disabled, onChange, onClear }: { value: string | undefined; label: string; theme: Theme; disabled?: boolean; onChange: (hex: string) => void; onClear?: () => void }) {
  const [text, setText] = useState<string | null>(null);
  const swatches = [...new Set([theme.colors.primary, theme.colors.dark, theme.colors.text, theme.colors.muted, theme.colors.panel, "#FFFFFF"].map((c) => c.toUpperCase()))];
  const shown = text ?? (value ?? "");
  return (
    <div className="grid gap-2">
      <div className="flex items-center gap-2">
        <label className="relative h-9 w-9 shrink-0 cursor-pointer overflow-hidden rounded-xl border border-line" style={{ background: value ?? "repeating-conic-gradient(#ddd 0 25%, #fff 0 50%) 50% / 12px 12px" }} title={`Pick ${label.toLowerCase()}`}>
          <input type="color" aria-label={`Pick ${label.toLowerCase()}`} disabled={disabled} value={value ?? "#000000"} onChange={(e) => onChange(e.target.value.toUpperCase())} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
        </label>
        <input
          aria-label={`${label} (hex)`} className={field + " uppercase"} placeholder="Original" disabled={disabled} maxLength={7} value={shown}
          onChange={(e) => { setText(e.target.value); if (/^#[0-9a-fA-F]{6}$/.test(e.target.value)) onChange(e.target.value.toUpperCase()); }}
          onBlur={() => setText(null)}
        />
        {onClear && value && <button type="button" className={iconBtn} disabled={disabled} onClick={onClear} aria-label={`Use the original ${label.toLowerCase()}`} title="Use the original"><RotateCcw size={15} aria-hidden /></button>}
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={`${label} swatches`}>
        {swatches.map((c) => (
          <button key={c} type="button" disabled={disabled} onClick={() => onChange(c)} aria-label={`${label} ${c}`} aria-pressed={value === c}
            className={`h-6 w-6 rounded-full border-2 transition disabled:opacity-45 ${value === c ? "border-blue" : "border-line"}`} style={{ background: c }} />
        ))}
      </div>
    </div>
  );
}

/**
 * The panel on the right of the slide. With nothing selected it shows the slide's own settings; with something selected it
 * shows that thing's size, position and look. It only reports what the person chose (`onStyle`); the editor applies it,
 * keeps the undo history and saves.
 */
export default function PropertiesPanel({
  selected, style, size, background, theme = DEFAULT_THEME, disabled, hidden, hasStyling,
  onStyle, onSize, onReset, onShow, onResetAll, onBackground, onRemove, templates, templateId, onTemplate,
}: {
  selected: string | null;
  style: ElementStyle | undefined;
  /** The selected element's size on the slide right now, in template points. */
  size: { w: number; h: number } | null;
  background: string | undefined;
  theme?: Theme;
  disabled?: boolean;
  hidden: string[];
  hasStyling: boolean;
  onStyle: (patch: Partial<ElementStyle>) => void;
  onSize: (direction: 1 | -1) => void;
  onReset: () => void;
  onShow: (key: string) => void;
  onResetAll: () => void;
  onBackground: (hex: string | null) => void;
  /** Deletes an element the person added. */
  onRemove?: (key: string) => void;
  /** The person's templates (null = templates aren't set up), the one in use, and how to switch. */
  templates?: { id: string; name: string }[] | null;
  templateId?: string | null;
  onTemplate?: (id: string | null) => void;
}) {
  const info = selected ? describeElement(selected) : null;
  const scale = style?.scale ?? 1;

  return (
    <aside aria-label="Properties" className="overflow-hidden rounded-2xl border border-line bg-white">
      {!info || !selected ? (
        <>
          <Section title="Presentation">
            <Row label="Size"><p className="text-sm">Widescreen <span className="text-muted">16:9</span></p></Row>
            {onTemplate && templates && (
              <Row label="Template">
                <select
                  aria-label="Slide template" className={field} disabled={disabled} value={templateId ?? ""}
                  onChange={(e) => onTemplate(e.target.value || null)}
                >
                  <option value="">Found42 (built in)</option>
                  {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </Row>
            )}
            {onTemplate && <p className="text-xs text-muted"><Link href="/templates" className="font-semibold text-blue hover:underline">Make or import a template</Link></p>}
          </Section>
          <Section title="Appearance">
            <Row label="Background"><ColorField label="Background" value={background} theme={theme} disabled={disabled} onChange={(hex) => onBackground(hex)} onClear={() => onBackground(null)} /></Row>
          </Section>
          <Section title="Tips">
            <p className="text-sm text-muted">Click anything on the slide to select it. Drag to move, use the corner handles to resize, click again to type. Arrow keys nudge, Delete hides.</p>
          </Section>
        </>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2 px-4 pt-4">
            <p className="min-w-0 text-sm"><span className="text-muted">Selected</span> <strong className="[overflow-wrap:anywhere]">{info.label}</strong></p>
            <button type="button" className={iconBtn} disabled={disabled || !style} onClick={onReset} title="Back to the original look"><RotateCcw size={15} aria-hidden /> Reset</button>
          </div>

          {info.kind === "text" && (
            <Section title="Text">
              <Row label="Size">
                <div className="flex items-center gap-1.5">
                  <button type="button" className={iconBtn} disabled={disabled || scale <= 0.5} onClick={() => onSize(-1)} aria-label="Smaller text"><Minus size={16} aria-hidden /></button>
                  <span className="w-12 text-center text-sm font-semibold tabular-nums" aria-live="polite">{Math.round(scale * 100)}%</span>
                  <button type="button" className={iconBtn} disabled={disabled || scale >= 3} onClick={() => onSize(1)} aria-label="Larger text"><Plus size={16} aria-hidden /></button>
                  <button type="button" className={`${iconBtn} ml-auto ${style?.bold ? "border-blue bg-blue-soft" : ""}`} disabled={disabled} aria-pressed={Boolean(style?.bold)} onClick={() => onStyle({ bold: !style?.bold })} aria-label="Bold"><Bold size={16} aria-hidden /></button>
                  <button type="button" className={`${iconBtn} ${style?.italic ? "border-blue bg-blue-soft" : ""}`} disabled={disabled} aria-pressed={Boolean(style?.italic)} onClick={() => onStyle({ italic: style?.italic ? undefined : true })} aria-label="Italic"><Italic size={16} aria-hidden /></button>
                  <button type="button" className={`${iconBtn} ${style?.underline ? "border-blue bg-blue-soft" : ""}`} disabled={disabled} aria-pressed={Boolean(style?.underline)} onClick={() => onStyle({ underline: style?.underline ? undefined : true })} aria-label="Underline"><Underline size={16} aria-hidden /></button>
                </div>
              </Row>
              <Row label="Colour"><ColorField label="Text colour" value={style?.color} theme={theme} disabled={disabled} onChange={(hex) => onStyle({ color: hex })} onClear={() => onStyle({ color: undefined })} /></Row>
            </Section>
          )}

          {info.kind === "icon" && (
            <Section title="Icon">
              <Row label="Badge"><ColorField label="Badge colour" value={style?.color} theme={theme} disabled={disabled} onChange={(hex) => onStyle({ color: hex })} onClear={() => onStyle({ color: undefined })} /></Row>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Choose an icon">
                {ICON_IDS.map((id) => {
                  const I = ICON_COMPONENTS[id];
                  return (
                    <button key={id} type="button" disabled={disabled} onClick={() => onStyle({ icon: id })} aria-label={id.replace("-", " ")} aria-pressed={style?.icon === id} className={`${iconBtn} w-9 px-0 ${style?.icon === id ? "border-blue bg-blue-soft" : ""}`}>
                      <I size={18} aria-hidden />
                    </button>
                  );
                })}
              </div>
            </Section>
          )}

          <Section title="Size">
            <Row label="Width"><Num label="Width" value={style?.w ?? size?.w} min={20} max={960} suffix="pt" disabled={disabled} onChange={(n) => onStyle({ w: n })} /></Row>
            {info.kind === "box" && <Row label="Height"><Num label="Height" value={style?.h ?? size?.h} min={10} max={540} suffix="pt" disabled={disabled} onChange={(n) => onStyle({ h: n })} /></Row>}
            {selected && /^x\.[ism]-/.test(selected) && <Row label="Rotation"><Num label="Rotation" value={style?.rotate ?? 0} min={0} max={359} suffix="°" disabled={disabled} onChange={(n) => onStyle({ rotate: n })} /></Row>}
          </Section>

          <Section title="Position">
            <Row label="Across"><Num label="Move across" value={style?.dx ?? 0} min={-960} max={960} suffix="pt" disabled={disabled} onChange={(n) => onStyle({ dx: n })} /></Row>
            <Row label="Down"><Num label="Move down" value={style?.dy ?? 0} min={-540} max={540} suffix="pt" disabled={disabled} onChange={(n) => onStyle({ dy: n })} /></Row>
          </Section>

          {info.kind === "box" && (
            <>
              <Section title="Appearance">
                <Row label="Fill"><ColorField label="Fill" value={style?.fill} theme={theme} disabled={disabled} onChange={(hex) => onStyle({ fill: hex })} onClear={() => onStyle({ fill: undefined })} /></Row>
                <Row label="Opacity"><div className="flex items-center gap-2"><input type="range" aria-label="Opacity" min={0} max={100} value={Math.round((style?.opacity ?? 1) * 100)} disabled={disabled} onChange={(e) => onStyle({ opacity: Number(e.target.value) / 100 })} className="flex-1 accent-blue" /><span className="w-10 text-right text-sm tabular-nums">{Math.round((style?.opacity ?? 1) * 100)}%</span></div></Row>
                <Row label="Radius"><Num label="Corner radius" value={style?.radius} min={0} max={200} suffix="pt" disabled={disabled} onChange={(n) => onStyle({ radius: n })} /></Row>
                <Row label="Border"><ColorField label="Border colour" value={style?.borderColor} theme={theme} disabled={disabled} onChange={(hex) => onStyle({ borderColor: hex })} onClear={() => onStyle({ borderColor: undefined })} /></Row>
                <Row label="Thickness"><Num label="Border thickness" value={style?.borderWidth} min={0} max={20} step={0.5} suffix="pt" disabled={disabled} onChange={(n) => onStyle({ borderWidth: n })} /></Row>
              </Section>
              <Section title="Effects">
                <Row label="Shadow">
                  <div className="flex gap-1.5" role="group" aria-label="Shadow">
                    {SHADOWS.map((sh) => (
                      <button key={sh} type="button" disabled={disabled} aria-pressed={style?.shadow === sh} onClick={() => onStyle({ shadow: sh })} className={`${iconBtn} flex-1 capitalize ${style?.shadow === sh ? "border-blue bg-blue-soft" : ""}`}>{sh}</button>
                    ))}
                  </div>
                </Row>
              </Section>
            </>
          )}

          <Section title="Show">
            {selected.startsWith("x.") && onRemove
              ? <button type="button" className={iconBtn} disabled={disabled} onClick={() => onRemove(selected)}><Trash2 size={16} aria-hidden /> Delete this</button>
              : <button type="button" className={iconBtn} disabled={disabled} onClick={() => onStyle({ hidden: true })}><EyeOff size={16} aria-hidden /> Hide this</button>}
          </Section>
        </>
      )}

      {(hidden.length > 0 || hasStyling) && (
        <Section title="This slide">
          {hidden.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {hidden.map((k) => <button key={k} type="button" className={iconBtn} disabled={disabled} onClick={() => onShow(k)}>Show {describeElement(k).label}</button>)}
            </div>
          )}
          {hasStyling && <button type="button" className={iconBtn} disabled={disabled} onClick={onResetAll}>Reset all styling on this slide</button>}
        </Section>
      )}
    </aside>
  );
}
