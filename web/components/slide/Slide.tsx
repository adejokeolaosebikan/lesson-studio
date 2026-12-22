import type { CSSProperties, ReactNode } from "react";
import { Check, Zap } from "lucide-react";
import { isStory } from "@/lib/story";
import { Walkthrough } from "./Walkthrough";
import { tourFor } from "@/lib/walkthrough";
import { StoryBody } from "./Story";
import { MotionBody } from "./Motion";
import { motionFor, type Motion } from "@/lib/motion";
import type { Card, SlideContent } from "@/lib/designs";
import { validLook } from "@/lib/looks";
import { DEFAULT_THEME, themeVars, type Theme } from "@/lib/theme";
import type { ElementStyle } from "@/lib/element-style";
import { DEFAULT_ICONS, ICON_COMPONENTS } from "@/components/slide/icons";

/*
 * The Found42 slide, drawn in HTML. The template is 960 x 540 pt, so every number below is in template points
 * and scales with the slide's width (container query units). The same component is used by the editor preview
 * and, later, by the video worker, which screenshots it at 1920 x 1080 for each reveal state.
 */

// Colours and fonts are CSS variables set from the slide's theme (lib/theme.ts), so a template can restyle everything.
// (The names RED and BLACK are historical: they mean "the accent" and "the dark colour" in any theme.)
const RED = "var(--t-primary)", BLACK = "var(--t-dark)", PANEL = "var(--t-panel)", TEXT = "var(--t-text)", MUTED = "var(--t-muted)", PINK = "var(--t-on-dark-muted)", LINE = "var(--t-line)";
const MONT = "var(--t-head)";
const OPEN = "var(--t-body)";
const U = (n: number) => `calc(${n} * var(--u))`;
const at = (x: number, y: number, w?: number, h?: number): CSSProperties => ({
  position: "absolute", left: U(x), top: U(y), width: w == null ? undefined : U(w), height: h == null ? undefined : U(h),
});
const text = (size: number, font = OPEN, color = TEXT, weight = 400): CSSProperties => ({
  fontFamily: font, fontSize: U(size), color, fontWeight: weight, lineHeight: 1.35, margin: 0,
});
const fade = (on: boolean): CSSProperties => ({ opacity: on ? 1 : 0, transition: "opacity .35s ease" });
const cardBox: CSSProperties = { background: "#fff", border: `${U(1)} solid ${LINE}`, borderRadius: U(12), boxShadow: `0 ${U(4)} ${U(14)} rgba(0,0,0,.08)` };

/**
 * Applies what the user changed on one element (moved, resized, recoloured, hidden) on top of its original style.
 * Without an override the original style is returned untouched, so an unstyled slide looks exactly like the template.
 */
function styled(base: CSSProperties, o?: ElementStyle): CSSProperties {
  if (!o) return base;
  const out: CSSProperties = { ...base };
  if (o.hidden) out.display = "none";
  if (o.dx || o.dy) out.transform = `${base.transform ?? ""} translate(${U(o.dx ?? 0)}, ${U(o.dy ?? 0)})`.trim();
  if (o.rotate) out.transform = `${out.transform ?? ""} rotate(${o.rotate}deg)`.trim(); // after the move, so a turned element still follows the mouse
  if (o.w != null) out.width = U(o.w);
  if (o.scale && typeof base.fontSize === "string") out.fontSize = `calc(${o.scale} * ${base.fontSize})`;
  if (o.color) out.color = o.color;
  if (o.bold !== undefined) out.fontWeight = o.bold ? 700 : 400;
  if (o.italic) out.fontStyle = "italic";
  if (o.underline) out.textDecoration = "underline";
  return out;
}
const SHADOW_CSS = { none: "none", soft: `0 ${U(4)} ${U(14)} rgba(0,0,0,.08)`, strong: `0 ${U(8)} ${U(20)} rgba(0,0,0,.25)` } as const;
/** Like `styled`, for the background box of a card or the tip bar: fill, opacity, corner roundness, border, shadow and size. */
function boxStyled(base: CSSProperties, o?: ElementStyle): CSSProperties {
  if (!o) return base;
  const out: CSSProperties = { ...base };
  if (o.hidden) out.display = "none";
  if (o.w != null) out.width = U(o.w);
  if (o.h != null) out.height = U(o.h);
  if (o.fill) out.background = o.fill;
  if (o.opacity != null) out.opacity = o.opacity;
  if (o.radius != null) out.borderRadius = U(o.radius);
  if (o.borderWidth != null || o.borderColor) {
    const w = o.borderWidth ?? 1;
    out.border = w === 0 ? "none" : `${U(w)} solid ${o.borderColor ?? LINE}`;
  }
  if (o.shadow) out.boxShadow = SHADOW_CSS[o.shadow];
  return out;
}
/** Moving or hiding a whole card (or the tip bar) moves or hides everything in it: its wrapper carries the offset. */
const groupMove = (c: SlideContent, key: string): CSSProperties => {
  const o = c.overrides?.[key];
  if (!o) return {};
  return { ...(o.hidden ? { display: "none" } : {}), ...(o.dx || o.dy ? { transform: `translate(${U(o.dx ?? 0)}, ${U(o.dy ?? 0)})` } : {}) };
};
/** The attributes for a card's or tip bar's background box. */
const box = (c: SlideContent, key: string, base: CSSProperties) => ({ "data-el": key, style: boxStyled(base, c.overrides?.[key]) });

