"use client";

import { useState, useTransition } from "react";
import { saveVideoSettings } from "@/app/(app)/lessons/video-actions";
import { pickerVoices } from "@/lib/voices";

/** Voice and captions for the video. Saved as soon as they change. */
export default function VideoSettings({ lessonId, voice: v0, captions: c0 }: { lessonId: string; voice: string; captions: boolean }) {
  const [voice, setVoice] = useState(v0);
  const [captions, setCaptions] = useState(c0);
  const [status, setStatus] = useState<"saved" | "saving" | string>("saved");
  const [, start] = useTransition();

  const save = (nextVoice: string, nextCaptions: boolean) => {
    setVoice(nextVoice);
    setCaptions(nextCaptions);
    setStatus("saving");
    start(async () => {
      const res = await saveVideoSettings(lessonId, nextVoice, nextCaptions);
      setStatus(res.error ?? "saved");
    });
  };

  return (
    <div className="grid gap-5">
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-semibold">Voice</legend>
        <div role="radiogroup" className="grid gap-2 sm:grid-cols-2">
          {pickerVoices(v0).map((x) => (
            <label key={x.id} className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-3 transition ${voice === x.id ? "border-blue bg-blue-soft" : "border-line hover:border-blue/50"}`}>
              <input type="radio" name="voice" value={x.id} checked={voice === x.id} onChange={() => save(x.id, captions)} className="mt-1 accent-blue" />
              <span className="grid leading-tight">
                <strong className="text-sm">{x.name}</strong>
                <span className="text-xs text-muted">{x.note}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-semibold">Captions</legend>
        <div role="group" aria-label="Captions" className="flex gap-2">
          {([[true, "On screen"], [false, "Off"]] as const).map(([on, label]) => (
            <button
              key={label} type="button" aria-pressed={captions === on} onClick={() => save(voice, on)}
              className={`rounded-xl border px-4 py-2 text-sm font-semibold transition ${captions === on ? "border-blue bg-blue text-white" : "border-line bg-white hover:bg-blue-soft"}`}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="text-xs text-muted">Word-by-word subtitles at the bottom, timed to the voice.</span>
      </fieldset>

      <p role="status" className={`text-sm ${status !== "saved" && status !== "saving" ? "font-semibold text-[#b0281f]" : "text-muted"}`}>
        {status === "saving" ? "Saving…" : status === "saved" ? "Your choices are saved." : status}
      </p>
    </div>
  );
}
