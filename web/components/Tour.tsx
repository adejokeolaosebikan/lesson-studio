"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Modal from "./Modal";
import { moveStep, stepsFor, TOUR_KEY, type TourStep } from "@/lib/tour";

type Box = { top: number; left: number; width: number; height: number };

const find = (target: string) => document.querySelector<HTMLElement>(`[data-tour="${target}"]`);
const read = (): boolean => { try { return localStorage.getItem(TOUR_KEY) === "1"; } catch { return false; } };
const remember = () => { try { localStorage.setItem(TOUR_KEY, "1"); } catch { /* the tour just shows again next time */ } };

/**
 * A short first-run tour: a dimmed page with a cut-out around one thing at a time and a small card that says what it is.
 * It starts by itself on the home page the first time (per browser), or when the address has ?tour=1 (Profile's button).
 */
export default function Tour() {
  const path = usePathname();
  const router = useRouter();
  const wanted = useSearchParams().get("tour") === "1";
  const [steps, setSteps] = useState<TourStep[]>([]);
  const [index, setIndex] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const next = useRef<HTMLButtonElement>(null);

  const end = useCallback(() => {
    remember();
    setSteps([]);
    setBox(null);
    if (wanted) router.replace("/");
  }, [wanted, router]);

  // Start: only on the home page, once, after the page has had a moment to draw.
  useEffect(() => {
    if (path !== "/" || (!wanted && read())) return;
    const t = setTimeout(() => {
      const list = stepsFor((target) => find(target) !== null);
      if (list.length) { setIndex(0); setSteps(list); }
    }, 900);
    return () => clearTimeout(t);
  }, [path, wanted]);

  // Point at the current step, and keep pointing when the window changes size.
  const step = steps[index];
  useEffect(() => {
    if (!step) return;
    const el = find(step.target);
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: "instant" });
    const measure = () => {
      const r = el.getBoundingClientRect();
      setBox({ top: r.top, left: r.left, width: r.width, height: r.height });
    };
    const frame = requestAnimationFrame(measure);
    window.addEventListener("resize", measure);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("resize", measure); };
  }, [step]);

  const showing = Boolean(box && step);
  useEffect(() => {
    if (!showing) return;
    // Let the native dialog finish its initial focus before selecting Next.
    const frame = requestAnimationFrame(() => next.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [showing, index]);

  if (!step || !box) return null;

  const go = (delta: 1 | -1) => {
    const to = moveStep(index, delta, steps.length);
    if (to === null) end(); else setIndex(to);
  };

  const pad = 6;
  const width = Math.min(320, window.innerWidth - 24);
  const below = box.top + box.height / 2 < window.innerHeight / 2;
  const left = Math.min(Math.max(box.left + box.width / 2 - width / 2, 12), window.innerWidth - width - 12);
  const offset = below ? box.top + box.height : window.innerHeight - box.top;
  const inset = Math.max(12, Math.min(offset + pad + 12, window.innerHeight - 244));
  const last = index === steps.length - 1;

  return (
    <Modal className="tour-window" label="Quick tour" onCancel={end}>
      {/* The whole page is covered so nothing underneath is clicked by accident; the glow ring leaves the target lit. */}
      <div className="absolute inset-0" />
      <div
        aria-hidden
        className="pointer-events-none absolute rounded-lg shadow-[0_0_0_9999px_rgba(15,23,42,0.6)] ring-2 ring-white"
        style={{ top: box.top - pad, left: box.left - pad, width: box.width + pad * 2, height: box.height + pad * 2 }}
      />
      <div
        className="absolute grid overflow-auto gap-3 rounded-lg bg-[var(--card)] border border-line p-4 text-ink shadow-2xl"
        style={{ width, left, maxHeight: window.innerHeight - inset - 12, ...(below ? { top: inset } : { bottom: inset }) }}
      >
        <div className="grid gap-1">
          <p className="text-xs font-semibold text-muted">{index + 1} of {steps.length}</p>
          <h2 aria-live="polite" className="text-lg font-extrabold">{step.title}</h2>
          <p className="text-sm text-muted">{step.text}</p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-1">
          <button type="button" onClick={end} className="rounded-lg min-h-11 px-2 py-2 text-sm font-medium text-muted hover:text-ink">
            Skip tour
          </button>
          <div className="flex gap-2">
            {index > 0 && (
              <button type="button" onClick={() => go(-1)} className="rounded-lg min-h-11 border border-line px-3 py-2 text-sm font-semibold hover:bg-blue-soft">
                Back
              </button>
            )}
            <button ref={next} type="button" onClick={() => go(1)} className="rounded-lg min-h-11 bg-blue px-3 py-2 text-sm font-semibold text-[var(--on-blue)] hover:bg-blue-deep">
              {last ? "Done" : "Next"}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
