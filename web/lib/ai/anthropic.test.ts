import Anthropic from "@anthropic-ai/sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { anthropicProvider, DEFAULT_MODEL, type AICall, type AIResponse } from "@/lib/ai/anthropic";
import { AIUserError, aiErrorMessage } from "@/lib/ai/errors";
import { extractJson } from "@/lib/ai/json";

const req = { kind: "ideas" as const, idea: "x", prompt: "Write three ideas." };
const reply = (text: string, extra: Partial<AIResponse> = {}): AIResponse => ({ content: [{ type: "text", text }], stop_reason: "end_turn", ...extra });
const fake = (res: AIResponse | Error) => vi.fn<AICall>(async () => { if (res instanceof Error) throw res; return res; });
const apiError = (status: number, message: string) => Anthropic.APIError.generate(status, { type: "error", error: { type: "invalid_request_error", message } }, message, new Headers());

afterEach(() => vi.restoreAllMocks());

describe("extractJson", () => {
  it("reads plain JSON", () => {
    expect(extractJson('{"a":1}')).toEqual({ a: 1 });
    expect(extractJson("[1,2]")).toEqual([1, 2]);
  });
  it("reads JSON inside a code fence", () => {
    expect(extractJson('```json\n{"a": [1, 2]}\n```')).toEqual({ a: [1, 2] });
    expect(extractJson("```\n[1]\n```")).toEqual([1]);
  });
  it("reads JSON with a sentence around it, and brackets inside strings", () => {
    expect(extractJson('Here you go: {"t": "a } b", "n": [1]} Hope that helps.')).toEqual({ t: "a } b", n: [1] });
  });
  it("returns undefined when there is none", () => {
    expect(extractJson("")).toBeUndefined();
    expect(extractJson("I could not do that.")).toBeUndefined();
    expect(extractJson('{"broken": ')).toBeUndefined();
  });
});

describe("anthropicProvider request", () => {
  it("sends the prompt to Haiku 5.5 with the effort set explicitly and no sampling or thinking settings", async () => {
    const call = fake(reply("[1]"));
    await anthropicProvider({ call }).json(req);
    const p = call.mock.calls[0][0] as Record<string, unknown>;
    expect(p.model).toBe("claude-haiku-5-5");
    expect(p.model).toBe(DEFAULT_MODEL);
    expect(p.output_config).toEqual({ effort: "medium" });
    expect(p.messages).toEqual([{ role: "user", content: "Write three ideas." }]);
    expect(p.max_tokens).toBe(20000);
    for (const k of ["temperature", "top_p", "top_k", "thinking", "tool_choice"]) expect(p).not.toHaveProperty(k);
  });

  it("takes the model and effort from settings, ignoring a bad effort", async () => {
    const call = fake(reply("[1]"));
    await anthropicProvider({ call, model: "claude-sonnet-5-5", effort: "high" }).json(req);
    expect(call.mock.calls[0][0]).toMatchObject({ model: "claude-sonnet-5-5", output_config: { effort: "high" } });
    const call2 = fake(reply("[1]"));
    await anthropicProvider({ call: call2, effort: "turbo" }).json(req);
    expect(call2.mock.calls[0][0]).toMatchObject({ output_config: { effort: "medium" } });
  });

  it("passes the abort signal through", async () => {
    const call = fake(reply("[1]"));
    const ctl = new AbortController();
    await anthropicProvider({ call }).json(req, { signal: ctl.signal });
    expect(call.mock.calls[0][1]?.signal).toBe(ctl.signal);
  });
});

describe("anthropicProvider answer", () => {
  it("joins the text blocks and ignores thinking blocks", async () => {
    const res: AIResponse = { stop_reason: "end_turn", content: [{ type: "thinking" }, { type: "text", text: '{"a":' }, { type: "text", text: "1}" }] };
    expect(await anthropicProvider({ call: fake(res) }).json(req)).toEqual({ a: 1 });
  });

  it("logs token usage on the server", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    await anthropicProvider({ call: fake(reply("[1]", { usage: { input_tokens: 1200, output_tokens: 340 } })) }).json(req);
    expect(info).toHaveBeenCalledWith("[ai] ideas claude-haiku-5-5 in=1200 out=340");
  });

  it("tries again thinking less when an answer is cut off, and only once", async () => {
    const calls: Record<string, unknown>[] = [];
    const replies = [reply('{"a":', { stop_reason: "max_tokens" }), reply('{"a":1}')];
    const p = anthropicProvider({ effort: "medium", call: async (params) => { calls.push(params); return replies.shift()!; } });
    await expect(p.json(req)).resolves.toEqual({ a: 1 });
    expect(calls.map((c) => (c.output_config as { effort: string }).effort)).toEqual(["medium", "low"]);
  });

  it("explains a refusal in plain words", async () => {
    const p = anthropicProvider({ call: fake(reply("", { stop_reason: "refusal" })) });
    await expect(p.json(req)).rejects.toBeInstanceOf(AIUserError);
    await expect(p.json(req)).rejects.toThrow(/declined/);
  });

  it("treats a cut-off or non-JSON answer as a failure that is not shown verbatim", async () => {
    const cut = anthropicProvider({ call: fake(reply('{"a":', { stop_reason: "max_tokens" })) });
    await expect(cut.json(req)).rejects.toThrow(/cut off/);
    const bad = anthropicProvider({ call: fake(reply("Sorry, no.")) });
    const err = await bad.json(req).catch((e) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(AIUserError);
    expect(aiErrorMessage(err, "generic")).toBe("generic");
  });
});

describe("anthropicProvider errors", () => {
  const run = (e: Error) => anthropicProvider({ call: fake(e) }).json(req).catch((x: unknown) => x);

  it("explains a rejected key", async () => {
    const err = await run(apiError(401, "invalid x-api-key"));
    expect(err).toBeInstanceOf(AIUserError);
    expect((err as Error).message).toMatch(/ANTHROPIC_API_KEY/);
  });
  it("explains a missing model", async () => {
    expect(((await run(apiError(404, "model: nope"))) as Error).message).toMatch(/ANTHROPIC_MODEL/);
  });
  it("explains a busy service", async () => {
    expect(((await run(apiError(429, "slow down"))) as Error).message).toMatch(/busy/);
  });
  it("explains an empty balance, but not other bad requests", async () => {
    const credit = await run(apiError(400, "Your credit balance is too low to access the Anthropic API."));
    expect(credit).toBeInstanceOf(AIUserError);
    expect((credit as Error).message).toMatch(/out of credit/);
    expect(await run(apiError(400, "messages: field required"))).not.toBeInstanceOf(AIUserError);
  });
  it("shows our own messages and hides unexpected ones", () => {
    expect(aiErrorMessage(new AIUserError("Add credit."), "generic")).toBe("Add credit.");
    expect(aiErrorMessage(new Error("socket hang up"), "generic")).toBe("generic");
  });
});
