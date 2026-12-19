import { afterEach, describe, expect, it, vi } from "vitest";
import { AIUserError } from "@/lib/ai/errors";
import { openAICompatibleProvider, unwrapItems } from "@/lib/ai/openai-compatible";

type Body = { model: string; messages: { role: string; content: string }[]; temperature?: number; response_format?: unknown };
const chat = (content: string, extra: Record<string, unknown> = {}) =>
  new Response(JSON.stringify({ choices: [{ message: { content }, finish_reason: "stop" }], ...extra }), { status: 200 });
const status = (code: number) => new Response("{}", { status: code });

const make = (replies: (Response | Error)[], over: Partial<Parameters<typeof openAICompatibleProvider>[0]> = {}) => {
  over = { retryDelayMs: 0, ...over }; // no real waiting in tests
  const queue = [...replies];
  const fetcher = vi.fn(async () => { const r = queue.shift()!; if (r instanceof Error) throw r; return r; });
  const provider = openAICompatibleProvider({ name: "groq", baseUrl: "https://api.example.com/v1/", model: "m-1", apiKey: "k-123", fetcher: fetcher as unknown as typeof fetch, ...over });
  const body = (i = 0) => JSON.parse((fetcher.mock.calls[i] as unknown as [string, { body: string }])[1].body) as Body;
  const init = (i = 0) => (fetcher.mock.calls[i] as unknown as [string, RequestInit])[1];
  return { provider, fetcher, body, init };
};
const ideas = { kind: "ideas" as const, idea: "x", prompt: "Give ideas." };
const plan = { kind: "plan" as const, title: "T", settings: { durationSec: 90, speed: "normal" as const }, prompt: "Write the plan." };

afterEach(() => vi.restoreAllMocks());

describe("request", () => {
  it("posts to the chat endpoint with the key, JSON mode and a low temperature", async () => {
    const t = make([chat('{"a":1}')]);
    await t.provider.json(plan);
    expect((t.fetcher.mock.calls[0] as unknown as [string])[0]).toBe("https://api.example.com/v1/chat/completions");
    expect((t.init().headers as Record<string, string>).Authorization).toBe("Bearer k-123");
    const b = t.body();
    expect(b).toMatchObject({ model: "m-1", temperature: 0.4, response_format: { type: "json_object" } });
    expect(b.messages[0].role).toBe("system");
    expect(b.messages[1]).toEqual({ role: "user", content: "Write the plan." });
  });

  it("sends a picture, then the question, when asked to find something in a screenshot", async () => {
    const t = make([chat('{"found":true,"box":[1,2,3,4]}')]);
    const out = await t.provider.json({ kind: "locate", prompt: "Find the button.", image: { mime: "image/webp", base64: "QUJD" } });
    expect(out).toEqual({ found: true, box: [1, 2, 3, 4] });
    const content = t.body().messages[1].content as unknown as { type: string; image_url?: { url: string }; text?: string }[];
    expect(content[0]).toEqual({ type: "image_url", image_url: { url: "data:image/webp;base64,QUJD" } });
    expect(content[1]).toEqual({ type: "text", text: "Find the button." });
    expect(t.body().messages[0].content).toContain("screenshots");
  });

  it("sends no Authorization header when there is no key (Ollama)", async () => {
    const t = make([chat("{}")], { apiKey: undefined });
    await t.provider.json(plan);
    expect(t.init().headers).not.toHaveProperty("Authorization");
  });

  it("asks list-shaped answers to be wrapped in an object, and unwraps them", async () => {
    const t = make([chat('{"items":[{"title":"A"},{"title":"B"}]}')]);
    const out = await t.provider.json(ideas);
    expect(t.body().messages[1].content).toContain('{"items":');
    expect(out).toEqual([{ title: "A" }, { title: "B" }]);
  });

  it("leaves object answers alone", () => {
    expect(unwrapItems({ title: "T", sections: [] })).toEqual({ title: "T", sections: [] });
    expect(unwrapItems([1, 2])).toEqual([1, 2]);
    expect(unwrapItems({ items: "not a list" })).toEqual({ items: "not a list" });
  });

  it("retries once without JSON mode and temperature when the service rejects them", async () => {
    const t = make([status(400), chat('{"ok":true}')]);
    expect(await t.provider.json(plan)).toEqual({ ok: true });
    expect(t.fetcher).toHaveBeenCalledTimes(2);
    expect(t.body(1)).not.toHaveProperty("response_format");
    expect(t.body(1)).not.toHaveProperty("temperature");
  });
});

