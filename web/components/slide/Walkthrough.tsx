import type { CSSProperties } from "react";
import { Check, MousePointer2, AudioLines } from "lucide-react";
import type { Extra } from "@/lib/extras";
import type { SlideContent } from "@/lib/designs";
import type { Theme } from "@/lib/theme";
import { pictures, type Tour, type Step } from "@/lib/walkthrough";

const u = (n: number) => `${n / 9.6}cqw`;
const at = (x: number, y: number, w: number, h: number): CSSProperties => ({
  position: "absolute",
  left: u(x),
  top: u(y),
  width: u(w),
  height: u(h),
});
const unit = (n: number) => Math.max(0, Math.min(1, n));
const mix = (x: number, y: number, p: number) => x + p * (y - x);
const mint = "#69f3ce";
const ink = "#0d1520";
const origin = { x: 50, y: 50, zoom: 1 };
const fixed = (x: number) => `${x}%`;

function lens(step: typeof origin) {
  const offset = (p: number) => Math.min(0, Math.max(100 - 100 * step.zoom, 50 - p * step.zoom));
  return { x: offset(step.x), y: offset(step.y), z: step.zoom };
}

function Screen({
  image,
  from,
  to,
  p,
  width,
  height,
}: {
  image: Extra;
  from?: Step;
  to: Step;
  p: number;
  width: number;
  height: number;
}) {
  const a = lens(from ?? origin),
    b = lens(to);
  const progress = unit(p * 1.28);
  const z = mix(a.z, b.z, progress);
  // Grow narrow inspectors into spare horizontal space before cropping any labels.
  const expansion = Math.min(z, Math.max(1, 550 / width));
  const scaleX = z / expansion;
  const x = Math.max(
    100 - 100 * scaleX,
    Math.min(0, mix(a.x, b.x, progress) / expansion + ((expansion - 1) * 50) / expansion),
  );
  const y = mix(a.y, b.y, progress);
  const phase = unit((p - 0.1) * 1.5);
  const drag = to.action === "drag" || to.action === "move" ? unit((p - 0.35) / 0.6) : 0;
  const startX = from?.action === "drag" ? from.endX : (from?.x ?? 25);
  const startY = from?.action === "drag" ? from.endY : (from?.y ?? 80);
  const arrive = to.action === "drag" || to.action === "move" ? unit(p / 0.35) : phase;
  const cx = mix(mix(startX, to.x, arrive), to.endX, drag);
  const cy = mix(mix(startY, to.y, arrive), to.endY, drag);
  const cursor =
    to.action === "move" || to.action === "click" || to.action === "drag" || to.action === "confirm";
  const pulse = unit((p - 0.72) / 0.28);
  const typed = Math.floor(unit((p - 0.08) / 0.86) * 42) / 42;
  const focus = to.action === "focus";
  const tx = x + to.x * scaleX,
    ty = y + to.y * z;
  return (
    <div
      style={{
        ...at(((1 - expansion) * width) / 2, 0, width * expansion, height),
        overflow: "hidden",
        borderRadius: u(13),
        background: "#19222e",
        boxShadow: `0 ${u(19)} ${u(32)} #01060e5c, 0 0 0 ${u(1)} #ffffff29`,
      }}
    >
      <div
        style={{
          position: "absolute",
          left: fixed(x),
          top: fixed(y),
          width: fixed(scaleX * 100),
          height: fixed(z * 100),
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- Local lesson media is inlined by the render worker. */}
        <img
          alt={image.alt ?? ""}
          src={image.src}
          style={{ display: "block", width: "100%", height: "100%" }}
        />
        {to.action === "type" && typed < 1 && (
          <div
            style={{
              position: "absolute",
              left: fixed(mix(to.x, to.endX, typed)),
              top: fixed(to.y),
              width: fixed((1 - typed) * (to.endX - to.x)),
              height: fixed(to.endY - to.y),
              background: to.fieldColor ?? "#fff",
              borderLeft: `${u(1.5)} solid #478dff`,
            }}
          />
        )}
      </div>
      {to.action === "drag" && drag > 0 && (
        <div
          style={{
            position: "absolute",
            left: fixed(x + Math.min(to.x, cx) * scaleX),
            top: fixed(y + Math.min(to.y, cy) * z - 4),
            width: fixed(Math.abs(to.x - cx) * scaleX),
            height: fixed(8 + Math.abs(to.y - cy) * z),
            background: "#57e6ce47",
            borderInline: `${u(2)} solid ${mint}`,
          }}
        />
      )}
      {to.action === "move" && (
        <svg
          viewBox="0 0 100 100"
          style={{
            position: "absolute",
            left: fixed(x + mix(to.x, to.endX, drag) * scaleX),
            top: fixed(y + mix(to.y, to.endY, drag) * z),
            width: "10%",
            transform: "translate(-50%,-50%)",
            opacity: unit(p * 5),
          }}
        >
          <polygon
            points="8,8 66,24 48,42 92,86 86,92 42,48 24,66"
            fill="#2459d3"
            stroke="white"
            strokeWidth="4"
          />
        </svg>
      )}
      {focus && (
        <div
          style={{
            position: "absolute",
            left: fixed(tx),
            top: fixed(ty),
            opacity: phase,
            width: u(Math.min(180, width * 0.42)),
            height: u(Math.min(66, height * 0.46)),
            transform: `translate(-50%,-50%) scale(${1.4 - 0.4 * phase})`,
            border: `${u(2.5)} solid ${mint}`,
            borderRadius: u(12),
            boxShadow: `0 0 0 ${u(1)} #092433, 0 0 0 ${u(1000)} #04102055`,
          }}
        />
      )}
      {cursor && (
        <div
          style={{
            position: "absolute",
            left: fixed(x + cx * scaleX),
            top: fixed(y + cy * z - 4 * Math.sin(arrive * Math.PI)),
            opacity: from && from.action === "click" ? 1 : unit(p * 5),
          }}
        >
          <div
            style={{
              ...at(-22, -22, 44, 44),
              borderRadius: "50%",
              background: "#2effc441",
              border: `${u(2)} solid #159a82`,
              transform: `scale(${0.45 + pulse * 1.2})`,
              opacity: (1 - pulse) * phase,
            }}
          />
          <MousePointer2
            style={{
              ...at(-5, -5, 38, 38),
              filter: `drop-shadow(0 ${u(2)} ${u(2)} #0016)`,
              transform: `scale(${1 - 0.24 * Math.sin(Math.PI * pulse)})`,
            }}
            fill="#fff"
            stroke="#101923"
            strokeWidth={1.45}
          />
          {to.action === "confirm" && (
            <Check
              style={{
                ...at(-17, -17, 34, 34),
                borderRadius: "50%",
                background: mint,
                padding: u(6),
                color: ink,
                transform: `scale(${pulse})`,
              }}
              strokeWidth={3}
            />
          )}
        </div>
      )}
    </div>
  );
}

/** Each pose is a pure function of the beat. Editor seeks and out-of-order worker frames agree. */
export function Walkthrough({
  scene,
  tour,
  beat,
  page,
  theme,
}: {
  scene: SlideContent;
  tour: Tour;
  beat: number;
  page: number;
  theme: Theme;
}) {
  const images = pictures(scene);
  const { steps } = tour;
  const n = steps.length,
    i = Math.max(0, Math.min(n - 1, Math.ceil(beat) - 1));
  const current = steps[i],
    previous: Step | undefined = steps[i - 1];
  const p = unit(beat - i);
  const swap = previous?.picture !== current.picture;
  const cover = scene.design === "cover";
  const wide =
    !cover &&
    steps.filter((step) => {
      const img = images.find((e) => e.id === step.picture)!;
      return img.w / img.h > 1.84;
    }).length >=
      n * 0.68;
  const intro = unit(beat * (steps[0].action === "type" ? 10 : 1.6));
  const accent = mint;
  const brand = theme.wordmark.lead + theme.wordmark.accent;
  const heading = scene.heading;
  const titleSize = wide
    ? 30
    : Math.min(
        44,
        Math.max(25, (300 / Math.max(7, ...heading.split(/\s+/).map((s) => s.length))) * 1.42),
        heading.length > 27 ? 29 : 38,
      );
  const draw = (step: Step, leaving: boolean) => {
    const image = images.find((e) => e.id === step.picture)!;
    const k = Math.min((wide ? 850 : 557) / image.w, (wide ? 306 : 385) / image.h);
    const width = image.w * k,
      height = image.h * k;
    const old = previous && images.find((e) => e.id === previous.picture);
    const next = images.find((e) => e.id === current.picture)!;
    // Matched captures (a changed field or panel) stay registered instead of bouncing.
    const matched = old && Math.abs(old.w / old.h - next.w / next.h) < 0.015;
    const enter = !swap ? 1 : leaving ? 1 - unit(p * 1.7) : unit(p * (step.action === "type" ? 10 : 1.7));
    return (
      <div
        key={step.picture}
        style={{
          ...at((wide ? 480 : 633) - width / 2, (wide ? 281 : 272) - height / 2, width, height),
          opacity: matched && leaving ? unit(2 - p * 3.4) : enter,
          transform: matched
            ? "none"
            : `translate(${u((leaving ? -45 : 45) * (1 - enter))},${u((1 - enter) * 12)}) scale(${0.945 + 0.055 * enter})`,
        }}
      >
        <Screen
          image={image}
          width={width}
          height={height}
          from={leaving ? step : swap && !matched ? undefined : previous}
          to={step}
          p={leaving ? 1 : p}
        />
      </div>
    );
  };
  return (
    <div
      data-tour={JSON.stringify(steps.map((s) => s.anchor))}
      style={{
        position: "absolute",
        inset: 0,
        color: "#f7fbff",
        fontFamily: "var(--t-body)",
        background: `radial-gradient(ellipse at 78% 39%,#183845 0%,transparent 60%),${ink}`,
      }}
    >
      <div
        style={{ ...at(44, 22, 860, 26), display: "flex", alignItems: "center", gap: u(10), fontSize: u(15) }}
      >
        <AudioLines style={{ width: u(25), height: u(25), color: accent }} />
        <b style={{ maxWidth: u(550), overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>
          {brand}
        </b>
        <span
          style={{
            marginLeft: "auto",
            fontVariantNumeric: "tabular-nums",
            color: "#c2d3df",
            letterSpacing: u(1.4),
          }}
        >
          {String(page).padStart(2, "0")} &nbsp; / &nbsp; {String(i + 1).padStart(2, "0")}
        </span>
      </div>
      <div
        data-fit=""
        style={{
          ...at(46, wide ? 62 : 88, wide ? 870 : 286, wide ? 56 : 166),
          display: "flex",
          alignItems: wide ? "center" : "end",
          font: `750 ${u(titleSize)}/1.1 var(--t-head)`,
          letterSpacing: u(-0.75),
          overflowWrap: "anywhere",
          opacity: intro,
          transform: `translateY(${u(16 * (1 - intro))})`,
        }}
      >
        <span>
          {heading.slice(0, heading.lastIndexOf(" ") + 1)}
          <span style={{ color: mint }}>{heading.slice(heading.lastIndexOf(" ") + 1)}</span>
        </span>
      </div>
      {steps.map(({ label }, j) => {
        const entry = unit((beat - j) * (steps[j].action === "type" ? 10 : 2)),
          done = unit(beat - j - 1);
        const active = j === i;
        const h = Math.min(45, 195 / n);
        const w = 864 / Math.min(n, 4);
        const offset = wide ? Math.max(0, Math.min(n - 4, beat - 4)) : 0;
        const visibility = wide ? unit(1 + j - offset) : 1;
        return (
          <div
            key={j}
            data-fit=""
            style={{
              ...at(
                wide ? 48 + (j - offset) * w : 46,
                wide ? 451 : 278 + j * h,
                wide ? w - 6 : 284,
                wide ? 45 : h - 1,
              ),
              display: "flex",
              alignItems: "center",
              opacity: entry * visibility,
              transform: `translateY(${u((1 - entry) * 10)})`,
              gap: u(9),
              color: active ? accent : "#b7c9d9",
              fontSize: u(label.length > 28 || n > 5 ? 13 : 16),
              fontWeight: active ? 700 : 500,
              lineHeight: 1.2,
              overflowWrap: "anywhere",
            }}
          >
            {label && (
              <>
                <span
                  style={{
                    display: "grid",
                    placeItems: "center",
                    flexShrink: 0,
                    borderRadius: "50%",
                    background: active ? accent : "#26474e",
                    color: active ? ink : mint,
                    width: u(23),
                    height: u(23),
                    fontSize: u(12),
                  }}
                >
                  {done > 0.5 ? <Check style={{ width: u(15), height: u(15) }} /> : j + 1}
                </span>
                {label}
              </>
            )}
          </div>
        );
      })}
      {swap && previous && p < 0.6 && draw(previous, true)}
      {draw(current, false)}
    </div>
  );
}
