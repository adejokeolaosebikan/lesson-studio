"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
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

  useEffect(() => { if (box) next.current?.focus(); }, [box, index]);

  useEffect(() => {
    if (!steps.length) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") end(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [steps.length, end]);

  if (!step || !box) return null;

  const go = (delta: 1 | -1) => {
    const to = moveStep(index, delta, steps.length);
    if (to === null) end(); else { setBox(null); setIndex(to); }
  };

  const pad = 6;
  const width = Math.min(320, window.innerWidth - 24);
  const below = box.top + box.height / 2 < window.innerHeight / 2;
  const left = Math.min(Math.max(box.left + box.width / 2 - width / 2, 12), window.innerWidth - width - 12);
  const last = index === steps.length - 1;

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="Quick tour">
      {/* The whole page is covered so nothing underneath is clicked by accident; the glow ring leaves the target lit. */}
      <div className="absolute inset-0" />
      <div
        aria-hidden
        className="pointer-events-none absolute rounded-2xl shadow-[0_0_0_9999px_rgba(15,23,42,0.6)] ring-2 ring-white"
        style={{ top: box.top - pad, left: box.left - pad, width: box.width + pad * 2, height: box.height + pad * 2 }}
      />
      <div
        className="absolute grid gap-3 rounded-2xl bg-white p-4 text-ink shadow-2xl"
        style={{ width, left, ...(below ? { top: box.top + box.height + pad + 12 } : { bottom: window.innerHeight - box.top + pad + 12 }) }}
      >
        <div className="grid gap-1">
          <p className="text-xs font-semibold text-muted">{index + 1} of {steps.length}</p>
          <h2 className="text-lg font-extrabold">{step.title}</h2>
          <p className="text-sm text-muted">{step.text}</p>
        </div>
        <div className="flex items-center justify-between gap-2">
          <button type="button" onClick={end} className="rounded-full px-3 py-2 text-sm font-medium text-muted hover:text-ink">
            Skip tour
          </button>
          <div className="flex gap-2">
            {index > 0 && (
              <button type="button" onClick={() => go(-1)} className="rounded-full border border-line px-4 py-2 text-sm font-semibold hover:bg-blue-soft">
                Back
              </button>
            )}
            <button ref={next} type="button" onClick={() => go(1)} className="rounded-full bg-blue px-4 py-2 text-sm font-semibold text-white hover:bg-blue-deep">
              {last ? "Done" : "Next"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
