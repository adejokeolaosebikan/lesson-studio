"use server";

import { revalidatePath } from "next/cache";
import { isUuid } from "@/lib/ids";
import { failed, loadLesson } from "@/lib/lesson-access";
import { sharingMessage } from "@/lib/sharing-errors";
import { createClient } from "@/lib/supabase/server";

type FormState = { error?: string; ok?: string } | null;

/** Owner: invite someone by exact email address as an editor, or as someone who can only look. */
export async function inviteToLesson(_prev: FormState, fd: FormData): Promise<FormState> {
  const lessonId = String(fd.get("lessonId") ?? "");
  const access = await loadLesson(lessonId, "own");
  if (failed(access)) return { error: access.error };
  const role = fd.get("role") === "commenter" ? "commenter" : "editor";
  const email = String(fd.get("email") ?? "").trim();
  if (!email) return { error: "Type the email address of the person to invite." };
  const { error } = await access.supabase.rpc("invite_to_lesson", { p_lesson: lessonId, p_email: email, p_role: role });
  if (error) {
    console.error(`[inviteToLesson] ${error.code} ${error.message}`);
    return { error: sharingMessage(error) };
  }
  revalidatePath(`/lessons/${lessonId}`);
  // The same answer whether or not they have an account yet: this never reveals who has one.
  return { ok: `Invited ${email}. If they already have an account they can open the lesson now; otherwise they get access when they sign up with this address. No email is sent yet, so tell them.` };
}

/** Owner removes a person (or a waiting invitation); anyone may remove themselves ("leave"). */
export async function removeFromLesson(_prev: FormState, fd: FormData): Promise<FormState> {
  const lessonId = String(fd.get("lessonId") ?? "");
  const userId = String(fd.get("userId") ?? "");
  const email = String(fd.get("email") ?? "");
  if (!isUuid(lessonId) || (userId && !isUuid(userId))) return { error: "That person wasn't found." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("remove_lesson_member", { p_lesson: lessonId, p_user: userId || null, p_email: userId ? null : email || null });
  if (error || !data) {
    if (error) console.error(`[removeFromLesson] ${error.code} ${error.message}`);
    return { error: "Couldn't remove that person." };
  }
  revalidatePath(`/lessons/${lessonId}`);
  revalidatePath("/");
  return null;
}

/** Editor: ask the owner to approve one video as the lesson's final one. */
export async function requestApproval(_prev: FormState, fd: FormData): Promise<FormState> {
  const lessonId = String(fd.get("lessonId") ?? ""), videoId = String(fd.get("videoId") ?? "");
  if (!isUuid(lessonId) || !isUuid(videoId)) return { error: "That video wasn't found." };
  const access = await loadLesson(lessonId, "edit");
  if (failed(access)) return { error: access.error };
  const { error } = await access.supabase.rpc("request_approval", { p_video: videoId, p_message: String(fd.get("message") ?? "").slice(0, 1000) });
  if (error) {
    console.error(`[requestApproval] ${error.code} ${error.message}`);
    return { error: sharingMessage(error) };
  }
  revalidatePath(`/lessons/${lessonId}`);
  return null;
}

/** Editor: take back their own open request. */
export async function withdrawApproval(_prev: FormState, fd: FormData): Promise<FormState> {
  const lessonId = String(fd.get("lessonId") ?? ""), requestId = String(fd.get("requestId") ?? "");
  if (!isUuid(lessonId) || !isUuid(requestId)) return { error: "That request wasn't found." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("withdraw_approval", { p_request: requestId });
  if (error || !data) return { error: "Couldn't withdraw that request." };
  revalidatePath(`/lessons/${lessonId}`);
  return null;
}

/** Owner: approve (the video becomes the lesson's approved one) or reject (a written reason is required). */
export async function decideApproval(_prev: FormState, fd: FormData): Promise<FormState> {
  const lessonId = String(fd.get("lessonId") ?? ""), requestId = String(fd.get("requestId") ?? "");
  if (!isUuid(lessonId) || !isUuid(requestId)) return { error: "That request wasn't found." };
  const access = await loadLesson(lessonId, "own");
  if (failed(access)) return { error: access.error };
  const approve = fd.get("decision") === "approve";
  const note = String(fd.get("note") ?? "").trim().slice(0, 1000);
  if (!approve && !note) return { error: "Write a short reason, so the editor knows what to fix." };
  const prev = String(fd.get("approvedId") ?? "");
  const { error } = await access.supabase.rpc("decide_approval", {
    p_request: requestId, p_approve: approve, p_note: note || null, p_prev_final: isUuid(prev) ? prev : null,
  });
  if (error) {
    console.error(`[decideApproval] ${error.code} ${error.message}`);
    return { error: sharingMessage(error) };
  }
  revalidatePath(`/lessons/${lessonId}`);
  revalidatePath("/");
  return null;
}

/** Marks notifications as read (all of them, or one). Only the person's own can be changed. */
export async function markNotificationsRead(id?: string): Promise<void> {
  const supabase = await createClient();
  const q = supabase.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
  await (id && isUuid(id) ? q.eq("id", id) : q);
  revalidatePath("/", "layout");
}
