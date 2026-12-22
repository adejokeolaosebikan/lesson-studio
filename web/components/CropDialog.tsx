"use client";

import { useRef, useState } from "react";
import Modal from "./Modal";
import { dragCrop, HANDLES, type DragMode } from "@/lib/crop";
import { MIN_CROP, normalizeCrop, type Crop } from "@/lib/extras";

const WHOLE: Crop = { x: 0, y: 0, w: 1, h: 1 };

/**
 * A window for trimming a picture: drag the box to move it, drag its edges or corners to resize it, then Apply.
 * The picture file is never changed. What is saved is only which part of it shows, so the crop can be redone any time.
 */
export default function CropDialog({ src, initial, onApply, onCancel }: { src: string; initial: Crop | undefined; onApply: (crop: Crop | undefined) => void; onCancel: () => void }) {
  const [crop, setCrop] = useState<Crop>(initial ?? WHOLE);
  const [loaded, setLoaded] = useState(false);
  const area = useRef<HTMLDivElement>(null);
  const drag = useRef<{ mode: DragMode; x: number; y: number; start: Crop } | null>(null);

  const begin = (e: React.PointerEvent, mode: DragMode) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { mode, x: e.clientX, y: e.clientY, start: crop };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current, box = area.current?.getBoundingClientRect();
    if (!d || !box) return;
    setCrop(dragCrop(d.start, d.mode, (e.clientX - d.x) / box.width, (e.clientY - d.y) / box.height));
  };
  const end = () => { drag.current = null; };

  const pct = (n: number) => `${n * 100}%`;
  const btn = "rounded-xl border border-line bg-[var(--card)] px-4 py-2 text-sm font-semibold transition hover:bg-blue-soft";

  return (
    <Modal label="Crop picture" onCancel={onCancel} className="crop-window">
      <div className="grid w-full gap-4 rounded-xl bg-[var(--surface)] p-5 shadow-2xl">
        <div className="grid gap-1">
          <h2 className="text-lg font-extrabold">Crop picture</h2>
          <p className="text-sm text-muted">Drag the box to move it. Drag its edges or corners to change the size.</p>
        </div>

        <div className="grid place-items-center rounded-lg bg-[var(--canvas)] p-3">
          <div className="max-w-full overflow-hidden p-3">
          <div ref={area} className="relative inline-block max-w-full touch-none select-none" onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
            {/* eslint-disable-next-line @next/next/no-img-element -- a stored screenshot shown through the app */}
            <img src={src} alt="The picture to crop" draggable={false} onLoad={() => setLoaded(true)} className="block max-h-[55vh] max-w-full" />
            {loaded && (
              <div
                className="absolute cursor-move border-2 border-white shadow-[0_0_0_9999px_rgba(0,0,0,0.55)]"
                style={{ left: pct(crop.x), top: pct(crop.y), width: pct(crop.w), height: pct(crop.h) }}
                onPointerDown={(e) => begin(e, "move")}
              >
                {HANDLES.map((h) => (
                  <span
                    key={h.mode} onPointerDown={(e) => begin(e, h.mode)} aria-hidden
                    className="absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-blue bg-white"
                    style={{ ...h.style, cursor: h.cursor }}
                  />
                ))}
              </div>
            )}
          </div>
          </div>
        </div>

        <details className="text-sm">
          <summary className="cursor-pointer py-2 font-semibold">Adjust crop by percentage</summary>
          <div className="grid gap-3 sm:grid-cols-2">
            {(["x", "y", "w", "h"] as const).map(axis => {
              const horizontal = axis === "x" || axis === "w";
              const position = axis === "x" || axis === "y";
              const limit = position ? 1 - (horizontal ? crop.w : crop.h) : 1 - (horizontal ? crop.x : crop.y);
              return <label key={axis} className="grid gap-1">{({ x: "Left", y: "Top", w: "Width", h: "Height" })[axis]} · {Math.round(crop[axis] * 100)}%
                <input type="range" min={position ? 0 : Math.ceil(MIN_CROP * 100)} max={Math.round(limit * 100)}
                  value={Math.round(crop[axis] * 100)} onChange={e => setCrop({ ...crop, [axis]: Math.min(limit, Number(e.target.value) / 100) })}/>
              </label>;
            })}
          </div>
        </details>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={btn} onClick={() => setCrop(WHOLE)}>Show whole picture</button>
          <span className="flex-1" />
          <button type="button" className={btn} onClick={onCancel}>Cancel</button>
          <button type="button" onClick={() => onApply(normalizeCrop(crop))} className="rounded-xl bg-blue px-5 py-2 text-sm font-semibold text-[var(--on-blue)] transition hover:bg-blue-deep">
            Apply
          </button>
        </div>
      </div>
    </Modal>
  );
}
