import type { CSSProperties, ReactNode } from "react";
import { Check, CheckCircle2, Lightbulb, Search, Star, Users, Zap } from "lucide-react";
import type { Card, SlideContent } from "@/lib/designs";

/*
 * The Found42 slide, drawn in HTML. The template is 960 x 540 pt, so every number below is in template points
 * and scales with the slide's width (container query units). The same component is used by the editor preview
 * and, later, by the video worker, which screenshots it at 1920 x 1080 for each reveal state.
 */

const RED = "#C42323", BLACK = "#000000", PANEL = "#F2F2F2", TEXT = "#333333", MUTED = "#6B6B6B", PINK = "#E7A0A0", LINE = "#E6E6E6";
const MONT = "var(--font-montserrat), 'Montserrat', sans-serif";
const OPEN = "var(--font-opensans), 'Open Sans', sans-serif";
const U = (n: number) => `calc(${n} * var(--u))`;
const at = (x: number, y: number, w?: number, h?: number): CSSProperties => ({
  position: "absolute", left: U(x), top: U(y), width: w == null ? undefined : U(w), height: h == null ? undefined : U(h),
});
const text = (size: number, font = OPEN, color = TEXT, weight = 400): CSSProperties => ({
  fontFamily: font, fontSize: U(size), color, fontWeight: weight, lineHeight: 1.35, margin: 0,
});
const fade = (on: boolean): CSSProperties => ({ opacity: on ? 1 : 0, transition: "opacity .35s ease" });
const cardBox: CSSProperties = { background: "#fff", border: `${U(1)} solid ${LINE}`, borderRadius: U(12), boxShadow: `0 ${U(4)} ${U(14)} rgba(0,0,0,.08)` };

const ICONS = [Lightbulb, Search, Users, CheckCircle2, Star, Zap];
const Icon = ({ i, size, color = "#fff" }: { i: number; size: number; color?: string }) => {
  const I = ICONS[i % ICONS.length];
  return <I style={{ width: U(size), height: U(size) }} color={color} strokeWidth={1.6} />;
};
const Disc = ({ x, y, size, i, fill = RED }: { x: number; y: number; size: number; i: number; fill?: string }) => (
  <div style={{ ...at(x, y, size, size), background: fill, borderRadius: "50%", display: "grid", placeItems: "center" }}>
    <Icon i={i} size={size * 0.5} />
  </div>
);

export type SlideProps = {
  content: SlideContent;
  reveal?: number; // how many cards are visible (default: all)
  showNote?: boolean; // default true
  page?: number;
  className?: string;
};

export default function Slide({ content, reveal = Infinity, showNote = true, page = 1, className }: SlideProps) {
  const cards = content.cards ?? [];
  let body: ReactNode;
  let footer = true;
  switch (content.design) {
    case "cover": body = <Cover c={content} />; footer = false; break;
    case "columns": body = <Columns c={content} cards={cards} reveal={reveal} />; break;
    case "steps": body = <Steps c={content} cards={cards} reveal={reveal} />; break;
    case "cards": body = <Cards c={content} cards={cards} reveal={reveal} />; break;
    case "checklists": body = <Checklists c={content} cards={cards} reveal={reveal} showNote={showNote} />; break;
    case "numbered-list": body = <NumberedList c={content} cards={cards} reveal={reveal} />; break;
    default: body = <Bullets c={content} />;
  }
  return (
    <div style={{ containerType: "inline-size" }} className={className}>
      <div
        style={{ ["--u" as string]: "calc(100cqw / 960)", position: "relative", width: "100%", aspectRatio: "16 / 9", overflow: "hidden", background: "#fff" } as CSSProperties}
      >
        {body}
        {footer && <Footer page={page} />}
      </div>
    </div>
  );
}

function Wordmark({ size, light = true }: { size: number; light?: boolean }) {
  return (
    <span style={{ ...text(size, light ? MONT : OPEN, BLACK, light ? 300 : 400), letterSpacing: light ? "0.01em" : 0, lineHeight: 1 }}>
      FOUND<span style={{ color: RED }}>42</span>
    </span>
  );
}

function Footer({ page }: { page: number }) {
  return (
    <>
      <div style={{ ...at(0, 480, 960, 60), background: "#fff" }} />
      <div style={{ ...at(0, 480, 960, 1), background: LINE }} />
      <div style={at(64, 500)}><Wordmark size={15} light={false} /></div>
      <p style={{ ...at(210, 502), ...text(12, OPEN, MUTED) }}>Confidential &amp; Proprietary • Found42 © 2026</p>
      <p style={{ ...at(842, 502, 54), ...text(12, OPEN, BLACK), textAlign: "right" }}>{page}</p>
    </>
  );
}

function Heading({ c, light, width = 856, x = 64, y = 64 }: { c: SlideContent; light?: boolean; width?: number; x?: number; y?: number }) {
  return (
    <div style={at(x, y, width)}>
      <h2 data-path="heading" style={{ ...text(32, MONT, light ? "#fff" : BLACK, 700), lineHeight: 1.15 }}>{c.heading}</h2>
      {c.subtitle && <p data-path="subtitle" style={{ ...text(16, OPEN, light ? PINK : MUTED), marginTop: U(9) }}>{c.subtitle}</p>}
    </div>
  );
}

