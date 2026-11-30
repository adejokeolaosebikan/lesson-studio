import { Suspense, type ReactNode } from "react";
import { notFound } from "next/navigation";
import { Cover, TopBar } from "@/components/ui";
import AutoRefresh from "@/components/AutoRefresh";
import IdeaStep from "@/components/IdeaStep";
import LessonStatus from "@/components/LessonStatus";
import LessonTabs from "@/components/LessonTabs";
import OutlineEditor from "@/components/OutlineEditor";
import OutlineSetup from "@/components/OutlineSetup";
import PastStep from "@/components/PastStep";
import PublishedStep from "@/components/PublishedStep";
import ReviewStep from "@/components/ReviewStep";
import SlidesEditor from "@/components/SlidesEditor";
import VideoStep from "@/components/VideoStep";
import { reopenSlidesReason, viewableStep } from "@/lib/lesson-steps";
import { listTemplates, themeForLesson } from "@/lib/templates";
import { DEFAULTS } from "@/lib/timing";
import { loadLatestVideo, loadLesson, loadLessonStatus, loadSlideExtras, loadVideos } from "@/lib/lessons";
import type { VideoFacts } from "@/components/VideoDetails";

async function LessonDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ step?: string | string[] }> }) {
  const { id } = await params;
  const { step: stepParam } = await searchParams;
  const found = await loadLesson(id);
  if (!found) notFound();
  const { row, lesson } = found;
  const status = await loadLessonStatus(row);
  const settings = { ...DEFAULTS, ...(row.settings ?? {}) };
  // `?step=` asks to look at a finished step. Anything that isn't one (typos, the current step) shows the current step.
  const viewing = viewableStep(stepParam, status.steps, row.stage);
  const theme = await themeForLesson(row.settings); // the look this lesson is drawn with
  // What the lesson is set to, shown beside every video so the choices (length, voice, pace, look) are never hidden.
  const facts: VideoFacts = { chosenSeconds: settings.durationSec, speed: settings.speed, slides: row.plan?.sections.length ?? 0, template: theme.name };

  let step: ReactNode;
  if (viewing) {
    const hasVideo = viewing === "video" || viewing === "review" || viewing === "published";
    step = (
      <PastStep
        step={viewing}
        row={row}
        backHref={`/lessons/${row.id}`}
        video={hasVideo ? await loadLatestVideo(row.id, row.title) : null}
        reopenReason={reopenSlidesReason(row.stage, status.running)}
        theme={theme}
        facts={facts}
      />
    );
  } else if (row.stage === "idea") {
    // Step 1: pick an idea.
    const idea = row.idea ?? {};
    step = (
      <IdeaStep key={idea.round ?? 0} lessonId={row.id} prompt={idea.prompt ?? row.title} sources={idea.sources ?? ""} proposals={idea.proposals ?? []} />
    );
  } else if (row.stage === "outline") {
    // Step 2: set up the length first, then edit the written outline.
    step = !row.plan
      ? <OutlineSetup lessonId={row.id} title={row.title} durationSec={settings.durationSec} speed={settings.speed} />
      : <OutlineEditor key={row.plan.rev ?? 0} lessonId={row.id} plan={row.plan} durationSec={settings.durationSec} speed={settings.speed} />;
  } else if (row.stage === "slides" && row.plan) {
    // Step 3: edit the slides.
    const { comments, versions } = await loadSlideExtras(row.id);
    const { templates, ready } = await listTemplates();
    step = (
      <SlidesEditor
        lessonId={row.id} plan={row.plan} durationSec={settings.durationSec} speed={settings.speed} comments={comments} versions={versions}
        theme={theme} templates={ready ? templates.map((t) => ({ id: t.id, name: t.name })) : null} templateId={settings.templateId ?? null}
      />
    );
  } else if (row.stage === "video" && row.plan) {
    // Step 4: choose the voice and queue the video. `running` covers queued, waiting and in-progress jobs.
    step = <VideoStep row={row} busy={status.running} theme={theme} reopenReason={reopenSlidesReason("video", status.running)} videos={await loadVideos(row.id, row.title)} facts={facts} />;
  } else if (row.stage === "review") {
    // Step 5: watch it, then approve or make it again.
    step = <ReviewStep lessonId={row.id} video={await loadLatestVideo(row.id, row.title)} facts={facts} />;
  } else if (row.stage === "published") {
    // Step 6: the finished video.
    step = <PublishedStep video={await loadLatestVideo(row.id, row.title)} facts={facts} />;
  } else {
    step = (
      <>
        <Cover lesson={lesson} large />
        <LessonTabs lesson={lesson} />
      </>
    );
  }

  return (
    <>
      <h1 className="max-w-3xl text-2xl font-extrabold leading-tight sm:text-3xl">{row.title}</h1>
      <LessonStatus {...status} lessonId={row.id} current={row.stage} viewing={viewing} />
      <AutoRefresh active={status.running} />
      {step}
    </>
  );
}

export default function LessonPage({ params, searchParams }: PageProps<"/lessons/[id]">) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <TopBar back="/" />
      <Suspense fallback={<div className="h-64 animate-pulse rounded-[28px] bg-blue-soft" />}>
        <LessonDetail params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
