import type { Scene } from "@/lib/cut";
import { actions, maxSteps, newStep, pictures, tourFor, type Action, type Step } from "@/lib/walkthrough";
import { Slider } from "./VoicePanel";

export function TourEditor({ scene, patch }: { scene: Scene; patch: (s: Partial<Scene>) => void }) {
  const images = pictures(scene);
  const steps = scene.treatment === "walkthrough" ? scene.tour?.steps : tourFor(scene)?.steps;
  if (!steps || !images.length)
    return <p>Add an uncropped picture first. Masked scenes keep their original layout.</p>;
  const update = (next: Step[]) => patch({ treatment: "walkthrough", tour: { steps: next } });
  return (
    <div className="stack">
      <p>
        Show draft slide and scrub to preview. A walkthrough replaces the layout with these pictures and
        labels. Drag on a picture to set a path or a typing area.
      </p>
      {steps.map((s, i) => {
        const edit = (change: Partial<Step>) =>
          update(steps.map((item, j) => (j === i ? { ...item, ...change } : item)));
        const image = images.find((e) => e.id === s.picture)!;
        const region = s.action === "type" || s.action === "drag" || s.action === "move";
        return (
          <details key={i}>
            <summary>
              Step {i + 1} · {s.label || actions[s.action]}
            </summary>
            <div className="stack">
              <label>
                Picture
                <select value={s.picture} onChange={(e) => edit({ picture: e.target.value })}>
                  {images.map((pic, j) => (
                    <option key={pic.id} value={pic.id}>
                      Picture {j + 1}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Step label
                <input value={s.label} maxLength={48} onChange={(e) => edit({ label: e.target.value })} />
              </label>
              <label>
                Spoken cue
                <input
                  value={s.anchor}
                  placeholder="Unique phrase or leave blank"
                  maxLength={100}
                  onChange={(e) => edit({ anchor: e.target.value })}
                />
              </label>
              <label>
                Action
                <select
                  value={s.action}
                  onChange={(e) =>
                    edit(
                      e.target.value === "type"
                        ? { action: "type", x: 10, y: 30, endX: 90, endY: 48 }
                        : { action: e.target.value as Action },
                    )
                  }
                >
                  {Object.entries(actions).map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              {s.action === "type" && (
                <>
                  <p>Mark a single line from top left to bottom right. Match the fill to the empty field.</p>
                  <label>
                    Field color
                    <input
                      type="color"
                      value={s.fieldColor ?? "#ffffff"}
                      onChange={(e) => edit({ fieldColor: e.target.value })}
                    />
                  </label>
                  {(s.x >= s.endX || s.y >= s.endY) && (
                    <p role="alert">Both end values must exceed the start.</p>
                  )}
                </>
              )}
              <div
                style={{ position: "relative", touchAction: "none", cursor: "crosshair" }}
                onPointerDown={(e) => {
                  const box = e.currentTarget.getBoundingClientRect();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  const x = Math.round((100 * (e.clientX - box.left)) / box.width),
                    y = Math.round((100 * (e.clientY - box.top)) / box.height);
                  edit({ x, y });
                }}
                onPointerUp={(e) => {
                  if (!region || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
                  const box = e.currentTarget.getBoundingClientRect();
                  const pct = (n: number) => Math.max(0, Math.min(100, Math.round(100 * n)));
                  edit({
                    endX: pct((e.clientX - box.left) / box.width),
                    endY: pct((e.clientY - box.top) / box.height),
                  });
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- Authenticated local capture, shown at its natural ratio. */}
                <img
                  alt="Step target"
                  src={image.src}
                  draggable={false}
                  style={{ width: "100%", display: "block" }}
                />
                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
                >
                  {region && (
                    <path
                      d={
                        s.action === "type"
                          ? `M${s.x} ${s.y}H${s.endX}V${s.endY}H${s.x}Z`
                          : `M${s.x} ${s.y}L${s.endX} ${s.endY}`
                      }
                      stroke="coral"
                      fill="none"
                    />
                  )}
                  <circle cx={s.x} cy={s.y} r={2.5} fill="coral" stroke="white" />
                </svg>
              </div>
              <Slider
                label="Zoom"
                min={1}
                max={3}
                step={0.05}
                suffix="×"
                value={s.zoom}
                change={(zoom) => edit({ zoom })}
              />
              {(["x", "y", "endX", "endY"] as const).map(
                (k, j) =>
                  (j < 2 || region) && (
                    <Slider
                      key={k}
                      label={["Across", "Down", "End across", "End down"][j]}
                      min={0}
                      max={100}
                      step={1}
                      value={s[k]}
                      suffix="%"
                      change={(v) => edit({ [k]: v })}
                    />
                  ),
              )}
              <div className="row">
                {i > 0 && (
                  <button
                    onClick={() => {
                      const next = steps.slice();
                      next.splice(i, 1);
                      next.splice(i - 1, 0, s);
                      update(next);
                    }}
                  >
                    Move up
                  </button>
                )}
                {steps.length > 1 && (
                  <button onClick={() => update(steps.filter((_, j) => i !== j))}>Remove step</button>
                )}
              </div>
            </div>
          </details>
        );
      })}
      {scene.tour && (
        <button onClick={() => patch({ tour: undefined, treatment: "classic" })}>Clear walkthrough</button>
      )}
      <button
        disabled={steps.length >= maxSteps}
        onClick={() => update([...steps, newStep(images[steps.length] ?? images.at(-1)!)])}
      >
        Add step
      </button>
    </div>
  );
}
