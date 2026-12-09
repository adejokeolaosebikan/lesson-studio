"use client";

import { useState } from "react";
import { Play } from "lucide-react";

const VIDEO = "/samples/sample-lesson.mp4";
const POSTER = "/samples/sample-lesson.jpg";

/**
 * A real finished lesson, so a new person can watch what they will end up with. It shows a still and loads nothing
 * until it is tapped; then it plays right here.
 */
export default function SampleVideo() {
  const [playing, setPlaying] = useState(false);

  if (playing) {
    return (
      <video controls autoPlay playsInline src={VIDEO} poster={POSTER} className="aspect-video w-full rounded-2xl border border-line bg-black">
        Your browser can&apos;t play this video.
      </video>
    );
  }

  return (
    <button
      type="button" onClick={() => setPlaying(true)} aria-label="Play the example video, Exporting and sharing Claude artifacts"
      className="flex w-full items-center gap-4 rounded-2xl border border-line p-3 text-left transition hover:bg-blue-soft"
    >
      <span className="relative w-2/5 shrink-0 overflow-hidden rounded-xl border border-line sm:w-44">
        {/* eslint-disable-next-line @next/next/no-img-element -- a small still from the sample video */}
        <img src={POSTER} alt="" className="block aspect-video w-full object-cover" />
        <span className="absolute inset-0 grid place-items-center bg-black/25 text-white" aria-hidden><Play size={28} fill="currentColor" /></span>
      </span>
      <span className="min-w-0 font-bold">Exporting and sharing Claude artifacts</span>
    </button>
  );
}
