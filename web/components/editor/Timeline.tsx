import { useRef, useState, type PointerEvent } from "react";
import { Minus, Plus, AudioLines, Film, Sparkles, Music2 } from "lucide-react";
import type { Chapter, Cut } from "@/lib/cut";
import { musicSettings } from "@/lib/music";
import { tc } from "@/lib/timing";
import { motionFor, treatments } from "@/lib/motion";
import Slide from "../slide/Slide";

export type Span = { from: number; to: number };
type Props = {
  chapters: Chapter[]; cut: Cut; index: number; time: number; duration: number;
  seek: (time: number) => void; select: (i: number, range: Span) => void; range?: Span; locked: boolean;
};

export default function Timeline({ chapters, cut, index, time, duration, seek, select, range, locked }: Props) {
  const [zoom, setZoom] = useState(1);
  const [drag, setDrag] = useState<Span>();
  const anchor = useRef<{ index: number; time: number } | null>(null);
  const point = (e: PointerEvent) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return Math.min(duration, Math.max(0, (e.clientX - rect.left) / rect.width * duration));
  };
  const span = (e: PointerEvent) => {
    const a = anchor.current!;
    const chapter = chapters[a.index];
    const b = Math.max(chapter.start, Math.min(chapter.end!, point(e)));
    return { from: Math.min(a.time, b), to: Math.max(a.time, b) };
  };
  const area = drag ?? range;
  const pct = (t: number) => t * 100 / duration + "%";
  const step = Math.max(1, Math.ceil(duration / (12 * zoom)));
  const ticks = Math.ceil(duration / step);
  const track = musicSettings(cut.settings);
  const outro = chapters.at(-1)!.end!;
  return <section className="tracks" aria-label="Scene timeline">
    <div className="bar">
      <strong>Timeline</strong>
      <span className="timeline-hint">Drag on the waveform to select a passage</span>
      <span className="track-scroll-hint">Scroll for more</span>
      <div className="timeline-zoom" role="group" aria-label="Timeline zoom">
        <button aria-label="Zoom out" disabled={zoom === 1} onClick={() => setZoom(zoom - 1)}><Minus size={15}/></button>
        <span>{zoom}×</span>
        <button aria-label="Zoom in" disabled={zoom === 6} onClick={() => setZoom(zoom + 1)}><Plus size={15}/></button>
      </div>
    </div>
    <div className="lanes" data-music={track.music}>
      <div className="keys" aria-hidden><Film/><AudioLines/><Sparkles/>{track.music && <Music2/>}</div>
      <div className="scroll" role="region" aria-label="Timeline tracks" tabIndex={0}>
        <div className="strip" style={{ width: 100 * zoom + "%", minWidth: zoom * Math.max(450, chapters.length * 120) }}>
          <div className="ruler">{Array.from({ length: ticks }, (_, i) => <span key={i} style={{ width: pct(step) }}>{tc(i * step)}</span>)}</div>
          <input aria-label="Playhead" type="range" disabled={locked} min={0} max={duration} step={.01}
            value={time} onChange={e => seek(+e.target.value)}/>
          {chapters.map((c, i) => <button key={i} className="clip" aria-label={`Scene ${i + 1} ${cut.sections[i].heading}`}
            disabled={locked} aria-pressed={i === index} style={{ left: pct(c.start), width: pct(c.end! - c.start) }}
            onClick={() => seek(c.start + Math.min(.5, (c.end! - c.start) / 2))}>
            <Slide beat={Infinity} content={cut.sections[i]} page={i + 1} theme={cut.theme}/>
            <b>{i + 1} · {(c.end! - c.start).toFixed(1)}s</b>
          </button>)}
          {outro < duration && <div className="outro" style={{ left: pct(outro) }}>Closing card</div>}
          <div className="wave" onPointerDown={e => {
            if (locked || !e.isPrimary || e.button !== 0) return;
            const t = point(e);
            const i = chapters.findIndex(c => c.start <= t && c.end! > t);
            if (i === -1) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            anchor.current = { index: i, time: t };
            seek(t);
          }} onPointerMove={e => { if (anchor.current) setDrag(span(e)); }}
          onPointerCancel={() => { anchor.current = null; setDrag(undefined); }}
          onPointerUp={e => {
            if (!anchor.current) return;
            const region = span(e);
            if (region.to - region.from > .05) select(anchor.current.index, region);
            anchor.current = null;
            setDrag(undefined);
          }}>
            {chapters.map((c, i) => <svg key={i} preserveAspectRatio="none" viewBox="0 -100 320 200"
              style={{ left: pct(c.speech ?? c.start), width: pct((c.stop ?? c.end!) - (c.speech ?? c.start)) }}>
              <path stroke="currentColor" strokeWidth=".84" d={c.peaks?.map((v, n) => `M${n} -${v} V${v}`).join(" ")}/>
            </svg>)}
            {area && <i style={{ left: pct(area.from), width: pct(area.to - area.from) }}/>}
          </div>
          <div className="fx">{cut.sections.map((s, i) => <span key={i} style={{ left: pct(chapters[i].start), width: pct(chapters[i].end! - chapters[i].start) }}>
            {[motionFor(s) !== "classic" && treatments[motionFor(s)], s.cue && s.cue !== "none" && s.cue,
              s.beatSound && s.beatSound !== "none" && motionFor(s) !== "classic" && "↻ " + s.beatSound].filter(Boolean).join(" · ") || "–"}</span>)}</div>
          {track.music && <div className="music-lane">Studio music · {track.musicLevel}%</div>}
          <div className="needle" style={{ left: pct(time) }}/>
        </div>
      </div>
    </div>
  </section>;
}
