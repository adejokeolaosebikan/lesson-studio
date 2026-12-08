"use client";

import { ArrowDown, ArrowUp, Camera, Check, ImagePlus, Monitor, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import SharePreview from "@/components/SharePreview";
import { useTabShare } from "@/components/useTabShare";
import { shrinkImage } from "@/lib/image-shrink";
import { boxFromDrag, MAX_SCREENS, uncheckedCount, type Screen } from "@/lib/screens";

/** A screen in the box: the saved fields, plus what only this form needs while it works. */
export type ScreenItem = Screen & { key: string; reading?: boolean; error?: string; readNote?: string; drawing?: boolean };

export const toItems = (screens: Screen[] | undefined): ScreenItem[] => (screens ?? []).map((s, i) => ({ ...s, key: `saved-${i}`, readNote: s.note ?? "" }));
/** What is sent with the form: only the saved fields. */
export const toScreens = (items: ScreenItem[]): Screen[] => items.map(({ src, w, h, note, shows, click, box, ok }) => ({ src, w, h, ...(ok ? { ok } : {}), ...(note ? { note } : {}), ...(shows ? { shows } : {}), ...(click ? { click } : {}), ...(box ? { box } : {}) }));

const btn = "inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3 py-1.5 text-sm font-semibold transition hover:bg-blue-soft disabled:cursor-not-allowed disabled:opacity-50";
const primary = "inline-flex items-center gap-1.5 rounded-xl border border-blue bg-blue px-3 py-1.5 text-sm font-semibold text-white transition hover:bg-blue-deep disabled:cursor-not-allowed disabled:opacity-50";
const iconBtn = "grid h-8 w-8 place-items-center rounded-lg border border-line bg-white transition hover:bg-blue-soft disabled:cursor-not-allowed disabled:opacity-40";

/**
 * "Your screens": the real screenshots of the lesson's steps, in order. Each one is read by the AI (what it shows, what to click),
 * and the lesson is written around them. The state lives in the form that owns this, so it can hold the Write button until the
 * AI has finished reading.
 */
export default function ScreensField({ lessonId, items, setItems, max, disabled }: {
  lessonId: string; items: ScreenItem[]; setItems: React.Dispatch<React.SetStateAction<ScreenItem[]>>; max: number; disabled?: boolean;
}) {
  const [note, setNote] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ key: string; a: { x: number; y: number }; b: { x: number; y: number } } | null>(null);
  const [adding, setAdding] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const tab = useTabShare(setNote);

  const patch = (key: string, change: Partial<ScreenItem>) => setItems((a) => a.map((i) => (i.key === key ? { ...i, ...change } : i)));

  /** Asks the AI to read one screen. `author` is the person's own words about the step, which tell it what to point at. */
  const read = async (key: string, src: string, author: string) => {
    patch(key, { reading: true, error: undefined });
    try {
      const res = await fetch("/api/slide-image/describe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ src, note: author }) });
      const out = (await res.json().catch(() => null)) as { reading?: { shows?: string; click?: string; box?: ScreenItem["box"] }; error?: string } | null;
      if (!res.ok || !out?.reading) { patch(key, { reading: false, readNote: author, ok: false, error: out?.error ?? "Couldn't read this screen just now. Add a note saying what happens here." }); return; }
      patch(key, { reading: false, readNote: author, ok: false, shows: out.reading.shows, click: out.reading.click, box: out.reading.box });
    } catch {
      patch(key, { reading: false, readNote: author, error: "Couldn't read this screen just now. Add a note saying what happens here." });
    }
  };

  const addImage = async (file: File) => {
    if (items.length >= MAX_SCREENS) { setNote(`You can add up to ${MAX_SCREENS} screens.`); return; }
    setNote(null);
    setAdding(true);
    try {
      const small = await shrinkImage(file);
      if (!small) { setNote("Use a PNG, JPG or WebP picture."); return; }
      const body = new FormData();
      body.append("file", small.blob, small.name);
      body.append("lessonId", lessonId);
      const res = await fetch("/api/slide-image", { method: "POST", body });
      const out = (await res.json().catch(() => null)) as { src?: string; error?: string } | null;
      if (!res.ok || !out?.src) { setNote(out?.error ?? "Couldn't add the picture. Try again."); return; }
      const key = crypto.randomUUID();
      setItems((a) => [...a, { key, src: out.src!, w: small.width, h: small.height, reading: true, readNote: "" }]);
      void read(key, out.src, "");
    } finally {
      setAdding(false);
    }
  };

  // Paste a screenshot straight in (Ctrl+V), unless the person is typing in a box.
  const pasteRef = useRef(addImage);
  useEffect(() => { pasteRef.current = addImage; });
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      const file = Array.from(e.clipboardData?.files ?? []).find((f) => f.type.startsWith("image/"));
      if (file) { e.preventDefault(); void pasteRef.current(file); }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);

  const move = (i: number, by: -1 | 1) => setItems((a) => { const b = [...a]; const j = i + by; if (j < 0 || j >= b.length) return a; [b[i], b[j]] = [b[j], b[i]]; return b; });
  const takeFromTab = async () => { const f = await tab.grab(); if (f) await addImage(f); };
  const full = items.length >= MAX_SCREENS;
  const left = uncheckedCount(items);
  const at = (e: React.PointerEvent<HTMLElement>) => { const r = e.currentTarget.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; };
  const tooMany = items.length > max;

  return (
    <fieldset className="grid gap-3 rounded-2xl border border-line bg-white p-4" disabled={disabled}>
      <legend className="px-1 text-base font-bold">Your screens <span className="text-sm font-normal text-muted">(optional)</span></legend>
      <p className="text-sm text-muted">
        Doing something in an app? Walk through the steps yourself and add a screenshot of each, in order. The AI reads them and writes the
        lesson around what is really on screen, so nothing is made up.
      </p>

      {items.length > 0 && (
        <ol className="grid gap-3">
          {items.map((it, i) => (
            <li key={it.key} className="grid gap-2 rounded-xl border border-line p-3 sm:grid-cols-[240px_minmax(0,1fr)_auto] sm:items-start">
              <div
                className={`relative w-full select-none overflow-hidden rounded-lg border border-line bg-white sm:w-[240px] ${it.drawing ? "cursor-crosshair touch-none ring-2 ring-blue" : ""}`}
                style={{ aspectRatio: `${it.w} / ${it.h}` }}
                onPointerDown={it.drawing ? (e) => { e.currentTarget.setPointerCapture(e.pointerId); const p = at(e); setDrag({ key: it.key, a: p, b: p }); } : undefined}
                onPointerMove={it.drawing && drag?.key === it.key ? (e) => setDrag({ ...drag, b: at(e) }) : undefined}
                onPointerUp={it.drawing && drag?.key === it.key ? (e) => {
                  const b = boxFromDrag(drag.a, at(e));
                  setDrag(null);
                  if (b) patch(it.key, { box: b, drawing: false, ok: false, click: it.click || "this" });
                } : undefined}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- a private picture shown through the app, not a static asset */}
                <img src={it.src} alt={`Screen ${i + 1}`} draggable={false} className="h-full w-full object-contain" />
                {it.box && !drag && (
                  <span aria-hidden className="pointer-events-none absolute rounded-sm border-2 border-[#e5322d] bg-[#e5322d]/15" style={{ left: `${it.box.x * 100}%`, top: `${it.box.y * 100}%`, width: `${it.box.w * 100}%`, height: `${it.box.h * 100}%` }} />
                )}
                {drag?.key === it.key && (
                  <span aria-hidden className="pointer-events-none absolute border-2 border-dashed border-[#e5322d] bg-[#e5322d]/15" style={{ left: `${Math.min(drag.a.x, drag.b.x) * 100}%`, top: `${Math.min(drag.a.y, drag.b.y) * 100}%`, width: `${Math.abs(drag.a.x - drag.b.x) * 100}%`, height: `${Math.abs(drag.a.y - drag.b.y) * 100}%` }} />
                )}
              </div>
              <div className="grid min-w-0 gap-1.5">
                <p className="text-sm font-semibold">Screen {i + 1}</p>
                {it.reading ? (
                  <p role="status" className="text-sm text-muted">Reading this screen…</p>
                ) : (
                  <>
                    {it.error && <p className="text-sm text-[#b0281f]">{it.error}</p>}
                    <label className="grid gap-0.5 text-xs font-semibold text-muted">What this screen is
                      <input type="text" value={it.shows ?? ""} maxLength={300} placeholder="Describe the screen in a few words"
                        onChange={(e) => patch(it.key, { shows: e.target.value, ok: false })} className="w-full rounded-xl border border-line bg-white px-3 py-1.5 text-sm font-normal text-ink" />
                    </label>
                    <label className="grid gap-0.5 text-xs font-semibold text-muted">The thing to click (the red box)
                      <input type="text" value={it.click ?? ""} maxLength={120} placeholder="Leave empty if there is nothing to point at"
                        onChange={(e) => patch(it.key, { click: e.target.value, ok: false })} className="w-full rounded-xl border border-line bg-white px-3 py-1.5 text-sm font-normal text-ink" />
                    </label>
                    {it.drawing && <p role="status" className="text-sm font-semibold text-blue">Drag a box around the right spot on the picture.</p>}
                    <div className="flex flex-wrap items-center gap-2">
                      {it.ok ? (
                        <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#e3f6e8] px-3 py-1.5 text-sm font-semibold text-[#1b6b34]"><Check size={16} aria-hidden /> Checked</span>
                      ) : (
                        <button type="button" className={primary} onClick={() => patch(it.key, { ok: true, drawing: false })}><Check size={16} aria-hidden /> That&apos;s right</button>
                      )}
                      <button type="button" className={btn} onClick={() => patch(it.key, { drawing: !it.drawing })}>{it.drawing ? "Cancel" : it.box ? "Move the red box" : "Draw the red box"}</button>
                      {it.box && <button type="button" className={btn} onClick={() => patch(it.key, { box: undefined, click: undefined, ok: false, drawing: false })}>No arrow on this one</button>}
                    </div>
                  </>
                )}
                <input
                  type="text" value={it.note ?? ""} maxLength={300} aria-label={`What you do on screen ${i + 1}`}
                  placeholder="What do you do here? (optional)  e.g. Click “Skills” in the sidebar"
                  onChange={(e) => patch(it.key, { note: e.target.value, ok: false })}
                  onBlur={() => { if ((it.note ?? "") !== (it.readNote ?? "") && !it.reading) void read(it.key, it.src, it.note ?? ""); }}
                  className="w-full rounded-xl border border-line bg-white px-3 py-1.5 text-sm"
                />
              </div>
              <div className="flex gap-1 sm:flex-col">
                <button type="button" className={iconBtn} aria-label={`Move screen ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={16} aria-hidden /></button>
                <button type="button" className={iconBtn} aria-label={`Move screen ${i + 1} down`} disabled={i === items.length - 1} onClick={() => move(i, 1)}><ArrowDown size={16} aria-hidden /></button>
                <button type="button" className={iconBtn} aria-label={`Remove screen ${i + 1}`} onClick={() => setItems((a) => a.filter((x) => x.key !== it.key))}><X size={16} aria-hidden /></button>
              </div>
            </li>
          ))}
        </ol>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {tab.sharing ? (
          <>
            <button type="button" className={primary} disabled={adding || full} onClick={() => void takeFromTab()}><Camera size={16} aria-hidden /> {adding ? "Adding…" : "Take screenshot"}</button>
            <button type="button" className={btn} onClick={tab.stop}>Stop sharing</button>
            {tab.stream && (
              <div className="flex w-full flex-wrap items-center gap-3 rounded-xl bg-blue-soft p-3 text-sm">
                <SharePreview stream={tab.stream} />
                <p className="max-w-xs"><strong>This is the tab you shared, live.</strong> Go to it, open the page you want, come back, and press Take screenshot. You get exactly what is shown here.</p>
              </div>
            )}
          </>
        ) : (
          <>
            {tab.canShare && <button type="button" className={btn} disabled={adding || full} onClick={() => void tab.start()}><Monitor size={16} aria-hidden /> Capture from a tab</button>}
            <button type="button" className={btn} disabled={adding || full} onClick={() => picker.current?.click()}><ImagePlus size={16} aria-hidden /> {adding ? "Adding…" : items.length ? "Add another" : "Add a screenshot"}</button>
            <span className="text-xs text-muted">or take one and press Ctrl+V</span>
          </>
        )}
        <input
          ref={picker} type="file" accept="image/png,image/jpeg,image/webp" multiple className="sr-only" tabIndex={-1} aria-label="Choose screenshots"
          onChange={async (e) => { const files = Array.from(e.target.files ?? []); e.target.value = ""; for (const f of files) await addImage(f); }}
        />
      </div>

      {left > 0 && !items.some((i) => i.reading) && (
        <p role="status" className="rounded-xl bg-[#fff2d6] px-3 py-2 text-sm text-[#8e5b00]">
          The AI only suggests what each screen is and where to point. Look at each one, fix anything wrong, and press &ldquo;That&apos;s right&rdquo;. {left} left to check.
        </p>
      )}
      {tooMany && (
        <p role="alert" className="rounded-xl bg-[#fff2d6] px-3 py-2 text-sm text-[#8e5b00]">
          This length fits {max} screen{max === 1 ? "" : "s"} (the first and last slides are the opening and the recap), and you added {items.length}. Pick a longer length below, or remove {items.length - max}.
        </p>
      )}
      {note && <p role="alert" className="text-sm text-[#b0281f]">{note}</p>}
    </fieldset>
  );
}
