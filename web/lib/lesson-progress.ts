import type { Lesson, StepKey } from "./data";
import type { Activity } from "./lesson-steps";
import type { LessonRow } from "./lesson-view";
import { DEFAULTS, fmt, SPEEDS } from "./timing";
import { VIDEO_SUMMARY_LIMIT, type VideoSummary } from "./video-data";
import { voiceName } from "./voices";

export const stepPurpose: Record<StepKey, string> = {
  idea: "Choose what the lesson will teach.",
  outline: "Set the length and write the script.",
  slides: "Check the text and layout of each slide.",
  video: "Choose a voice and make the video.",
  review: "Watch a video and choose the version to keep.",
  published: "Watch or download the approved video.",
};

type StepDetails = { summary?: string; facts: [string, string][] };
export type ProgressDetails = Partial<Record<StepKey, StepDetails>>;

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

export function lessonProgressDetails(row: LessonRow, lesson: Lesson, template: string, videos: VideoSummary[]): ProgressDetails {
  const settings = { ...DEFAULTS, ...row.settings };
  const idea = row.idea;
  const chosen = idea?.approvedProposal;
  const proposals = idea?.proposals ?? [];
  const latest = videos[0];
  const approved = videos.find(v => v.id === row.final_video_id);
  const ideaFacts: [string, string][] = [];
  if (idea?.prompt) ideaFacts.push(["Lesson brief", idea.prompt]);
  if (chosen?.title) ideaFacts.push(["Approved idea", chosen.title]);
  if (chosen?.audience) ideaFacts.push(["Audience", chosen.audience]);
  if (chosen?.objective) ideaFacts.push(["Learning objective", chosen.objective]);
  if (proposals.length) ideaFacts.push(["Ideas suggested", proposals.map(p => p.title).join(" • ")]);
  const outlineFacts: [string, string][] = [
    ["Target length", fmt(settings.durationSec)], ["Speaking pace", SPEEDS.find(s => s.id === settings.speed)?.label ?? settings.speed],
  ];
  if (row.plan?.objective) outlineFacts.push(["Learning objective", row.plan.objective]);
  const script = row.plan ? `${count(lesson.slides, "slide")} · ${count(lesson.scriptWords, "word")}` : undefined;
  const slideFacts: [string, string][] = [["Template", template]];
  lesson.slideTitles.forEach((s, i) => slideFacts.push([`Slide ${i + 1}`, s.title]));
  const videoFacts: [string, string][] = [
    ["Selected voice", lesson.voice], ["Selected captions", settings.captions ? "On" : "Off"],
  ];
  if (latest?.seconds != null) videoFacts.push(["Latest video length", fmt(latest.seconds)]);
  if (latest?.voice) videoFacts.push(["Recorded voice", voiceName(latest.voice)]);
  if (latest?.captions != null) videoFacts.push(["Recorded captions", latest.captions ? "On" : "Off"]);
  const latestSummary = latest ? ["Video ready", latest.seconds != null ? fmt(latest.seconds) : ""].filter(Boolean).join(" · ") : undefined;
  return {
    idea: { summary: chosen?.title ?? (proposals.length ? count(proposals.length, "idea") + " to choose from" : undefined), facts: ideaFacts },
    outline: { summary: script, facts: outlineFacts },
    slides: { summary: row.plan ? count(lesson.slides, "slide") + " · " + template : undefined, facts: slideFacts },
    video: { summary: latestSummary, facts: videoFacts },
    review: { summary: videos.length ? (videos.length === VIDEO_SUMMARY_LIMIT ? `${videos.length}+ videos` : count(videos.length, "video")) + " made" : undefined, facts: row.final_video_id ? [["Selection", "A video is approved."]] : [] },
    published: { summary: approved?.seconds != null ? `Approved video · ${fmt(approved.seconds)}` : undefined, facts: [] },
  };
}

// Earlier versions stored the result, time and model in one message. Split only the
// formats written by the app and preserve unrecognized messages in full.
export function activityResult(a: Activity): { title: string; result?: string; model?: string } {
  const msg = a.message?.trim();
  if (a.state === "done" && msg) {
    const writing = /^(\d+ ideas|\d+ slides, \d+ words),? in [\d.]+ s · (.+)$/.exec(msg);
    if (writing) return { title: a.step === "idea" ? "Ideas written" : "Script written", result: writing[1], model: writing[2] };
    const video = /^Video ready: (.+), made in [\d.]+ s$/.exec(msg);
    if (video && a.step === "video") return { title: "Video made", result: video[1] };
  }
  return { title: a.label, result: msg };
}

export function durationLabel(a: Activity): string | undefined {
  if (!a.finished_at) return;
  const seconds = Math.round((Date.parse(a.finished_at) - Date.parse(a.created_at)) / 1000);
  if (seconds < 1 || !Number.isFinite(seconds)) return;
  if (seconds < 60) return count(seconds, "second");
  const remainder = seconds % 60;
  return `${count(Math.floor(seconds / 60), "minute")}${remainder ? " " + count(remainder, "second") : ""}`;
}
