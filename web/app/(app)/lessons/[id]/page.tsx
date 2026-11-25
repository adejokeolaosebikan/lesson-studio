import { Suspense, type ReactNode } from "react";
import { notFound } from "next/navigation";
import { Cover, TopBar } from "@/components/ui";
import AutoRefresh from "@/components/AutoRefresh";
import IdeaStep from "@/components/IdeaStep";
import LessonStatus from "@/components/LessonStatus";
import LessonTabs from "@/components/LessonTabs";
import OutlineEditor from "@/components/OutlineEditor";
import OutlineSetup from "@/components/OutlineSetup";
import PublishedStep from "@/components/PublishedStep";
import ReviewStep from "@/components/ReviewStep";
import SlidesEditor from "@/components/SlidesEditor";
import VideoStep from "@/components/VideoStep";
import { DEFAULTS } from "@/lib/timing";
import { loadLatestVideo, loadLesson, loadLessonStatus, loadSlideExtras } from "@/lib/lessons";

async function LessonDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const found = await loadLesson(id);
  if (!found) notFound();
  const { row, lesson } = found;
  const status = await loadLessonStatus(row);
  const settings = { ...DEFAULTS, ...(row.settings ?? {}) };

  let step: ReactNode;
  if (row.stage === "idea") {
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
    step = <SlidesEditor lessonId={row.id} plan={row.plan} durationSec={settings.durationSec} speed={settings.speed} comments={comments} versions={versions} />;
  } else if (row.stage === "video" && row.plan) {
    // Step 4: choose the voice and queue the video. `running` covers queued, waiting and in-progress jobs.
    step = <VideoStep row={row} busy={status.running} />;
  } else if (row.stage === "review") {
    // Step 5: watch it, then approve or make it again.
    step = <ReviewStep lessonId={row.id} video={await loadLatestVideo(row.id, row.title)} />;
  } else if (row.stage === "published") {
    // Step 6: the finished video.
    step = <PublishedStep video={await loadLatestVideo(row.id, row.title)} />;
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
      <LessonStatus {...status} />
      <AutoRefresh active={status.running} />
      {step}
    </>
  );
}

export default function LessonPage({ params }: PageProps<"/lessons/[id]">) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <TopBar back="/" />
      <Suspense fallback={<div className="h-64 animate-pulse rounded-[28px] bg-blue-soft" />}>
        <LessonDetail params={params} />
      </Suspense>
    </div>
  );
}
