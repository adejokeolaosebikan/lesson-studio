import { describe, expect, it } from "vitest";
import { activityResult, durationLabel, lessonProgressDetails } from "./lesson-progress";
import { toLesson, type LessonRow } from "./lesson-view";
import { describeLesson, type Activity, type VideoJob } from "./lesson-steps";
import { stageProgress } from "./data";

const start = "2026-12-08T18:00:00Z";
const activity: Activity = {
  id: "script", step: "outline", state: "done", label: "Writing the outline and script",
  message: "5 slides, 208 words, in 79 s · Z.AI Coding Plan · glm-5.4",
  created_at: start, finished_at: "2026-12-08T18:01:19Z",
};
const row: LessonRow = {
  id: "lesson", title: "Feedback", stage: "review", settings: null, design: null,
  slides: null, idea: { prompt: "Teach feedback" }, plan: null, created_at: start, updated_at: start,
};

describe("lesson progress", () => {
  it("keeps the measured result, time, and writing model from a saved lesson", () => {
    expect(activityResult(activity)).toEqual({ title: "Script written", result: "5 slides, 208 words", model: "Z.AI Coding Plan · glm-5.4" });
    expect(durationLabel(activity)).toBe("1 minute 19 seconds");
  });
  it("keeps unrecognized activity text and incomplete attempts intact", () => {
    expect(activityResult({ ...activity, state: "error", message: "Connection timed out." }).result).toBe("Connection timed out.");
    expect(durationLabel({ ...activity, finished_at: null })).toBeUndefined();
  });
  it("separates selected voice and captions from the latest rendered version", () => {
    const details = lessonProgressDetails(row, toLesson(row, Date.parse(start)), "Found42", [{
      id: "video", created_at: start, plan_rev: null, seconds: 90.8, voice: "en-US-GuyNeural", captions: false,
    }]);
    expect(details.video?.facts).toContainEqual(["Latest video length", "1:31"]);
    expect(details.video?.facts).toContainEqual(["Recorded voice", "Guy"]);
    expect(details.video?.facts).toContainEqual(["Recorded captions", "Off"]);
    expect(details.outline?.summary).toBeUndefined();
  });
  it.each(["review", "published"] as const)("reports another render during %s", stage => {
    const job: VideoJob = { state: "working", progress: null, message: "Preparing narration", created_at: start, updated_at: start };
    const result = describeLesson({ stage, job, hasPlan: true, hasProposals: true, activities: [], nowMs: Date.parse(start) });
    expect(result.now).toMatchObject({ step: "video", kind: "working", detail: "Preparing narration" });
    expect(result.now.progress).toBeUndefined();
  });
  it("counts completed steps consistently on the dashboard and on the lesson", () => {
    expect(stageProgress("review")).toBe(67);
    expect(stageProgress("published", false)).toBe(83);
    expect(stageProgress("published")).toBe(100);
  });
});

it("keeps an abandoned attempt in history without hiding a successful retry", () => {
  const old = { ...activity, id: "old", state: "working" as const, created_at: "2026-12-08T17:00:00Z", finished_at: null };
  const view = describeLesson({ stage: "outline", hasPlan: true, hasProposals: true, activities: [old, activity], nowMs: Date.parse(start) + 90_000 });
  expect(view.now.title).toBe("Check the script");
});
