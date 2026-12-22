"use client";

import { Bold, EyeOff, Italic, MessageSquare, Minus, Plus, Trash2, Underline } from "lucide-react";
import { useRef, useState, type KeyboardEvent } from "react";
import type { ElementStyle } from "@/lib/element-style";
import "./selection.css";

export default function TextToolbar({
  style, canRemove, onChange, onSize, onComment, onHide, onReturnToSlide,
}: {
  style: ElementStyle | undefined;
  canRemove?: boolean;
  onChange: (patch: Partial<ElementStyle>) => void;
  onSize: (direction: 1 | -1) => void;
  onComment?: () => void;
  onHide: () => void;
  onReturnToSlide: () => void;
}) {
  const tools = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onReturnToSlide();
      return;
    }

    const controls = Array.from(tools.current?.querySelectorAll<HTMLElement>("button, input") ?? []);
    const index = controls.indexOf(event.target as HTMLElement);
    if (index < 0) return;
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    const next = step ? (index + step + controls.length) % controls.length :
      event.key === "Home" ? 0 : event.key === "End" ? controls.length - 1 : null;
    if (next === null) return;
    event.preventDefault();
    controls[next].focus();
  }

  return (
    <div
      ref={tools} data-toolbar role="toolbar" aria-label="Text formatting" className="slide-formatting"
      onKeyDown={navigate}
      onFocus={(event) => {
        const controls = Array.from(tools.current?.querySelectorAll<HTMLElement>("button, input") ?? []);
        const index = controls.indexOf(event.target);
        if (index < 0) return;
        setActiveIndex(index);
      }}
    >
      <div className="slide-formatting__group" role="group" aria-label="Text size">
        <button data-slide-format type="button" tabIndex={activeIndex === 0 ? 0 : -1} onClick={() => onSize(-1)} aria-label="Smaller text"><Minus size={16} aria-hidden /></button>
        <output className="slide-formatting__size" aria-label="Text size">{Math.round((style?.scale ?? 1) * 100)}%</output>
        <button type="button" tabIndex={activeIndex === 1 ? 0 : -1} onClick={() => onSize(1)} aria-label="Larger text"><Plus size={16} aria-hidden /></button>
      </div>
      <div className="slide-formatting__group" role="group" aria-label="Text style">
        <label className="slide-formatting__colour" title="Text colour">
          <span aria-hidden style={{ background: style?.color ?? "#000000" }} />
          <input type="color" tabIndex={activeIndex === 2 ? 0 : -1} aria-label="Text colour" value={style?.color ?? "#000000"} onChange={(e) => onChange({ color: e.target.value.toUpperCase() })} />
        </label>
        <button type="button" tabIndex={activeIndex === 3 ? 0 : -1} aria-pressed={Boolean(style?.bold)} onClick={() => onChange({ bold: !style?.bold })} aria-label="Bold"><Bold size={16} aria-hidden /></button>
        <button type="button" tabIndex={activeIndex === 4 ? 0 : -1} aria-pressed={Boolean(style?.italic)} onClick={() => onChange({ italic: style?.italic ? undefined : true })} aria-label="Italic"><Italic size={16} aria-hidden /></button>
        <button type="button" tabIndex={activeIndex === 5 ? 0 : -1} aria-pressed={Boolean(style?.underline)} onClick={() => onChange({ underline: style?.underline ? undefined : true })} aria-label="Underline"><Underline size={16} aria-hidden /></button>
      </div>
      <div className="slide-formatting__group" role="group" aria-label="Element actions">
        {onComment && <button type="button" tabIndex={activeIndex === 6 ? 0 : -1} onClick={onComment} aria-label="Ask the AI about this"><MessageSquare size={16} aria-hidden /></button>}
        <button type="button" tabIndex={activeIndex === (onComment ? 7 : 6) ? 0 : -1} onClick={onHide} aria-label={canRemove ? "Delete" : "Hide"}>
          {canRemove ? <Trash2 size={16} aria-hidden /> : <EyeOff size={16} aria-hidden />}
        </button>
      </div>
    </div>
  );
}
