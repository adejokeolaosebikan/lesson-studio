"use server";

import { revalidatePath } from "next/cache";
import { activeProfile } from "@/lib/config";
import { createClient, getSession } from "@/lib/supabase/server";
import { isUuid } from "@/lib/ids";

export async function reviewAction(_prev: string | null, data: FormData) {
  const id = data.get("video");
  const action = data.get("action");
  const review = data.get("review");
  const { profile } = await getSession();
  if (!activeProfile(profile) || !isUuid(id)) return "Video unavailable.";
  const db = await createClient();
  if (action === "share") {
    const email = String(data.get("email") ?? "").trim();
    if (!email || email.length > 254) return "Check the email address.";
    const result = await db.rpc("share_draft", { p_video: id, p_email: email });
    if (result.error || !result.data) return "Choose another verified Studio account and an unshared draft.";
  } else if (!isUuid(review)) {
    return "This review is no longer available.";
  } else if (action === "comment") {
    const seconds = Number(data.get("seconds"));
    const note = String(data.get("note") ?? "").trim();
    if (!note || note.length > 1000 || !data.has("seconds") || !Number.isSafeInteger(seconds) || seconds < 0) return "Check the time and comment.";
    const { error } = await db.from("draft_notes").insert({ review_id: review, seconds, note });
    if (error) return "Couldn’t add that comment. Check the time and refresh to see if the review is still open.";
  } else if (action === "close") {
    const removed = await db.from("draft_reviews").delete().eq("owner_id", profile.id)
      .eq("video_id", id).eq("id", review).select("id").maybeSingle();
    if (!removed.data) return "This review is no longer available.";
  } else return "Unknown review action.";
  revalidatePath(`/drafts/${id}`);
  revalidatePath("/lessons/[id]", "page");
  revalidatePath("/");
  return null;
}
