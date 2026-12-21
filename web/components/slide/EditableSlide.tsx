"use client";

import { memo, useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type MutableRefObject, type PointerEvent as ReactPointerEvent, type SyntheticEvent } from "react";
import { createPortal } from "react-dom";
import Slide from "@/components/slide/Slide";
import type { SlideContent } from "@/lib/designs";
import TextToolbar from "@/components/slide/TextToolbar";
import { describeElement, SLIDE_W, stepScale, type ElementStyle } from "@/lib/element-style";
import { cleanInlineText, parseInlineTarget, type InlineTarget } from "@/lib/slides-edit";
import { rotationFor } from "@/lib/rotate";
import type { Theme } from "@/lib/theme";

type Drawn = { content: SlideContent; reveal: number; page: number; theme?: Theme };

/**
 * The slide itself, drawn by React. While someone is typing in it, React must NOT redraw it: a redraw replaces the text
 * under the cursor and the cursor jumps to the start of the box. So `frozen.current` (true while an element in the slide
 * has been typed in) makes this skip every update; the browser owns the text until the person clicks or tabs away.
 */
const DrawnSlide = memo(
  function DrawnSlide({ content, reveal, page, theme }: Drawn & { frozen: MutableRefObject<boolean> }) {
    return <Slide content={content} reveal={reveal} page={page} theme={theme} />;
  },
  (prev, next) => next.frozen.current || (prev.content === next.content && prev.reveal === next.reveal && prev.page === next.page && prev.theme === next.theme),
);

/** The time, read outside the component: it is only used inside event handlers, never while drawing. */
const clock = () => Date.now();
const keyOf = (target: EventTarget | null) => (target as HTMLElement | null)?.closest<HTMLElement>("[data-el]") ?? null;
const invisible = (node: Element) => Boolean(node.closest('[style*="opacity: 0;"]')); // a card that hasn't appeared yet

type Corner = "nw" | "ne" | "sw" | "se" | "e" | "w";
type Drag = {
  mode: "move" | "rotate" | Corner;
  key: string;
  startX: number; startY: number;
  pxPerPt: number;
  base: ElementStyle;       // the element's style when the drag began
  w0: number; h0: number;   // its size on screen when the drag began, in template points
  wasSelected: boolean;
  moved: boolean;
  node: HTMLElement;
  started: boolean;         // the undo step has been recorded
  cx: number; cy: number;   // the element's centre on screen, for turning it
  rest: number;             // the direction it faces when not turned (an arrow is drawn pointing up and to the left)
};
type Frame = { x: number; y: number; w: number; h: number };

/**
 * A slide you can select things on, move and resize. Every element the Slide marks with `data-el` can be clicked to select
 * it (a blue box with handles appears), dragged to move it, or resized from its handles. Arrow keys nudge (Shift = bigger
 * steps), Delete hides it. Clicking a selected piece of text again, double-clicking it, or pressing Enter starts typing;
 * each keystroke is reported through `onEdit` and `onFinish` is reported once when the person leaves that text.
 * Escape clears the selection.
 *
 * The slide component stays free of any editing code (the video worker draws the very same component), so all of this is
 * switched on here, after the slide is drawn.
 */
