// Who may do what on a lesson. Pure rules (tested); the database enforces the same rules, so this is only for choosing
// what to show and for giving a clear message before a request is sent. See docs/collaborative-editing-design.md section 4.

export type Role = "owner" | "editor" | "commenter";
export type Need = "view" | "edit" | "own";

const RANK: Record<Role, number> = { commenter: 1, editor: 2, owner: 3 };
const NEEDED: Record<Need, number> = { view: 1, edit: 2, own: 3 };

export const isRole = (v: unknown): v is Role => v === "owner" || v === "editor" || v === "commenter";

/** Does this role give at least what is needed? A person with no role gets nothing. */
export function roleAllows(role: Role | null | undefined, need: Need): boolean {
  return !!role && RANK[role] >= NEEDED[need];
}

/** The plain-words reason to show someone who has a role but not enough of it. */
export function refusal(role: Role, need: Need): string {
  if (need === "own") return "Only the lesson's owner can do that.";
  return role === "commenter" ? "You can look at this lesson but not change it." : "You can't change this lesson.";
}

export const roleLabel = (role: Role): string => (role === "owner" ? "Owner" : role === "editor" ? "Editor" : "Can view");

/** "Edi is making a video" / "You are making a video", for the Make video button. */
export function renderingNote(rendering: { name: string; mine: boolean } | null): string | null {
  if (!rendering) return null;
  return rendering.mine ? "Your video is being made." : `${rendering.name} is making a video. Wait for it to finish.`;
}