/** The attributes for an editable element: its name (the editor uses it to select the element) and its style. */
const el = (c: SlideContent, key: string, base: CSSProperties) => ({ "data-el": key, style: styled(base, c.overrides?.[key]) });

const Disc = ({ c, k, x, y, size, i, fill = RED }: { c: SlideContent; k: number; x: number; y: number; size: number; i: number; fill?: string }) => {
  const key = `cards.${k}.icon`;
  const o = c.overrides?.[key];
  const I = ICON_COMPONENTS[o?.icon ?? DEFAULT_ICONS[i % DEFAULT_ICONS.length]];
  const discStyle = styled({ ...at(x, y, o?.w ?? size, o?.w ?? size), background: o?.color ?? fill, borderRadius: "50%", display: "grid", placeItems: "center" }, o && { ...o, color: undefined, w: undefined });
  return (
    <div data-el={key} style={discStyle}>
      <I style={{ width: U((o?.w ?? size) * 0.5), height: U((o?.w ?? size) * 0.5) }} color="#fff" strokeWidth={1.6} />
    </div>
  );
};

export type SlideProps = {
  content: SlideContent & Motion;
  beat?: number;
  reveal?: number; // how many cards are visible (default: all)
  showNote?: boolean; // default true
  page?: number;
  className?: string;
  /** The template to draw with. Defaults to the built-in Found42 look. */
  theme?: Theme;
};

export default function Slide({ content, beat, reveal = Infinity, showNote = true, page = 1, className, theme = DEFAULT_THEME }: SlideProps) {
  const cards = content.cards ?? [];
  let body: ReactNode;
  let footer = true;
  const kind = beat == null ? "classic" : motionFor(content);
  if (beat != null && kind === "walkthrough") {
    body = <Walkthrough scene={content} tour={tourFor(content)!} beat={beat} page={page} theme={theme}/>;
    footer = false;
  } else if (beat != null && isStory(kind)) body = <StoryBody kind={kind} scene={content} beat={beat}/>;
  else if (beat != null && (kind === "map" || kind === "rewrite")) body = <MotionBody scene={content} beat={beat}/>;
  else switch (content.design) {
    case "cover": body = <Cover c={content} theme={theme} />; footer = false; break;
    case "columns": body = <Columns c={content} cards={cards} reveal={reveal} />; break;
    case "steps": body = validLook(content.look, "steps", cards) ? <LitSteps c={content} cards={cards} reveal={reveal} /> : <Steps c={content} cards={cards} reveal={reveal} />; break;
    case "cards": body = <Cards c={content} cards={cards} reveal={reveal} />; break;
    case "checklists": body = <Checklists c={content} cards={cards} reveal={reveal} showNote={showNote} />; break;
    case "numbered-list": body = <NumberedList c={content} cards={cards} reveal={reveal} />; break;
    case "flow": body = validLook(content.look, "flow", cards) ? <Timeline c={content} cards={cards} reveal={reveal} /> : <Flow c={content} cards={cards} reveal={reveal} />; break;
    case "compare": body = validLook(content.look, "compare", cards) ? <Crossout c={content} cards={cards} reveal={reveal} /> : <Compare c={content} cards={cards} reveal={reveal} />; break;
    case "command": body = <Command c={content} cards={cards} reveal={reveal} />; break;
    case "chat": body = <Chat c={content} cards={cards} reveal={reveal} />; break;
    default: body = <Bullets c={content} />;
  }
  if ("walkthroughEnd" in content && content.walkthroughEnd) {
    return <div data-motion="classic" style={{containerType:"inline-size"}}>
      <div style={{...themeVars(theme), aspectRatio:"16/9", display:"grid", placeContent:"center",
        background:"#0d1520", textAlign:"center", color:"#f7fbff"}}>
        <div style={{font:"700 5cqw/1.3 var(--t-head)"}}>{content.heading}</div>
        <div style={{font:"500 2cqw/1.8 var(--t-body)",color:"#69f3ce"}}>{content.subtitle}</div>
      </div>
    </div>;
  }
  return (
    <div data-motion={kind} style={{ containerType: "inline-size" }} className={className}>
      <div
        style={{ ["--u" as string]: "calc(100cqw / 960)", ...themeVars(theme), position: "relative", width: "100%", aspectRatio: "16 / 9", overflow: "hidden", background: content.background ?? "#fff" } as CSSProperties}
      >
        {body}
        {footer && <Footer page={page} theme={theme} />}
        {kind !== "walkthrough" && <Extras c={content} progress={kind === "guide" ? beat : undefined} />}
      </div>
    </div>
  );
}

