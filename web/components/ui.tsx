import Link from "next/link";
import { Bell, BookOpen, ChevronLeft, Code2, Clock, Captions, Layers, LineChart, Mic, PenTool, Users } from "lucide-react";
import { Lesson, fmtDuration, stageIndex, stageLabel, stageProgress } from "@/lib/data";
import { isBuilt } from "@/lib/lesson-steps";

export const ICONS = { design: PenTool, code: Code2, people: Users, book: BookOpen, chart: LineChart } as const;

export function LessonIcon({ kind, className = "" }: { kind: Lesson["icon"]; className?: string }) {
  const I = ICONS[kind];
  return <I size={18} className={className} />;
}

export function TopBar({ back, title }: { back?: string; title?: string }) {
  return (
    <div className="flex items-center justify-between">
      {back ? (
        <Link href={back} aria-label="Back" className="grid h-10 w-10 place-items-center rounded-full hover:bg-blue-soft">
          <ChevronLeft size={22} />
        </Link>
      ) : (
        <span className="text-sm font-semibold text-muted">{title}</span>
      )}
      <button aria-label="Notifications" className="relative grid h-10 w-10 place-items-center rounded-full hover:bg-blue-soft">
        <Bell size={20} />
        <span className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-blue ring-2 ring-white" />
      </button>
    </div>
  );
}

export function Progress({ pct, onBlue }: { pct: number; onBlue?: boolean }) {
  return (
    <div
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      className={`h-1.5 w-full overflow-hidden rounded-full ${onBlue ? "bg-white/30" : "bg-blue-soft"}`}
    >
      <div className={`h-full rounded-full ${onBlue ? "bg-white" : "bg-blue"}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

const THEME: Record<Lesson["theme"], string> = {
  blue: "from-[#3f73ec] to-[#2557d6]",
  ink: "from-[#27324f] to-[#131a2b]",
  mint: "from-[#2bb38a] to-[#1d8a73]",
  sun: "from-[#f2a93b] to-[#e0762a]",
};

/** Small stand-in for the slide preview, in the lesson's colour. */
export function Cover({ lesson, large }: { lesson: Lesson; large?: boolean }) {
  return (
    <div
      className={`relative overflow-hidden bg-gradient-to-br ${THEME[lesson.theme]} text-white ${
        large ? "aspect-video rounded-[28px] p-6 sm:aspect-[21/9] sm:p-10" : "aspect-video rounded-2xl p-4"
      }`}
    >
      <span className="absolute -right-8 -top-8 h-32 w-32 rounded-full bg-white/15" />
      <span className="absolute -bottom-10 right-10 h-24 w-24 rounded-full border-2 border-white/30" />
      <div className="relative flex h-full flex-col justify-end">
        <span className="mb-2 w-fit rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-semibold">{lesson.audience}</span>
        <p className={`font-extrabold leading-tight ${large ? "max-w-md text-2xl sm:text-4xl" : "text-base"}`}>{lesson.title}</p>
      </div>
    </div>
  );
}

export function StatusChip({ stage }: { stage: Lesson["stage"] }) {
  const done = stage === "published";
  return (
    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${done ? "bg-[#e3f5ec] text-ok" : "bg-blue-soft text-blue"}`}>
      {done ? "Published" : isBuilt(stage) ? stageLabel(stage) : `${stageLabel(stage)} · coming soon`}
    </span>
  );
}

export function InProgressCard({ lesson, first }: { lesson: Lesson; first?: boolean }) {
  const pct = stageProgress(lesson.stage);
  const step = stageIndex(lesson.stage) + 1;
  return (
    <Link
      href={`/lessons/${lesson.id}`}
      className={`block w-64 shrink-0 snap-start rounded-3xl p-5 transition hover:-translate-y-0.5 sm:w-72 ${
        first ? "bg-blue text-white shadow-[0_16px_30px_-14px_rgba(37,87,214,0.9)]" : "border border-line bg-white text-ink card-shadow"
      }`}
    >
      <div className="flex items-center gap-3">
        <span className={`grid h-10 w-10 place-items-center rounded-full ${first ? "bg-white text-blue" : "bg-blue text-white"}`}>
          <LessonIcon kind={lesson.icon} />
        </span>
        <div className="min-w-0">
          <p className="truncate text-base font-bold">{lesson.title}</p>
          <p className={`text-xs ${first ? "text-white/80" : "text-muted"}`}>
            Step {step} / 6 · {stageLabel(lesson.stage)}{isBuilt(lesson.stage) ? "" : " (not available yet)"}
          </p>
        </div>
      </div>
      <div className="mt-5">
        <Progress pct={pct} onBlue={first} />
        <div className="mt-1.5 flex justify-between text-xs">
          <span className={first ? "text-white/80" : "text-muted"}>Completed</span>
          <span className="font-semibold">{pct}%</span>
        </div>
      </div>
    </Link>
  );
}

export function LessonRow({ lesson }: { lesson: Lesson }) {
  return (
    <Link
      href={`/lessons/${lesson.id}`}
      className="block rounded-3xl border border-line bg-white p-5 transition hover:-translate-y-0.5 card-shadow"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-lg font-bold">{lesson.title}</h3>
          <p className="text-sm text-muted">for {lesson.audience}</p>
        </div>
        <StatusChip stage={lesson.stage} />
      </div>
      <dl className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-ink/80">
        <Meta Icon={Clock} text={fmtDuration(lesson.durationSec)} />
        <Meta Icon={Mic} text={lesson.voice} />
        <Meta Icon={Layers} text={`${lesson.slides} slides`} />
        <Meta Icon={Captions} text={lesson.captions ? "Captions" : "No captions"} />
      </dl>
    </Link>
  );
}

function Meta({ Icon, text }: { Icon: typeof Clock; text: string }) {
  return (
    <div className="flex items-center gap-1.5">
      <Icon size={16} className="text-blue" />
      <dd>{text}</dd>
    </div>
  );
}
