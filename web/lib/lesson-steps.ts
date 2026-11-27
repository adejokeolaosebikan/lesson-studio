// Plain-language status for a lesson: what is happening now, what the user should do, and what is done or not built yet.
// Pure functions (no React, no database) so the wording and the rules can be tested.
import { STEPS, type StepKey } from "@/lib/data";

/** Steps that exist in the app. A step not listed is shown honestly as "not built yet", never as "current". */
export const BUILT_STEPS: readonly StepKey[] = ["idea", "outline", "slides", "video", "review", "published"];
export const isBuilt = (k: StepKey, built: readonly StepKey[] = BUILT_STEPS) => built.includes(k);

/** A running step older than this is treated as interrupted rather than still working. */
export const STALE_AFTER_SEC = 180;
/** A queued video that nobody has picked up after this long means the video maker probably is not running. */
export const QUEUE_PATIENCE_SEC = 20;
/** A video job that has sent no progress for this long has probably stopped. */
export const JOB_SILENT_SEC = 120;
/** What to run to start the video maker (shown to the user when it is not running). */
export const WORKER_COMMAND = "worker\\start-worker.bat";

export type Activity = {
  id: string;
  step: StepKey;
  label: string;
  state: "working" | "done" | "error";
  message: string | null;
  created_at: string;
  finished_at: string | null;
};

/** The video job for a lesson, as the video maker reports it. */
export type VideoJob = {
  state: "queued" | "working" | "done" | "error";
  message: string | null;
  progress: number | null; // 0 to 1
  created_at: string;
  updated_at: string | null;
};

export type StepState = "done" | "now" | "todo" | "soon";
export type StepView = { key: StepKey; label: string; state: StepState; status: string };
export type NowKind = "working" | "waiting" | "your-turn" | "stalled" | "error" | "blocked" | "done";
export type NowView = { kind: NowKind; title: string; detail: string; progress?: number; command?: string };

/** "12 seconds", "1 minute", "3 minutes". */
export function fmtAge(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `${s} second${s === 1 ? "" : "s"}`;
  const m = Math.floor(s / 60);
  return `${m} minute${m === 1 ? "" : "s"}`;
}

const secondsSince = (iso: string, nowMs: number) => Math.max(0, (nowMs - new Date(iso).getTime()) / 1000);

/** The newest step that is still marked as working, and whether it has been working suspiciously long. */
export function runningActivity(acts: Activity[], nowMs: number) {
  const a = acts.filter((x) => x.state === "working").sort((x, y) => y.created_at.localeCompare(x.created_at))[0];
  if (!a) return null;
  const ageSec = secondsSince(a.created_at, nowMs);
  return { activity: a, ageSec, stalled: ageSec > STALE_AFTER_SEC };
}

type Input = {
  stage: StepKey;
  hasProposals: boolean;
  hasPlan: boolean;
  activities: Activity[];
  nowMs: number;
  job?: VideoJob | null;
  built?: readonly StepKey[];
};

function yourTurn(stage: StepKey, hasProposals: boolean, hasPlan: boolean): NowView {
  if (stage === "idea") {
    return hasProposals
      ? { kind: "your-turn", title: "Your turn: pick an idea", detail: "Choose one of the three ideas below, then approve it. Nothing is running." }
      : { kind: "your-turn", title: "Your turn: get ideas", detail: "Click “Suggest ideas” and the AI will propose three lessons. Nothing is running yet." };
  }
  if (stage === "outline") {
    return hasPlan
      ? { kind: "your-turn", title: "Your turn: check the outline", detail: "Read and edit the outline and script, then approve it. Nothing is running; your edits save as you type." }
      : { kind: "your-turn", title: "Your turn: choose length and pace", detail: "Pick how long the lesson runs, then click “Write outline and script”. Nothing is running yet." };
  }
  if (stage === "video") {
    return { kind: "your-turn", title: "Your turn: choose the voice, then make the video", detail: "Pick a voice and captions below, then click “Make the video”. It takes several minutes and runs on your PC. Nothing is running yet." };
  }
  if (stage === "review") {
    return { kind: "your-turn", title: "Your turn: watch the video", detail: "Watch it below. If it is right, approve it. If not, make it again with a different voice or captions. Nothing is running." };
  }
  if (stage === "published") {
    return { kind: "done", title: "Published", detail: "Your video is finished. Watch it or download it below." };
  }
  return { kind: "your-turn", title: "Your turn: check your slides", detail: "Edit the slides or ask for changes, then approve them. Nothing is running; your edits save as you type." };
}

/** What the video job says, if it says anything the user needs to know right now. */
function videoJobNow(job: VideoJob, nowMs: number): NowView | null {
  if (job.state === "queued") {
    const age = secondsSince(job.created_at, nowMs);
    if (age <= QUEUE_PATIENCE_SEC) {
      return { kind: "working", title: "Video queued…", detail: "Waiting for the video maker to pick it up.", progress: 0 };
    }
    return {
      kind: "waiting",
      title: "Waiting for the video maker to start",
      detail: `This was queued ${fmtAge(age)} ago and nothing has picked it up. The video maker is a separate program that runs on your PC, and it does not seem to be running. Start it, and this will begin by itself.`,
      progress: 0,
      command: WORKER_COMMAND,
    };
  }
  if (job.state === "working") {
    const silent = secondsSince(job.updated_at ?? job.created_at, nowMs);
    if (silent > JOB_SILENT_SEC) {
      return {
        kind: "stalled",
        title: "The video maker stopped reporting",
        detail: `No progress for ${fmtAge(silent)}, so it has probably stopped (for example if its window was closed). Start the video maker again, then click “Make the video” again. Nothing was lost.`,
        command: WORKER_COMMAND,
      };
    }
    return { kind: "working", title: "Making the video…", detail: job.message || "Working.", progress: job.progress ?? 0 };
  }
  if (job.state === "error") {
    return { kind: "error", title: "Making the video failed", detail: `${job.message || "Something went wrong."} Nothing was lost. You can try again.` };
  }
  return null;
}

