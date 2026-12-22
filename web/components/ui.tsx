import Link from "next/link";
import { ArrowRight, ChevronLeft, ChevronRight, Captions, Layers, Mic } from "lucide-react";
import { type Lesson, fmtDuration, stageLabel, stageProgress } from "@/lib/data";
import { nextAction } from "@/lib/next-action";
import LessonArtwork from "./LessonArtwork";

export function TopBar({ back, title }: { back?: string; title?: string }) {
  if (!back) return title ? <span className="text-sm text-muted">{title}</span> : null;
  return (
    <Link href={back} className="studio-back">
      <ChevronLeft size={16} aria-hidden /> {title || (back === "/" ? "Home" : back === "/profile" ? "Profile" : back === "/templates" ? "Templates" : "Back")}
    </Link>
  );
}

export function Progress({ pct, label, onBlue }: { pct: number; label: string; onBlue?: boolean }) {
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}
      className={`h-1.5 w-full overflow-hidden rounded-full ${onBlue ? "bg-white/30" : "bg-blue-soft"}`}>
      <div className={`h-full rounded-full ${onBlue ? "bg-white" : "bg-blue"}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Cover({ lesson, large }: { lesson: Lesson; large?: boolean }) {
  return (
    <div className="studio-cover">
      <LessonArtwork lesson={lesson} />
      <div className={large ? "p-6" : "p-4"}>
        <p className="text-sm text-muted">{lesson.audience}</p>
        <p className="text-xl font-bold">{lesson.title}</p>
      </div>
    </div>
  );
}

function Stage({ lesson }: { lesson: Lesson }) {
  const ready = lesson.stage === "published" && lesson.approved !== false;
  return <span className="lesson-stage" data-ready={ready}>{lesson.stage === "published" && !ready ? "Awaiting approval" : stageLabel(lesson.stage)}</span>;
}

export function InProgressCard({ lesson }: { lesson: Lesson }) {
  const pct = stageProgress(lesson.stage, lesson.approved);
  return (
    <Link href={`/lessons/${lesson.id}#lesson-work`} className="resume-card">
      <div className="resume-image">
        <LessonArtwork lesson={lesson} />
        <span>{fmtDuration(lesson.durationSec)}</span>
      </div>
      <div className="resume-info">
        <h3>{lesson.title}</h3>
        <div className="resume-action">
          <span>{nextAction(lesson.stage, {hasPlan: lesson.slides > 0, approved: lesson.approved}).label}</span>
          <ArrowRight size={15} aria-hidden />
        </div>
        <Progress label={`Lesson progress for ${lesson.title}`} pct={pct} />
      </div>
    </Link>
  );
}

export function LessonRow({ lesson }: { lesson: Lesson }) {
  return (
    <Link href={`/lessons/${lesson.id}`} className="lesson-row">
      <span className="row-art"><LessonArtwork lesson={lesson} /></span>
      <div className="row-title">
        <h3>{lesson.title}</h3>
        {lesson.audience && <p>{lesson.audience}</p>}
      </div>
      <Stage lesson={lesson} />
      <span className="row-meta">
        <span><Layers size={14} aria-hidden />{lesson.slides} slides</span>
        <span><Mic size={14} aria-hidden />{lesson.voice}</span>
        {lesson.captions && <Captions aria-label="Captions" size={16} />}
      </span>
      <span className="row-duration">{fmtDuration(lesson.durationSec)}</span>
      <span className="row-date">{lesson.updatedAt}</span>
      <ChevronRight size={16} className="row-open" aria-hidden />
    </Link>
  );
}
