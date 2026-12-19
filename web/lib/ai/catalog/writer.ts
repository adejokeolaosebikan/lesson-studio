import { zaiPlanId } from "../zai-plan";
import { AIUserError } from "../errors";
import { extractJson } from "../json";
import { openAICompatibleProvider } from "../openai-compatible";
import type { AIProvider } from "../provider";
import { apiHeaders, credential, type CatalogProvider } from "./providers";
import type { WritingModel } from "./types";

const system = "Write short educational lessons. Return only the requested JSON.";
type TextPart = { type?: string; text?: string; thought?: boolean };
type Reply = {
  content?: TextPart[];
  output?: { type: string; content?: TextPart[] }[];
  candidates?: { content?: { parts?: TextPart[] } }[];
};

export function selectedWriter(p: CatalogProvider, m: WritingModel, lessonId: string): AIProvider {
  // Origins and paths are owned by the server. The catalog supplies a protocol, never a credential destination.
  const goBase = "https://opencode.ai/inference/go";
  const clientHeaders: Record<string, string> =
    p.id === "opencode-go"
      ? { "User-Agent": "Lesson-Studio/0.1", "x-opencode-session": lessonId }
      : p.id === zaiPlanId
        ? { "User-Agent": "Lesson-Studio/0.1" }
        : {};
  if (m.protocol === "chat") {
    return openAICompatibleProvider({
      name: p.id,
      model: m.id,
      headers: clientHeaders,
      apiKey: credential(p),
      baseUrl: p.id === "opencode-go" ? goBase + "/openai/v1" : p.base,
    });
  }
  return {
    name: p.id,
    async json(req, options) {
      let path: string, body: object;
      const headers: Record<string, string> = {
        ...apiHeaders(p),
        ...clientHeaders,
        "Content-Type": "application/json",
      };
      if (m.protocol === "responses") {
        path = (p.id === "opencode-go" ? goBase + "/openai/v1" : p.base) + "/responses";
        body = { model: m.id, instructions: system, input: req.prompt, store: false };
      } else if (m.protocol === "messages") {
        path = (p.id === "opencode-go" ? goBase + "/anthropic/v1" : p.base) + "/messages";
        headers["anthropic-version"] = "2023-06-01";
        headers["x-api-key"] = credential(p)!;
        body = { model: m.id, max_tokens: 4096, system, messages: [{ role: "user", content: req.prompt }] };
      } else {
        path =
          (p.id === "opencode-go" ? goBase + "/google/v1beta" : p.base) +
          "/models/" +
          encodeURIComponent(m.id) +
          ":generateContent";
        headers["x-goog-api-key"] = credential(p)!;
        body = {
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: "user", parts: [{ text: req.prompt }] }],
        };
      }
      const timeout = AbortSignal.timeout(120000);
      const r = await fetch(path, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        redirect: "error",
        signal: options?.signal ? AbortSignal.any([timeout, options.signal]) : timeout,
      });
      if (!r.ok)
        throw new AIUserError(
          `${p.name} returned HTTP ${r.status} for ${m.id}. Check your account access or choose another writing model.`,
        );
      const data = (await r.json()) as Reply;
      const parts =
        m.protocol === "messages"
          ? data.content?.filter((x) => x.type === "text")
          : m.protocol === "responses"
            ? data.output
                ?.filter((x) => x.type === "message")
                .flatMap((x) => x.content ?? [])
                .filter((x) => x.type === "output_text")
            : data.candidates?.[0]?.content?.parts?.filter((x) => !x.thought);
      const result = extractJson((parts ?? []).map((x) => x.text ?? "").join(""));
      if (result === undefined)
        throw new AIUserError(`${m.id} returned an incomplete lesson. Try again or choose another writing model.`);
      return result;
    },
  };
}
