"use client";

import { SaveStatus, useAutosave } from "./useAutosave";
import { useReportLessonWork } from "./LessonWork";

import { ArrowUp, Camera, Circle, Download, Crop as CropIcon, EyeOff, Film, Focus, ImagePlus, Monitor, MoveUpLeft, Plus, Redo2, SlidersHorizontal, Square, Type, Undo2 } from "lucide-react";
import { memo, useActionState, useEffect, useId, useRef, useState, useTransition } from "react";
import type { FormState } from "@/app/(app)/lessons/actions";
import { approveSlides, askForChange, resolveChange, restoreVersion, saveSlides, setLessonTemplate } from "@/app/(app)/lessons/slide-actions";
import EditableSlide from "@/components/slide/EditableSlide";
import Slide from "@/components/slide/Slide";
import AskPopover from "@/components/slide/AskPopover";
import PropertiesPanel from "@/components/slide/PropertiesPanel";
import SlideFields, { fieldId, input, label, small } from "@/components/SlideFields";
import CropDialog from "@/components/CropDialog";
import { ShotCard, ShotChecklist } from "@/components/ShotGuide";
import SubmitButton from "@/components/SubmitButton";
import VoiceRecorder from "@/components/VoiceRecorder";
import type { Plan, Section } from "@/lib/ai/prompts";
import { meterState } from "@/lib/outline";
import { describeElement, hiddenKeys, stepScale, type ElementStyle } from "@/lib/element-style";
import { MAX_EXTRAS, extraKey, imageExtra, newExtra, type ExtraType, type MarkKind, type ShapeKind } from "@/lib/extras";
import { usePictureUpload } from "./usePictureUpload";
import { placeOnTarget, suggestCrop, type Box } from "@/lib/placement";
import SharePreview from "@/components/SharePreview";
import { useTabShare } from "@/components/useTabShare";
import { addExtra, applyInline, applyRevision, applyStyle, removeExtra, cropPicture, currentSuggestion, diffSections, moveItem, stylingOf, withBackground, withStyling, type InlineTarget, type Styling } from "@/lib/slides-edit";
import type { CommentRow, SlidesResult, VersionRow } from "@/lib/slides-types";
import { DEFAULT_THEME, type Theme } from "@/lib/theme";
import { addShotSpot, hasRoomForShot, roomForShot, setShotSkipped, SHOT_SLOT, shotState, summarizeShots } from "@/lib/shots";
import { fmt, MAX_SLIDES, slideTimecodes, tc, words, type SpeedId } from "@/lib/timing";

const SLOT_AREA = { top: SHOT_SLOT.y, height: SHOT_SLOT.h, left: SHOT_SLOT.x, width: SHOT_SLOT.w };
const btn = "slides-workbench__button border border-line bg-[var(--surface)]";
/** The time, read from a function outside the component: it is only used inside click handlers, never while drawing. */
const clock = () => Date.now();
const bar = "slides-workbench__button";

const Thumb = memo(function Thumb({ section, page, theme }: { section: Section; page: number; theme: Theme }) {
  return (
    <div className="pointer-events-none overflow-hidden rounded-lg border border-line">
      <Slide content={section} page={page} theme={theme} />
    </div>
  );
});

