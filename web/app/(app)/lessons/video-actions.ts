"use server";

import { revalidatePath } from "next/cache";
import { isCloudWorkerConfigured, startVideoJob } from "@/lib/cloud-job";
import { logDone } from "@/lib/events";
import { whyNotEditable } from "@/lib/lesson-guard";
import { advanceStage, canDeleteVideo } from "@/lib/lesson-steps";
import { isUuid } from "@/lib/ids";
import { videoRequestMessage } from "@/lib/video-errors";
import { VOICES } from "@/lib/voices";
import type { StepKey } from "@/lib/data";
import type { LessonRow } from "@/lib/lesson-view";
import { createClient } from "@/lib/supabase/server";
import { DEFAULTS } from "@/lib/timing";

/** Saves the voice and captions choice on the Video step. Returns an error message, or null on success. */
export async function saveVideoSettings(lessonId: string, voice: string, captions: boolean): Promise<{ error?: string }> {
  if (!VOICES.some((v) => v.id === voice)) return { error: "Pick one of the listed voices." };

  const supabase = await createClient();
  const { data } = await supabase.from("lessons").select("*").eq("id", String(lessonId)).maybeSingle();
  const row = data as LessonRow | null;
  if (!row) return { error: "That lesson wasn't found." };
  const blocked = await whyNotEditable(supabase, row, "video");
  if (blocked) return { error: blocked };

  const { error } = await supabase
    .from("lessons")
    .update({ settings: { ...DEFAULTS, ...(row.settings ?? {}), voice, captions: !!captions } })
    .eq("id", row.id);
  if (error) {
    console.error(`[saveVideoSettings] ${error.code} ${error.message}`);
    return { error: "Couldn't save that choice. Try again." };
  }
  return {};
}

// ---------- queueing, approving and re-making ----------

type FormState = { error?: string } | null;

/**
 * "Make the video": asks the database to queue a job. The database function (request_video) applies the rules, so they
 * hold no matter how this is called: it's your lesson, it's on the Video step, nothing is already running, you're under
 * today's limit. The video maker picks the job up from there: in the cloud (started right here, see lib/cloud-job.ts) or, if that isn't set up, a program on a PC.
 */
export async function makeVideo(_prev: FormState, fd: FormData): Promise<FormState> {
  const lessonId = String(fd.get("lessonId") ?? "");
  const supabase = await createClient();
  const { error } = await supabase.rpc("request_video", { p_lesson: lessonId });
  if (error) {
    console.error(`[makeVideo] ${error.code} ${error.message}`);
    return { error: videoRequestMessage(error) };
  }
  // In the cloud the video maker only runs when asked. If starting it fails the video stays queued, and the next run (or the
  // PC video maker) picks it up, so this never fails the request.
  const cloud = isCloudWorkerConfigured();
  if (cloud) {
    const started = await startVideoJob();
    if (!started.started && started.reason === "error") console.error(`[makeVideo] couldn't start the cloud video maker: ${started.detail}`);
  }
  await logDone(supabase, lessonId, "video", "Video requested", cloud ? "Starting the video maker in the cloud." : "Waiting for the video maker to pick it up.");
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
  const supabase = await createClient();
  const { data: lesson } = await supabase.from("lessons").select("id, stage").eq("id", lessonId).maybeSingle();
  if (!lesson) return { error: "That lesson wasn't found." };
  const { data: video } = await supabase.from("videos").select("id").eq("id", videoId).eq("lesson_id", lessonId).maybeSingle(); // RLS: only your own
  if (!video) return { error: "That video wasn't found." };

  const { error } = await supabase.from("lessons").update({ final_video_id: videoId, stage: advanceStage(lesson.stage as StepKey, "published") }).eq("id", lessonId);
  if (error) {
    console.error(`[approveVideoById] ${error.code} ${error.message}`);
    return { error: setupMessage(error.code) ?? "Couldn't save that. Try again." };
  }
  await logDone(supabase, lessonId, "review", "Video approved");
  revalidatePath(`/lessons/${lessonId}`);
  return null;
}

/** "Remove approval": the lesson has no approved video until one is chosen again. No video is deleted. */
export async function clearApproval(_prev: FormState, fd: FormData): Promise<FormState> {
  const lessonId = String(fd.get("lessonId") ?? "");
  if (!isUuid(lessonId)) return { error: "That lesson wasn't found." };
  const supabase = await createClient();
  const { error } = await supabase.from("lessons").update({ final_video_id: null }).eq("id", lessonId);
  if (error) {
    console.error(`[clearApproval] ${error.code} ${error.message}`);
    return { error: setupMessage(error.code) ?? "Couldn't save that. Try again." };
  }
  await logDone(supabase, lessonId, "review", "Removed the approval");
  revalidatePath(`/lessons/${lessonId}`);
  return null;
}

/** Deletes one video and its file. The approved video can't be deleted (approve another, or remove the approval, first). */
export async function deleteVideo(_prev: FormState, fd: FormData): Promise<FormState> {
  const lessonId = String(fd.get("lessonId") ?? ""), videoId = String(fd.get("videoId") ?? "");
  if (!isUuid(lessonId) || !isUuid(videoId)) return { error: "That video wasn't found." };
  const supabase = await createClient();
  const { data: lesson } = await supabase.from("lessons").select("id, final_video_id").eq("id", lessonId).maybeSingle();
  if (!lesson) return { error: "That lesson wasn't found." };
  const allowed = canDeleteVideo(videoId, (lesson as { final_video_id?: string | null }).final_video_id);
  if (!allowed.ok) return { error: allowed.reason };
  const { data: video } = await supabase.from("videos").select("id, storage_path").eq("id", videoId).eq("lesson_id", lessonId).maybeSingle();
  if (!video) return { error: "That video was already deleted." };

  // The file first: if that fails we keep the row, so the video never ends up listed with nothing behind it.
  const removed = await supabase.storage.from("videos").remove([video.storage_path as string]);
  if (removed.error) {
    console.error(`[deleteVideo] file: ${removed.error.message}`);
    return { error: "Couldn't delete the video file. Try again." };
  }
  const { error } = await supabase.from("videos").delete().eq("id", videoId);
  if (error) {
    console.error(`[deleteVideo] ${error.code} ${error.message}`);
    return { error: "Couldn't delete the video. Try again." };
  }
  await logDone(supabase, lessonId, "review", "Deleted a video");
  revalidatePath(`/lessons/${lessonId}`);
  return null;
}

/** "relation/column does not exist": migration 0007 hasn't been run. */
const setupMessage = (code: string | undefined) =>
  code === "42703" || code === "PGRST204" ? "Choosing a video isn't set up yet. Run supabase/migrations/0007_video_library.sql in the Supabase SQL Editor, then try again." : null;
