import { describe, expect, it } from "vitest";
import { describeLesson, fmtAge, JOB_SILENT_SEC, QUEUE_PATIENCE_SEC, runningActivity, STALE_AFTER_SEC, WORKER_COMMAND, type Activity, type VideoJob } from "@/lib/lesson-steps";

const NOW = Date.parse("2026-11-25T12:00:00Z");
const ago = (sec: number) => new Date(NOW - sec * 1000).toISOString();
const act = (p: Partial<Activity>): Activity => ({
  id: "a", step: "outline", label: "Writing the outline and script", state: "done", message: null, created_at: ago(60), finished_at: ago(50), ...p,
});
const base = { stage: "outline" as const, hasProposals: true, hasPlan: false, activities: [] as Activity[], nowMs: NOW };

describe("fmtAge", () => {
  it("uses seconds, then minutes, with correct plurals", () => {
    expect(fmtAge(1)).toBe("1 second");
    expect(fmtAge(12)).toBe("12 seconds");
    expect(fmtAge(60)).toBe("1 minute");
    expect(fmtAge(185)).toBe("3 minutes");
  });
});

describe("runningActivity", () => {
  it("finds the newest working step and flags one that has run too long", () => {
    const fresh = runningActivity([act({ state: "working", created_at: ago(10) })], NOW)!;
    expect(fresh.stalled).toBe(false);
    expect(fresh.ageSec).toBeCloseTo(10, 5);
    expect(runningActivity([act({ state: "working", created_at: ago(STALE_AFTER_SEC + 5) })], NOW)!.stalled).toBe(true);
    expect(runningActivity([act({ state: "done" })], NOW)).toBeNull();
  });
});

describe("what is happening now", () => {
  it("says a step is working, and for how long", () => {
    const r = describeLesson({ ...base, activities: [act({ state: "working", created_at: ago(12) })] });
    expect(r.running).toBe(true);
    expect(r.now.kind).toBe("working");
    expect(r.now.title).toBe("Writing the outline and script…");
    expect(r.now.detail).toContain("Started 12 seconds ago");
    expect(r.steps.find((s) => s.key === "outline")!.status).toBe("Working…");
  });

  it("says a step was interrupted when it never reported back", () => {
    const r = describeLesson({ ...base, activities: [act({ state: "working", created_at: ago(600) })] });
    expect(r.running).toBe(false);
    expect(r.now.kind).toBe("stalled");
    expect(r.steps.find((s) => s.key === "outline")!.status).toBe("Interrupted");
  });

  it("shows the last failure on this step, and clears it after a later success", () => {
    const failed = describeLesson({ ...base, activities: [act({ state: "error", message: "The AI is busy right now." })] });
    expect(failed.now.kind).toBe("error");
    expect(failed.now.detail).toContain("The AI is busy right now.");
    const retried = describeLesson({ ...base, activities: [act({ state: "error", created_at: ago(120) }), act({ id: "b", state: "done", created_at: ago(30) })] });
    expect(retried.now.kind).toBe("your-turn");
  });

  it("ignores a failure from a different step", () => {
    const r = describeLesson({ ...base, activities: [act({ step: "idea", state: "error" })] });
    expect(r.now.kind).toBe("your-turn");
  });

  it("tells the user what to do on each built step, and that nothing is running", () => {
    expect(describeLesson({ ...base, stage: "idea", hasProposals: false }).now.title).toBe("Your turn: get ideas");
    expect(describeLesson({ ...base, stage: "idea" }).now.title).toBe("Your turn: pick an idea");
    expect(describeLesson(base).now.title).toBe("Your turn: choose length and pace");
    expect(describeLesson({ ...base, hasPlan: true }).now.title).toBe("Your turn: check the outline");
    const slides = describeLesson({ ...base, stage: "slides", hasPlan: true }).now;
    expect(slides.title).toBe("Your turn: check your slides");
    expect(slides.detail).toContain("Nothing is running");
  });

  it("is honest about a step that is not built: not 'current', not 'in progress' (future steps use this)", () => {
    const built = ["idea", "outline", "slides"] as const;
    const r = describeLesson({ ...base, stage: "video", hasPlan: true, built });
    expect(r.now.kind).toBe("blocked");
    expect(r.now.title).toBe("Video isn't available yet");
    expect(r.now.detail).toContain("nothing is running");
    expect(r.steps.find((s) => s.key === "video")!.status).toBe("Not available yet");
    expect(r.steps.find((s) => s.key === "review")!.status).toBe("Not built yet");
    expect(r.running).toBe(false);
  });

  it("the video, review and published steps are built now", () => {
    expect(describeLesson({ ...base, stage: "video", hasPlan: true }).now.title).toBe("Your turn: choose the voice, then make the video");
    expect(describeLesson({ ...base, stage: "review", hasPlan: true }).now.title).toBe("Your turn: watch the video");
  });
});