export function describeLesson({ stage, hasProposals, hasPlan, activities, nowMs, job, built = BUILT_STEPS }: Input): { steps: StepView[]; now: NowView; running: boolean } {
  const run = runningActivity(activities, nowMs);
  const newest = [...activities].sort((x, y) => y.created_at.localeCompare(x.created_at))[0];
  const jobNow = stage === "video" && job ? videoJobNow(job, nowMs) : null;

  let now: NowView;
  if (jobNow) {
    now = jobNow;
  } else if (run && !run.stalled) {
    now = { kind: "working", title: `${run.activity.label}…`, detail: `Started ${fmtAge(run.ageSec)} ago. This is usually done within a minute. You can leave this page; it keeps going and the result will be here when you come back.` };
  } else if (run) {
    now = { kind: "stalled", title: `${run.activity.label} didn't finish`, detail: `It started ${fmtAge(run.ageSec)} ago and never reported back, so it was probably interrupted. Nothing was lost. Try the step again.` };
  } else if (newest?.state === "error" && newest.step === stage) {
    now = { kind: "error", title: `Last attempt failed: ${newest.label.toLowerCase()}`, detail: newest.message ? `${newest.message} Nothing was lost.` : "Nothing was lost. You can try again." };
  } else if (!isBuilt(stage, built)) {
    const label = STEPS.find((s) => s.key === stage)?.label ?? stage;
    now = {
      kind: "blocked",
      title: `${label} isn't available yet`,
      detail: "Your lesson is saved with its approved slides. This step hasn't been built yet, so nothing is running and nothing is wrong.",
    };
  } else {
    now = yourTurn(stage, hasProposals, hasPlan);
  }

  const here = STEPS.findIndex((s) => s.key === stage);
  const finished = stage === "published";
  const steps: StepView[] = STEPS.map((s, i) => {
    if (i < here || finished) return { key: s.key, label: s.label, state: "done", status: "Done" };
    if (!isBuilt(s.key, built)) return { key: s.key, label: s.label, state: i === here ? "now" : "soon", status: i === here ? "Not available yet" : "Not built yet" };
    if (i === here) {
      const status =
        now.kind === "working" ? "Working…" : now.kind === "waiting" ? "Waiting…" : now.kind === "stalled" ? "Interrupted" : now.kind === "error" ? "Needs a retry" : "Your turn";
      return { key: s.key, label: s.label, state: "now", status };
    }
    return { key: s.key, label: s.label, state: "todo", status: "Up next" };
  });

  return { steps, now, running: now.kind === "working" || now.kind === "waiting" };
}

/** "just now", "12 seconds ago", "3 minutes ago", "2 hours ago", or a date for older entries. */
export function agoLabel(iso: string, nowMs: number): string {
  const sec = secondsSince(iso, nowMs);
  if (sec < 10) return "just now";
  if (sec < 3600) return `${fmtAge(sec)} ago`;
  if (sec < 86400) {
    const h = Math.floor(sec / 3600);
    return `${h} hour${h === 1 ? "" : "s"} ago`;
  }
  return new Date(iso).toLocaleDateString("en", { day: "numeric", month: "short" });
}

/** How long a finished step took, e.g. "8 seconds". Empty when it hasn't finished. */
export function tookLabel(a: Pick<Activity, "created_at" | "finished_at">): string {
  if (!a.finished_at) return "";
  const sec = (new Date(a.finished_at).getTime() - new Date(a.created_at).getTime()) / 1000;
  return sec < 1 ? "" : fmtAge(sec);
}

/**
 * Which finished step a `?step=` link asks to look at. Only a step the person has finished counts, and never the step
 * they are on right now (that one is simply the page). Anything else, including nonsense typed into the address bar,
 * gives null and the current step is shown.
 */
export function viewableStep(param: string | string[] | undefined, steps: StepView[], current: StepKey): StepKey | null {
  const key = Array.isArray(param) ? param[0] : param;
  const step = steps.find((s) => s.key === key);
  return step && step.state === "done" && step.key !== current ? step.key : null;
}

/**
 * Whether the approved slides can be opened for editing again. Returns null when they can, or the plain reason when
 * they can't. They can before any video exists (nothing to throw away), and not while one is being made.
 */
export function reopenSlidesReason(stage: StepKey, videoBeingMade: boolean): string | null {
  if (stage === "video") return videoBeingMade ? "A video is being made right now. Wait for it to finish, then you can edit the slides." : null;
  if (stage === "review") return "A video has been made from these slides. To change them, choose “Make it again” on the Review step first, then edit the slides.";
  if (stage === "published") return "This lesson is published, so its slides are locked.";
  return "The slides can be edited from the Slides step.";
}
