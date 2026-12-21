"use client";

import type { ReactNode } from "react";

const styles = {
  primary: "bg-blue text-[var(--on-blue)] hover:bg-blue-deep",
  ghost: "border border-line text-ink hover:bg-blue-soft",
} as const;

/** A form button that shows a busy label and ignores extra clicks while the action runs. */
export default function SubmitButton({
  children, pendingText, pending, variant = "primary", disabled,
}: { children: ReactNode; pendingText: string; pending: boolean; variant?: keyof typeof styles; disabled?: boolean }) {
  return (
    <button
      type="submit"
      disabled={pending || disabled}
      className={`inline-flex items-center justify-center gap-2 rounded-lg px-6 py-3 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-60 ${styles[variant]}`}
    >
      {pending && <span aria-hidden className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />}
      {pending ? pendingText : children}
    </button>
  );
}