function Cover({ c }: { c: SlideContent }) {
  const words = c.heading.trim().split(/\s+/);
  const last = words.length > 1 ? words.pop() : null;
  return (
    <>
      <div style={at(24, 28)}><Wordmark size={34} /></div>
      <h1 data-path="heading" style={{ ...at(64, 150, 560), ...text(44, MONT, BLACK, 700), lineHeight: 1.12 }}>
        {last ? (<>{words.join(" ")}<br /><span style={{ color: RED }}>{last}</span></>) : c.heading}
      </h1>
      {(c.subtitle || c.points?.[0]) && (
        <p data-path="subtitle" style={{ ...at(64, 300, 520), ...text(17, MONT, TEXT, 400) }}>{c.subtitle || c.points?.[0]}</p>
      )}
    </>
  );
}

function Bullets({ c }: { c: SlideContent }) {
  return (
    <>
      <Heading c={c} />
      <ul style={{ ...at(64, 150, 800), margin: 0, padding: 0, listStyle: "none", display: "grid", gap: U(14) }}>
        {(c.points ?? []).slice(0, 5).map((p, i) => (
          <li key={i} data-path="points" style={{ ...text(18), display: "flex", gap: U(12), alignItems: "baseline" }}>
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
          <Disc x={xs[k]} y={100} size={48} i={k} />
          <h3 data-path={`cards.${k}.title`} style={{ ...at(xs[k], 160, 247), ...text(17, MONT, BLACK, 700) }}>{card.title}</h3>
          {(card.items ?? []).slice(0, 3).map((it, j) => (
            <div key={j}>
              <span style={{ ...at(xs[k], 202 + j * 85, 6, 6), background: RED, borderRadius: "50%" }} />
              <p data-path={`cards.${k}.items`} style={{ ...at(xs[k] + 14, 196 + j * 85, 232), ...text(13.5), lineHeight: 1.45 }}>{it}</p>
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
            <p data-path={`cards.${k}.body`} style={{ ...at(x + 44, y, 218, 100), ...text(14.5), lineHeight: 1.4 }}>{card.body || card.title}</p>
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
          <div key={k} style={fade(k < reveal)}>
            <div style={{ ...at(xs[k], 156, 266, 176), ...(isDark ? { background: BLACK, borderRadius: U(12), boxShadow: `0 ${U(8)} ${U(20)} rgba(0,0,0,.25)` } : cardBox) }} />
            <Disc x={xs[k] + 18} y={174} size={32} i={k} />
            <h3 data-path={`cards.${k}.title`} style={{ ...at(xs[k] + 18, 214, 232), ...text(16, MONT, isDark ? "#fff" : BLACK, 700) }}>{card.title}</h3>
            <p data-path={`cards.${k}.body`} style={{ ...at(xs[k] + 18, 242, 232, 80), ...text(13.5, OPEN, isDark ? "#EDEDED" : TEXT), lineHeight: 1.45 }}>{card.body}</p>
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
        <div key={k} style={fade(k < reveal)}>
          <div style={{ ...at(xs[k], 156, 407, 185), ...cardBox }} />
          <Disc x={xs[k] + 20} y={174} size={32} i={k === 0 ? 4 : 5} fill={k === 0 ? RED : BLACK} />
          <h3 data-path={`cards.${k}.title`} style={{ ...at(xs[k] + 62, 181, 330), ...text(16, MONT, BLACK, 700) }}>{card.title}</h3>
          {(card.items ?? []).slice(0, 4).map((it, j) => (
            <div key={j}>
              <div style={{ ...at(xs[k] + 20, 218 + j * 29.5, 14, 14), display: "grid", placeItems: "center" }}>
                <Check style={{ width: U(13), height: U(13) }} color={RED} strokeWidth={1.8} />
              </div>
              <p data-path={`cards.${k}.items`} style={{ ...at(xs[k] + 42, 215 + j * 29.5, 356), ...text(14.5) }}>{it}</p>
            </div>
          ))}
        </div>
      ))}
      {c.note && (
        <div style={fade(showNote)}>
          <div style={{ ...at(64, 366, 832, 40), background: PANEL, borderRadius: U(20) }} />
          <div style={{ ...at(82, 376, 20, 20), display: "grid", placeItems: "center" }}>
            <Zap style={{ width: U(17), height: U(17) }} color={RED} strokeWidth={1.6} />
          </div>
          <p data-path="note" style={{ ...at(112, 376, 760), ...text(14, OPEN, BLACK, 700) }}>{c.note}</p>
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
          <div key={k} style={fade(k < reveal)}>
            <div style={{ ...at(64, y, 831, 55), ...cardBox }} />
            <p style={{ ...at(80, y + 5, 70), ...text(30, MONT, RED, 700), lineHeight: 1.1 }}>{String(k + 1).padStart(2, "0")}</p>
            <h3 data-path={`cards.${k}.title`} style={{ ...at(149, y + 8, 600), ...text(15, MONT, BLACK, 700) }}>{card.title}</h3>
            <p data-path={`cards.${k}.body`} style={{ ...at(149, y + 29, 620), ...text(12.5, OPEN, MUTED) }}>{card.body}</p>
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
