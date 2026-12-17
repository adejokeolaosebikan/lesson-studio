"use server";

import { revalidatePath } from "next/cache";
import { logDone } from "@/lib/events";
import { whyNotEditable } from "@/lib/lesson-guard";
import { advanceStage, canDeleteVideo } from "@/lib/lesson-steps";
import { isUuid } from "@/lib/ids";
import { utcDayStart } from "@/lib/usage";
import { VOICES } from "@/lib/voices";
import { authorReviews, authorStore } from "@/lib/sqlite/server";
import { saveVersion } from "@/lib/slides-data";
import { editNarration, type NarrationEdit } from "@/lib/narration-edit";
import { DEFAULTS, SPEEDS, type SpeedId } from "@/lib/timing";

/** Saves the voice and captions choice on the Video step. Returns an error message, or null on success. */
export async function saveVideoSettings(lessonId: string, voice: string, captions: boolean, music: boolean, speed: SpeedId): Promise<{ error?: string }> {
  if (typeof music !== "boolean" || typeof captions !== "boolean" || !SPEEDS.some(s => s.id === speed)) return { error: "Check your video settings." };
  if (!VOICES.some((v) => v.id === voice)) return { error: "Pick one of the listed voices." };

  const store = await authorStore();
  const row = store.lesson(String(lessonId));
  if (!row) return { error: "That lesson wasn't found." };
  const blocked = whyNotEditable(store, row, "video");
  if (blocked) return { error: blocked };

  if (!store.updateLesson(row.id,{ settings: { ...DEFAULTS, ...(row.settings ?? {}), voice, captions, music, speed } })) {
    return { error: "Couldn't save that choice. Try again." };
  }
  return {};
}

export async function saveNarration(lessonId: string, revision: number, edits: NarrationEdit[]) {
  const store = await authorStore();
  const row = store.lesson(lessonId);
  if (!row?.plan || !Number.isSafeInteger(revision)) return { error: "Lesson unavailable." };
  const blocked = whyNotEditable(store, row, "video");
  if (blocked) return { error: blocked };
  const plan = editNarration(row.plan, edits);
  if (!plan) return { error: "Check the voice and narration for each slide." };
  if (!store.updateLesson(lessonId, { plan: { ...plan, rev: (row.plan.rev ?? 1) + 1 } }, revision)) {
    return { error: "The lesson changed or a render started. Copy your edits and refresh before saving." };
  }
  await saveVersion(store, lessonId, "Before narration edit", row.plan.sections);
  revalidatePath(`/lessons/${lessonId}`);
  return { error: null };
}

// ---------- queueing, approving and re-making ----------

type FormState = { error?: string } | null;

export async function makeVideo(_prev: FormState, fd: FormData): Promise<FormState> {
  const lessonId = String(fd.get("lessonId") ?? "");
  const store = await authorStore();
  const error = store.queue(lessonId,utcDayStart(Date.now()));
  if (error) return {error};
  await logDone(store, lessonId, "video", "Video requested", "Waiting for the video maker to pick it up.");
  revalidatePath(`/lessons/${lessonId}`);
  return null;
}

// ---------- choosing, removing and deleting videos ----------

/**
 * "Approve this one": the chosen video becomes the lesson's approved video, and the lesson counts as published.
 * Choosing a different one later simply swaps it. Every video is kept either way.
 */
export async function approveVideoById(_prev: FormState, fd: FormData): Promise<FormState> {
  const lessonId = String(fd.get("lessonId") ?? ""), videoId = String(fd.get("videoId") ?? "");
  if (!isUuid(lessonId) || !isUuid(videoId)) return { error: "That video wasn't found." };
  const store = await authorStore();
  const current = (await authorReviews()).reviewer(videoId);
  if ((current?.review ?? "") !== fd.get("review")) {
    return { error: "The review changed. Refresh and check the comments before continuing." };
  }
  const lesson = store.lesson(lessonId);
  if (!lesson) return { error: "That lesson wasn't found." };
  const video = store.entry("video",lessonId,videoId);
  if (!video) return { error: "That video wasn't found." };

  if (!store.updateLesson(lessonId,{ final_video_id: videoId, stage: advanceStage(lesson.stage, "published") })) {
    return { error: "Couldn't save that. Try again." };
  }
  await logDone(store, lessonId, "review", "Video approved");
  revalidatePath(`/lessons/${lessonId}`);
  return null;
}

/** "Remove approval": the lesson has no approved video until one is chosen again. No video is deleted. */
export async function clearApproval(_prev: FormState, fd: FormData): Promise<FormState> {
  const lessonId = String(fd.get("lessonId") ?? "");
  if (!isUuid(lessonId)) return { error: "That lesson wasn't found." };
  const store = await authorStore();
  if (!store.updateLesson(lessonId,{ final_video_id: null })) {
    return { error: "Couldn't save that. Try again." };
  }
  await logDone(store, lessonId, "review", "Removed the approval");
  revalidatePath(`/lessons/${lessonId}`);
  return null;
}

/** Deletes one video and its file. The approved video can't be deleted (approve another, or remove the approval, first). */
export async function deleteVideo(_prev: FormState, fd: FormData): Promise<FormState> {
  const lessonId = String(fd.get("lessonId") ?? ""), videoId = String(fd.get("videoId") ?? "");
  if (!isUuid(lessonId) || !isUuid(videoId)) return { error: "That video wasn't found." };
  const store = await authorStore();
  const current = (await authorReviews()).reviewer(videoId);
  if ((current?.review ?? "") !== fd.get("review")) {
    return { error: "The review changed. Refresh and check the comments before continuing." };
  }
  const lesson = store.lesson(lessonId);
  if (!lesson) return { error: "That lesson wasn't found." };
  const allowed = canDeleteVideo(videoId, lesson.final_video_id);
  if (!allowed.ok) return { error: allowed.reason };
  if (!store.deleteVideo(lessonId,videoId)) return {error:"Couldn't delete this video. Refresh and try again."};
  await logDone(store, lessonId, "review", "Deleted a video");
  revalidatePath(`/lessons/${lessonId}`);
  return null;
}
