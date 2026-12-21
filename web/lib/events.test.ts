import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { aiLabel, fetchActivity, logDone, startActivity } from "@/lib/events";

type Result = { data?: unknown; error?: { code: string; message: string } | null };
/** A stand-in for the Supabase client that records what was written and returns what the test says. */
function fakeDb(opts: { insert?: Result; update?: Result; select?: Result } = {}) {
  const calls: { op: string; table: string; payload?: unknown; id?: string }[] = [];
  const db = {
    from(table: string) {
      return {
        insert(payload: unknown) {
          calls.push({ op: "insert", table, payload });
          const result = opts.insert ?? { data: { id: "evt1" }, error: null };
          return { select: () => ({ single: async () => result }), then: (r: (v: Result) => void) => r(result) };
        },
        update(payload: unknown) {
          return { eq: async (_c: string, id: string) => { calls.push({ op: "update", table, payload, id }); return opts.update ?? { error: null }; } };
        },
        select: () => ({ eq: () => ({ order: () => ({ order: () => ({ limit: async () => opts.select ?? { data: [], error: null } }) }) }) }),
      };
    },
  };
  return { db: db as unknown as SupabaseClient, calls };
}

describe("aiLabel", () => {
  it("names the AI without ever including a key", () => {
    expect(aiLabel({})).toBe("demo AI");
    expect(aiLabel({ AI_PROVIDER: "mock" })).toBe("demo AI");
    expect(aiLabel({ AI_PROVIDER: "gemini", AI_MODEL: "gemini-3.5-flash-lite", AI_API_KEY: "secret" })).toBe("gemini · gemini-3.5-flash-lite");
    expect(aiLabel({ AI_PROVIDER: "anthropic" })).toBe("anthropic · claude-haiku-5-5");
    expect(aiLabel({ AI_PROVIDER: "anthropic", ANTHROPIC_MODEL: "claude-sonnet-5-5" })).toBe("anthropic · claude-sonnet-5-5");
    expect(JSON.stringify(aiLabel({ AI_PROVIDER: "gemini", AI_MODEL: "m", AI_API_KEY: "secret" }))).not.toContain("secret");
  });
});

describe("startActivity", () => {
  it("records a 'working' row, then finishes it as done with a message", async () => {
    const { db, calls } = fakeDb();
    const t = await startActivity(db, "L1", "outline", "Writing the outline");
    expect(calls[0]).toMatchObject({ op: "insert", table: "lesson_events", payload: { lesson_id: "L1", step: "outline", label: "Writing the outline", state: "working" } });
    await t.done("5 slides in 8 seconds");
    expect(calls[1]).toMatchObject({ op: "update", id: "evt1", payload: { state: "done", message: "5 slides in 8 seconds" } });
  });

  it("finishes as an error with the message the user will read", async () => {
    const { db, calls } = fakeDb();
    const t = await startActivity(db, "L1", "idea", "Asking for ideas");
    await t.fail("The AI is busy right now.");
    expect(calls[1]).toMatchObject({ payload: { state: "error", message: "The AI is busy right now." } });
  });

  it("never breaks the action when the log table is missing", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { db, calls } = fakeDb({ insert: { data: null, error: { code: "PGRST205", message: "no table" } } });
    const t = await startActivity(db, "L1", "idea", "x");
    await expect(t.done("fine")).resolves.toBeUndefined();
    await expect(t.fail("bad")).resolves.toBeUndefined();
    expect(calls.filter((c) => c.op === "update")).toHaveLength(0);
    spy.mockRestore();
  });

  it("never throws even if the database client does", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const db = { from: () => { throw new Error("boom"); } } as unknown as SupabaseClient;
    const t = await startActivity(db, "L1", "idea", "x");
    await expect(t.done()).resolves.toBeUndefined();
    spy.mockRestore();
  });
});

describe("logDone and fetchActivity", () => {
  it("keeps the extra row as a signal that earlier activity is available", async () => {
    const page = fakeDb({ select: { data: [{ id: "3" }, { id: "2" }, { id: "1" }] } });
    expect(await fetchActivity(page.db, "L1", 2)).toEqual({ rows: [{ id: "3" }, { id: "2" }], available: true, more: true });
  });

  it("logs an instant event as already finished", async () => {
    const { db, calls } = fakeDb();
    await logDone(db, "L1", "idea", "Idea approved", "My title");
    expect(calls[0].payload).toMatchObject({ state: "done", label: "Idea approved", message: "My title", step: "idea" });
    expect((calls[0].payload as { finished_at: string }).finished_at).toBeTruthy();
  });

  it("distinguishes an unavailable history from an empty history", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const missing = fakeDb({ select: { data: null, error: { code: "PGRST205", message: "x" } } });
    expect(await fetchActivity(missing.db, "L1")).toEqual({ rows: [], available: false });
    const other = fakeDb({ select: { data: null, error: { code: "XX000", message: "x" } } });
    expect(await fetchActivity(other.db, "L1")).toEqual({ rows: [], available: false });
    const ok = fakeDb({ select: { data: [{ id: "1" }], error: null } });
    expect((await fetchActivity(ok.db, "L1")).rows).toHaveLength(1);
    spy.mockRestore();
  });
});
