import { musicSettings } from "@/lib/music";
import { storedVoice } from "@/lib/voices";
import type { LessonVideo } from "@/lib/video-data";
import Link from "next/link";
import Slide from "@/components/slide/Slide";
import VideoSettings from "@/components/VideoSettings";
import type { LessonRow } from "@/lib/lesson-view";
import { DEFAULTS, fmt, lengths } from "@/lib/timing";
import type { Theme } from "@/lib/theme";

/**
 * Step 4: choose the voice and captions (saved as you pick), then queue the video. This page is for making a video; the
 * videos already made live on the Review step. While one is being made, `busy` turns the button off and the live
 * progress is in the panel at the top of the page.
 */
export default function VideoStep({
  row, busy, theme, latest, videoCount, staleCount, reviewHref, slidesHref, creditNote, renderingNote,
}: { creditNote?: string; renderingNote?: string | null; row: LessonRow; latest?: LessonVideo | null; busy: boolean; theme?: Theme; videoCount: number; staleCount: number; reviewHref: string; slidesHref: string }) {
  const settings = { ...DEFAULTS, ...(row.settings ?? {}) };
  const sections = row.plan?.sections ?? [];
  const len = lengths(sections, settings.speed);

  return (
    <div className="media-workspace">
      <header className="media-heading"><div>
        <h2>Video settings</h2>
        <p>{sections.length} {sections.length === 1 ? "slide" : "slides"} · About {fmt(len.auto)}</p>
      </div></header>

      {videoCount > 0 && (
        <p role="status" className="rounded-lg border border-line bg-blue-soft px-4 py-3 text-sm">
          <strong>You&apos;ve made {videoCount} video{videoCount === 1 ? "" : "s"}.</strong>{" "}
          {staleCount > 0 ? `${staleCount === videoCount ? "All were" : `${staleCount} ${staleCount === 1 ? "was" : "were"}`} made from earlier slides. ` : ""}
          <Link href={reviewHref} className="font-semibold text-blue hover:underline">Open Review</Link>
        </p>
      )}

      <VideoSettings slidesHref={slidesHref} lessonId={row.id} speed={settings.speed}
        revision={row.plan_rev ?? 0} sections={sections.map(({ heading, narration, speaker, recording }) => ({ heading, narration, speaker: speaker ? storedVoice(speaker) : undefined, recording }))}
        previous={latest && latest.plan_rev === row.plan_rev ? { url: latest.url, chapters: latest.chapters } : undefined}
        hasVideos={videoCount > 0} voice={storedVoice(settings.voice)} music={musicSettings(settings).music} captions={settings.captions} busy={busy} note={creditNote} rendering={renderingNote} />

      <section className="grid gap-3" aria-label="Your slides">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold">The slides in this video</h3>
          <Link href={slidesHref} className="text-sm font-semibold text-blue hover:underline">Edit the slides</Link>
        </div>
        <ol className="video-slide-grid">
          {sections.map((s, i) => (
            <li key={i} className="grid gap-1">
              <div className="overflow-hidden rounded-lg border border-line">
                <Slide content={s} page={i + 1} theme={theme} />
              </div>
              <span className="break-words text-xs font-semibold text-muted">{i + 1}. {s.heading}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
