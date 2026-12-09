import { afterEach, describe, expect, it, vi } from "vitest";
import { getProvider } from "../provider";
import { checkZaiPlanOwner } from "../zai-plan";
import { listModels, normalizeRows } from "./list";
import { configuredProviders, requireProvider, type CatalogProvider } from "./providers";
import { selectedWriter } from "./writer";

function provider(id: string): CatalogProvider {
  return { id, name: id, base: "https://example.test/v1", keys: [], prices: "https://example.test/prices" };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("writing catalogs", () => {
  it("uses account-listed text models and converts per-token prices without losing zero", () => {
    const rows = normalizeRows(
      provider("openrouter"),
      [
        { id: "draft", context_length: 1234, pricing: { prompt: "0", completion: "0.0000002" } },
        { id: "router", pricing: { prompt: "-1", completion: "-1" } },
        { id: "voice", architecture: { output_modalities: ["audio"] } },
      ],
      { other: { name: "Not returned by the provider" } },
    );
    expect(rows.map((m) => m.id)).toEqual(["draft", "router"]);
    expect(rows[0]).toMatchObject({ input: 0, context: 1234 });
    expect(rows[0].output).toBeCloseTo(0.2);
    expect(rows[1]).toMatchObject({ input: null, output: null, variableRate: true });
  });

  it("preserves unpublished prices and distinguishes local weights from cloud aliases", () => {
    expect(
      normalizeRows(provider("groq"), [{ id: "allam-2-7b" }], { "allam-2-7b": { cost: { input: 0, output: 0 } } })[0]
        .input,
    ).toBeNull();
    const local = normalizeRows(
      provider("ollama"),
      [
        { name: "local", capabilities: ["completion"] },
        { name: "embedding", capabilities: ["embedding"] },
        { name: "cloud", remote_model: "cloud-alias" },
      ],
      {},
    );
    expect(local.map((m) => [m.id, m.input])).toEqual([
      ["cloud", null],
      ["local", 0],
    ]);
  });

  it("rejects saved Z.AI choices and a standard API override before sending any request", () => {
    vi.stubEnv("ZAI_API_KEY", "plan-test");
    vi.stubEnv("AI_PROVIDER", "openai-compatible");
    vi.stubEnv("AI_BASE_URL", "https://api.z.ai/api/paas/v4");
    vi.stubEnv("AI_API_KEY", "plan-test");
    vi.stubEnv("AI_MODEL", "glm-5.4");
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);

    const ids = configuredProviders().map((p) => p.id);
    expect(ids).not.toContain("zai");
    expect(ids).not.toContain("openai-compatible");
    expect(() => listModels("zai")).toThrow(/Coding Plan/);
    expect(() => getProvider()).toThrow(/Coding Plan/);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("routes the plan owner's writing to the Coding Plan with its dedicated key and quota rates", async () => {
    vi.stubEnv("ZAI_CODING_PLAN_USER_ID", "owner");
    vi.stubEnv("ZAI_CODING_PLAN_API_KEY", "plan-key");
    vi.stubEnv("ZAI_API_KEY", "other-key");
    expect(() => checkZaiPlanOwner("zai-coding-plan", "another-account")).toThrow(/owner/);
    checkZaiPlanOwner("zai-coding-plan", "owner");
    const fetcher = vi
      .fn()
      .mockResolvedValue(Response.json({ choices: [{ message: { content: '{"items":["draft"]}' } }] }));
    vi.stubGlobal("fetch", fetcher);
    const provider = requireProvider("zai-coding-plan");
    const models = await listModels(provider.id);
    expect(models.map((m) => m.id)).toEqual(["glm-5.4", "glm-5.3", "glm-5.3-flash"]);
    expect(models[0]).toMatchObject({ context: 1_000_000, input: null, planCreditsPer10k: { input: 4.6, output: 16 } });
    expect(fetcher).not.toHaveBeenCalled();
    expect(
      await selectedWriter(provider, models[0], "lesson").json({
        kind: "ideas",
        idea: "",
        prompt: "Write lesson ideas",
      }),
    ).toEqual(["draft"]);
    expect(fetcher).toHaveBeenCalledExactlyOnceWith(
      "https://api.z.ai/api/coding/paas/v4/chat/completions",
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: "Bearer plan-key", "User-Agent": "Lesson-Studio/0.1" }),
        redirect: "error",
      }),
    );
  });

  it("uses only the Go catalog and its declared protocols for OpenCode", async () => {
    vi.stubEnv("OPENCODE_GO_API_KEY", "go-example");
    const matches = configuredProviders().filter((p) => p.id.includes("opencode"));
    expect(matches.map((p) => p.id)).toEqual(["opencode-go"]);
    const [p] = matches;
    const rows = normalizeRows(
      p,
      [
        {
          id: "claude",
          type: "chat",
          api: { messages: { base_url: "https://untrusted.test" } },
          cost: { text: { input: { price: 1.5 }, output: { price: 7 } } },
        },
        { id: "decision", type: "decision" },
      ],
      {},
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ protocol: "messages", input: 1.5, output: 7 });
    const fetcher = vi.fn().mockResolvedValue(Response.json({ content: [{ type: "text", text: '["example"]' }] }));
    vi.stubGlobal("fetch", fetcher);
    const response = await selectedWriter(p, rows[0], "lesson-1").json({
      kind: "ideas",
      idea: "",
      prompt: "Write an idea.",
    });
    expect(response).toEqual(["example"]);
    expect(fetcher).toHaveBeenCalledWith(
      "https://opencode.ai/inference/go/anthropic/v1/messages",
      expect.objectContaining({
        redirect: "error",
        headers: expect.objectContaining({ "x-opencode-session": "lesson-1", "x-api-key": "go-example" }),
      }),
    );
  });
});
