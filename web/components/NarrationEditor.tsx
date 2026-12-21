"use client";

import { useRef, useState, useTransition } from "react";
import { saveNarration } from "@/app/(app)/lessons/video-actions";
import { useUnsavedWarning } from "./useAutosave";
import { fmt, slideTimecodes, type SpeedId } from "@/lib/timing";
import { pickerVoices, voiceName } from "@/lib/voices";
import type { Recording } from "@/lib/slide-voice";
import type { NarrationEdit } from "@/lib/narration-edit";
import type { LessonVideo } from "@/lib/video-data";

export type EditProps = {
  revision: number;
  sections: (NarrationEdit & { heading: string; recording?: Recording })[];
  previous?: Pick<LessonVideo, "url" | "chapters">;
  hasVideos: boolean;
};

type Props = EditProps & {
  lessonId: string;
  busy: boolean;
  voice: string;
  speed: SpeedId;
  onDirty: (dirty: boolean) => void;
};

export default function NarrationEditor({ lessonId, sections, previous, revision, busy, voice, speed, onDirty }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const [selected, select] = useState(0);
  const [draft, setDraft] = useState(sections);
  const [error, setError] = useState<string | null>(null);
  const [saving, start] = useTransition();
  const chapters = previous?.chapters?.length === sections.length ? previous.chapters : null;
  const times = chapters ?? slideTimecodes(sections, speed);
  const slide = draft[selected];
  const changed = (s: NarrationEdit, i: number) => s.narration !== sections[i].narration || s.speaker !== sections[i].speaker;
  const count = draft.filter(changed).length;
  useUnsavedWarning(count > 0);
  const update = (next: typeof draft) => {
    setError(null);
    setDraft(next);
    onDirty(next.some(changed));
  };
  const patch = (fields: Partial<NarrationEdit>) => update(draft.map((s, i) => i === selected ? { ...s, ...fields } : s));
  const save = () => start(async () => {
    const result = await saveNarration(lessonId, revision, draft.map(({ narration, speaker }) => ({ narration, speaker })));
    if (result.error) setError(result.error);
    else onDirty(false);
  });

  if (!slide) return null;
  return (
    <section className="media-panel grid gap-4" aria-label="Narration editor">
      <div>
        <h3 className="text-base font-bold">Slide narration</h3>
        <p className="text-sm text-muted">
          {chapters ? "Play the last render or select a slide to jump to it." : "Select a slide in the current script. Times are estimates."}
          {" "}Save your changes, then make a new video to hear them.
        </p>
      </div>
      <div className="narration-slides" role="group" aria-label="Slides">
        {draft.map((s, i) => (
          <button type="button" key={i} aria-pressed={selected === i} title={s.heading}
            className="media-button flex-col tabular-nums" data-primary={selected === i}
            onClick={() => {
              select(i);
              if (video.current && chapters) {
                video.current.pause();
                video.current.currentTime = chapters[i].start + 0.3;
              }
            }}>
            Slide {i + 1}{changed(s, i) && " *"} <span className="block text-xs font-normal">{fmt(times[i].start)}</span>
          </button>
        ))}
      </div>
      <div className={previous ? "grid min-w-0 items-start gap-5 md:grid-cols-2" : ""}>
        {previous && <video ref={video} className="media-screen" controls playsInline preload="metadata"
          aria-label="Previous video" src={previous.url}
          onTimeUpdate={e => {
            if (!chapters) return;
            const time = e.currentTarget.currentTime;
            select(Math.max(0, chapters.findLastIndex(c => c.start <= time)));
          }} />}
        <fieldset disabled={saving || busy} className="grid min-w-0 gap-3 text-sm" onFocus={() => video.current?.pause()}>
          <legend className="mb-2 font-bold [overflow-wrap:anywhere]">{selected + 1}. {slide.heading}</legend>
          <label className="media-field">Narration
            <textarea rows={4} value={slide.narration} maxLength={5000}
              onChange={e => patch({ narration: e.target.value })} />
          </label>
          {slide.recording ? (
            <p>This slide uses your recording. Editing the text changes the captions only. Replace or remove the recording in Slides to change the audio.</p>
          ) : <label className="media-field">Voice for this slide
            <select value={slide.speaker ?? ""}
              onChange={e => patch({ speaker: e.target.value || undefined })}>
              <option value="">Default ({voiceName(voice)})</option>
              {pickerVoices(slide.speaker ?? voice).map(v => <option key={v.id} value={v.id}>{v.name} · {v.note}</option>)}
            </select>
          </label>}
          {draft.some(s => s.speaker) && <button type="button" className="justify-self-start text-left font-semibold text-blue underline"
            onClick={() => update(draft.map(s => ({ ...s, speaker: undefined })))}>Reset slide voice selections</button>}
        </fieldset>
      </div>
      {count > 0 && <div className="flex flex-wrap items-center gap-4 text-sm font-bold">
        <button type="button" disabled={busy || saving} className="media-button" data-primary="true" onClick={save}>
          {saving ? "Saving…" : "Save narration"}
        </button>
        <button type="button" className="media-button" disabled={saving} onClick={() => update(sections)}>Discard changes</button>
        <span className="font-normal text-muted">{count} changed</span>
      </div>}
      {error && <p role="alert" className="media-error">{error}</p>}
    </section>
  );
}
