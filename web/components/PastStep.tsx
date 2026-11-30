import Link from "next/link";
import { ArrowRight, Lock } from "lucide-react";
import ReopenSlidesButton from "@/components/ReopenSlidesButton";
import Slide from "@/components/slide/Slide";
import VideoDetails, { type VideoFacts } from "@/components/VideoDetails";
import VideoPlayer from "@/components/VideoPlayer";
import { STEPS, type StepKey } from "@/lib/data";
import type { IdeaState, LessonRow } from "@/lib/lesson-view";
import { designName, slideSummaryLines } from "@/lib/outline";
import { DEFAULTS, fmt, lengths, slideTimecodes, tc, words } from "@/lib/timing";
import type { LessonVideo } from "@/lib/video-data";
import type { Theme } from "@/lib/theme";
import { voiceName } from "@/lib/voices";

/**
 * A finished step, shown as it was submitted. Read-only on purpose: changing an approved idea or outline would
 * quietly invalidate everything built on it. The one exception is the slides, which can be opened again before a video
 * exists (the button, or the reason it isn't available, is on the slides view).
 */
export default function PastStep({
  step, row, backHref, video, reopenReason, theme, facts,
}: { step: StepKey; row: LessonRow; backHref: string; video: LessonVideo | null; reopenReason: string | null; theme?: Theme; facts: VideoFacts }) {
  const n = STEPS.findIndex((s) => s.key === step) + 1;
  const label = STEPS[n - 1].label;
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-line bg-[#f1f3f7] px-4 py-3 text-sm">
        <Lock size={16} aria-hidden className="shrink-0" />
        <span><strong>You&apos;re looking at a finished step.</strong> This is what you submitted.</span>
        <Link href={backHref} className="ml-auto inline-flex items-center gap-1 font-semibold text-blue hover:underline">
          Back to the current step <ArrowRight size={16} aria-hidden />
        </Link>
      </div>

      <div className="grid gap-1">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted">Step {n} · {label}</p>
        <h2 className="text-2xl font-extrabold">{TITLES[step]}</h2>
      </div>

      {step === "idea" && <IdeaView row={row} />}
      {step === "outline" && <OutlineView row={row} />}
      {step === "slides" && <SlidesView row={row} reopenReason={reopenReason} theme={theme} />}
      {(step === "video" || step === "review" || step === "published") && <VideoView row={row} video={video} facts={facts} />}
    </div>
  );
}

const TITLES: Record<StepKey, string> = {
  idea: "The idea you chose",
  outline: "Your outline and script",
  slides: "Your approved slides",
  video: "Your video",
  review: "Your video",
  published: "Your video",
};

const card = "rounded-3xl border border-line bg-white p-5";