export default function EditableSlide({
  content, reveal = 99, page = 1, theme, selected, onSelect, onEdit, onFinish, onStyleStart, onStyle, onSize, onComment, onRemove, popover, toolsMount,
}: {
  content: SlideContent; reveal?: number; page?: number; theme?: Theme;
  selected: string | null; onSelect: (key: string | null) => void;
  onEdit: (t: InlineTarget, text: string) => void; onFinish: (t: InlineTarget, text: string) => void;
  /** Called once before a move/resize/nudge begins, so the editor can record one undo step for it. */
  onStyleStart: () => void;
  /** The element's new style while it is being moved or resized (applied live, no undo step of its own). */
  onStyle: (key: string, patch: Partial<ElementStyle>) => void;
  /** The selected element's size on the slide in template points (null when nothing is selected), for the properties panel. */
  onSize?: (size: { w: number; h: number } | null) => void;
  /** Opens the "ask the AI" box for the selected element. */
  onComment?: () => void;
  /** Deletes an element the person added (Delete key and the toolbar). Built-in elements are hidden instead. */
  onRemove?: (key: string) => void;
  /** Modal for a request about the selected element. */
  popover?: ReactNode;
  /** Full stage width, outside the zoomed and clipped slide. */
  toolsMount: HTMLElement | null;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const frozen = useRef(false);
  const [epoch, setEpoch] = useState(0); // changing the key draws the slide from scratch, from the saved data
  const [editing, setEditing] = useState<string | null>(null);
  const [frame, setFrame] = useState<Frame | null>(null); // where the selection box is, in pixels inside this component
  const clickAt = useRef<{ x: number; y: number } | null>(null); // where to put the cursor when typing starts
  const drag = useRef<Drag | null>(null);
  const lastNudge = useRef(0);
  const lastToolbar = useRef(0);
  const lastSize = useRef<string>("");

  // After every draw: make each visible element reachable by keyboard, mark the selected one, make only the one being
  // typed in editable, and measure the selection box. It runs after every render on purpose; the state it sets only
  // changes when the box really moved, so it cannot loop.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const counts: Record<string, number> = {};
    let selectedNode: HTMLElement | null = null;
    root.querySelectorAll<HTMLElement>("[data-el]").forEach((node) => {
      const key = node.dataset.el ?? "";
      const path = node.dataset.path;
      if (path) {
        counts[path] = (counts[path] ?? -1) + 1;
        node.dataset.index = String(counts[path]);
      }
      const hidden = invisible(node);
      const isEditing = key === editing && !hidden;
      if (hidden) { node.tabIndex = -1; node.removeAttribute("data-selected"); node.contentEditable = "inherit"; return; }
      node.tabIndex = 0;
      if (key === selected) { node.setAttribute("data-selected", ""); selectedNode = node; } else node.removeAttribute("data-selected");
      const label = describeElement(key).label;
      const semanticText = node.matches("h1,h2,h3,h4,h5,h6,li");
      if (semanticText) {
        if (node.matches("h1,h2,h3,h4,h5,h6")) node.setAttribute("aria-level", "3");
        node.removeAttribute("role");
        node.removeAttribute("aria-label");
      } else {
        node.setAttribute("role", isEditing ? "textbox" : "button");
        node.setAttribute("aria-label", node.textContent?.trim() || node.getAttribute("alt") || label);
      }
      const formatHelp = describeElement(key).kind === "text" ? " Space opens formatting." : "";
      node.setAttribute("aria-description", isEditing ? `Editing ${label}` : `${label}. Arrow keys move. Delete hides.${node.dataset.path ? " Enter edits the text." : ""}${formatHelp}`);
      node.spellcheck = false;
      if (isEditing) {
        if (node.contentEditable !== "plaintext-only" && node.contentEditable !== "true") {
          node.contentEditable = "plaintext-only"; // stops pasted formatting; older browsers fall back to plain editable
          if (node.contentEditable !== "plaintext-only") node.contentEditable = "true";
        }
        if (document.activeElement !== node) {
          node.focus();
          const sel = window.getSelection();
          const at = clickAt.current;
          const range = at && document.caretRangeFromPoint ? document.caretRangeFromPoint(at.x, at.y) : null;
          if (sel) {
            if (range && node.contains(range.startContainer)) { sel.removeAllRanges(); sel.addRange(range); }
            else { const r = document.createRange(); r.selectNodeContents(node); r.collapse(false); sel.removeAllRanges(); sel.addRange(r); }
          }
        }
      } else if (node.contentEditable !== "inherit") node.contentEditable = "inherit";
    });

    const next = selectedNode && !editing ? measure(root, selectedNode) : null;
    if (onSize) {
      const ppp = root.getBoundingClientRect().width / SLIDE_W || 1;
      const size = next ? { w: Math.round((next.w / ppp) * 10) / 10, h: Math.round((next.h / ppp) * 10) / 10 } : null;
      const sig = size ? `${size.w}x${size.h}` : "";
      if (sig !== lastSize.current) { lastSize.current = sig; onSize(size); }
    }
    // Only changes state when the box really moved, so this cannot loop (hence the lint exception).
    setFrame((prev) => (prev && next && prev.x === next.x && prev.y === next.y && prev.w === next.w && prev.h === next.h ? prev : next));
  });

  // The slide scales with the page, so the box has to be measured again when the page resizes.
  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      const node = root.querySelector<HTMLElement>("[data-selected]");
      setFrame(node && !editing ? measure(root, node) : null);
    });
    ro.observe(root);
    return () => ro.disconnect();
  }, [editing]);

  const textTarget = (node: HTMLElement) => parseInlineTarget(node.dataset.path, node.dataset.index);
  const startEditing = (node: HTMLElement, at?: { clientX: number; clientY: number }) => {
    if (!node.dataset.path || !textTarget(node)) return; // icons and boxes have nothing to type
    clickAt.current = at ? { x: at.clientX, y: at.clientY } : null;
    setEditing(node.dataset.el ?? null);
  };

  const styleOf = (key: string): ElementStyle => content.overrides?.[key] ?? {};

  const begin = (e: ReactPointerEvent, mode: Drag["mode"], node: HTMLElement) => {
    const root = rootRef.current;
    if (!root) return;
    const key = node.dataset.el ?? "";
    const pxPerPt = root.getBoundingClientRect().width / SLIDE_W;
    const rect = node.getBoundingClientRect();
    drag.current = {
      mode, key, startX: e.clientX, startY: e.clientY, pxPerPt, base: styleOf(key),
      w0: rect.width / pxPerPt, h0: rect.height / pxPerPt, wasSelected: selected === key, moved: false, node, started: false,
      cx: rect.left + rect.width / 2, cy: rect.top + rect.height / 2,
      rest: content.extras?.some((x) => `x.${x.id}` === key && x.mark === "arrow") ? -45 : 0,
    };
    root.setPointerCapture(e.pointerId);
  };

  const onPointerDown = (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest("[data-toolbar]")) return; // the floating toolbar handles its own clicks
    const handle = (e.target as HTMLElement).closest<HTMLElement>("[data-handle]");
    if (handle) {
      const node = rootRef.current?.querySelector<HTMLElement>("[data-selected]");
      if (!node) return;
      e.preventDefault();
      begin(e, (handle.dataset.handle === "rotate" ? "rotate" : handle.dataset.handle) as Drag["mode"], node);
      return;
    }
    const node = keyOf(e.target);
    if (!node || invisible(node)) { onSelect(null); return; }
    const key = node.dataset.el ?? "";
    if (key === editing) return; // moving the cursor inside the text being typed
    e.preventDefault(); // no text highlighting or focus jump while dragging
    node.focus({ preventScroll: true });
    onSelect(key);
    begin(e, "move", node);
  };

  const onPointerMove = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = (e.clientX - d.startX) / d.pxPerPt, dy = (e.clientY - d.startY) / d.pxPerPt;
    if (!d.moved) {
      if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 4) return; // a click, not a drag
      d.moved = true;
    }
    if (!d.started) { d.started = true; onStyleStart(); }
    const base = { dx: d.base.dx ?? 0, dy: d.base.dy ?? 0 };
    if (d.mode === "move") { onStyle(d.key, { dx: base.dx + dx, dy: base.dy + dy }); return; }
    if (d.mode === "rotate") { onStyle(d.key, { rotate: rotationFor(d.cx, d.cy, e.clientX, e.clientY, d.rest, e.shiftKey) }); return; }

    const kind = describeElement(d.key).kind;
    const fromLeft = d.mode === "nw" || d.mode === "sw" || d.mode === "w";
    const fromTop = d.mode === "nw" || d.mode === "ne";
    const w = Math.max(20, d.w0 + (fromLeft ? -dx : dx));
    const patch: Partial<ElementStyle> = { w };
    if (fromLeft) patch.dx = base.dx + (d.w0 - w);
    if (kind === "box") {
      const h = Math.max(10, d.h0 + (fromTop ? -dy : dy));
      patch.h = h;
      if (fromTop) patch.dy = base.dy + (d.h0 - h);
    }
    onStyle(d.key, patch);
  };

  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    // Pressing and releasing on already-selected text, without dragging, starts typing there.
    if (d && !d.moved && d.mode === "move" && d.wasSelected && d.key === selected) startEditing(d.node, { clientX: d.startX, clientY: d.startY });
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const node = keyOf(e.target);
    if (!node) return;
    const key = node.dataset.el ?? "";
    if (key === editing) {
      if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); node.blur(); } // a title or bullet is one line
      return;
    }
    if (e.key === "Enter") { e.preventDefault(); onSelect(key); startEditing(node); return; }
    if (e.key === "Escape") { onSelect(null); node.blur(); return; }
    if (key !== selected) return;
    if (e.key === " " && describeElement(key).kind === "text") {
      e.preventDefault();
      toolsMount?.querySelector<HTMLButtonElement>("[data-slide-format]")?.focus();
      return;
    }
    const step = e.shiftKey ? 10 : 1;
    const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (move) {
      e.preventDefault();
      const now = clock();
      if (now - lastNudge.current > 700) onStyleStart(); // a run of key presses is one undo step
      lastNudge.current = now;
      const s = styleOf(key);
      onStyle(key, { dx: (s.dx ?? 0) + move[0], dy: (s.dy ?? 0) + move[1] });
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      removeSelected(key);
    }
  };

  // Delete: things the person added are removed; the template's own elements are hidden (and can be shown again).
  const removeSelected = (key: string) => {
    if (key.startsWith("x.") && onRemove) onRemove(key);
    else { onStyleStart(); onStyle(key, { hidden: true }); }
    onSelect(null);
  };

  // A run of quick toolbar changes (dragging the colour picker) is one undo step.
  const fromToolbar = (patch: Partial<ElementStyle>) => {
    if (!selected) return;
    const now = clock();
    if (now - lastToolbar.current > 700) onStyleStart();
    lastToolbar.current = now;
    onStyle(selected, patch);
  };

  const finishTyping = (e: SyntheticEvent) => {
    const node = keyOf(e.target);
    if (!node || node.dataset.el !== editing) return;
    const t = textTarget(node);
    if (t) onFinish(t, cleanInlineText(node.innerText, true));
    setEditing(null);
    // Draw the slide again from the saved data, but only once focus has left the slide entirely. If it moved to another
    // element on this slide, redrawing now would destroy the one the person just clicked.
    setTimeout(() => {
      if (rootRef.current?.contains(document.activeElement)) return;
      if (frozen.current) {
        frozen.current = false;
        setEpoch((n) => n + 1);
      }
    }, 0);
  };

  const kind = selected ? describeElement(selected).kind : null;
  const handles: Corner[] = kind === "text" ? ["w", "e"] : kind ? ["nw", "ne", "sw", "se"] : [];
  // Things the person added (pictures, shapes, arrows, rings, blurs) can be turned to face any way.
  const canRotate = Boolean(selected && /^x\.[ism]-/.test(selected));

  return (
    <div
      ref={rootRef}
      className={[
        "relative touch-none select-none [&_[contenteditable]]:select-text",
        "[&_[data-el]]:cursor-pointer [&_[data-el]]:rounded-sm [&_[data-el]]:outline-offset-2",
        "[&_[data-el]:hover]:outline [&_[data-el]:hover]:outline-1 [&_[data-el]:hover]:outline-blue/50",
        "[&_[data-el]:focus-visible]:outline [&_[data-el]:focus-visible]:outline-2 [&_[data-el]:focus-visible]:outline-blue",
        "[&_[data-selected]]:outline [&_[data-selected]]:outline-2 [&_[data-selected]]:outline-blue",
        "[&_[contenteditable]]:cursor-text [&_[contenteditable]]:bg-blue/10",
      ].join(" ")}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onKeyDown={onKeyDown}
      onFocus={(e) => {
        // Tabbing to an element selects it. A mouse press does not (the pointer handler decides), or a first click would start typing.
        const node = keyOf(e.target);
        if (node && node.dataset.el !== editing && node.matches(":focus-visible")) onSelect(node.dataset.el ?? null);
      }}
      onInput={(e) => {
        const node = keyOf(e.target);
        const t = node && node.dataset.el === editing ? textTarget(node) : null;
        if (!node || !t) return;
        frozen.current = true;
        onEdit(t, cleanInlineText(node.innerText, false));
      }}
      onBlur={finishTyping}
    >
      <DrawnSlide key={epoch} content={content} reveal={reveal} page={page} theme={theme} frozen={frozen} />
      {frame && !editing && selected && toolsMount && (kind === "text" || popover) && createPortal(
        <div data-toolbar>
          {kind === "text" && (
            <TextToolbar
              key={selected}
              style={content.overrides?.[selected]} canRemove={selected.startsWith("x.")}
              onChange={fromToolbar}
              onSize={(d) => fromToolbar({ scale: stepScale(content.overrides?.[selected]?.scale, d) })}
              onComment={onComment}
              onHide={() => removeSelected(selected)}
              onReturnToSlide={() => rootRef.current?.querySelector<HTMLElement>("[data-selected]")?.focus({ preventScroll: true })}
            />
          )}
          {popover}
        </div>,
        toolsMount,
      )}
      {frame && !editing && (
        <div aria-hidden className="pointer-events-none absolute" style={{ left: frame.x, top: frame.y, width: frame.w, height: frame.h }}>
          {canRotate && (
            <>
              <span className="absolute left-1/2 h-4 w-px -translate-x-1/2 bg-blue" style={{ top: -16 }} />
              <span
                data-handle="rotate" title="Drag to turn. Hold Shift for steps of 15 degrees."
                className="pointer-events-auto absolute h-3.5 w-3.5 -translate-x-1/2 rounded-full border-2 border-blue bg-white"
                style={{ left: "50%", top: -30, cursor: "grab" }}
              />
            </>
          )}
          {handles.map((h) => (
            <span
              key={h} data-handle={h}
              className="pointer-events-auto absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-[2px] border-2 border-blue bg-white"
              style={{
                left: h.includes("w") ? 0 : h.includes("e") ? "100%" : "50%",
                top: h === "w" || h === "e" ? "50%" : h.includes("n") ? 0 : "100%",
                cursor: h === "w" || h === "e" ? "ew-resize" : h === "nw" || h === "se" ? "nwse-resize" : "nesw-resize",
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** Where an element is, in pixels relative to the slide component. */
function measure(root: HTMLElement, node: HTMLElement): Frame {
  const r = root.getBoundingClientRect(), n = node.getBoundingClientRect();
  return { x: Math.round(n.left - r.left), y: Math.round(n.top - r.top), w: Math.round(n.width), h: Math.round(n.height) };
}
