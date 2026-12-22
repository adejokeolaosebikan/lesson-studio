"use server";

import { revalidatePath } from "next/cache";
import { isCloudWorkerConfigured, startVideoJob } from "@/lib/cloud-job";
import { logDone } from "@/lib/events";
import { saveVersion } from "@/lib/slides-data";
import { editNarration, type NarrationEdit } from "@/lib/narration-edit";
import { saveRevision, submittedRevision, changedScript, whyNotEditable } from "@/lib/lesson-guard";
import { advanceStage, canDeleteVideo } from "@/lib/lesson-steps";
import { isUuid } from "@/lib/ids";
import { videoRequestMessage } from "@/lib/video-errors";
import { musicSettings } from "@/lib/music";
import { isKnownVoice } from "@/lib/voices";
import type { StepKey } from "@/lib/data";
import { failed, loadLesson } from "@/lib/lesson-access";
import { DEFAULTS, SPEEDS, type SpeedId } from "@/lib/timing";

/** Saves the voice and captions choice on the Video step. Returns an error message, or null on success. */
export async function saveVideoSettings(lessonId: string, voice: string, captions: boolean, speed: SpeedId, music = false): Promise<{ error?: string }> {
  if (typeof music !== "boolean" || typeof captions !== "boolean" || !SPEEDS.some(s => s.id === speed)) return { error: "Check your settings." };
  if (!isKnownVoice(voice)) return { error: "Pick one of the listed voices." };

  const access = await loadLesson(String(lessonId), "edit");
  if (failed(access)) return { error: access.error };
  const { supabase, row } = access;
  const blocked = await whyNotEditable(supabase, row, "video");
  if (blocked) return { error: blocked };

  const { data: saved, error } = await supabase
    .from("lessons")
    .update({ settings: { ...DEFAULTS, ...(row.settings ?? {}), voice, captions, speed, ...musicSettings({ music, musicTrack: "studio" }) } })
    .eq("id", row.id).eq("updated_at", row.updated_at).select("id").maybeSingle();
  if (!error && !saved) return { error: "Your settings changed. Refresh and try again." };
  if (error) {
    console.error(`[saveVideoSettings] ${error.code} ${error.message}`);
    return { error: "Couldn't save that choice. Try again." };
  }
  return {};
}

export async function saveNarration(lessonId: string, revision: number, edits: NarrationEdit[]) {
  const access = await loadLesson(String(lessonId), "edit");
  if (failed(access)) return { error: access.error };
  const { supabase: db, row } = access;
  if (!row.plan || row.plan_rev !== revision) return { error: changedScript };
  const blocked = await whyNotEditable(db, row, "video");
  if (blocked) return { error: blocked };
  const plan = editNarration(row.plan, edits);
  if (!plan) return { error: "Check the voice and narration for each slide." };
  if (!await saveVersion(db, lessonId, "Before narration edit", row.plan.sections)) return { error: changedScript };
  const saved = await saveRevision(db, row, revision, { plan: { ...plan, rev: (row.plan.rev ?? 1) + 1 } });
  if (saved.error) return saved;
  revalidatePath(`/lessons/${lessonId}`);
  return { error: null };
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
  const access = await loadLesson(lessonId, "edit"); // owners and editors; the database checks again and applies the asker's own daily limit
  if (failed(access)) return { error: access.error };
  const { supabase, row: current } = access;
  if (current.plan_rev !== submittedRevision(fd)) return { error: "The script changed. Refresh before rendering." };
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
  const access = await loadLesson(lessonId, "own"); // only the owner approves; an editor asks (requestApproval)
  if (failed(access)) return { error: access.error };
  const { supabase, row: lesson } = access;
  const { data: video } = await supabase.from("videos").select("id").eq("id", videoId).eq("lesson_id", lessonId).maybeSingle(); // RLS: videos of lessons you can see
  if (!video) return { error: "That video wasn't found." };

  const previous = fd.get("approvedId");
  if (previous !== "" && !isUuid(previous)) return { error: "Refresh before approving." };
  const update = supabase.from("lessons").update({ final_video_id: videoId, stage: advanceStage(lesson.stage as StepKey, "published") }).eq("id", lessonId);
  const { data: saved, error } = await (previous ? update.eq("final_video_id", previous) : update.is("final_video_id", null)).select("id").maybeSingle();
  if (!error && !saved) return { error: "Approval changed. Refresh and try again." };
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
  const access = await loadLesson(lessonId, "own");
  if (failed(access)) return { error: access.error };
  const { supabase } = access;
  const videoId = fd.get("videoId");
  if (!isUuid(videoId)) return { error: "Refresh before removing approval." };
  const { data: saved, error } = await supabase.from("lessons").update({ final_video_id: null })
    .eq("id", lessonId).eq("final_video_id", videoId).select("id").maybeSingle();
  if (!error && !saved) return { error: "Approval changed. Refresh and try again." };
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
  const access = await loadLesson(lessonId, "edit");
  if (failed(access)) return { error: access.error };
  const { supabase, row: lesson, role, userId } = access;
  const allowed = canDeleteVideo(videoId, lesson.final_video_id);
  if (!allowed.ok) return { error: allowed.reason };
  const { data: video } = await supabase.from("videos").select("id, storage_path, owner_id").eq("id", videoId).eq("lesson_id", lessonId).maybeSingle();
  if (!video) return { error: "That video was already deleted." };
  if (role !== "owner" && video.owner_id !== userId) return { error: "Only the lesson's owner or the person who made a video can delete it." };

  // A shared or approved row can be protected by the database. Never remove its file first.
  const { data: deleted, error } = await supabase.from("videos").delete()
    .eq("id", videoId).eq("lesson_id", lessonId).select("id").maybeSingle();
  if (error || !deleted) return { error: "Couldn’t delete this video. End any active review, and check approval or a pending approval request first." };
  const removed = await supabase.storage.from("videos").remove([video.storage_path as string]);
  if (removed.error) console.error("[deleteVideo] Private storage cleanup failed", videoId);
  await logDone(supabase, lessonId, "review", "Deleted a video");
  revalidatePath(`/lessons/${lessonId}`);
  return null;
}

/** "relation/column does not exist": migration 0007 hasn't been run. */
const setupMessage = (code: string | undefined) =>
  code === "42703" || code === "PGRST204" ? "Choosing a video isn't set up yet. Run supabase/migrations/0007_video_library.sql in the Supabase SQL Editor, then try again." : null;