/** A time that depends on the viewer's clock and time zone, so the server and browser may disagree on the text. */
function Time({ iso }: { iso: string }) {
  return <time dateTime={iso} suppressHydrationWarning>{new Date(iso).toLocaleString("en", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</time>;
}

export default function SlidesEditor({
  lessonId, revision, plan, durationSec, speed, ahead = false, comments: c0, versions: v0, theme = DEFAULT_THEME, templates = null, templateId = null,
}: {
  lessonId: string; revision: number; plan: Plan; durationSec: number; speed: SpeedId; comments: CommentRow[]; versions: VersionRow[];
  /** The lesson is already past this step: no approval needed, the Continue link below the editor is the way forward. */
  ahead?: boolean;
  /** The look this lesson is drawn with. */
  theme?: Theme;
  /** The person's saved templates, or null when templates aren't set up yet. */
  templates?: { id: string; name: string }[] | null;
  templateId?: string | null;
}) {
  const [sections, setSections] = useState<Section[]>(plan.sections);
  const [ids, setIds] = useState<number[]>(() => plan.sections.map((_, i) => i));
  const nextId = useRef(plan.sections.length);
  const [sel, setSel] = useState(0);
  const [reveal, setReveal] = useState(99);
  const [fieldsKey, setFieldsKey] = useState(0);
  const [selectedEl, setSelectedEl] = useState<string | null>(null);
  const [imageNote, setImageNote] = useState<string | null>(null);
  const [cropping, setCropping] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  // Sharing a browser tab: set once, then "Take screenshot" grabs what that tab shows at that moment, as often as needed.
  const tab = useTabShare((m) => setImageNote(m));
  const { canShare, sharing } = tab;
  // After a screenshot lands on a slide that asked for one, the AI finds the thing to point at; this remembers what it chose so it can be undone.
  const [taking, setTaking] = useState(false);
  const [locating, setLocating] = useState(false);
  const [placement, setPlacement] = useState<{ index: number; imageId: string; arrowId: string; target: Box; aspect: number; zoomed: boolean; canZoom: boolean; point: string } | null>(null);
  const [selSize, setSelSize] = useState<{ w: number; h: number } | null>(null);
  const [showThumbs, setShowThumbs] = useState(true);
  const [showPanel, setShowPanel] = useState(true);
  const filmstrip = useRef<HTMLDivElement>(null);
  const activeThumb = useRef<HTMLButtonElement>(null);
  const inspectorId = useId();

  // Bring the active thumbnail into view without scrolling the entire workbench.
  useEffect(() => {
    const strip = filmstrip.current;
    const thumb = activeThumb.current;
    if (!strip || !thumb) return;
    const revealActive = () => {
      const view = strip.getBoundingClientRect();
      const chosen = thumb.getBoundingClientRect();
      if (strip.scrollWidth > strip.clientWidth) {
        if (chosen.left < view.left + 6) strip.scrollLeft += chosen.left - view.left - 6;
        else if (chosen.right > view.right - 6) strip.scrollLeft += chosen.right - view.right + 6;
      }
      if (strip.scrollHeight > strip.clientHeight) {
        if (chosen.top < view.top + 6) strip.scrollTop += chosen.top - view.top - 6;
        else if (chosen.bottom > view.bottom - 6) strip.scrollTop += chosen.bottom - view.bottom + 6;
      }
    };
    revealActive();
    const observer = new ResizeObserver(revealActive);
    observer.observe(strip);
    return () => observer.disconnect();
  }, [sel, ids, showThumbs]);
  const [zoom, setZoom] = useState(100);
  const [askOpen, setAskOpen] = useState(false);
  const [toolsMount, setToolsMount] = useState<HTMLDivElement | null>(null);
  const [askQuote, setAskQuote] = useState(""); // what the comment box says it is about (read when it opens)
  // Undo history for styling only (typing has the browser's own undo). Each entry is one slide's styling before a change.
  type Snap = { i: number; styling: Styling };
  const [past, setPast] = useState<Snap[]>([]);
  const [future, setFuture] = useState<Snap[]>([]);
  const [comments, setComments] = useState(c0);
  const [versions, setVersions] = useState(v0);
  const save = useAutosave(lessonId, sections, saveSlides, revision);
  const [instruction, setInstruction] = useState("");
  const [selectedText, setSelectedText] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [working, startWork] = useTransition();
  const [approveState, approve, approving] = useActionState<FormState, FormData>(approveSlides, null);
  const previewRef = useRef<HTMLDivElement>(null);
  const [asking, startAsking] = useTransition();
  useReportLessonWork(asking, "slides", "Preparing a suggested slide change");
  const processing = asking || working || approving;

  const st = { durationSec, speed };
  const meter = meterState(sections, st);
  const codes = slideTimecodes(sections, speed);
  const s = sections[Math.min(sel, sections.length - 1)];
  const index = sections.indexOf(s);
  const shots = summarizeShots(sections);
  const here = comments.filter((c) => c.slide_index === index);
  const proposals = here.filter((c) => c.status === "open" && c.patch);
  const pending = proposals[0];
  const preview = pending?.patch && currentSuggestion(pending, sections) ? applyRevision(s, pending.patch) : null;
  const anyOpen = comments.some((c) => c.status === "open" && c.patch && currentSuggestion(c, sections));
  const cardCount = s.cards?.length ?? 0;

  const patch = (p: Partial<Section>) => setSections((a) => a.map((x, j) => (j === index ? { ...x, ...p } : x)));
  const take = (res: SlidesResult) => {
    setMessage(res.error ?? null);
    if (res.sections && res.revision !== undefined) {
      setPlacement(null); setPast([]); setFuture([]); setSelectedEl(null);
      save.accept(res.sections, res.revision);
      setSections(res.sections);
      setIds(res.sections.map(() => nextId.current++));
      setSel((i) => Math.min(i, res.sections!.length - 1));
    }
    if (res.comments) setComments(res.comments);
    if (res.versions) setVersions(res.versions);
  };

  const select = (i: number) => { if (taking) return; setSel(i); setReveal(99); setSelectedText(""); setMessage(null); setSelectedEl(null); };
  const lockedHint = anyOpen ? "Accept or dismiss the suggestions first" : undefined;

  const move = (to: number) => {
    setPlacement(null); setPast([]); setFuture([]);
    setSections((a) => moveItem(a, index, to));
    setIds((a) => moveItem(a, index, to));
    setSel(Math.max(0, Math.min(sections.length - 1, to)));
  };
  const remove = () => {
    setPlacement(null); setPast([]); setFuture([]); setSelectedEl(null);
    setSections((a) => a.filter((_, j) => j !== index));
    setIds((a) => a.filter((_, j) => j !== index));
    setSel(Math.max(0, index - 1));
  };
  const add = () => {
    setPlacement(null); setPast([]); setFuture([]);
    setSections((a) => [...a, { design: "bullets", heading: "New slide", points: [], narration: "" }]);
    setIds((a) => [...a, nextId.current++]);
    setSel(sections.length);
    setReveal(99);
  };

  // Styling an element (colour, size, icon, hide, position). A run of quick changes to the same element (dragging a colour
  // picker, typing a number) counts as one undo step.
  const lastRecord = useRef<{ key: string; at: number }>({ key: "", at: 0 });
  const record = () => { setPast((h) => [...h.slice(-49), { i: index, styling: stylingOf(s) }]); setFuture([]); };
  const restyle = (key: string, p: Partial<ElementStyle> | null) => {
    const next = applyStyle(s, key, p);
    if (next === s) return;
    const now = clock();
    if (lastRecord.current.key !== key || now - lastRecord.current.at > 700) record();
    lastRecord.current = { key, at: now };
    setSections((a) => a.map((x, j) => (j === index ? next : x)));
  };
  // Moving and resizing: one undo step for the whole drag, then live changes that don't each record their own.
  const startStyle = () => { record(); lastRecord.current = { key: "", at: 0 }; };
  const liveStyle = (key: string, p: Partial<ElementStyle>) => setSections((a) => a.map((x, j) => (j === index ? applyStyle(x, key, p) : x)));
  const setBackground = (hex: string | null) => {
    const next = withBackground(s, hex);
    if (next === s) return;
    const now = clock();
    if (lastRecord.current.key !== "background" || now - lastRecord.current.at > 700) record();
    lastRecord.current = { key: "background", at: now };
    setSections((a) => a.map((x, j) => (j === index ? next : x)));
  };
  const resetAllStyling = () => { record(); setSections((a) => a.map((x, j) => (j === index ? withStyling(x, { overrides: undefined, background: undefined, extras: x.extras }) : x))); };
  // Adding and deleting text boxes and shapes. Each is one undo step.
  const addNew = (type: ExtraType, shape?: ShapeKind) => {
    const extra = newExtra(type, (s.extras ?? []).map((e) => e.id), undefined, shape);
    record();
    setSections((a) => a.map((x, j) => (j === index ? addExtra(x, extra) : x)));
    setSelectedEl(extraKey(extra));
  };
  const addMark = (mark: MarkKind) => {
    const extra = newExtra("mark", (s.extras ?? []).map((e) => e.id), undefined, "rect", mark);
    record();
    setSections((a) => a.map((x, j) => (j === index ? addExtra(x, extra) : x)));
    setSelectedEl(extraKey(extra));
  };
  const selectedPicture = selectedEl ? s.extras?.find((e) => extraKey(e) === selectedEl && e.type === "image") : undefined;
  /** The arrow added with a screenshot is taken off again when the AI can't say where to point, so it never sits in the wrong place. */
  const dropArrow = (slide: number, arrowId: string) => setSections((a) => a.map((x, j) => (j === slide ? { ...x, extras: (x.extras ?? []).filter((e) => e.id !== arrowId) } : x)));
  const suggestPlacement = async (slide: number, src: string, imageId: string, arrowId: string, shot: { capture: string; point: string }, aspect: number) => {
    setLocating(true);
    setPlacement(null);
    try {
      const res = await fetch("/api/slide-image/locate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ src, capture: shot.capture, point: shot.point }) });
      const out = (await res.json().catch(() => null)) as { target?: Box | null; error?: string } | null;
      if (!res.ok) { dropArrow(slide, arrowId); setImageNote((out?.error ?? "Couldn't find the spot just now.") + " Press Arrow above the slide, then drag it onto the right spot."); return; }
      const target = out?.target;
      if (!target) { dropArrow(slide, arrowId); setImageNote("The AI couldn't clearly see that in the picture, so there is no arrow yet. Press Arrow above the slide, then drag it onto the right spot."); return; }
      const canZoom = suggestCrop(target, aspect) !== null;
      record();
      setSections((a) => a.map((x, j) => (j === slide ? placeOnTarget(x, imageId, arrowId, target, aspect, false, SLOT_AREA) : x)));
      setPlacement({ index: slide, imageId, arrowId, target, aspect, zoomed: false, canZoom, point: shot.point || shot.capture });
    } catch {
      dropArrow(slide, arrowId);
      setImageNote("Couldn't find the spot just now. Press Arrow above the slide, then drag it onto the right spot.");
    } finally {
      setLocating(false);
    }
  };
  const { upload, uploading } = usePictureUpload(lessonId, processing || locating,
    (s.extras?.length ?? 0) < MAX_EXTRAS ? 1 : 0, ({ src, width, height }) => {
      const taken = (s.extras ?? []).map(e => e.id);
      const extra = imageExtra(src, width, height, s.shot?.capture || "Screenshot", taken, undefined, s.shot ? SHOT_SLOT : undefined);
      const arrow = s.shot && taken.length + 1 < MAX_EXTRAS ? newExtra("mark", [...taken, extra.id], undefined, "rect", "arrow") : null;
      record();
      setSections(a => a.map((x, j) => j === index ? roomForShot(arrow ? addExtra(addExtra(x, extra), arrow) : addExtra(x, extra)) : x));
      setSelectedEl(extraKey(arrow ?? extra));
      if (arrow && s.shot) void suggestPlacement(index, src, extra.id, arrow.id, s.shot, width / height);
    }, setImageNote);
  const busy = processing || uploading || locating || taking;
  const toggleZoom = () => {
    if (!placement) return;
    const zoomed = !placement.zoomed;
    record();
    setSections((a) => a.map((x, j) => (j === placement.index ? placeOnTarget(x, placement.imageId, placement.arrowId, placement.target, placement.aspect, zoomed, SLOT_AREA) : x)));
    setPlacement({ ...placement, zoomed });
  };
  const endSharing = tab.stop;
  const startSharing = async () => { setImageNote(null); await tab.start(); };
  const takeFromShare = async () => { const f = await tab.grab(); if (f) await upload([f]); };
  const removeKey = (key: string) => {
    record();
    setSections((a) => a.map((x, j) => (j === index ? removeExtra(x, key) : x)));
    setSelectedEl(null);
  };
  // Switching template changes the look of every slide (and the video). The page reloads with the new look.
  const changeTemplate = (id: string | null) =>
    startWork(async () => {
      const res = await setLessonTemplate(lessonId, id);
      if (res.error) setMessage(res.error);
    });
  const undo = () => {
    const snap = past[past.length - 1];
    if (!snap || !sections[snap.i]) return;
    setPast((h) => h.slice(0, -1));
    setFuture((f) => [...f, { i: snap.i, styling: stylingOf(sections[snap.i]) }]);
    setSections((a) => a.map((x, j) => (j === snap.i ? withStyling(x, snap.styling) : x)));
    setSel(snap.i);
    setSelectedEl(null);
  };
  const redo = () => {
    const snap = future[future.length - 1];
    if (!snap || !sections[snap.i]) return;
    setFuture((f) => f.slice(0, -1));
    setPast((h) => [...h, { i: snap.i, styling: stylingOf(sections[snap.i]) }]);
    setSections((a) => a.map((x, j) => (j === snap.i ? withStyling(x, snap.styling) : x)));
    setSel(snap.i);
    setSelectedEl(null);
  };

  // Typing directly on the slide changes that one piece of text in the data, so the thumbnails, the fields below, the
  // length meter and the autosave all follow. (EditableSlide keeps React from redrawing the slide under the cursor.)
  const onInlineEdit = (t: InlineTarget, text: string) => setSections((a) => a.map((x, j) => (j === index ? applyInline(x, t, text, false) : x)));
  const onInlineFinish = (t: InlineTarget, text: string) => {
    setSections((a) => a.map((x, j) => (j === index ? applyInline(x, t, text, true) : x)));
    setFieldsKey((k) => k + 1); // the multi-line boxes below the slide keep their own text: make them show this change
  };

  // Select words on the slide to ask for a change to just that part.
  const onPreviewSelect = () => {
    const selection = window.getSelection();
    const text = selection?.toString().trim() ?? "";
    if (text && selection?.anchorNode && previewRef.current?.contains(selection.anchorNode)) setSelectedText(text.slice(0, 300));
  };

  // "Ask the AI": what the person selected gives the AI its focus: highlighted words, else the selected element's text,
  // else the element's name. With nothing selected the whole slide is the subject.
  const askAbout = () => {
    if (selectedText) return selectedText;
    if (!selectedEl) return "";
    const node = previewRef.current?.querySelector<HTMLElement>("[data-selected]");
    const text = (node?.innerText ?? node?.textContent)?.replace(/\s+/g, " ").trim();
    return text || describeElement(selectedEl).label;
  };
  const ask = () =>
    startAsking(async () => {
      const res = await askForChange(lessonId, index, instruction, askAbout(), save.revision);
      take(res);
      if (!res.error) { setInstruction(""); setSelectedText(""); setAskOpen(false); }
    });
  const resolve = (id: string, accept: boolean) => startWork(async () => take(await resolveChange(lessonId, id, accept, save.revision)));
  const restore = (id: string) => startWork(async () => take(await restoreVersion(lessonId, id, save.revision)));

  return (
    <div className="slides-workbench">
      <header className="slides-workbench__header">
        <div className="grid gap-1">
          <h2>Slides</h2>
          <div className="slides-workbench__metrics">
            <SaveStatus {...save} />
            <span>Video length <strong className="tabular-nums">{fmt(meter.autoSec)}</strong> of {fmt(meter.targetSec)}</span>
          </div>
        </div>
        <a className="authoring-link" href="#slide-content">Edit slide text</a>
      </header>

      {cropping && selectedPicture?.src && selectedEl && (
        <CropDialog
          src={selectedPicture.src} initial={selectedPicture.crop} onCancel={() => setCropping(false)}
          onApply={(crop) => {
            record();
            setSections((a) => a.map((x, j) => (j === index ? cropPicture(x, selectedEl, crop) : x)));
            setCropping(false);
          }}
        />
      )}

      <div className="slides-workbench__workspace grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3" data-filmstrip={showThumbs}>
        {/* filmstrip */}
        {showThumbs && <div ref={filmstrip} className="slides-workbench__filmstrip" role="group" aria-label="Choose a slide">
          {sections.map((sec, i) => (
            <button
              key={ids[i]} type="button" disabled={busy} onClick={() => select(i)} aria-current={i === index}
              ref={i === index ? activeThumb : undefined}
              className="slides-workbench__thumb"
              aria-label={`Slide ${i + 1}: ${sec.heading || "Untitled"}${sec.recording ? ", recorded" : ""}`}
            >
              <div aria-hidden="true"><Thumb section={sec} page={i + 1} theme={theme} /></div>
              <span className="slides-workbench__thumb-label mt-1" aria-hidden="true">{sec.heading || "Untitled"}</span>
              <span aria-hidden="true" className="mt-1 flex items-center justify-between text-xs font-semibold text-muted">
                <span>{i + 1}{sec.recording && " · Recorded"}</span>
                {comments.some((c) => c.slide_index === i && c.status === "open" && c.patch) && <span className="rounded-sm bg-blue px-1 py-0.5 text-[10px] text-[var(--on-blue)]">suggestion</span>}
              </span>
            </button>
          ))}
        </div>}

        {/* selected slide */}
        <div className="grid min-w-0 content-start gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <strong className="text-sm">Slide {index + 1} of {sections.length}</strong>
            {sections.some(s => s.recording) && <span className={small}>{sections.filter(s => s.recording).length} recorded</span>}
            <span className="rounded-md bg-blue-soft px-2 py-0.5 text-xs tabular-nums text-muted">{tc(codes[index].start)}–{tc(codes[index].end)}</span>
            <details className="slides-workbench__menu">
              <summary className={bar} aria-label="Slide options">Options</summary>
              <div className="slides-workbench__menu-panel">
                {!s.shot && index > 0 && (
                  <button type="button" className={bar} disabled={busy || anyOpen} title={lockedHint ?? "Reserve a place on this slide for a screenshot"} onClick={() => { record(); setSections((a) => a.map((x, j) => (j === index ? addShotSpot(x) : x))); }}>
                    <Camera size={14} aria-hidden /> Add screenshot spot
                  </button>
                )}
                <button type="button" className={bar} disabled={busy || anyOpen || index === 0} title={lockedHint} onClick={() => move(index - 1)}>Move up</button>
                <button type="button" className={bar} disabled={busy || anyOpen || index === sections.length - 1} title={lockedHint} onClick={() => move(index + 1)}>Move down</button>
                <button type="button" className={bar} disabled={busy || anyOpen || sections.length <= 2} title={lockedHint} onClick={remove}>Remove slide</button>
              </div>
            </details>
          </div>

          <div className="slides-workbench__body" data-inspector={showPanel}>
            <div className="slides-workbench__frame" role="region" aria-label="Slide canvas">
              <div className="slides-workbench__toolbar" role="group" aria-label="Slide canvas controls">
                <button type="button" className={bar} aria-label="Add slide" title="Add slide" disabled={busy || sections.length >= MAX_SLIDES} onClick={add}>
                  <Plus size={16} aria-hidden /><span className="slides-workbench__tool-label">Add slide</span>
                </button>
                <button type="button" className={bar} aria-pressed={showThumbs} aria-label="Slide thumbnails" title="Slide thumbnails" onClick={() => setShowThumbs(v => !v)}>
                  <Film size={16} aria-hidden />
                </button>
                <a aria-disabled={busy || save.dirty} href={busy || save.dirty ? undefined : `/export/${lessonId}`} target="_blank" rel="noopener"
                  className={bar + " no-underline"} aria-label="Export slides" title="Open the slides as a PDF you can save and share">
                  <Download size={16} aria-hidden /><span className="slides-workbench__tool-label">Export</span>
                </a>
                <button type="button" className={bar} disabled={busy || past.length === 0} onClick={undo} aria-label="Undo style change" title="Undo style change">
                  <Undo2 size={16} aria-hidden />
                </button>
                <button type="button" className={bar} disabled={busy || future.length === 0} onClick={redo} aria-label="Redo style change" title="Redo style change">
                  <Redo2 size={16} aria-hidden />
                </button>
                <button type="button" className={bar} aria-expanded={showPanel} aria-controls={inspectorId} aria-label="Properties panel" title="Properties panel" onClick={() => setShowPanel(v => !v)}>
                  <SlidersHorizontal size={16} aria-hidden />
                </button>
                <select aria-label="Zoom" className={bar + " bg-[var(--surface)]"} value={zoom} onChange={(e) => setZoom(Number(e.target.value))}>
                  {[50, 75, 100].map((z) => <option key={z} value={z}>{z}%</option>)}
                </select>
              </div>

              <div className="slides-workbench__stage">
                <div className="mx-auto w-full" style={{ maxWidth: `${zoom}%` }}>
                  <div ref={previewRef} onMouseUp={onPreviewSelect} onKeyUp={onPreviewSelect} className="relative overflow-hidden rounded-sm bg-white shadow-md">
                    {shotState(s) === "needed" && (
                      <div
                        aria-hidden
                        className="pointer-events-none absolute z-10 grid place-items-center rounded-lg border-2 border-dashed border-blue bg-blue-soft/85 p-1 text-center text-blue"
                        style={{ left: `${(SHOT_SLOT.x / 960) * 100}%`, top: `${(SHOT_SLOT.y / 540) * 100}%`, width: `${(SHOT_SLOT.w / 960) * 100}%`, height: `${(SHOT_SLOT.h / 540) * 100}%` }}
                      >
                        <span className="slides-workbench__placeholder"><Camera size={18} aria-hidden />Screenshot goes here</span>
                      </div>
                    )}
                    {preview ? (
                      <Slide content={preview} reveal={reveal} page={index + 1} theme={theme} />
                    ) : (
                      <EditableSlide
                        content={s} reveal={reveal} page={index + 1} theme={theme} selected={selectedEl} toolsMount={toolsMount}
                        onSelect={(k) => { setSelectedEl(k); setAskOpen(false); setSelectedText(""); }}
                        onEdit={onInlineEdit} onFinish={onInlineFinish} onStyleStart={startStyle} onStyle={liveStyle} onSize={setSelSize} onRemove={removeKey}
                        onComment={() => { const a = askAbout(); setAskQuote(selectedEl && a === describeElement(selectedEl).label ? "" : a); setAskOpen(true); }}
                        popover={askOpen && selectedEl ? (
                          <AskPopover
                            where={`Slide ${index + 1} › ${describeElement(selectedEl).label}`} quote={askQuote}
                            value={instruction} busy={busy || save.dirty} error={message} onChange={setInstruction} onSend={ask} onClose={() => setAskOpen(false)}
                          />
                        ) : null}
                      />
                    )}
                  </div>
                </div>
                <div ref={setToolsMount} />
              </div>

              <div className="slides-workbench__secondary">
                {pending && !preview && (
                  <div role="status" className="flex flex-wrap items-center gap-2 text-sm">
                    This suggestion refers to an earlier draft.
                    <button type="button" className={btn} disabled={busy || save.dirty} onClick={() => resolve(pending.id, false)}>Dismiss</button>
                  </div>
                )}
                {pending && preview && (
                  <div role="status" className="flex flex-wrap items-center gap-2 rounded-xl bg-blue-soft px-4 py-2.5 text-sm text-ink">
                    <span className="min-w-0 flex-1 [overflow-wrap:anywhere]"><strong>The AI suggests a change</strong> for “{pending.body}”: {diffSections(s, pending.patch!).map((d) => d.label).join(", ") || "no visible change"}</span>
                    <button type="button" disabled={busy || save.dirty} onClick={() => resolve(pending.id, true)} className="rounded-lg bg-blue px-4 py-1.5 font-semibold text-[var(--on-blue)] transition hover:bg-blue-deep disabled:opacity-60">Accept</button>
                    <button type="button" disabled={busy || save.dirty} onClick={() => resolve(pending.id, false)} className="rounded-lg border border-line px-4 py-1.5 font-semibold transition hover:bg-[var(--surface)] disabled:opacity-60">Dismiss</button>
                  </div>
                )}
                <div className="slides-workbench__toolbar-group" role="group" aria-label="Add to this slide">
                  <button type="button" className={bar} disabled={busy || (s.extras?.length ?? 0) >= MAX_EXTRAS} onClick={() => addNew("text")}><Type size={16} aria-hidden /> Text</button>
                  <button type="button" className={bar} disabled={busy || (s.extras?.length ?? 0) >= MAX_EXTRAS} onClick={() => addNew("shape", "rect")}><Square size={16} aria-hidden /> Box</button>
                  <button type="button" className={bar} disabled={busy || (s.extras?.length ?? 0) >= MAX_EXTRAS} onClick={() => addNew("shape", "ellipse")}><Circle size={16} aria-hidden /> Circle</button>
                  <span aria-hidden className="mx-1 h-5 w-px bg-line" />
                  <button type="button" className={bar} disabled={busy || (s.extras?.length ?? 0) >= MAX_EXTRAS} onClick={() => picker.current?.click()} title="Add a screenshot. You can also paste one with Ctrl+V."><ImagePlus size={16} aria-hidden /> {uploading ? "Adding…" : "Picture"}</button>
                  {canShare && (
                    <button
                      type="button" className={bar} disabled={busy || (s.extras?.length ?? 0) >= MAX_EXTRAS}
                      onClick={() => (sharing ? void takeFromShare() : void startSharing())}
                      title={sharing ? "Take a picture of the tab you are sharing, as it looks right now" : "Share a browser tab, then take pictures of it"}
                    ><Monitor size={16} aria-hidden /> {sharing ? "Take screenshot" : "Capture a tab"}</button>
                  )}
                  <button type="button" className={bar} disabled={busy || (s.extras?.length ?? 0) >= MAX_EXTRAS} onClick={() => addMark("arrow")} title="An arrow that points at something"><MoveUpLeft size={16} aria-hidden /> Arrow</button>
                  <button type="button" className={bar} disabled={busy || (s.extras?.length ?? 0) >= MAX_EXTRAS} onClick={() => addMark("ring")} title="A ring around something"><Focus size={16} aria-hidden /> Ring</button>
                  <button type="button" className={bar} disabled={busy || (s.extras?.length ?? 0) >= MAX_EXTRAS} onClick={() => addMark("blur")} title="Blur out something private"><EyeOff size={16} aria-hidden /> Blur</button>
                  {selectedPicture?.src && (
                    <button type="button" className={bar} disabled={busy} onClick={event => { event.currentTarget.focus(); setCropping(true); }} title="Trim the picture"><CropIcon size={16} aria-hidden /> Crop</button>
                  )}
                  <input
                    ref={picker} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" tabIndex={-1} aria-label="Choose a picture"
                    onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload([f]); e.target.value = ""; }}
                  />
                </div>
                {tab.stream && (
                  <div className="mx-auto flex flex-wrap items-center justify-center gap-3 rounded-xl bg-blue-soft p-3 text-sm">
                    <SharePreview stream={tab.stream} />
                    <div className="grid max-w-xs gap-2">
                      <p><strong>This is the tab you shared, live.</strong> Go to it, open the page you want, come back, and press Take screenshot. You get exactly what is shown here.</p>
                      <button type="button" className={`${btn} justify-self-start`} onClick={endSharing}>Stop sharing</button>
                    </div>
                  </div>
                )}
                {locating && <p role="status" className="mx-auto text-sm text-muted">Finding the spot to point at…</p>}
                {placement && placement.index === index && !locating && (
                  <p className="mx-auto flex flex-wrap items-center justify-center gap-2 rounded-xl bg-blue-soft px-3 py-2 text-sm">
                    <span>{placement.zoomed ? "The AI zoomed in and pointed at" : "The AI pointed at"} &ldquo;{placement.point.replace(/[.\s]+$/, "")}&rdquo;. Check it&apos;s the right spot.</span>
                    {placement.canZoom && <button type="button" className={btn} onClick={toggleZoom}>{placement.zoomed ? "Show the whole picture" : "Zoom in"}</button>}
                    <button type="button" className={btn} onClick={() => setPlacement(null)}>Looks right</button>
                  </p>
                )}
                {imageNote && <p role="alert" className="mx-auto text-sm text-[#ffc4cd]">{imageNote}</p>}
                <form
                  onSubmit={(e) => { e.preventDefault(); if (instruction.trim() && !busy && !save.dirty && !pending) ask(); }}
                  className="grid w-full max-w-xl grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-lg border border-line bg-[var(--surface)] p-1.5 pl-3"
                >
                  {selectedText && <span className="col-span-full min-w-0 truncate rounded-lg bg-blue-soft px-2 py-1 text-xs font-semibold" title={selectedText}>“{selectedText}”</span>}
                  <input
                    value={instruction} onChange={(e) => setInstruction(e.target.value)} disabled={busy || Boolean(pending)} maxLength={1000} aria-label="Describe a change for the AI"
                    placeholder={selectedEl ? `Describe a change to ${describeElement(selectedEl).label.toLowerCase()}` : "Describe a change"} className="min-w-0 flex-1 bg-transparent py-2 text-sm outline-none"
                  />
                  <button type="submit" disabled={busy || save.dirty || Boolean(pending) || !instruction.trim()} aria-label="Send to the AI" className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-blue text-[var(--on-blue)] transition hover:bg-blue-deep disabled:opacity-50">
                    {asking ? <span aria-hidden className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" /> : <ArrowUp size={18} aria-hidden />}
                  </button>
                </form>
                {message && !askOpen && <p role="alert" className="mx-auto w-full max-w-xl rounded-xl bg-[#3e252a] px-4 py-3 text-sm text-[#ffc4cd]">{message}</p>}
                <details className="authoring-disclosure">
                  <summary>Editing shortcuts</summary>
                  <p className="mt-2 text-muted">Select an element to edit it. Drag to move, use the handles to resize, or select it again to type. Arrow keys nudge. Delete hides the element.</p>
                </details>
              </div>
            </div>

            <div id={inspectorId} className="slides-workbench__inspector" hidden={!showPanel}>
              {showPanel && <PropertiesPanel
                selected={selectedEl} style={selectedEl ? s.overrides?.[selectedEl] : undefined} size={selSize} background={s.background}
                hidden={hiddenKeys(s.overrides)} hasStyling={Boolean(s.overrides || s.background)} disabled={busy} theme={theme}
                templates={templates} templateId={templateId} onTemplate={changeTemplate}
                onStyle={(p) => selectedEl && restyle(selectedEl, p)}
                onSize={(d) => selectedEl && restyle(selectedEl, { scale: stepScale(s.overrides?.[selectedEl]?.scale, d) })}
                onReset={() => { if (selectedEl) restyle(selectedEl, null); }}
                onShow={(k) => restyle(k, { hidden: undefined })}
                onResetAll={resetAllStyling} onBackground={setBackground} onRemove={removeKey}
              />}
            </div>
          </div>

          {s.shot && (
            <ShotCard
              shot={s.shot} state={shotState(s)} busy={busy} uploading={uploading}
              onAdd={() => picker.current?.click()}
              canShare={canShare} sharing={sharing} onShare={() => void startSharing()} onTake={() => void takeFromShare()} onStopShare={endSharing}
              onSkip={() => { record(); setSections((a) => a.map((x, j) => (j === index ? setShotSkipped(x, true) : x))); }}
              onUndoSkip={() => { record(); setSections((a) => a.map((x, j) => (j === index ? setShotSkipped(x, false) : x))); }}
            />
          )}

          {shotState(s) === "needed" && !hasRoomForShot(s) && (
            <p className="flex flex-wrap items-center gap-2 rounded-xl bg-[#352a20] px-3 py-2 text-sm text-[#ffdda4]">
              This slide&apos;s text takes up the space the screenshot needs.
              <button type="button" className={btn} disabled={busy} onClick={() => { record(); setSections((a) => a.map((x, j) => (j === index ? roomForShot(x) : x))); }}>Make room for it</button>
            </p>
          )}

          <ShotChecklist summary={shots} onJump={select} />

          {cardCount > 1 && (
            <label className="flex items-center gap-3 rounded-xl bg-blue-soft px-4 py-2.5 text-sm font-semibold">
              Cards shown
              <input type="range" min={0} max={cardCount} value={Math.min(reveal, cardCount)} onChange={(e) => setReveal(Number(e.target.value))} className="flex-1 accent-blue" />
              <span className="w-10 text-right tabular-nums">{Math.min(reveal, cardCount)} / {cardCount}</span>
            </label>
          )}

          {here.some((c) => c.status !== "open") && (
            <details className="rounded-xl border border-line p-4 text-sm">
              <summary className="cursor-pointer font-semibold">Earlier comments on this slide</summary>
              <ul className="mt-2 grid gap-1.5">
                {here.filter((c) => c.status !== "open").map((c) => (
                  <li key={c.id} className="flex flex-wrap gap-2 text-muted">
                    <span className={c.status === "applied" ? "font-semibold text-[#8bd8b2]" : "font-semibold"}>{c.status === "applied" ? "Applied" : "Dismissed"}</span>
                    <span className="[overflow-wrap:anywhere]">“{c.body}”</span><Time iso={c.created_at} />
                  </li>
                ))}
              </ul>
            </details>
          )}

          {/* edit by hand */}
          <section id="slide-content" tabIndex={-1} className="authoring-surface authoring-stage grid gap-4" aria-label="Edit this slide">
            <h3 className="text-base font-semibold">Slide text and narration</h3>
            {meter.verdict !== "ok" && <p className="text-sm text-muted">{meter.hint}</p>}
            <label className={label}>
              Slide title
              <input id={fieldId(index, "heading")} className={input} value={s.heading} disabled={busy} onChange={(e) => patch({ heading: e.target.value })} />
            </label>
            <div className="slides-workbench__form">
              <SlideFields key={ids[index]} index={index} section={s} disabled={busy} onChange={patch} refreshKey={fieldsKey} />
              <div className="grid content-start gap-3">
                <label className={label}>
                  <span>Voiceover <span className={small}>{words(s.narration)} words</span></span>
                  <textarea id={fieldId(index, "narration")} rows={9} className={input} value={s.narration} disabled={busy} onChange={(e) => patch({ narration: e.target.value })} />
                </label>
                <VoiceRecorder key={ids[index]} lessonId={lessonId} recording={s.recording} onBusy={setTaking} disabled={busy} onChange={(recording) => patch({ recording })} />
              </div>
            </div>
          </section>
        </div>
      </div>

      {versions.length > 0 && (
        <details className="rounded-xl border border-line p-4">
          <summary className="cursor-pointer text-sm font-semibold">Version history ({versions.length})</summary>
          <p className={small + " mt-2"}>A version is saved before each accepted suggestion. Restoring one keeps your current slides as a new version first.</p>
          <ul className="mt-3 grid gap-2">
            {versions.map((v) => (
              <li key={v.id} className="flex flex-wrap items-center gap-3 text-sm">
                <span className="font-semibold [overflow-wrap:anywhere]">{v.label}</span>
                <span className="text-muted"><Time iso={v.created_at} /> · {v.slides} slides</span>
                <button type="button" className={btn + " ml-auto"} disabled={busy || save.dirty || anyOpen} title={lockedHint} onClick={() => restore(v.id)}>Restore</button>
              </li>
            ))}
          </ul>
        </details>
      )}

      {!ahead && (
        <form action={approve} className="grid gap-3">
          <input type="hidden" name="lessonId" value={lessonId} />
          <input type="hidden" name="revision" value={save.revision} />
          <input type="hidden" name="sections" value={save.json} />
          {approveState?.error && <p role="alert" className="rounded-xl bg-[#3e252a] px-4 py-3 text-sm text-[#ffc4cd]">{approveState.error}</p>}
          {shots.needed > 0 && <p className="rounded-xl bg-[#352a20] px-4 py-3 text-sm text-[#ffdda4]">{shots.needed === 1 ? "1 slide still needs a screenshot." : `${shots.needed} slides still need a screenshot.`} You can approve without {shots.needed === 1 ? "it" : "them"}, and the video will show those slides as they are.</p>}
          <div className="flex justify-end">
            <SubmitButton pending={approving} pendingText="Approving…" disabled={busy || save.dirty}>Approve slides</SubmitButton>
          </div>
        </form>
      )}
    </div>
  );
}
