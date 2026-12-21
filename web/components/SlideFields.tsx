"use client";

import type { Section } from "@/lib/ai/prompts";
import { DESIGNS, DESIGN_IDS, type Card, type DesignKind } from "@/lib/designs";
import { changeDesign } from "@/lib/outline";

export const input = "w-full rounded-xl border border-line bg-white px-3 py-2 text-sm font-normal outline-none focus:border-blue disabled:opacity-60";
export const label = "grid gap-1.5 text-sm font-semibold";
export const small = "text-xs font-normal text-muted";

/** DOM id of a field, so clicking text on the slide preview can jump to the matching input. */
export const fieldId = (slide: number, path: string) => `f-${slide}-${path.replace(/\./g, "-")}`;

/**
 * Everything about a slide except its title and voiceover: design, subtitle, bullets, cards and tip.
 * Shared by the Outline step and the Slides step.
 */
export default function SlideFields({
  index, section: s, disabled, onChange, refreshKey = 0,
}: { index: number; section: Section; disabled: boolean; onChange: (p: Partial<Section>) => void; refreshKey?: number }) {
  // `refreshKey`: the multi-line boxes below keep their own text (so a new line can be typed freely). When the text was
  // changed somewhere else (typing on the slide itself), changing this number makes them show the new text.
  const designs: { id: Section["design"]; name: string }[] = [
    ...(index === 0 ? [{ id: "cover" as const, name: "Cover" }] : []),
    ...DESIGN_IDS.map((id) => ({ id, name: DESIGNS[id].label })),
    { id: "bullets" as const, name: "Plain bullets" },
  ];
  const spec = s.design in DESIGNS ? DESIGNS[s.design as DesignKind] : null;

  return (
    <div className="grid content-start gap-3">
      <label className={label}>
        Slide design
        <select className={input} value={s.design} disabled={disabled} onChange={(e) => onChange(changeDesign(s, e.target.value as Section["design"]))}>
          {designs.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
      </label>

      {s.design === "cover" && (
        <label className={label}>
          Cover subtitle <span className={small}>(one short line)</span>
          <input
            id={fieldId(index, "subtitle")} className={input} value={s.subtitle ?? s.points[0] ?? ""} disabled={disabled}
            onChange={(e) => onChange({ subtitle: e.target.value, points: [e.target.value] })}
          />
        </label>
      )}

      {s.design === "bullets" && (
        <label className={label}>
          On the slide <span className={small}>(one per line)</span>
          <textarea
            id={fieldId(index, "points")} key={`bullets-${s.design}-${refreshKey}`} rows={4} className={input} disabled={disabled} defaultValue={s.points.join("\n")}
            onChange={(e) => onChange({ points: e.target.value.split("\n").map((x) => x.trim()).filter(Boolean) })}
          />
        </label>
      )}

      {spec && (
        <>
          {spec.subtitleMaxWords && (
            <label className={label}>
              Subtitle <span className={small}>(up to {spec.subtitleMaxWords} words)</span>
              <input id={fieldId(index, "subtitle")} className={input} value={s.subtitle ?? ""} disabled={disabled} onChange={(e) => onChange({ subtitle: e.target.value })} />
            </label>
          )}
          <CardsEditor slide={index} spec={spec} cards={s.cards ?? []} disabled={disabled} refreshKey={refreshKey} onChange={(cards) => onChange({ cards })} />
          {spec.noteMaxWords && (
            <label className={label}>
              Tip <span className={small}>(up to {spec.noteMaxWords} words)</span>
              <input id={fieldId(index, "note")} className={input} value={s.note ?? ""} disabled={disabled} onChange={(e) => onChange({ note: e.target.value })} />
            </label>
          )}
        </>
      )}
    </div>
  );
}

function CardsEditor({
  slide, spec, cards, disabled, onChange, refreshKey,
}: { slide: number; spec: (typeof DESIGNS)[DesignKind]; cards: Card[]; disabled: boolean; onChange: (c: Card[]) => void; refreshKey: number }) {
  const r = spec.roles;
  const set = (j: number, p: Partial<Card>) => onChange(cards.map((c, k) => (k === j ? { ...c, ...p } : c)));
  const noun = r.number ? "Step" : "Card";
  return (
    <div className="grid gap-3">
      {cards.slice(0, spec.units).map((c, j) => (
        <div key={j} className="grid gap-2 rounded-2xl bg-blue-soft/60 p-3">
          <div className="flex items-center gap-2">
            <strong className="text-sm">{noun} {j + 1}</strong>
            <span className="flex-1" />
            {cards.length > 1 && (
              <button type="button" disabled={disabled} aria-label={`Remove ${noun.toLowerCase()} ${j + 1}`} onClick={() => {
                if (window.confirm(`Remove ${noun.toLowerCase()} ${j + 1} and its text from this slide?`)) onChange(cards.filter((_, k) => k !== j));
              }} className="rounded-lg border border-line bg-white px-2.5 py-1 text-xs font-semibold hover:bg-blue-soft disabled:opacity-50">
                Remove
              </button>
            )}
          </div>
          {r.title && <input id={fieldId(slide, `cards.${j}.title`)} className={input} aria-label={`${noun} ${j + 1} title`} placeholder={`Title (up to ${r.title.maxWords} words)`} value={c.title ?? ""} disabled={disabled} onChange={(e) => set(j, { title: e.target.value })} />}
          {r.body && <textarea id={fieldId(slide, `cards.${j}.body`)} rows={2} className={input} aria-label={`${noun} ${j + 1} text`} placeholder={`Text (up to ${r.body.maxWords} words)`} value={c.body ?? ""} disabled={disabled} onChange={(e) => set(j, { body: e.target.value })} />}
          {r.items && (
            <textarea
              id={fieldId(slide, `cards.${j}.items`)} key={`${spec.kind}-${cards.length}-${refreshKey}`} rows={r.items.count} className={input} aria-label={`${noun} ${j + 1} items`} disabled={disabled}
              placeholder={`One item per line, up to ${r.items.count} (up to ${r.items.maxWords} words each)`}
              defaultValue={(c.items ?? []).join("\n")}
              onChange={(e) => set(j, { items: e.target.value.split("\n").map((x) => x.trim()).filter(Boolean) })}
            />
          )}
          {r.tag && <input className={input} aria-label={`${noun} ${j + 1} tag`} placeholder={spec.kind === "compare" ? "Column: without or with" : "Tag (optional, e.g. 0:30)"} value={c.tag ?? ""} disabled={disabled} onChange={(e) => set(j, { tag: e.target.value })} />}
        </div>
      ))}
      {cards.length < spec.units && (
        <div>
          <button type="button" disabled={disabled} onClick={() => onChange([...cards, { title: "", body: "", items: [] }])} className="rounded-xl border border-line px-3 py-1.5 text-xs font-semibold hover:bg-blue-soft disabled:opacity-50">
            Add a {noun.toLowerCase()}
          </button>
        </div>
      )}
    </div>
  );
}