function IdeaView({ row }: { row: LessonRow }) {
  const idea = (row.idea ?? {}) as Partial<IdeaState>;
  const chosen = idea.chosen ?? (idea.approvedProposal ? idea.proposals?.findIndex((p) => p.title === idea.approvedProposal?.title) : -1);
  return (
    <div className="grid gap-4">
      <div className={card + " grid gap-1"}>
        <p className="text-xs font-semibold uppercase tracking-wider text-muted">Your brief</p>
        <p className="[overflow-wrap:anywhere]">{idea.prompt ?? row.title}</p>
        {idea.sources && <p className="mt-2 whitespace-pre-wrap text-sm text-muted [overflow-wrap:anywhere]"><strong>Sources:</strong> {idea.sources}</p>}
      </div>
      <div className="grid gap-3" aria-label="The ideas that were suggested">
        {(idea.proposals ?? []).map((p, i) => {
          const picked = i === chosen;
          return (
            <div key={i} className={`grid gap-1 rounded-3xl border p-5 ${picked ? "border-blue bg-blue-soft" : "border-line bg-white opacity-70"}`}>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-lg font-bold">{p.title}</h3>
                {picked && <span className="rounded-full bg-blue px-2.5 py-0.5 text-xs font-semibold text-white">You approved this</span>}
              </div>
              <p>“{p.hook}”</p>
              <p className="text-sm text-muted">{p.objective}</p>
              <p className="text-sm text-muted">For: {p.audience}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function OutlineView({ row }: { row: LessonRow }) {
  const settings = { ...DEFAULTS, ...(row.settings ?? {}) };
  const sections = row.plan?.sections ?? [];
  const len = lengths(sections, settings.speed);
  const codes = slideTimecodes(sections, settings.speed);
  return (
    <div className="grid gap-4">
      <div className={card + " grid gap-1"}>
        <h3 className="text-lg font-bold">{row.plan?.title ?? row.title}</h3>
        {row.plan?.objective && <p className="text-muted">{row.plan.objective}</p>}
        <p className="text-sm text-muted">
          {fmt(settings.durationSec)} · {settings.speed} pace · {sections.length} slides · {len.words} words, about {fmt(len.auto)} with the opening and closing
        </p>
        <p className="text-xs text-muted">Shown as it is now, so any edits you made on the Slides step are included.</p>
      </div>
      {sections.map((s, i) => (
        <section key={i} className={card + " grid gap-3"} aria-label={`Slide ${i + 1}`}>
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-muted">
            <span className="uppercase tracking-wider">Slide {i + 1}</span>
            <span className="rounded-md bg-blue-soft px-2 py-0.5 tabular-nums">{tc(codes[i].start)}–{tc(codes[i].end)}</span>
            <span>{designName(s.design)}</span>
          </div>
          <h3 className="text-lg font-bold">{s.heading}</h3>
          <div className="grid gap-4 md:grid-cols-2">
            <ul className="grid content-start gap-1 text-sm">
              {slideSummaryLines(s).map((line, j) => <li key={j} className="[overflow-wrap:anywhere]">{line}</li>)}
              {!slideSummaryLines(s).length && <li className="text-muted">Nothing else on this slide.</li>}
            </ul>
            <div className="grid gap-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">Voiceover · {words(s.narration)} words</p>
              <p className="text-sm [overflow-wrap:anywhere]">{s.narration}</p>
            </div>
          </div>
        </section>
      ))}
    </div>
  );
}

function SlidesView({ row, reopenReason, theme }: { row: LessonRow; reopenReason: string | null; theme?: Theme }) {
  const sections = row.plan?.sections ?? [];
  return (
    <div className="grid gap-5">
      <ol className="grid gap-5 md:grid-cols-2">
        {sections.map((s, i) => (
          <li key={i} className="grid gap-2">
            <div className="overflow-hidden rounded-2xl border border-line card-shadow">
              <Slide content={s} page={i + 1} theme={theme} />
            </div>
            <p className="text-sm font-semibold">{i + 1}. {s.heading}</p>
            <p className="text-sm text-muted [overflow-wrap:anywhere]">{s.narration}</p>
          </li>
        ))}
      </ol>
      <ReopenSlidesButton lessonId={row.id} reason={reopenReason} />
    </div>
  );
}

function VideoView({ row, video, facts }: { row: LessonRow; video: LessonVideo | null; facts: VideoFacts }) {
  const settings = { ...DEFAULTS, ...(row.settings ?? {}) };
  return (
    <div className="grid gap-4">
      <p className="text-muted">
        Narrated by {voiceName(video?.voice ?? settings.voice)}, captions {(video?.captions ?? settings.captions) ? "on" : "off"}
        {video?.seconds ? `, ${fmt(video.seconds)} long` : ""}.
      </p>
      {video ? <><VideoPlayer video={video} /><VideoDetails video={video} facts={facts} /></> : (
        <p className="rounded-2xl bg-[#fff2d6] px-4 py-3 text-sm text-[#8e5b00]">The video file couldn&apos;t be found or opened. Reload the page.</p>
      )}
    </div>
  );
}
