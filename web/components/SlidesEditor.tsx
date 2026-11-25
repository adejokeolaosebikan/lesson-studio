"use client";

import { memo, useActionState, useEffect, useRef, useState, useTransition } from "react";
import type { FormState } from "@/app/(app)/lessons/actions";
import { approveSlides, askForChange, resolveChange, restoreVersion, saveSlides } from "@/app/(app)/lessons/slide-actions";
import Slide from "@/components/slide/Slide";
import SlideFields, { fieldId, input, label, small } from "@/components/SlideFields";
import SubmitButton from "@/components/SubmitButton";
import type { Plan, Section } from "@/lib/ai/prompts";
import { meterState } from "@/lib/outline";
import { diffSections, moveItem } from "@/lib/slides-edit";
import type { CommentRow, SlidesResult, VersionRow } from "@/lib/slides-types";
import { fmt, slideTimecodes, tc, words, type SpeedId } from "@/lib/timing";

const btn = "rounded-xl border border-line bg-white px-3 py-1.5 text-xs font-semibold transition hover:bg-blue-soft disabled:cursor-not-allowed disabled:opacity-50";
const MAX_SLIDES = 8;

const Thumb = memo(function Thumb({ section, page }: { section: Section; page: number }) {
  return (
    <div className="pointer-events-none overflow-hidden rounded-lg border border-line">
      <Slide content={section} page={page} />
    </div>
  );
});