describe("answer", () => {
  it("strips a reasoning model's <think> block and reads fenced JSON", async () => {
    const t = make([chat('<think>let me see {"fake": 1}</think>\n```json\n{"real": 2}\n```')]);
    expect(await t.provider.json(plan)).toEqual({ real: 2 });
  });

  it("logs token usage", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    await make([chat("{}", { usage: { prompt_tokens: 900, completion_tokens: 210 } })]).provider.json(plan);
    expect(info).toHaveBeenCalledWith("[ai] plan groq/m-1 in=900 out=210");
  });

  const cutOff = () => new Response(JSON.stringify({ choices: [{ message: { content: '{"a":' }, finish_reason: "length" }] }));

  it("fails clearly on a cut-off, a filtered or a non-JSON answer, after one more try", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(make([cutOff(), cutOff()]).provider.json(plan)).rejects.toThrow(/cut off/);
    const filtered = new Response(JSON.stringify({ choices: [{ message: { content: "" }, finish_reason: "content_filter" }] }));
    await expect(make([filtered]).provider.json(plan)).rejects.toBeInstanceOf(AIUserError); // a refusal is not retried
    await expect(make([chat("Sorry, I can't."), chat("Sorry again.")]).provider.json(plan)).rejects.toThrow(/wasn't valid JSON/);
  });

  it("asks again once when the answer is malformed, and uses the good second answer", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const t = make([chat('{"title": "Unfinished', {}), chat('{"title": "Done"}')]);
    expect(await t.provider.json(plan)).toEqual({ title: "Done" });
    expect(t.fetcher).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("returned invalid JSON"));
  });

  it("recovers from a cut-off answer on the second try, and never tries a third time", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await make([cutOff(), chat('{"ok":1}')]).provider.json(plan)).toEqual({ ok: 1 });
    const t = make([chat("nope"), chat("still nope"), chat('{"ok":1}')]);
    await t.provider.json(plan).catch(() => {});
    expect(t.fetcher).toHaveBeenCalledTimes(2);
  });
});

describe("errors", () => {
  const run = (r: Response | Error) => make([r]).provider.json(plan).catch((e: unknown) => e);

  it("explains a rejected key, a missing model and a used-up allowance", async () => {
    expect(((await run(status(401))) as Error).message).toMatch(/provider rejected/);
    expect(((await run(status(403))) as Error).message).toMatch(/provider rejected/);
    expect(((await run(status(404))) as Error).message).toMatch(/"m-1" wasn't found/);
    expect(((await run(status(429))) as Error).message).toMatch(/usage limit/);
  });

  it("keeps other server errors generic", async () => {
    const err = await run(status(500));
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(AIUserError);
  });

  it("retries once when the service is overloaded, and succeeds if it recovers", async () => {
    const t = make([status(503), chat('{"ok":true}')]);
    expect(await t.provider.json(plan)).toEqual({ ok: true });
    expect(t.fetcher).toHaveBeenCalledTimes(2);
  });

  it("says 'overloaded' in plain words after the retry fails too, and never retries more than once", async () => {
    const t = make([status(503), status(503), chat("{}")]);
    const err = await t.provider.json(plan).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AIUserError);
    expect((err as Error).message).toMatch(/overloaded/);
    expect(t.fetcher).toHaveBeenCalledTimes(2);
  });

  it("explains an unreachable service and a timeout", async () => {
    expect(await run(new TypeError("fetch failed"))).toBeInstanceOf(AIUserError);
    const timeout = Object.assign(new Error("timed out"), { name: "TimeoutError" });
    expect(((await run(timeout)) as Error).message).toMatch(/too long/);
  });
});
