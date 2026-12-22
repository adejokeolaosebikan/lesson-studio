"use client";

import "./review.css";
import MakeVideoButton from "@/components/MakeVideoButton";
import { Play, Square } from "lucide-react";
import { useRef, useState, useTransition } from "react";
import { saveVideoSettings } from "@/app/(app)/lessons/video-actions";
import NarrationEditor, { type EditProps } from "./NarrationEditor";
import { SPEEDS, type SpeedId } from "@/lib/timing";
import Link from "next/link";
import { narratorSummary } from "@/lib/slide-voice";
import { musicEnabled } from "@/lib/music";
import { VOICES, voiceName } from "@/lib/voices";

/** Voice and captions for the video. Saved as soon as they change. */
export default function VideoSettings({ slidesHref, lessonId, voice: v0, music: m0 = false, captions: c0, busy, speed: s0, note, rendering, ...editor }: EditProps & { note?: string; rendering?: string | null; slidesHref: string; speed: SpeedId; lessonId: string; voice: string; music?: boolean; captions: boolean; busy: boolean }) {
  const [music, setMusic] = useState(m0);
  const [voice, setVoice] = useState(v0);
  const [captions, setCaptions] = useState(c0);
  const [speed, setSpeed] = useState(s0);
  // A refresh in another tab must not replace an unsaved draft or its revision.
  const [editing, setEditing] = useState<EditProps | null>(null);
  const displayed = editing ?? editor;
  const ownVoice = narratorSummary(displayed.sections,
    displayed.sections.some(s => !s.recording && s.speaker) ? "the voices selected for each slide" : voiceName(voice));
  const [status, setStatus] = useState("saved");
  const [saving, start] = useTransition();
  const player = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState<string>();
  const [previewError, setPreviewError] = useState(false);

  const preview = async (id: string) => {
    const audio = player.current;
    if (!audio) return;
    audio.pause();
    setPreviewError(false);
    if (playing === id) {
      setPlaying(undefined);
      return;
    }
    setPlaying(id);
    audio.src = `/voices/${id.replace(/^kokoro:/, "")}.mp3`;
    try {
      await audio.play();
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setPlaying(undefined);
      setPreviewError(true);
    }
  };

  const save = (nextVoice: string, nextCaptions: boolean, nextSpeed = speed, nextMusic = music) => {
    if (nextVoice !== voice) {
      player.current?.pause();
      setPlaying(undefined);
      setPreviewError(false);
    }
    setMusic(nextMusic);
    setSpeed(nextSpeed);
    setVoice(nextVoice);
    setCaptions(nextCaptions);
    setStatus("saving");
    start(async () => {
      const res = await saveVideoSettings(lessonId, nextVoice, nextCaptions, nextSpeed, nextMusic);
      if (res.error) {
        setMusic(music);
        setSpeed(speed);
        setVoice(voice);
        setCaptions(captions);
      }
      setStatus(res.error ?? "saved");
    });
  };

  return (
    <div className="media-workspace">
      {ownVoice && (
        <p role="status" className="rounded-lg border border-line bg-blue-soft px-4 py-3 text-sm">
          <strong>Your own voice.</strong> {ownVoice} <Link href={slidesHref} className="font-semibold text-blue hover:underline">Change recordings</Link>
        </p>
      )}
      {displayed.hasVideos && <NarrationEditor key={displayed.revision} {...displayed} lessonId={lessonId} busy={busy || saving}
        voice={voice} speed={speed} onDirty={dirty => setEditing(dirty ? displayed : null)} />}
      <section className="media-panel grid gap-4" aria-labelledby="voice-heading">
        <h3 id="voice-heading" className="text-base font-bold">Sound and captions</h3>
        <fieldset className="grid min-w-0 gap-2">
          <legend className="mb-2 text-sm font-semibold">Default voice</legend>
          <span className="text-sm text-muted">Kokoro generates speech locally on the video worker. Recordings and slide voices take priority.</span>
          <audio ref={player} onEnded={() => setPlaying(undefined)} />
          {previewError && <p role="alert" className="media-error">Couldn’t play this sample. Try again.</p>}
          <div className="flex items-center gap-2">
            <select aria-label="Default Kokoro voice" className="media-input min-w-0 flex-1" value={voice}
              disabled={busy || saving} onChange={e => save(e.target.value, captions)}>
              {VOICES.map(v => <option key={v.id} value={v.id}>{v.name} · {v.note}</option>)}
            </select>
            <button type="button" onClick={() => preview(voice)} disabled={saving}
              aria-label={`${playing ? "Stop" : "Play"} ${voiceName(voice)} sample`} className="media-button">
              {playing ? <Square size={15} aria-hidden /> : <Play size={15} aria-hidden />}
              {playing ? "Stop" : "Sample"}
            </button>
          </div>
        </fieldset>

        <div className="media-controls border-t border-line pt-3">
          <fieldset disabled={busy || saving} className="grid gap-2">
            <legend className="mb-1 text-sm font-semibold">Pace</legend>
            <div className="flex flex-wrap items-center gap-4 text-sm">
              <label><span className="sr-only">Pace</span><select className="media-input" value={speed}
                onChange={e => save(voice, captions, e.target.value as SpeedId)}>
                {SPEEDS.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select></label>
            </div>
          </fieldset>
          <fieldset disabled={busy || saving} className="grid gap-2">
            <legend className="mb-1 text-sm font-semibold">Captions</legend>
            <div role="group" aria-label="Captions" className="media-toolbar">
              {([[true, "On screen"], [false, "Off"]] as const).map(([on, label]) => (
                <button
                  key={label} type="button" aria-pressed={captions === on} onClick={() => save(voice, on)}
                  className="media-button" data-primary={captions === on}
                >
                  {label}
                </button>
              ))}
            </div>
          </fieldset>
        </div>

        {musicEnabled() && <label className="flex items-center gap-3 min-h-11 text-sm font-semibold">
          <input type="checkbox" checked={music} disabled={busy || saving} className="accent-blue"
            onChange={e => save(voice, captions, speed, e.target.checked)} />
          Add background music
        </label>}

        <p role="status" className={`text-sm ${status !== "saved" && status !== "saving" ? "media-error" : "text-muted"}`}>
          {editing ? "Save or discard your narration edits before rendering." : status === "saving" ? "Saving…" : status === "saved" ? "Your choices are saved." : status}
        </p>
      </section>
      <MakeVideoButton revision={editor.revision} lessonId={lessonId} busy={busy} saved={!saving && !editing} note={note} rendering={rendering} />
    </div>
  );
}