/** Text boxes, shapes and images the user added on top of the layout. They are always visible (cards reveal, these do not). */
function Extras({ c, progress }: { c: SlideContent & Motion; progress?: number }) {
  return (
    <>
      {(c.extras ?? []).map((e) => {
        const key = `x.${e.id}`;
        const o = c.overrides?.[key];
        // Only a confirmed mark moves. Blur masks and the screenshot stay together.
        const pointer = progress == null ? {} : {
          opacity: Math.min(1, progress * 3),
          translate: `${U(((c.placement ?? 0) - 56) * (1-progress))} ${U(45 * (1-progress))}`,
          scale: 1 - .13 * Math.sin(Math.PI * progress),
        };
        if (e.type === "text") {
          return (
            <p key={e.id} data-path={key} {...el(c, key, { ...at(e.x, e.y, e.w), ...text(24, OPEN, BLACK, 400), whiteSpace: "pre-wrap", minHeight: U(24), minWidth: U(24) })}>
              {e.text}
            </p>
          );
        }
        if (e.type === "mark") {
          // An arrow that points at the spot, a ring around it, or a blur over something private. Drawn on top of a screenshot.
          if (e.mark === "ring") {
            const pad = progress == null ? 0 : 6;
            const ring: CSSProperties = { ...at(e.x-pad, e.y-pad, e.w+2*pad, e.h+2*pad), border: `${U(4)} solid ${RED}`, borderRadius: U(14), boxShadow: `0 0 0 ${U(2)} rgba(255,255,255,.75)` };
            return <div key={e.id} data-el={key} style={{ ...boxStyled(styled(ring, o), o), ...pointer }} />;
          }
          if (e.mark === "blur") {
            const blur: CSSProperties = { ...at(e.x, e.y, e.w, e.h), backdropFilter: `blur(${U(14)})`, WebkitBackdropFilter: `blur(${U(14)})`, background: "rgba(255,255,255,.3)", borderRadius: U(6) };
            return <div key={e.id} data-el={key} style={boxStyled(styled(blur, o), o)} />;
          }
          const arrow: CSSProperties = { ...at(e.x, e.y, e.w, e.h), overflow: "visible", filter: `drop-shadow(0 ${U(2)} ${U(3)} rgba(0,0,0,.35))` };
          // An arrow that was never turned uses the angle it was created with; a turn from the editor replaces it.
          const placed = styled(arrow, o && { ...o, rotate: undefined });
          placed.transform = `${placed.transform ?? ""} rotate(${o?.rotate ?? e.turn ?? 0}deg)`.trim();
          // The height is set here because `styled` only does width.
          if (o?.h != null) placed.height = U(o.h);
          return (
            <svg key={e.id} data-el={key} viewBox="0 0 100 100" style={{ ...placed, ...pointer }} aria-hidden>
              <polygon points="8,8 66,24 48,42 92,86 86,92 42,48 24,66" style={{ fill: o?.fill ?? RED, stroke: "#fff", strokeWidth: 4, strokeLinejoin: "round" }} />
            </svg>
          );
        }
        const base: CSSProperties = { ...at(e.x, e.y, e.w, e.h), background: RED, borderRadius: e.shape === "ellipse" ? "50%" : U(12) };
        if (e.type === "shape") return <div key={e.id} data-el={key} style={boxStyled(styled(base, o), o)} />;
        if (e.crop) {
          // Cropped: the whole picture is drawn larger than its frame and moved so only the chosen part shows. Nothing is cut from the file.
          const c = e.crop;
          return (
            <div key={e.id} data-el={key} role="img" aria-label={e.alt ?? ""} style={boxStyled(styled({ ...at(e.x, e.y, e.w, e.h), overflow: "hidden" }, o), o)}>
              {/* eslint-disable-next-line @next/next/no-img-element -- the video maker draws this page in a plain browser, so a plain img is what we want */}
              <img src={e.src} alt="" draggable={false} style={{ position: "absolute", maxWidth: "none", left: `${(-c.x / c.w) * 100}%`, top: `${(-c.y / c.h) * 100}%`, width: `${100 / c.w}%`, height: `${100 / c.h}%` }} />
            </div>
          );
        }
        // eslint-disable-next-line @next/next/no-img-element -- the video maker draws this page in a plain browser, so a plain img is what we want
        return <img key={e.id} data-el={key} src={e.src} alt={e.alt ?? ""} style={boxStyled(styled({ ...at(e.x, e.y, e.w, e.h), objectFit: "contain" }, o), o)} draggable={false} />;
      })}
    </>
  );
}

