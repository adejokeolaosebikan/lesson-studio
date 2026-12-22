"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronLeft, ChevronRight, Pause, Play, Redo2, Undo2, SkipBack, SkipForward } from "lucide-react";
import { useRouter } from "next/navigation";
import { saveCut, exportCut } from "@/app/editor/actions";
import { passage, type Chapter, type Cut, type Scene } from "@/lib/cut";
import { slideTimecodes, tc } from "@/lib/timing";
import { draftBeat } from "@/lib/motion";
import Slide from "../slide/Slide";
import { useUnsavedWarning } from "../useAutosave";
import Timeline, { type Span } from "./Timeline";
import VoicePanel from "./VoicePanel";
import Inspector, { tabs, type Tab } from "./Inspector";
import "./editor.css";

type Props = {
  lesson: string; video: string; url: string; audition: boolean; source: Cut; initial: Cut; chapters: Chapter[];
  revision: number; seconds: number;
};

function SceneWords({ words, time, locked, editing, pause, select }: {
  words: NonNullable<Chapter["words"]>; time: number; locked: boolean; editing: boolean;
  pause: () => void; select: (range: Span) => void;
}) {
  const [start, setStart] = useState<number | "pick" | null>(null);
  return <details className="word-selection" hidden={editing}>
    <summary>Spoken words</summary>
    {words.length > 1 && <button type="button" disabled={locked} onClick={() => {
      if (start === null) pause();
      setStart(start === null ? "pick" : null);
    }}>
      {start === null ? "Select range" : "Cancel range"}
    </button>}
    {start !== null && <p role="status">{start === "pick" ? "Choose the first word." : "Choose the other end of the range."}</p>}
    <div className="words">
      {words.map((word, i) => <button key={i} type="button" disabled={locked} aria-current={time >= word.start && time < word.end}
        aria-pressed={start === null ? undefined : i === start} onClick={() => {
          if (start === "pick") return setStart(i);
          const first = typeof start === "number" ? Math.min(i, start) : i;
          const last = typeof start === "number" ? Math.max(i, start) : i;
          setStart(null);
          select({ from: words[first].start, to: words[last].end });
        }}>{word.text}</button>)}
    </div>
  </details>;
}