/** A time that depends on the viewer's clock and time zone, so the server and browser may disagree on the text. */
function Time({ iso }: { iso: string }) {
  return <time dateTime={iso} suppressHydrationWarning>{new Date(iso).toLocaleString("en", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</time>;
}

export default function SlidesEditor({
  lessonId, plan, durationSec, speed, comments: c0, versions: v0,
}: { lessonId: string; plan: Plan; durationSec: number; speed: SpeedId; comments: CommentRow[]; versions: VersionRow[] }) {
  const [sections, setSections] = useState<Section[]>(plan.sections);
  const [ids, setIds] = useState<number[]>(() => plan.sections.map((_, i) => i));
  const nextId = useRef(plan.sections.length);
  const [sel, setSel] = useState(0);
  const [reveal, setReveal] = useState(99);
  const [comments, setComments] = useState(c0);
  const [versions, setVersions] = useState(v0);
  const [save, setSave] = useState<"saved" | "saving" | "error">("saved");
  const [instruction, setInstruction] = useState("");
  const [selectedText, setSelectedText] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [working, startWork] = useTransition();
  const [approveState, approve, approving] = useActionState<FormState, FormData>(approveSlides, null);
  const previewRef = useRef<HTMLDivElement>(null);
  const busy = working || approving;

  // Autosave 0.7 s after the last edit.
  const lastSaved = useRef(JSON.stringify(plan.sections));
  useEffect(() => {
    const json = JSON.stringify(sections);
    if (json === lastSaved.current) return;
    const timer = setTimeout(async () => {
      setSave("saving");
      const res = await saveSlides(lessonId, sections);
      if (res.error) setSave("error");
      else { lastSaved.current = json; setSave("saved"); }
    }, 700);
    return () => clearTimeout(timer);
  }, [sections, lessonId]);

  const st = { durationSec, speed };
  const meter = meterState(sections, st);
  const codes = slideTimecodes(sections, speed);
  const s = sections[Math.min(sel, sections.length - 1)];
  const index = sections.indexOf(s);
  const here = comments.filter((c) => c.slide_index === index);
  const proposals = here.filter((c) => c.status === "open" && c.patch);
  const anyOpen = comments.some((c) => c.status === "open" && c.patch);
  const cardCount = s.cards?.length ?? 0;

  const patch = (p: Partial<Section>) => setSections((a) => a.map((x, j) => (j === index ? { ...x, ...p } : x)));
  const take = (res: SlidesResult) => {
    if (res.error) { setMessage(res.error); return; }
    setMessage(null);
    if (res.sections) {
      lastSaved.current = JSON.stringify(res.sections);
      setSections(res.sections);
      setIds(res.sections.map(() => nextId.current++));
      setSel((i) => Math.min(i, res.sections!.length - 1));
    }
    if (res.comments) setComments(res.comments);
    if (res.versions) setVersions(res.versions);
  };

  const select = (i: number) => { setSel(i); setReveal(99); setSelectedText(""); setMessage(null); };
  const lockedHint = anyOpen ? "Accept or dismiss the suggestions first" : undefined;

  const move = (to: number) => {
    setSections((a) => moveItem(a, index, to));
    setIds((a) => moveItem(a, index, to));
    setSel(Math.max(0, Math.min(sections.length - 1, to)));
  };
  const remove = () => {
    setSections((a) => a.filter((_, j) => j !== index));
    setIds((a) => a.filter((_, j) => j !== index));
    setSel(Math.max(0, index - 1));
  };
  const add = () => {
    setSections((a) => [...a, { design: "bullets", heading: "New slide", points: [], narration: "" }]);
    setIds((a) => [...a, nextId.current++]);
    setSel(sections.length);
    setReveal(99);
  };

  // Click text on the slide to jump to its field; select text to comment on just that part.
  const onPreviewClick = (e: React.MouseEvent) => {
    const path = (e.target as HTMLElement).closest<HTMLElement>("[data-path]")?.dataset.path;
    if (!path) return;
    const el = document.getElementById(fieldId(index, path));
    if (el) { el.focus(); el.scrollIntoView({ block: "center", behavior: "smooth" }); }
  };
  const onPreviewSelect = () => {
    const selection = window.getSelection();
    const text = selection?.toString().trim() ?? "";
    if (text && selection?.anchorNode && previewRef.current?.contains(selection.anchorNode)) setSelectedText(text.slice(0, 300));
  };

  const ask = () =>
    startWork(async () => {
      const res = await askForChange(lessonId, index, instruction, selectedText);
      take(res);
      if (!res.error) { setInstruction(""); setSelectedText(""); }
    });
  const resolve = (id: string, accept: boolean) => startWork(async () => take(await resolveChange(lessonId, id, accept)));
  const restore = (id: string) => startWork(async () => take(await restoreVersion(lessonId, id)));

  return (
    <div className="grid gap-6">
      <div className="grid gap-1">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted">Step 3 · Slides</p>
        <h2 className="text-2xl font-extrabold">Your slides</h2>
        <p className="text-muted">Click text on a slide to edit it, or select some and ask for a change.</p>
        <p className="text-sm text-muted" role="status">
          {save === "saving" ? "Saving…" : save === "error" ? <span className="font-semibold text-[#b0281f]">Couldn&apos;t save. Check your connection.</span> : "All changes saved"}
          {" · "}Video length <strong className="tabular-nums">{fmt(meter.autoSec)}</strong> of {fmt(meter.targetSec)}
          {meter.verdict !== "ok" && <span className="text-[#8e5b00]"> · {meter.hint}</span>}
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-[170px_minmax(0,1fr)]">
        {/* filmstrip */}
        <div className="hide-scrollbar -mx-1 flex gap-3 overflow-x-auto px-1 pb-1 lg:mx-0 lg:grid lg:content-start lg:overflow-visible lg:px-0" role="list" aria-label="Slides">
          {sections.map((sec, i) => (
            <button
              key={ids[i]} type="button" role="listitem" onClick={() => select(i)} aria-current={i === index}
              className={`w-40 shrink-0 rounded-xl p-1.5 text-left transition lg:w-auto ${i === index ? "bg-blue-soft ring-2 ring-blue" : "hover:bg-blue-soft/60"}`}
            >
              <Thumb section={sec} page={i + 1} />
              <span className="mt-1 flex items-center justify-between text-xs font-semibold text-muted">
                <span>{i + 1}</span>
                {comments.some((c) => c.slide_index === i && c.status === "open" && c.patch) && <span className="rounded-full bg-blue px-2 py-0.5 text-[10px] text-white">suggestion</span>}
              </span>
            </button>
          ))}
          <button type="button" disabled={busy || sections.length >= MAX_SLIDES} onClick={add} className={btn + " w-40 shrink-0 self-start lg:w-auto"}>Add a slide</button>
        </div>

        {/* selected slide */}
        <div className="grid min-w-0 content-start gap-5">
          <div className="flex flex-wrap items-center gap-2">
            <strong className="text-sm">Slide {index + 1} of {sections.length}</strong>
            <span className="rounded-md bg-blue-soft px-2 py-0.5 text-xs tabular-nums text-muted">{tc(codes[index].start)}–{tc(codes[index].end)}</span>
            <span className="flex-1" />
            <button type="button" className={btn} disabled={busy || anyOpen || index === 0} title={lockedHint} onClick={() => move(index - 1)}>Move up</button>
            <button type="button" className={btn} disabled={busy || anyOpen || index === sections.length - 1} title={lockedHint} onClick={() => move(index + 1)}>Move down</button>
            <button type="button" className={btn} disabled={busy || anyOpen || sections.length <= 2} title={lockedHint} onClick={remove}>Remove</button>
          </div>

          <div
            ref={previewRef} onClick={onPreviewClick} onMouseUp={onPreviewSelect} onKeyUp={onPreviewSelect}
            className="cursor-text select-text overflow-hidden rounded-2xl border border-line card-shadow [&_[data-path]]:rounded [&_[data-path]]:transition-colors hover:[&_[data-path]]:bg-blue/10"
          >
            <Slide content={s} reveal={reveal} page={index + 1} />
          </div>

          {cardCount > 1 && (
            <label className="flex items-center gap-3 rounded-2xl bg-blue-soft px-4 py-2.5 text-sm font-semibold">
              Cards shown
              <input type="range" min={0} max={cardCount} value={Math.min(reveal, cardCount)} onChange={(e) => setReveal(Number(e.target.value))} className="flex-1 accent-blue" />
              <span className="w-10 text-right tabular-nums">{Math.min(reveal, cardCount)} / {cardCount}</span>
            </label>
          )}

          {/* ask for a change */}
          <section className="grid gap-3 rounded-3xl border border-line p-4 sm:p-5" aria-label="Ask for a change">
            <h3 className="text-base font-bold">Ask Claude to change this slide</h3>
            {selectedText ? (
              <p className="flex flex-wrap items-center gap-2 rounded-2xl bg-blue-soft px-3 py-2 text-sm">
                <span className="text-muted">Selected:</span><span className="font-semibold [overflow-wrap:anywhere]">“{selectedText}”</span>
                <button type="button" className="ml-auto text-xs font-semibold text-blue hover:underline" onClick={() => setSelectedText("")}>Clear</button>
              </p>
            ) : (
              <p className={small}>Tip: select words on the slide above to focus the change on them.</p>
            )}
            <label className={label}>
              What should change?
              <textarea
                rows={2} maxLength={1000} className={input} value={instruction} disabled={busy}
                placeholder="Example: Make this shorter, or use a workplace example"
                onChange={(e) => setInstruction(e.target.value)}
              />
            </label>
            {message && <p role="alert" className="rounded-2xl bg-[#fde8e6] px-4 py-3 text-sm text-[#b0281f]">{message}</p>}
            <div>
              <button type="button" onClick={ask} disabled={busy || !instruction.trim()} className="inline-flex items-center gap-2 rounded-2xl bg-blue px-5 py-2.5 text-sm font-bold text-white transition hover:bg-blue-deep disabled:cursor-not-allowed disabled:opacity-60">
                {working && <span aria-hidden className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />}
                {working ? "Thinking…" : "Suggest a change"}
              </button>
            </div>

            {proposals.map((c) => (
              <div key={c.id} className="grid gap-3 rounded-2xl border border-blue bg-blue-soft/50 p-4">
                <p className="text-sm"><strong>Suggestion</strong> for “{c.body}”</p>
                <ul className="grid gap-2 text-sm">
                  {diffSections(s, c.patch!).map((d) => (
                    <li key={d.key} className="grid gap-1 rounded-xl bg-white p-3">
                      <span className={small + " font-semibold uppercase tracking-wide"}>{d.label}</span>
                      <span className="text-[#8e2a21] line-through decoration-[#b0281f]/50 [overflow-wrap:anywhere]">{d.before}</span>
                      <span className="text-[#1d7a4c] [overflow-wrap:anywhere]">{d.after}</span>
                    </li>
                  ))}
                  {!diffSections(s, c.patch!).length && <li className="text-muted">This slide already matches the suggestion.</li>}
                </ul>
                <div className="flex gap-2">
                  <button type="button" disabled={busy} onClick={() => resolve(c.id, true)} className="rounded-xl bg-blue px-4 py-2 text-sm font-bold text-white transition hover:bg-blue-deep disabled:opacity-60">Accept</button>
                  <button type="button" disabled={busy} onClick={() => resolve(c.id, false)} className="rounded-xl border border-line bg-white px-4 py-2 text-sm font-bold transition hover:bg-blue-soft disabled:opacity-60">Dismiss</button>
                </div>
              </div>
            ))}

            {here.some((c) => c.status !== "open") && (
              <details className="text-sm">
                <summary className="cursor-pointer font-semibold text-muted">Earlier comments on this slide</summary>
                <ul className="mt-2 grid gap-1.5">
                  {here.filter((c) => c.status !== "open").map((c) => (
                    <li key={c.id} className="flex flex-wrap gap-2 text-muted">
                      <span className={c.status === "applied" ? "font-semibold text-[#1d7a4c]" : "font-semibold"}>{c.status === "applied" ? "Applied" : "Dismissed"}</span>
                      <span className="[overflow-wrap:anywhere]">“{c.body}”</span><Time iso={c.created_at} />
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </section>

          {/* edit by hand */}
          <section className="grid gap-3 rounded-3xl border border-line p-4 sm:p-5" aria-label="Edit this slide">
            <h3 className="text-base font-bold">Edit this slide</h3>
            <label className={label}>
              Slide title
              <input id={fieldId(index, "heading")} className={input} value={s.heading} disabled={busy} onChange={(e) => patch({ heading: e.target.value })} />
            </label>
            <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
              <SlideFields key={ids[index]} index={index} section={s} disabled={busy} onChange={patch} />
              <label className={label}>
                <span>Voiceover <span className={small}>{words(s.narration)} words</span></span>
                <textarea id={fieldId(index, "narration")} rows={9} className={input} value={s.narration} disabled={busy} onChange={(e) => patch({ narration: e.target.value })} />
              </label>
            </div>
          </section>
        </div>
      </div>

      {versions.length > 0 && (
        <details className="rounded-2xl border border-line p-4">
          <summary className="cursor-pointer text-sm font-semibold">Version history ({versions.length})</summary>
          <p className={small + " mt-2"}>A version is saved before each accepted suggestion. Restoring one keeps your current slides as a new version first.</p>
          <ul className="mt-3 grid gap-2">
            {versions.map((v) => (
              <li key={v.id} className="flex flex-wrap items-center gap-3 text-sm">
                <span className="font-semibold [overflow-wrap:anywhere]">{v.label}</span>
                <span className="text-muted"><Time iso={v.created_at} /> · {v.slides} slides</span>
                <button type="button" className={btn + " ml-auto"} disabled={busy || anyOpen} title={lockedHint} onClick={() => restore(v.id)}>Restore</button>
              </li>
            ))}
          </ul>
        </details>
      )}

      <form action={approve} className="grid gap-3">
        <input type="hidden" name="lessonId" value={lessonId} />
        <input type="hidden" name="sections" value={JSON.stringify(sections)} />
        {approveState?.error && <p role="alert" className="rounded-2xl bg-[#fde8e6] px-4 py-3 text-sm text-[#b0281f]">{approveState.error}</p>}
        <div className="flex justify-end">
          <SubmitButton pending={approving} pendingText="Approving…" disabled={busy || save === "saving"}>Approve slides</SubmitButton>
        </div>
      </form>
    </div>
  );
}