function Wordmark({ size, theme, light = true, maxWidth }: { size: number; theme: Theme; light?: boolean; maxWidth: number }) {
  // eslint-disable-next-line @next/next/no-img-element -- the video maker draws this page in a plain browser, so a plain img is what we want
  if (theme.logoUrl) return <img src={theme.logoUrl} alt={theme.wordmark.lead} style={{ height: U(size * 1.3), width: "auto", maxWidth: U(size * 8), objectFit: "contain", display: "block" }} draggable={false} />;
  return (
    <span style={{ ...text(size, light ? MONT : OPEN, BLACK, light ? 300 : 400), letterSpacing: light ? "0.01em" : 0, lineHeight: 1, display: "block", maxWidth: U(maxWidth), whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
      {theme.wordmark.lead}{theme.wordmark.accent && <span style={{ color: RED }}>{theme.wordmark.accent}</span>}
    </span>
  );
}

function Footer({ page, theme }: { page: number; theme: Theme }) {
  return (
    <>
      <div style={{ ...at(0, 480, 960, 60), background: "#fff" }} />
      <div style={{ ...at(0, 480, 960, 1), background: LINE }} />
      <div style={at(64, 500)}><Wordmark size={15} theme={theme} light={false} maxWidth={140} /></div>
      <p style={{ ...at(210, 502), ...text(12, OPEN, MUTED) }}>{theme.footerText}</p>
      <p style={{ ...at(842, 502, 54), ...text(12, OPEN, BLACK), textAlign: "right" }}>{page}</p>
    </>
  );
}

function Heading({ c, light, width = 856, x = 64, y = 64 }: { c: SlideContent; light?: boolean; width?: number; x?: number; y?: number }) {
  return (
    <div style={at(x, y, width)}>
      <h2 data-path="heading" {...el(c, "heading", { ...text(32, MONT, light ? "#fff" : BLACK, 700), lineHeight: 1.15 })}>{c.heading}</h2>
      {c.subtitle && <p data-path="subtitle" {...el(c, "subtitle", { ...text(16, OPEN, light ? PINK : MUTED), marginTop: U(9) })}>{c.subtitle}</p>}
    </div>
  );
}

function Cover({ c, theme }: { c: SlideContent; theme: Theme }) {
  const words = c.heading.trim().split(/\s+/);
  const last = words.length > 1 ? words.pop() : null;
  return (
    <>
      <div style={at(24, 28)}><Wordmark size={34} theme={theme} maxWidth={880} /></div>
      <h1 data-path="heading" {...el(c, "heading", { ...at(64, 150, 560), ...text(44, MONT, BLACK, 700), lineHeight: 1.12 })}>
        {last ? (<>{words.join(" ")}<br /><span style={{ color: RED }}>{last}</span></>) : c.heading}
      </h1>
      {(c.subtitle || c.points?.[0]) && (
        <p data-path="subtitle" {...el(c, "subtitle", { ...at(64, 300, 520), ...text(17, MONT, TEXT, 400) })}>{c.subtitle || c.points?.[0]}</p>
      )}
    </>
  );
}

function Bullets({ c }: { c: SlideContent }) {
  return (
    <>
      <Heading c={c} />
      <ul style={{ ...at(64, 150, c.shot && !c.shot.skipped ? 400 : 800), margin: 0, padding: 0, listStyle: "none", display: "grid", gap: U(14) }}>
        {(c.points ?? []).slice(0, 5).map((p, i) => (
          <li key={i} data-path="points" {...el(c, `points.${i}`, { ...text(18), display: "flex", gap: U(12), alignItems: "baseline" })}>
            <span style={{ width: U(7), height: U(7), borderRadius: "50%", background: RED, flex: "none", transform: `translateY(${U(-2)})` }} />
            {p}
          </li>
        ))}
      </ul>
    </>
  );
}

function Columns({ c, cards, reveal }: { c: SlideContent; cards: Card[]; reveal: number }) {
  const xs = [368, 648];
  return (
    <>
      <div style={{ ...at(0, 0, 320, 480), background: BLACK }} />
      <div style={{ ...at(320, 0, 640, 480), background: PANEL }} />
      <Heading c={c} light x={48} y={95} width={247} />
      {cards.slice(0, 2).map((card, k) => (
        <div key={k} style={fade(k < reveal)}>
          <Disc c={c} k={k} x={xs[k]} y={100} size={48} i={k} />
          <h3 data-path={`cards.${k}.title`} {...el(c, `cards.${k}.title`, { ...at(xs[k], 160, 247), ...text(17, MONT, BLACK, 700) })}>{card.title}</h3>
          {(card.items ?? []).slice(0, 3).map((it, j) => (
            <div key={j}>
              <span style={{ ...at(xs[k], 202 + j * 85, 6, 6), background: RED, borderRadius: "50%" }} />
              <p data-path={`cards.${k}.items`} {...el(c, `cards.${k}.items.${j}`, { ...at(xs[k] + 14, 196 + j * 85, 232), ...text(13.5), lineHeight: 1.45 })}>{it}</p>
            </div>
          ))}
        </div>
      ))}
    </>
  );
}

function Steps({ c, cards, reveal }: { c: SlideContent; cards: Card[]; reveal: number }) {
  const shown = Math.min(cards.length, reveal);
  return (
    <>
      <div style={{ ...at(0, 0, 960, 180), background: BLACK }} />
      <div style={{ ...at(0, 180, 960, 300), background: PANEL }} />
      <Heading c={c} light y={55} width={760} />
      {cards.slice(0, 5).map((card, k) => {
        const x = 64 + (k % 3) * 288, y = 220 + Math.floor(k / 3) * 126;
        return (
          <div key={k} style={fade(k < reveal)}>
            <div style={{ ...at(x, y, 32, 98), background: k === shown - 1 ? RED : BLACK, borderRadius: U(6), transition: "background .35s ease" }}>
              <p style={{ ...text(14, MONT, "#fff", 700), textAlign: "center", paddingTop: U(8) }}>{k + 1}</p>
            </div>
            <p data-path={`cards.${k}.body`} {...el(c, `cards.${k}.body`, { ...at(x + 44, y, 218, 100), ...text(14.5), lineHeight: 1.4 })}>{card.body || card.title}</p>
          </div>
        );
      })}
    </>
  );
}

function Cards({ c, cards, reveal }: { c: SlideContent; cards: Card[]; reveal: number }) {
  const xs = [64, 347, 630];
  const dark = Math.min(cards.length, 3) - 1;
  return (
    <>
      <Heading c={c} />
      {cards.slice(0, 3).map((card, k) => {
        const isDark = k === dark && cards.length > 1;
        return (
          <div key={k} style={{ ...fade(k < reveal), ...groupMove(c, `cards.${k}`) }}>
            <div {...box(c, `cards.${k}`, { ...at(xs[k], 156, 266, 176), ...(isDark ? { background: BLACK, borderRadius: U(12), boxShadow: `0 ${U(8)} ${U(20)} rgba(0,0,0,.25)` } : cardBox) })} />
            <Disc c={c} k={k} x={xs[k] + 18} y={174} size={32} i={k} />
            <h3 data-path={`cards.${k}.title`} {...el(c, `cards.${k}.title`, { ...at(xs[k] + 18, 214, 232), ...text(16, MONT, isDark ? "#fff" : BLACK, 700) })}>{card.title}</h3>
            <p data-path={`cards.${k}.body`} {...el(c, `cards.${k}.body`, { ...at(xs[k] + 18, 242, 232, 80), ...text(13.5, OPEN, isDark ? "#EDEDED" : TEXT), lineHeight: 1.45 })}>{card.body}</p>
          </div>
        );
      })}
    </>
  );
}

function Checklists({ c, cards, reveal, showNote }: { c: SlideContent; cards: Card[]; reveal: number; showNote: boolean }) {
  const xs = [64, 488];
  return (
    <>
      <Heading c={c} />
      {cards.slice(0, 2).map((card, k) => (
        <div key={k} style={{ ...fade(k < reveal), ...groupMove(c, `cards.${k}`) }}>
          <div {...box(c, `cards.${k}`, { ...at(xs[k], 156, 407, 185), ...cardBox })} />
          <Disc c={c} k={k} x={xs[k] + 20} y={174} size={32} i={k === 0 ? 4 : 5} fill={k === 0 ? RED : BLACK} />
          <h3 data-path={`cards.${k}.title`} {...el(c, `cards.${k}.title`, { ...at(xs[k] + 62, 181, 330), ...text(16, MONT, BLACK, 700) })}>{card.title}</h3>
          {(card.items ?? []).slice(0, 4).map((it, j) => (
            <div key={j}>
              <div style={{ ...at(xs[k] + 20, 218 + j * 29.5, 14, 14), display: "grid", placeItems: "center" }}>
                <Check style={{ width: U(13), height: U(13) }} color={RED} strokeWidth={1.8} />
              </div>
              <p data-path={`cards.${k}.items`} {...el(c, `cards.${k}.items.${j}`, { ...at(xs[k] + 42, 215 + j * 29.5, 356), ...text(14.5) })}>{it}</p>
            </div>
          ))}
        </div>
      ))}
      {c.note && (
        <div style={{ ...fade(showNote), ...groupMove(c, "tip") }}>
          <div {...box(c, "tip", { ...at(64, 366, 832, 40), background: PANEL, borderRadius: U(20) })} />
          <div style={{ ...at(82, 376, 20, 20), display: "grid", placeItems: "center" }}>
            <Zap style={{ width: U(17), height: U(17) }} color={RED} strokeWidth={1.6} />
          </div>
          <p data-path="note" {...el(c, "note", { ...at(112, 376, 760), ...text(14, OPEN, BLACK, 700) })}>{c.note}</p>
        </div>
      )}
    </>
  );
}

function NumberedList({ c, cards, reveal }: { c: SlideContent; cards: Card[]; reveal: number }) {
  return (
    <>
      <Heading c={{ ...c, subtitle: undefined }} />
      {cards.slice(0, 5).map((card, k) => {
        const y = 130 + k * 64.3;
        return (
          <div key={k} style={{ ...fade(k < reveal), ...groupMove(c, `cards.${k}`) }}>
            <div {...box(c, `cards.${k}`, { ...at(64, y, 831, 55), ...cardBox })} />
            <p style={{ ...at(80, y + 5, 70), ...text(30, MONT, RED, 700), lineHeight: 1.1 }}>{String(k + 1).padStart(2, "0")}</p>
            <h3 data-path={`cards.${k}.title`} {...el(c, `cards.${k}.title`, { ...at(149, y + 8, 600), ...text(15, MONT, BLACK, 700) })}>{card.title}</h3>
            <p data-path={`cards.${k}.body`} {...el(c, `cards.${k}.body`, { ...at(149, y + 29, 620), ...text(12.5, OPEN, MUTED) })}>{card.body}</p>
            {card.tag && (
              <span style={{ position: "absolute", right: U(64 + 18), top: U(y + 16), background: PANEL, borderRadius: U(12), padding: `${U(3)} ${U(12)}`, ...text(11.5, OPEN, BLACK, 700) }}>
                {card.tag}
              </span>
            )}
          </div>
        );
      })}
    </>
  );
}

// ---------- scenes: slides that draw the idea and build up while the narrator talks ----------
//
// Each card is one step of the build-up. `reveal` can be a fraction (the video maker takes a few extra pictures between two whole
// numbers): card k is `prog(reveal, k)` of the way in, so lines draw, text types and boxes slide into place instead of just appearing.
// With the default reveal (everything) every card is fully in, so the editor and screenshots look finished.

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const prog = (reveal: number, k: number) => clamp01(reveal - k);
const TINT = `color-mix(in srgb, ${RED} 10%, #fff)`;
const TINT_LINE = `color-mix(in srgb, ${RED} 45%, #fff)`;
const MONO = `"DejaVu Sans Mono", "SF Mono", Menlo, Consolas, monospace`;

/** Slides a group of absolutely placed elements in while it fades. Once finished it adds nothing, so it never blocks clicks in the editor. */
function Enter({ p, dx = 0, dy = 14, children }: { p: number; dx?: number; dy?: number; children: ReactNode }) {
  if (p >= 1) return <div style={{ display: "contents" }}>{children}</div>;
  return <div style={{ position: "absolute", inset: 0, opacity: p, transform: `translate(${U(dx * (1 - p))}, ${U(dy * (1 - p))})` }}>{children}</div>;
}
/** The same for an item that sits in a column (it keeps its place while hidden, so nothing jumps). */
const enterFlow = (p: number, dy = 10): CSSProperties => (p >= 1 ? {} : { opacity: p, transform: `translateY(${U(dy * (1 - p))})` });
/** The part of a text that has been typed so far. */
const typed = (s: string, p: number) => (p >= 1 ? s : s.slice(0, Math.ceil(s.length * p)));

function Flow({ c, cards, reveal }: { c: SlideContent; cards: Card[]; reveal: number }) {
  const input = cards[0];
  const outs = cards.slice(1, 5);
  const h = 72, gap = 10, total = outs.length * h + Math.max(0, outs.length - 1) * gap, top = 150 + (320 - total) / 2;
  const bars = [170, 140, 186, 118, 160, 132, 180, 124, 150];
  return (
    <>
      <Heading c={c} />
      {input && (
        <Enter p={prog(reveal, 0)} dy={10}>
          <div data-focus={0} {...box(c, "cards.0", { ...at(64, 150, 250, 320), ...cardBox, transform: "rotate(-1deg)" })} />
          <h3 data-path="cards.0.title" {...el(c, "cards.0.title", { ...at(84, 168, 212), ...text(19, MONT, BLACK, 700) })}>{input.title}</h3>
          {bars.map((w, i) => (
            <div key={i} style={{ ...at(84, 204 + i * 22, 8, 8), background: i % 3 === 2 ? RED : BLACK, borderRadius: "50%" }}>
              <div style={{ ...at(16, 1, w * 0.85, 6), background: LINE, borderRadius: U(3) }} />
            </div>
          ))}
          {input.body && <p data-path="cards.0.body" {...el(c, "cards.0.body", { ...at(84, 408, 212), ...text(14.5, OPEN, MUTED) })}>{input.body}</p>}
        </Enter>
      )}
      {outs.length > 0 && (
        <svg viewBox="0 0 960 540" style={{ position: "absolute", left: 0, top: 0, width: "100%", height: "100%", overflow: "visible" }} aria-hidden>
          {outs.map((_, i) => {
            const p = prog(reveal, i + 1);
            const y = top + i * (h + gap) + h / 2;
            return <path key={i} d={`M 314 310 C 392 310, 392 ${y}, 470 ${y}`} pathLength={1} fill="none" stroke={RED} strokeWidth={2.5} strokeLinecap="round" strokeDasharray={1} strokeDashoffset={1 - p} opacity={p > 0 ? 1 : 0} />;
          })}
        </svg>
      )}
      {outs.map((card, i) => {
        const k = i + 1, y = top + i * (h + gap);
        return (
          <Enter key={k} p={prog(reveal, k)} dx={24} dy={0}>
            <div data-focus={k} {...box(c, `cards.${k}`, { ...at(470, y, 426, h), ...cardBox })} />
            <div style={{ ...at(484, y + h / 2 - 17, 34, 34), background: RED, borderRadius: "50%", display: "grid", placeItems: "center" }}>
              <p style={{ ...text(17, MONT, "#fff", 700), lineHeight: 1 }}>{k}</p>
            </div>
            <h3 data-path={`cards.${k}.title`} {...el(c, `cards.${k}.title`, { ...at(532, y + 10, 350), ...text(20, MONT, BLACK, 700) })}>{card.title}</h3>
            <p data-path={`cards.${k}.body`} {...el(c, `cards.${k}.body`, { ...at(532, y + 40, 350), ...text(15, OPEN, MUTED) })}>{card.body}</p>
          </Enter>
        );
      })}
    </>
  );
}

/** Which column a card belongs to: its tag says "without" or "with"; with no clear tag the cards alternate. */
function sideOf(card: Card, i: number): "without" | "with" {
  const t = (card.tag ?? "").toLowerCase();
  if (t.includes("without")) return "without";
  if (t.includes("with")) return "with";
  return i % 2 === 0 ? "without" : "with";
}

function Compare({ c, cards, reveal }: { c: SlideContent; cards: Card[]; reveal: number }) {
  const slots = { without: 0, with: 0 };
  const xs = { without: 64, with: 496 };
  const h = 62, gap = 8;
  return (
    <>
      <Heading c={c} />
      <p style={{ ...at(xs.without, 140, 400), ...text(24, MONT, BLACK, 700) }}>Without</p>
      <p style={{ ...at(xs.with, 140, 400), ...text(24, MONT, RED, 700) }}>With</p>
      {cards.slice(0, 8).map((card, k) => {
        const side = sideOf(card, k);
        const slot = slots[side]++;
        if (slot > 3) return null;
        const y = 184 + slot * (h + gap), x = xs[side];
        const base: CSSProperties = side === "with" ? { ...cardBox, background: TINT, border: `${U(1)} solid ${TINT_LINE}` } : cardBox;
        return (
          <Enter key={k} p={prog(reveal, k)} dx={side === "with" ? 18 : -18} dy={0}>
            <div data-focus={k} {...box(c, `cards.${k}`, { ...at(x, y, 400, h), ...base })} />
            <p data-path={`cards.${k}.title`} {...el(c, `cards.${k}.title`, { ...at(x + 18, y, 366, h), ...text(16.5), lineHeight: 1.25, display: "flex", alignItems: "center" })}>{card.title}</p>
          </Enter>
        );
      })}
    </>
  );
}

function Command({ c, cards, reveal }: { c: SlideContent; cards: Card[]; reveal: number }) {
  return (
    <>
      <Heading c={c} />
      <div style={{ ...at(64, 140, 832, 330), background: BLACK, borderRadius: U(14), boxShadow: SHADOW_CSS.strong }} />
      {[0, 1, 2].map((i) => <span key={i} style={{ ...at(84 + i * 18, 156, 10, 10), background: "rgba(255,255,255,.28)", borderRadius: "50%" }} />)}
      <div style={{ ...at(88, 184, 784), display: "grid", gap: U(14), alignContent: "start" }}>
        {cards.slice(0, 4).map((card, k) => {
          const p = prog(reveal, k);
          const body = card.body ?? "";
          return (
            <div key={k} data-focus={k} style={enterFlow(Math.min(1, p * 3), 8)}>
              {card.title && <p data-path={`cards.${k}.title`} {...el(c, `cards.${k}.title`, { ...text(15, OPEN, PINK), marginBottom: U(4) })}>{card.title}</p>}
              <p data-path={`cards.${k}.body`} {...el(c, `cards.${k}.body`, { ...text(20, MONO, "#fff"), lineHeight: 1.4, whiteSpace: "pre-wrap", overflowWrap: "anywhere" })}>
                <span style={{ color: RED, marginRight: U(10) }}>{">"}</span>
                {typed(body, p)}
                {p > 0 && p < 1 && <span style={{ display: "inline-block", width: U(11), height: U(20), background: "#fff", marginLeft: U(2), verticalAlign: "text-bottom" }} />}
              </p>
            </div>
          );
        })}
      </div>
    </>
  );
}

function Chat({ c, cards, reveal }: { c: SlideContent; cards: Card[]; reveal: number }) {
  return (
    <>
      <Heading c={c} />
      <div style={{ ...at(64, 140, 832, 330), background: PANEL, borderRadius: U(14), border: `${U(1)} solid ${LINE}` }} />
      <div style={{ ...at(88, 160, 784, 296), display: "flex", flexDirection: "column", gap: U(14), overflow: "hidden" }}>
        {cards.slice(0, 4).map((card, k) => {
          const p = prog(reveal, k);
          if (k % 2 === 0) {
            return (
              <div key={k} data-focus={k} style={{ alignSelf: "flex-end", maxWidth: U(600), background: BLACK, borderRadius: U(20), padding: `${U(14)} ${U(24)}`, ...enterFlow(Math.min(1, p * 3), 6) }}>
                <p data-path={`cards.${k}.body`} {...el(c, `cards.${k}.body`, text(20, OPEN, "#fff"))}>{typed(card.body ?? "", p)}{p > 0 && p < 1 ? "▌" : ""}</p>
              </div>
            );
          }
          return (
            <div key={k} data-focus={k} style={{ alignSelf: "flex-start", maxWidth: U(700), ...cardBox, borderLeft: `${U(4)} solid ${RED}`, padding: `${U(12)} ${U(18)}`, ...enterFlow(p, 12) }}>
              {card.title && <h3 data-path={`cards.${k}.title`} {...el(c, `cards.${k}.title`, { ...text(18, MONT, BLACK, 700), marginBottom: U(4) })}>{card.title}</h3>}
              {card.body && <p data-path={`cards.${k}.body`} {...el(c, `cards.${k}.body`, text(16.5))}>{card.body}</p>}
              {(card.items ?? []).slice(0, 4).map((it, j) => (
                <p key={j} data-path={`cards.${k}.items`} {...el(c, `cards.${k}.items.${j}`, { ...text(16), marginTop: U(5), display: "flex", gap: U(8), alignItems: "baseline" })}>
                  <span style={{ width: U(7), height: U(7), borderRadius: "50%", background: RED, flex: "none", transform: `translateY(${U(-1)})` }} />{it}
                </p>
              ))}
            </div>
          );
        })}
      </div>
    </>
  );
}

// ---------- looks: other ways of drawing a design (lib/looks.ts) ----------

/** "flow" as a line with numbered stops, for results that happen in order. Card 0 is where the line starts. */
function Timeline({ c, cards, reveal }: { c: SlideContent; cards: Card[]; reveal: number }) {
  const input = cards[0];
  const outs = cards.slice(1, 5);
  const col = 832 / outs.length, y = 236;
  return (
    <>
      <Heading c={c} />
      <div style={{ ...at(64, y - 3, 832, 6), background: LINE, borderRadius: U(3) }} />
      {input && (
        <Enter p={prog(reveal, 0)} dy={10}>
          <div data-focus={0} {...box(c, "cards.0", { ...at(64, 146, 832, 54), background: PANEL, borderRadius: U(27) })} />
          <p data-path="cards.0.title" {...el(c, "cards.0.title", { ...at(88, 160, 300), ...text(18, MONT, BLACK, 700) })}>{input.title}</p>
          {input.body && <p data-path="cards.0.body" {...el(c, "cards.0.body", { ...at(400, 163, 472), ...text(14.5, OPEN, MUTED), textAlign: "right" })}>{input.body}</p>}
        </Enter>
      )}
      {outs.map((card, i) => {
        const k = i + 1, p = prog(reveal, k), x = 64 + i * col;
        return (
          <Enter key={k} p={p} dx={-14} dy={0}>
            <div style={{ ...at(x, y - 3, i === outs.length - 1 ? col / 2 : col, 6), background: RED }} />
            <div style={{ ...at(x + col / 2 - 21, y - 21, 42, 42), background: RED, borderRadius: "50%", display: "grid", placeItems: "center" }}>
              <p style={{ ...text(19, MONT, "#fff", 700), lineHeight: 1 }}>{k}</p>
            </div>
            <div data-focus={k} {...box(c, `cards.${k}`, { ...at(x + 8, 280, col - 16, 170), ...cardBox })} />
            <h3 data-path={`cards.${k}.title`} {...el(c, `cards.${k}.title`, { ...at(x + 20, 298, col - 40), ...text(18, MONT, BLACK, 700), textAlign: "center" })}>{card.title}</h3>
            <p data-path={`cards.${k}.body`} {...el(c, `cards.${k}.body`, { ...at(x + 20, 362, col - 40), ...text(14.5, OPEN, MUTED), textAlign: "center" })}>{card.body}</p>
          </Enter>
        );
      })}
    </>
  );
}

/** "compare" as replacements: the old line appears, then it is crossed out and the better one arrives under it. */
function Crossout({ c, cards, reveal }: { c: SlideContent; cards: Card[]; reveal: number }) {
  const olds = cards.map((card, k) => ({ card, k })).filter(({ card }, i) => sideOf(card, i) === "without");
  const news = cards.map((card, k) => ({ card, k })).filter(({ card }, i) => sideOf(card, i) === "with");
  const rowH = 104, top = 150 + (318 - olds.length * rowH) / 2;
  return (
    <>
      <Heading c={c} />
      {olds.map((old, i) => {
        const next = news[i], y = top + i * rowH;
        const struck = next != null && prog(reveal, next.k) > 0;
        return (
          <div key={i}>
            <Enter p={prog(reveal, old.k)} dx={-18} dy={0}>
              <p data-focus={old.k} data-path={`cards.${old.k}.title`} {...el(c, `cards.${old.k}.title`, { ...at(72, y + 4, 816), ...text(18, OPEN, MUTED), lineHeight: 1.3 })}>
                <span style={struck ? { textDecoration: "line-through", textDecorationColor: RED, textDecorationThickness: U(3) } : undefined}>{old.card.title}</span>
              </p>
            </Enter>
            {next && (
              <Enter p={prog(reveal, next.k)} dx={-18} dy={0}>
                <div data-focus={next.k} {...box(c, `cards.${next.k}`, { ...at(64, y + 34, 832, 54), ...cardBox, background: TINT, border: `${U(1)} solid ${TINT_LINE}` })} />
                <p data-path={`cards.${next.k}.title`} {...el(c, `cards.${next.k}.title`, { ...at(84, y + 34, 792, 54), ...text(20, MONT, BLACK, 700), lineHeight: 1.25, display: "flex", alignItems: "center" })}>{next.card.title}</p>
              </Enter>
            )}
          </div>
        );
      })}
    </>
  );
}

/** "steps" with the whole path visible and faint; each step lights up when the voice reaches it. */
function LitSteps({ c, cards, reveal }: { c: SlideContent; cards: Card[]; reveal: number }) {
  const rows = cards.slice(0, 5);
  const h = 56, gap = 8, top = 150 + (320 - rows.length * h - (rows.length - 1) * gap) / 2;
  return (
    <>
      <Heading c={c} />
      {rows.map((card, k) => {
        const y = top + k * (h + gap), p = prog(reveal, k);
        return (
          <div key={k} style={{ ...(p >= 1 ? {} : { opacity: 0.4 + 0.6 * p }), ...groupMove(c, `cards.${k}`) }}>
            <div data-focus={k} {...box(c, `cards.${k}`, { ...at(64, y, 832, h), ...cardBox })} />
            <div style={{ ...at(80, y + h / 2 - 17, 34, 34), background: RED, borderRadius: "50%", display: "grid", placeItems: "center" }}>
              <p style={{ ...text(17, MONT, "#fff", 700), lineHeight: 1 }}>{k + 1}</p>
            </div>
            <p data-path={`cards.${k}.body`} {...el(c, `cards.${k}.body`, { ...at(132, y, 746, h), ...text(16.5), lineHeight: 1.3, display: "flex", alignItems: "center" })}>{card.body || card.title}</p>
          </div>
        );
      })}
    </>
  );
}
