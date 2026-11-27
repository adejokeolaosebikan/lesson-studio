"use client";

import { useEffect, useRef } from "react";
import { ArrowUp, X } from "lucide-react";

/**
 * The comment box that opens next to a selected element ("Ask the AI about this"), like the Artifacts editor's:
 * where in the deck it applies, the person's words, and a send arrow. Enter sends, Escape closes.
 */
export default function AskPopover({
  where, quote, value, busy, error, onChange, onSend, onClose,
}: { where: string; quote: string; value: string; busy: boolean; error: string | null; onChange: (v: string) => void; onSend: () => void; onClose: () => void }) {
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { box.current?.focus(); }, []);

  return (
    <div data-toolbar role="dialog" aria-label="Ask the AI about this" className="pointer-events-auto w-72 max-w-[85vw] rounded-2xl border border-blue bg-white p-3 shadow-xl">
      <div className="flex items-start gap-2">
        <p className="min-w-0 flex-1 text-xs text-muted [overflow-wrap:anywhere]">
          {where}{quote ? <> › <span className="font-semibold text-ink">“{quote.slice(0, 60)}{quote.length > 60 ? "…" : ""}”</span></> : null}
        </p>
        <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1 text-muted hover:bg-blue-soft"><X size={14} aria-hidden /></button>
      </div>
      <div className="mt-2 flex items-start gap-1.5">
        <span className="mt-1 shrink-0 rounded-md bg-blue-soft px-1.5 py-0.5 text-xs font-semibold text-blue">@AI</span>
        <textarea
          ref={box} rows={2} maxLength={1000} value={value} disabled={busy} aria-label="What should change?"
          placeholder="Make this shorter…"
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); if (value.trim() && !busy) onSend(); }
            else if (e.key === "Escape") { e.stopPropagation(); onClose(); }
          }}
          className="min-h-10 flex-1 resize-none bg-transparent text-sm outline-none"
        />
        <button type="button" onClick={onSend} disabled={busy || !value.trim()} aria-label="Send to the AI" className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-blue text-white transition hover:bg-blue-deep disabled:opacity-50">
          {busy ? <span aria-hidden className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" /> : <ArrowUp size={16} aria-hidden />}
        </button>
      </div>
      {error && <p role="alert" className="mt-2 rounded-xl bg-[#fde8e6] px-3 py-2 text-xs text-[#b0281f]">{error}</p>}
    </div>
  );
}
