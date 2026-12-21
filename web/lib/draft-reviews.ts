import { activeProfile } from "@/lib/config";
import { createClient, getSession } from "@/lib/supabase/server";

// Optional migration 0012. Existing installations keep their regular video library.
export async function draftReviews(inbox: boolean, lesson?: string) {
  const { profile } = await getSession();
  if (!activeProfile(profile)) return null;
  const db = await createClient();
  const query = db.from("draft_reviews").select("id, video_id, title, reviewer_email")
    .eq(inbox ? "reviewer_id" : "owner_id", profile.id);
  const { data, error } = await (lesson ? query.eq("lesson_id", lesson) : query);
  if (error) return null;
  return data.map(row => ({
    id: String(row.video_id), email: String(row.reviewer_email), review: String(row.id), title: String(row.title),
  }));
}