const job = (p: Partial<VideoJob>): VideoJob => ({ state: "queued", message: null, progress: 0, created_at: ago(5), updated_at: null, ...p });
const video = { ...base, stage: "video" as const, hasPlan: true };

describe("the video job", () => {
  it("a fresh queued job says it is queued, without alarm", () => {
    const r = describeLesson({ ...video, job: job({ created_at: ago(5) }) });
    expect(r.now).toMatchObject({ kind: "working", title: "Video queued…" });
    expect(r.running).toBe(true);
  });

  it("a job nobody picks up says the video maker isn't running, and how to start it", () => {
    const r = describeLesson({ ...video, job: job({ created_at: ago(QUEUE_PATIENCE_SEC + 40) }) });
    expect(r.now.kind).toBe("waiting");
    expect(r.now.detail).toContain("separate program that runs on your PC");
    expect(r.now.command).toBe(WORKER_COMMAND);
    expect(r.steps.find((s) => s.key === "video")!.status).toBe("Waiting…");
    expect(r.running).toBe(true); // the page keeps checking, so it starts moving the moment the worker picks it up
  });

  it("a working job shows its message and progress", () => {
    const r = describeLesson({ ...video, job: job({ state: "working", message: "Drawing the video: 12 of 95 seconds", progress: 0.37, created_at: ago(60), updated_at: ago(2) }) });
    expect(r.now).toMatchObject({ kind: "working", title: "Making the video…", detail: "Drawing the video: 12 of 95 seconds", progress: 0.37 });
    expect(r.steps.find((s) => s.key === "video")!.status).toBe("Working…");
  });

  it("a working job that has gone silent is called interrupted, with the way to restart", () => {
    const r = describeLesson({ ...video, job: job({ state: "working", created_at: ago(900), updated_at: ago(JOB_SILENT_SEC + 30) }) });
    expect(r.now.kind).toBe("stalled");
    expect(r.now.command).toBe(WORKER_COMMAND);
    expect(r.running).toBe(false);
  });

  it("silence is measured from the last progress, not from when the job began (a long render is fine)", () => {
    const r = describeLesson({ ...video, job: job({ state: "working", created_at: ago(1800), updated_at: ago(3) }) });
    expect(r.now.kind).toBe("working");
  });

  it("a failed job shows why, and that nothing was lost", () => {
    const r = describeLesson({ ...video, job: job({ state: "error", message: "The voice service didn't respond." }) });
    expect(r.now.kind).toBe("error");
    expect(r.now.detail).toContain("The voice service didn't respond.");
    expect(r.now.detail).toContain("Nothing was lost");
    expect(r.steps.find((s) => s.key === "video")!.status).toBe("Needs a retry");
  });

  it("a finished job adds nothing: the lesson has moved on, or it is your turn again", () => {
    expect(describeLesson({ ...video, job: job({ state: "done" }) }).now.kind).toBe("your-turn");
  });

  it("a job only matters on the video step", () => {
    expect(describeLesson({ ...base, stage: "slides", hasPlan: true, job: job({ state: "working" }) }).now.title).toBe("Your turn: check your slides");
  });
});

