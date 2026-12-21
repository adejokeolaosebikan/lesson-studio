import { afterEach, describe, expect, it, vi } from "vitest";
import { createClient, getSession } from "@/lib/supabase/server";
import { loadLesson } from "@/lib/lesson-access";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(), getSession: vi.fn() }));

const LESSON = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const ME = "22222222-2222-2222-2222-222222222222";
const OWNER = "11111111-1111-1111-1111-111111111111";

/** A fake database: `lesson` is what the lessons table shows this person (null = row-level security hides it), `member` their membership. */
function setup(opts: { lesson: Record<string, unknown> | null; member?: string | null; admin?: boolean; suspended?: boolean; signedIn?: boolean }) {
  vi.mocked(getSession).mockResolvedValue(opts.signedIn === false
    ? { user: null, profile: null }
    : { user: { id: ME }, profile: { id: ME, is_admin: !!opts.admin, suspended: !!opts.suspended } as never });
  const calls: string[] = [];
  const db = {
    from: (table: string) => {
      calls.push(table);
      const result = table === "lessons" ? { data: opts.lesson } : { data: opts.member ? { role: opts.member } : null };
      const chain: Record<string, unknown> = {};
      chain.select = () => chain; chain.eq = () => chain; chain.maybeSingle = async () => result;
      return chain;
    },
  };
  vi.mocked(createClient).mockResolvedValue(db as never);
  return calls;
}

afterEach(() => vi.clearAllMocks());

describe("loadLesson", () => {
  it("rejects an id that is not a uuid without touching the database", async () => {
    const calls = setup({ lesson: null });
    expect(await loadLesson("nope", "view")).toEqual({ error: "That lesson wasn't found." });
    expect(calls).toEqual([]);
  });
  it("refuses a signed-out or suspended person", async () => {
    setup({ lesson: null, signedIn: false });
    expect(await loadLesson(LESSON, "view")).toHaveProperty("error");
    setup({ lesson: { id: LESSON, owner_id: OWNER }, member: "editor", suspended: true });
    expect(await loadLesson(LESSON, "view")).toHaveProperty("error");
  });
  it("says 'not found' for a stranger (the database shows them nothing), never that it exists", async () => {
    setup({ lesson: null });
    expect(await loadLesson(LESSON, "view")).toEqual({ error: "That lesson wasn't found." });
  });
  it("gives the owner every level", async () => {
    setup({ lesson: { id: LESSON, owner_id: ME } });
    for (const need of ["view", "edit", "own"] as const) expect(await loadLesson(LESSON, need)).toMatchObject({ role: "owner", userId: ME });
  });
  it("lets an editor view and edit but not own", async () => {
    setup({ lesson: { id: LESSON, owner_id: OWNER }, member: "editor" });
    expect(await loadLesson(LESSON, "edit")).toMatchObject({ role: "editor" });
    expect(await loadLesson(LESSON, "own")).toEqual({ error: "Only the lesson's owner can do that." });
  });
  it("lets a commenter look but not change", async () => {
    setup({ lesson: { id: LESSON, owner_id: OWNER }, member: "commenter" });
    expect(await loadLesson(LESSON, "view")).toMatchObject({ role: "commenter" });
    expect(await loadLesson(LESSON, "edit")).toEqual({ error: "You can look at this lesson but not change it." });
  });
  it("lets an admin read a lesson but not change it", async () => {
    setup({ lesson: { id: LESSON, owner_id: OWNER }, admin: true });
    expect(await loadLesson(LESSON, "view")).toMatchObject({ role: "commenter" });
    expect(await loadLesson(LESSON, "edit")).toHaveProperty("error");
  });
  it("treats a readable lesson with no membership as not found", async () => {
    setup({ lesson: { id: LESSON, owner_id: OWNER } });
    expect(await loadLesson(LESSON, "view")).toEqual({ error: "That lesson wasn't found." });
  });
});
