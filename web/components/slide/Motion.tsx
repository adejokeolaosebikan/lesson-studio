import { changedWords, motionFor, type Motion } from "@/lib/motion";
import type { SlideContent } from "@/lib/designs";

const u = (n: number) => `${n / 9.6}cqw`;
const red = "var(--t-primary)";
// Isolated word runs cannot supply the parent's automatic direction.
const direction = (s: string) => /[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(s.match(/\p{L}/u)?.[0] ?? "") ? "rtl" : "ltr";
const clamp = (v: number) => Math.min(1, Math.max(0, v));

// A beat is the number of completed entrances plus the progress of the current one.
// No timers or CSS animation state, so a seek is identical to sequential playback.
export function MotionBody({ scene, beat }: { scene: SlideContent & Motion; beat: number }) {
  const cards = scene.cards!;
  const rewrite = motionFor(scene) === "rewrite";
  const shift = scene.placement ?? 0;
  const kept = rewrite ? changedWords(cards[0].body!, cards[1].body!) : [];
  const row = 386 / cards.length;
  const middle = 240 + shift;
  const color = "var(--t-dark)";
  return <div style={{ position: "absolute", inset: 0, color, fontFamily: "var(--t-body)" }}>
    <div data-fit="" dir="auto" style={{ position: "absolute", left: u(52), top: u(rewrite ? 25 : middle - 144),
      width: u(rewrite ? 856 : 250), height: u(rewrite ? 89 : 288), display: "flex", flexDirection: "column",
      justifyContent: "center", overflowWrap: "anywhere" }}>
      <h2 style={{ margin: 0, font: `700 ${u(scene.heading.length > 27 ? 27 : 32)}/1.12 var(--t-head)` }}>{scene.heading}</h2>
      {scene.subtitle && <p style={{ margin: `${u(8)} 0 0`, fontSize: u(16) }}>{scene.subtitle}</p>}
    </div>
    {cards.map((card, i) => {
      const p = clamp(beat - i);
      const enter = rewrite ? p : clamp((p - .45) / .55);
      const y = (rewrite ? 194 + 169 * i : middle + row * (i - (cards.length - 1) / 2)) + (rewrite ? shift * .5 : 0);
      const h = rewrite ? 136 : row - 12;
      const t = clamp(p * 1.55);
      return <div key={i}>
        {!rewrite && <svg viewBox="0 0 960 540" style={{ position: "absolute", inset: 0, width: "100%" }} aria-hidden>
          <path d={`M320 ${middle} C375 ${middle} 378 ${y} 436 ${y}`} pathLength={1} strokeDasharray="1" strokeDashoffset={1-t}
            stroke={red} strokeWidth="1.7" fill="none" opacity={p > 0 ? .78 : 0}/>
          <circle cx="320" cy={middle} r="4" fill={red}/>
          <circle cx="436" cy={y} r={4*t} fill={red}/>
        </svg>}
        <div style={{ position: "absolute", left: u(rewrite ? 54 : 448), top: u(y - h/2),
          width: u(rewrite ? 852 : 460), height: u(h), border: `1px solid var(--t-line)`,
          opacity: enter, transform: `translateY(${u((1-enter)*10)})`, background: "white", borderRadius: u(13),
          boxShadow: `0 ${u(4)} ${u(14)} #0000000e`, display: "flex", alignItems: "center", padding: u(12), gap: u(14) }}>
          <b style={{ background: red, color: "white", borderRadius: "50%", flex: `0 0 ${u(31)}`,
            textAlign: "center", fontSize: u(16), lineHeight: u(31) }}>{i+1}</b>
          <div dir="auto" data-fit="" style={{ width: "100%", minWidth: 0, maxHeight: u(h-14), overflowWrap: "anywhere", lineHeight: 1.24 }}>
            {card.title && <div style={{ fontFamily: "var(--t-head)", fontSize: u(rewrite ? 15 : 18),
              fontWeight: 700, color: rewrite ? red : color, marginBottom: u(3) }}>{card.title}</div>}
            {rewrite ? <div dir={direction(card.body!)} style={{ fontSize: u(card.body!.length > 75 ? 19 : 24), fontWeight: 600 }}>
              {card.body!.trim().split(/\s+/).map((w,j) => {
                const change = !kept[i].has(j);
                return <span key={j}>{j > 0 && " "}<bdi style={{
                  display: "inline-block", maxWidth: "100%",
                  transform: i && change ? `translateY(${u(-55*(1-p))})` : undefined,
                  color: change && i ? red : color,
                  textDecoration: change && !i && beat > 1.2 ? `line-through ${red}` : undefined,
                  background: i && change ? "color-mix(in srgb, var(--t-primary) 9%, white)" : undefined,
                }}>{w}</bdi></span>;
              })}
            </div> : <div dir="auto" style={{ fontSize: u(cards.length > 3 ? 15 : 17), color: "var(--t-text)" }}>{card.body}</div>}
          </div>
        </div>
      </div>;
    })}
  </div>;
}
