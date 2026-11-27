"use client";

import { Bold, EyeOff, Italic, MessageSquare, Minus, Plus, Trash2, Underline } from "lucide-react";
import type { ElementStyle } from "@/lib/element-style";

const b = "inline-flex h-8 min-w-8 items-center justify-center rounded-lg px-1.5 text-xs font-semibold transition hover:bg-blue-soft";

/**
 * The small bar that floats above selected text, like the Artifacts editor's: size, colour, bold, italic, underline,
 * comment, hide. It only reports what was chosen; the editor applies it and keeps the undo history.
 */
export default function TextToolbar({
  style, canRemove, onChange, onSize, onComment, onHide,
}: {
  style: ElementStyle | undefined;
  /** True for text boxes the person added: the last button deletes instead of hides. */
  canRemove?: boolean;
  onChange: (patch: Partial<ElementStyle>) => void;
  onSize: (direction: 1 | -1) => void;
  onComment?: () => void;
  onHide: () => void;
}) {
  const on = (v: boolean | undefined) => (v ? "bg-blue-soft text-blue" : "");
  return (
    <div data-toolbar role="toolbar" aria-label="Text" className="pointer-events-auto flex items-center gap-0.5 rounded-xl border border-line bg-white p-1 shadow-lg">
      <button type="button" className={b} onClick={() => onSize(-1)} aria-label="Smaller text"><Minus size={15} aria-hidden /></button>
      <span className="w-10 text-center text-xs font-semibold tabular-nums">{Math.round((style?.scale ?? 1) * 100)}%</span>
      <button type="button" className={b} onClick={() => onSize(1)} aria-label="Larger text"><Plus size={15} aria-hidden /></button>
      <span aria-hidden className="mx-1 h-5 w-px bg-line" />
      <label className={`${b} relative cursor-pointer`} title="Text colour">
        <span aria-hidden className="h-5 w-5 rounded-md border border-line" style={{ background: style?.color ?? "#000000" }} />
        <input type="color" aria-label="Text colour" value={style?.color ?? "#000000"} onChange={(e) => onChange({ color: e.target.value.toUpperCase() })} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
      </label>
      <button type="button" className={`${b} ${on(style?.bold)}`} aria-pressed={Boolean(style?.bold)} onClick={() => onChange({ bold: !style?.bold })} aria-label="Bold"><Bold size={15} aria-hidden /></button>
      <button type="button" className={`${b} ${on(style?.italic)}`} aria-pressed={Boolean(style?.italic)} onClick={() => onChange({ italic: style?.italic ? undefined : true })} aria-label="Italic"><Italic size={15} aria-hidden /></button>
      <button type="button" className={`${b} ${on(style?.underline)}`} aria-pressed={Boolean(style?.underline)} onClick={() => onChange({ underline: style?.underline ? undefined : true })} aria-label="Underline"><Underline size={15} aria-hidden /></button>
      <span aria-hidden className="mx-1 h-5 w-px bg-line" />
      {onComment && <button type="button" className={b} onClick={onComment} aria-label="Ask the AI about this"><MessageSquare size={15} aria-hidden /></button>}
      <button type="button" className={b} onClick={onHide} aria-label={canRemove ? "Delete" : "Hide"}>{canRemove ? <Trash2 size={15} aria-hidden /> : <EyeOff size={15} aria-hidden />}</button>
    </div>
  );
}