describe("published", () => {
  it("is finished: every step done and a calm message", () => {
    const r = describeLesson({ ...base, stage: "published", hasPlan: true });
    expect(r.now).toMatchObject({ kind: "done", title: "Published" });
    expect(r.steps.every((s) => s.state === "done" && s.status === "Done")).toBe(true);
    expect(r.running).toBe(false);
  });
});

describe("step list", () => {
  it("marks earlier steps done, the current one, and later ones up next", () => {
    const r = describeLesson({ ...base, stage: "slides", hasPlan: true });
    expect(r.steps.map((s) => s.state)).toEqual(["done", "done", "now", "todo", "todo", "todo"]);
    expect(r.steps.map((s) => s.status)).toEqual(["Done", "Done", "Your turn", "Up next", "Up next", "Up next"]);
  });

  it("a built step that comes later is 'Up next'", () => {
    const r = describeLesson({ ...base, stage: "idea" });
    expect(r.steps.map((s) => s.status).slice(0, 3)).toEqual(["Your turn", "Up next", "Up next"]);
  });
});

import { agoLabel, tookLabel } from "@/lib/lesson-steps";

describe("agoLabel and tookLabel", () => {
  it("describes how long ago in plain words", () => {
    expect(agoLabel(ago(3), NOW)).toBe("just now");
    expect(agoLabel(ago(45), NOW)).toBe("45 seconds ago");
    expect(agoLabel(ago(300), NOW)).toBe("5 minutes ago");
    expect(agoLabel(ago(3 * 3600), NOW)).toBe("3 hours ago");
    expect(agoLabel(ago(3600), NOW)).toBe("1 hour ago");
  });
  it("says how long a finished step took, and nothing for one still running", () => {
    expect(tookLabel({ created_at: ago(60), finished_at: ago(48) })).toBe("12 seconds");
    expect(tookLabel({ created_at: ago(60), finished_at: null })).toBe("");
    expect(tookLabel({ created_at: ago(60), finished_at: ago(59.8) })).toBe("");
  });
});

import { reopenSlidesReason, viewableStep } from "@/lib/lesson-steps";

describe("viewableStep: which finished step a link may open", () => {
  const steps = describeLesson({ ...base, stage: "slides", hasPlan: true }).steps; // idea, outline done; slides now
  it("opens a finished step", () => {
    expect(viewableStep("idea", steps, "slides")).toBe("idea");
    expect(viewableStep("outline", steps, "slides")).toBe("outline");
  });
  it("never opens the step you are on, or one you haven't reached", () => {
    expect(viewableStep("slides", steps, "slides")).toBeNull();
    expect(viewableStep("video", steps, "slides")).toBeNull();
    expect(viewableStep("published", steps, "slides")).toBeNull();
  });
  it("ignores nonsense and missing values, and takes the first of a repeated value", () => {
    expect(viewableStep(undefined, steps, "slides")).toBeNull();
    expect(viewableStep("", steps, "slides")).toBeNull();
    expect(viewableStep("../../etc", steps, "slides")).toBeNull();
    expect(viewableStep(["idea", "outline"], steps, "slides")).toBe("idea");
  });
});

describe("reopenSlidesReason: when approved slides can be edited again", () => {
  it("allows it on the Video step, before a video exists", () => {
    expect(reopenSlidesReason("video", false)).toBeNull();
  });
  it("says why not while a video is being made, after one exists, and once published", () => {
    expect(reopenSlidesReason("video", true)).toContain("being made right now");
    expect(reopenSlidesReason("review", false)).toContain("Make it again");
    expect(reopenSlidesReason("published", false)).toContain("locked");
  });
  it("is never an empty reason (a missing reason would mean 'allowed')", () => {
    for (const stage of ["idea", "outline", "slides"] as const) expect(reopenSlidesReason(stage, false)).toBeTruthy();
  });
});
