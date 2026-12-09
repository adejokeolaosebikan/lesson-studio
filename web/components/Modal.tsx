"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

// showModal keeps keyboard focus in the dialog and returns it to the opener on close.
export default function Modal({ label, onCancel, className, children }: {
  label: string; onCancel: () => void; className: string; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const opener = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  return <dialog ref={ref} aria-label={label} className={className} onCancel={event => {
    event.preventDefault();
    onCancel();
  }}>{children}</dialog>;
}
