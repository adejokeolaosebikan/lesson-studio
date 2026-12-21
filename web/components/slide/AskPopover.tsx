"use client";

import { useEffect, useRef } from "react";
import { ArrowUp, X } from "lucide-react";
import Modal from "@/components/Modal";

export default function AskPopover({
  where, quote, value, busy, error, onChange, onSend, onClose,
}: { where: string; quote: string; value: string; busy: boolean; error: string | null; onChange: (v: string) => void; onSend: () => void; onClose: () => void }) {
  const request = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { request.current?.focus({ preventScroll: true }); }, []);

  return (
    <Modal label="Ask the AI about this" onCancel={onClose} className="slide-request">
      <header className="slide-request__header">
        <div>
          <h2>Ask the AI about this</h2>
          <p>{where}</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="slide-request__close"><X size={18} aria-hidden /></button>
      </header>
      {quote && <blockquote>“{quote.slice(0, 60)}{quote.length > 60 ? "…" : ""}”</blockquote>}
      <form onSubmit={(event) => {
        event.preventDefault();
        if (value.trim() && !busy) onSend();
      }}>
        <label className="slide-request__field">
          <span>What should change?</span>
          <textarea
            ref={request} rows={3} maxLength={1000} value={value} readOnly={busy}
            placeholder="Make this shorter…"
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
          />
        </label>
        {error && <p role="alert" className="slide-request__error">{error}</p>}
        <button type="submit" disabled={busy || !value.trim()} className="slide-request__send">
          <ArrowUp size={16} aria-hidden /> {busy ? "Request in progress…" : "Send request"}
        </button>
      </form>
    </Modal>
  );
}