export default function Editor({ lesson, video, url, audition, initial, source, revision, chapters, seconds }: Props) {
  const player = useRef<HTMLVideoElement>(null);
  const inspector = useRef<HTMLElement>(null);
  const rangeTrigger = useRef<HTMLElement | null>(null);
  const [cut, setCut] = useState(initial);
  const [saved, setSaved] = useState({ cut: initial, revision });
  const [past, setPast] = useState<Cut[]>([]);
  const [future, setFuture] = useState<Cut[]>([]);
  const [time, setTime] = useState(0);
  const [length, setLength] = useState(seconds);
  const [tab, setTab] = useState<Tab>("Voice");
  const [range, setRange] = useState<Span>();
  const [playing, setPlaying] = useState(false);
  const [showDraft, setShowDraft] = useState(false);
  const [locked, lock] = useState(false);
  const [notice, notify] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const review = `/lessons/${lesson}?step=review`;
  const dirty = JSON.stringify(saved.cut) !== JSON.stringify(cut);
  useUnsavedWarning(dirty || locked || !!range);
  const original = source.sections;
  const estimates = slideTimecodes(original, source.settings.speed);
  const duration = length || estimates.at(-1)!.end;
  const tracks = original.map((_, i) => {
    if (chapters.length === original.length) return { ...chapters[i], end: chapters[i].end ?? chapters[i+1]?.start ?? duration };
    const scale = duration / estimates.at(-1)!.end;
    return { start: estimates[i].start * scale, end: estimates[i].end * scale, voice: "", estimated: true };
  }) as Chapter[];
  const index = Math.max(0, tracks.findLastIndex(c => c.start <= time));
  const closing = time >= tracks.at(-1)!.end!;
  const scene = cut.sections[index];
  const chapter = tracks[index];
  const selection = range ? passage(scene.narration, chapter, range.from, range.to) ?? undefined : undefined;
  const pause = () => player.current?.pause();
  // The original supplies the audio clock. Video timeupdate events alone are too
  // infrequent for a smooth preview of a half-second animation.
  useEffect(() => {
    if (!playing || !showDraft) return;
    let request: number;
    const frame = () => {
      if (player.current) setTime(player.current.currentTime);
      request = requestAnimationFrame(frame);
    };
    request = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(request);
  }, [playing, showDraft]);
  const frozen = locked || pending || !!selection;

  function seek(t: number) {
    if (frozen) return;
    pause();
    setTime(t);
    setRange(undefined);
    notify("");
    if (player.current) player.current.currentTime = t;
  }
  function go(i: number) { seek(tracks[i].start + Math.min(.5, (tracks[i].end! - tracks[i].start) / 2)); }
  function select(i: number, span: Span) {
    if (frozen) return;
    seek(span.from);
    setTab("Voice");
    setShowDraft(false);
    if (cut.sections[i].narration !== original[i].narration) notify("The draft text has changed. Select words in Narration or export to refresh timing.");
    else if (!passage(original[i].narration, tracks[i], span.from, span.to)) notify("No timed words here. Select a spoken line or edit Narration.");
    else {
      rangeTrigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setRange(span);
    }
  }

  function clearSelection() {
    if (!range) return;
    setRange(undefined);
    requestAnimationFrame(() => {
      const trigger = rangeTrigger.current;
      if (trigger && trigger !== document.body && trigger.isConnected) trigger.focus();
      else {
        const words = inspector.current?.querySelector<HTMLElement>(".word-selection summary");
        const narration = inspector.current?.querySelector("textarea");
        (words ?? narration)?.focus();
      }
    });
  }

  function update(next: Cut) {
    pause();
    notify("");
    setPast([...past.slice(-39), cut]);
    setFuture([]);
    setCut(next);
  }
  const patch = (change: Partial<Scene>) => update({
    ...cut, sections: cut.sections.map((s, i) => i === index ? { ...s, ...change } : s),
  });
  function save(render: boolean) {
    pause();
    notify("");
    start(async () => {
      try {
        let version = saved.revision;
        if (dirty || !version) {
          const result = await saveCut(lesson, video, version, cut);
          if (!result.revision) return notify(result.error ?? "Couldn’t save draft.");
          version = result.revision;
          setSaved({ revision: version, cut });
        }
        if (render) {
          const error = await exportCut(lesson, video, version);
          if (error) return notify(error);
          router.push(review);
        }
      } catch { notify("Connection failed. Check Review before trying again."); }
    });
  }
  function play() {
    const el = player.current;
    if (!el) return;
    if (!el.paused) return pause();
    document.querySelectorAll("audio").forEach(audio => audio.pause());
    void el.play().catch(() => notify("Can’t play this video. Return to Review and retry."));
  }
  const next = index < tracks.length - 1;
  const progress = Math.min(1, (time - chapter.start) / Math.max(.1, chapter.end! - chapter.start));
  const motion = scene.ease === "linear" ? progress : progress ** 2 * (3 - 2 * progress);
  const shake = scene.shake ?? 0;
  return <main className="cut" onPlayCapture={e => {
    if (e.target instanceof HTMLAudioElement) {
      pause();
      document.querySelectorAll("audio").forEach(el => { if (el !== e.target) el.pause(); });
    }
  }}>
    <header>
      <Link href={review} className="back"><ArrowLeft size={16} aria-hidden /> Review</Link>
      <h1 title={cut.title}>{cut.title}</h1>
      <span className="status" role="status" data-dirty={dirty}>
        {pending ? "Working…" : dirty ? "Unsaved" : saved.revision ? "Draft saved" : "Original"}
      </span>
      <div className="toolbar-actions">
        <div className="history row">
          <button aria-label="Undo" disabled={frozen || !past.length} onClick={() => {
            setCut(past.at(-1)!); setPast(past.slice(0,-1)); setFuture([cut, ...future]);
          }}><Undo2 size={16}/></button>
          <button aria-label="Redo" disabled={frozen || !future.length} onClick={() => {
            setCut(future[0]); setPast([...past, cut]); setFuture(future.slice(1));
          }}><Redo2 size={16}/></button>
        </div>
        <button disabled={frozen || !dirty} onClick={() => save(false)}>Save draft</button>
        <button className="primary" aria-label="Export new video" disabled={frozen} onClick={() => save(true)}>
          <span className="export-full">Export new video</span><span className="export-short">Export</span>
        </button>
      </div>
    </header>
    {notice && <p role="alert">{notice}</p>}
    <div className="bench">
      <div className="desk">
        <div className="monitor">
          <video ref={player} onLoadedData={e => setTime(e.currentTarget.currentTime)} aria-label="Original video" src={`${url}#t=0.6`} playsInline
            onLoadedMetadata={e => setLength(e.currentTarget.duration)} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
            onTimeUpdate={e => { if (!locked && !range) setTime(e.currentTarget.currentTime); }}
            onError={() => notify("Source video unavailable. Return to Review.")}/>
          {showDraft && !closing && <div className="canvas"><div style={{transformOrigin: `${scene.focusX ?? 50}% ${scene.focusY ?? 50}%`, transform: `translate(${.2*shake*Math.sin(time*17)}%,${.3*shake*Math.sin(time*23)}%) scale(${1+((scene.push ?? 3.5)*motion+shake)/100})`}}>
            <Slide beat={draftBeat(scene, chapter, time, original[index],
              cut.settings.speed !== source.settings.speed || cut.settings.voice !== source.settings.voice)} content={scene} page={index+1} theme={cut.theme}/></div></div>}
        </div>
        <div className="transport">
          <button aria-label="Previous scene" disabled={frozen || !index} onClick={() => go(index-1)}><SkipBack size={15}/></button>
          <button aria-label={playing ? "Pause" : showDraft ? "Play draft with original sound" : "Play original"} disabled={frozen} onClick={play}>{playing ? <Pause size={18}/> : <Play size={18}/>}</button>
          <button aria-label="Next scene" disabled={frozen || !next} onClick={() => go(index+1)}><SkipForward size={15}/></button>
          <span className="timecode">{tc(time)} / {tc(duration)}</span>
          <small className="monitor-label">{closing ? "Closing card" : showDraft ? "Draft · original audio" : "Original video"}</small>
          <button className="mode" aria-label={showDraft ? "Show original" : "Show draft slide"} disabled={frozen} onClick={() => { pause(); setShowDraft(!showDraft); }}>
            <span className="mode-full">{showDraft ? "Show original" : "Show draft slide"}</span>
            <span className="mode-short">{showDraft ? "Original" : "Draft"}</span>
          </button>
        </div>
        <Timeline {...{ chapters: tracks, cut, index, time, duration, seek, select, range, locked: frozen }}/>
      </div>
      <aside aria-label="Video settings" ref={inspector}>
        <nav aria-label="Scene properties">{tabs.map(t => <button key={t} aria-pressed={t === tab} disabled={frozen} onClick={() => {
          pause(); setTab(t); setShowDraft(["Tweaks","Theme","Media"].includes(t));
        }}>{t}</button>)}</nav>
        <div className="scene">
          <div><small>{closing && !showDraft && "Closing card · Editing "}Scene {index + 1} of {tracks.length}</small><h2>{scene.heading}</h2></div>
          <button aria-label="Previous scene settings" disabled={frozen || !index} onClick={() => go(index-1)}><ChevronLeft size={16}/></button>
          <button aria-label="Next scene settings" disabled={frozen || !next} onClick={() => go(index+1)}><ChevronRight size={16}/></button>
        </div>
        <fieldset disabled={pending} className="panel" key={index}>
          {tab === "Voice" ? <>
            {(!chapter.words || chapter.estimated) && <p>{chapter.words ? "Estimated word times" : "No word data. Edit the whole scene. Older scene times may be estimates."}</p>}
            {chapter.words && scene.narration === original[index].narration &&
              <SceneWords time={time} locked={locked} editing={!!selection} pause={pause}
                words={chapter.words} select={span => select(index, span)}/>}
            <VoicePanel audition={audition} key={range?.from ?? "full"} {...{ lesson, video, scene, patch, lock, pause, selection, settings: cut.settings }} clear={clearSelection}/>
          </> : <Inspector last={chapter.animation} {...{ lesson, cut, scene, tab, patch, lock, update }}/>}
          <div className="reset-actions">
            <button disabled={frozen} onClick={() => update({ ...cut, sections: cut.sections.map((s,i) => i === index ? original[i] : s) })}>Reset scene</button>
            <button disabled={frozen} onClick={() => update(source)}>Reset all changes</button>
          </div>
        </fieldset>
      </aside>
    </div>
  </main>;
}
