import { createClient, getSession } from "@/lib/supabase/server";
import type { LessonRow } from "@/lib/lesson-view";
import { isUuid } from "@/lib/ids";
import { isRole, refusal, roleAllows, type Need, type Role } from "@/lib/lesson-roles";

type Db = Awaited<ReturnType<typeof createClient>>;

export type LessonAccess = { row: LessonRow; role: Role; supabase: Db; userId: string };

/**
 * The one place that decides who may open or change a lesson. Every action, page and route loads its lesson through this
 * (never by filtering on owner_id itself), so a role check cannot be forgotten in one spot.
 *   need "view": anyone on the lesson;  "edit": the owner and editors;  "own": the owner only.
 * Returns the lesson, the person's role, and a database client that acts as them; or `{ error }` in plain words.
 * The database applies the same rules again (row-level security), so this is a second lock, not the only one.
 */
export async function loadLesson(id: string, need: Need): Promise<LessonAccess | { error: string }> {
  if (!isUuid(id)) return { error: "That lesson wasn't found." };
  const { user, profile } = await getSession();
  if (!user || !profile || profile.suspended) return { error: "Sign in again." };
  const supabase = await createClient();
  const { data } = await supabase.from("lessons").select("*").eq("id", id).maybeSingle();
  if (!data) return { error: "That lesson wasn't found." };
  const row = data as LessonRow;

  let role: Role | null = null;
  if (row.owner_id === user.id) role = "owner";
  else {
    const { data: m } = await supabase.from("lesson_members").select("role").eq("lesson_id", id).eq("user_id", user.id).maybeSingle();
    if (isRole(m?.role)) role = m.role;
    else if (profile.is_admin) role = "commenter"; // an admin can read any lesson (the database allows reading only)
  }
  if (!role) return { error: "That lesson wasn't found." };
  if (!roleAllows(role, need)) return { error: refusal(role, need) };
  return { row, role, supabase, userId: user.id };
}

export const failed = (r: LessonAccess | { error: string }): r is { error: string } => "error" in r;

export type Person = { user_id: string; name: string; role: Role; email: string | null };

/** Everyone on a lesson (owner first). Emails come back only for the owner. */
export async function lessonPeople(supabase: Db, lessonId: string): Promise<Person[]> {
  const { data } = await supabase.rpc("lesson_people", { p_lesson: lessonId });
  const rows = (data as Person[] | null) ?? [];
  return rows.filter((p) => isRole(p.role)).sort((a, b) => (a.role === "owner" ? -1 : b.role === "owner" ? 1 : a.name.localeCompare(b.name)));
}
