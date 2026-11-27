import MakeVideoButton from "@/components/MakeVideoButton";
import ReopenSlidesButton from "@/components/ReopenSlidesButton";
import Slide from "@/components/slide/Slide";
import VideoSettings from "@/components/VideoSettings";
import type { LessonRow } from "@/lib/lesson-view";
import { DEFAULTS, fmt, lengths } from "@/lib/timing";
import type { Theme } from "@/lib/theme";
import { voiceName } from "@/lib/voices";

/**
 * Step 4: choose the voice and captions (saved as you pick), then queue the video. While a video is being made,
 * `busy` turns the button off; the live progress is in the panel at the top of the page.
 */
export default function VideoStep({ row, busy, reopenReason, theme }: { row: LessonRow; busy: boolean; reopenReason: string | null; theme?: Theme }) {
  const settings = { ...DEFAULTS, ...(row.settings ?? {}) };
  const sections = row.plan?.sections ?? [];
  const len = lengths(sections, settings.speed);

  return (
    <div className="grid gap-6">
      <div className="grid gap-1">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted">Step 4 · Video</p>
        <h2 className="text-2xl font-extrabold">Choose the voice for your video</h2>
        <p className="text-muted">
          The video will have {sections.length} slides, about {fmt(len.auto)} long, narrated by {voiceName(settings.voice)}
          {settings.captions ? " with captions" : " without captions"}, with light background music.
        </p>
      </div>

      <VideoSettings lessonId={row.id} voice={settings.voice} captions={settings.captions} />

      <MakeVideoButton lessonId={row.id} busy={busy} />

      <section className="grid gap-3" aria-label="Your approved slides">
        <h3 className="text-base font-bold">Your approved slides</h3>
        <ReopenSlidesButton lessonId={row.id} reason={reopenReason} />
        <ol className="grid grid-cols-2 gap-3 md:grid-cols-3">
          {sections.map((s, i) => (
            <li key={i} className="grid gap-1">
              <div className="overflow-hidden rounded-lg border border-line">
                <Slide content={s} page={i + 1} theme={theme} />
              </div>
              <span className="text-xs font-semibold text-muted">{i + 1}. {s.heading}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
