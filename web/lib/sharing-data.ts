import { connection } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Lesson } from "@/lib/data";
import { ago, toLesson, type LessonRow } from "@/lib/lesson-view";
import { isRole, type Role } from "@/lib/lesson-roles";
import { lessonPeople, type Person } from "@/lib/lesson-access";
import { utcDayStart } from "@/lib/render-credit";
import { createClient } from "@/lib/supabase/server";

type Db = SupabaseClient;

/** Lessons other people shared with this person (not their own, and not everything an admin could read). */
export async function loadSharedLessons(userId: string): Promise<{ lesson: Lesson; role: Role }[]> {
  await connection();
  const supabase = await createClient();
  const { data, error } = await supabase.from("lesson_members").select("role, lessons(*)").eq("user_id", userId);
  if (error) {
    console.error(`[loadSharedLessons] ${error.code} ${error.message}`); // e.g. migration 0013 not run yet: show nothing
    return [];
  }
  const now = Date.now();
  const out: { lesson: Lesson; role: Role }[] = [];
  for (const m of (data ?? []) as unknown as { role: string; lessons: LessonRow | LessonRow[] | null }[]) {
    const row = Array.isArray(m.lessons) ? m.lessons[0] : m.lessons;
    if (row && isRole(m.role)) out.push({ lesson: toLesson(row, now), role: m.role });
  }
  return out;
}

export type Invite = { email: string; role: Role };
/** Invitations still waiting for the person to sign up (the owner sees these). */
export async function loadInvites(supabase: Db, lessonId: string): Promise<Invite[]> {
  const { data } = await supabase.from("lesson_invites").select("email, role").eq("lesson_id", lessonId).order("created_at");
  return ((data as Invite[] | null) ?? []).filter((i) => isRole(i.role));
}

export type Notice = { id: string; kind: string; lesson_id: string | null; message: string; read_at: string | null; created_at: string; when: string };

export async function loadNotifications(limit = 30): Promise<{ items: Notice[]; unread: number }> {
  await connection();
  const supabase = await createClient();
  const [list, count] = await Promise.all([
    supabase.from("notifications").select("id, kind, lesson_id, message, read_at, created_at").order("created_at", { ascending: false }).limit(limit),
    supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null),
  ]);
  if (list.error) return { items: [], unread: 0 }; // migration 0013 not run yet
  const now = Date.now(); // read here, not in a page component
  const items = ((list.data as Omit<Notice, "when">[] | null) ?? []).map((n) => ({ ...n, when: ago(n.created_at, now) }));
  return { items, unread: count.count ?? 0 };
}

export type ApprovalRequest = {
  id: string; lesson_id: string; video_id: string; requested_by: string; message: string | null;
  state: "pending" | "approved" | "rejected" | "withdrawn"; decision_note: string | null; created_at: string; decided_at: string | null;
};

/** The newest approval requests for a lesson (everyone on the lesson can read them). */
export async function loadApprovalRequests(supabase: Db, lessonId: string): Promise<ApprovalRequest[]> {
  const { data, error } = await supabase.from("approval_requests")
    .select("id, lesson_id, video_id, requested_by, message, state, decision_note, created_at, decided_at")
    .eq("lesson_id", lessonId).order("created_at", { ascending: false }).limit(30);
  if (error) return [];
  return (data as ApprovalRequest[] | null) ?? [];
}

export type ReviewItem = { request: ApprovalRequest; lessonTitle: string; by: string; when: string };

/** "Needs your review": open requests on lessons this person owns. */
export async function loadNeedsReview(userId: string): Promise<ReviewItem[]> {
  await connection();
  const supabase = await createClient();
  const { data, error } = await supabase.from("approval_requests")
    .select("id, lesson_id, video_id, requested_by, message, state, decision_note, created_at, decided_at, lessons!inner(title, owner_id)")
    .eq("state", "pending").eq("lessons.owner_id", userId).order("created_at", { ascending: false }).limit(20);
  if (error) return [];
  const rows = (data ?? []) as unknown as (ApprovalRequest & { lessons: { title: string } | { title: string }[] })[];
  const names = new Map<string, string>();
  await Promise.all([...new Set(rows.map((r) => r.lesson_id))].map(async (id) => {
    for (const p of await lessonPeople(supabase, id)) names.set(p.user_id, p.name);
  }));
  const now = Date.now();
  return rows.map((r) => ({ when: ago(r.created_at, now), request: r, lessonTitle: (Array.isArray(r.lessons) ? r.lessons[0] : r.lessons)?.title ?? "Lesson", by: names.get(r.requested_by) ?? "An editor" }));
}

/** How many of this person's own daily videos are used today (queued, working or done count; failed ones don't). */
export async function videosUsedToday(supabase: Db, userId: string): Promise<number> {
  const { count } = await supabase.from("jobs").select("id", { count: "exact", head: true })
    .eq("owner_id", userId).eq("kind", "video").in("state", ["queued", "working", "done"]).gte("created_at", utcDayStart(new Date()));
  return count ?? 0;
}

/** Who is making a video for this lesson right now, if anyone (anyone on the lesson can see this). */
export async function activeRenderer(supabase: Db, lessonId: string, userId: string, people: Person[]): Promise<{ name: string; mine: boolean } | null> {
  const { data } = await supabase.from("jobs").select("owner_id").eq("lesson_id", lessonId).eq("kind", "video").in("state", ["queued", "working"]).limit(1);
  const owner = (data?.[0] as { owner_id: string } | undefined)?.owner_id;
  if (!owner) return null;
  return { name: people.find((p) => p.user_id === owner)?.name ?? "Someone", mine: owner === userId };
}
