// The real AI, through the official Anthropic SDK. Turned on with AI_PROVIDER=anthropic and an ANTHROPIC_API_KEY.
import Anthropic from "@anthropic-ai/sdk";
import { AIUserError } from "@/lib/ai/errors";
import { extractJson } from "@/lib/ai/json";
import type { AIProvider } from "@/lib/ai/provider";

/** Cheapest current model, chosen to keep costs near zero. Change it with ANTHROPIC_MODEL in .env.local. */
export const DEFAULT_MODEL = "claude-haiku-5-5";
const EFFORTS = ["low", "medium", "high"] as const;
type Effort = (typeof EFFORTS)[number];

const SYSTEM = "You write short educational micro-lessons. Reply with only the JSON the user asks for: no explanation, no markdown fences.";
const MAX_TOKENS = 20000; // room for thinking plus the answer. The SDK refuses a non-streaming request above about 21,000.

/** The slice of a Messages response this file reads. */
export type AIResponse = {
  content: { type: string; text?: string }[];
  stop_reason: string | null;
  usage?: { input_tokens: number; output_tokens: number };
};
export type AICall = (params: Record<string, unknown>, options?: { signal?: AbortSignal }) => Promise<AIResponse>;

let shared: Anthropic | undefined;
const realCall: AICall = (params, options) => {
  shared ??= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY?.trim() }); // trimmed: pasted keys often carry a stray space
  return shared.messages.create(params as unknown as Anthropic.MessageCreateParamsNonStreaming, options) as unknown as Promise<AIResponse>;
};

/** Turns an SDK error into a message the user can act on. Anything unexpected is rethrown as it is. */
function translate(e: unknown, model: string): unknown {
  if (e instanceof Anthropic.AuthenticationError) return new AIUserError("The AI key was rejected. Check ANTHROPIC_API_KEY in web/.env.local.");
  if (e instanceof Anthropic.PermissionDeniedError) return new AIUserError("The AI key doesn't have access to this model. Check ANTHROPIC_MODEL.");
  if (e instanceof Anthropic.NotFoundError) return new AIUserError(`The AI model "${model}" wasn't found. Check ANTHROPIC_MODEL in web/.env.local.`);
  if (e instanceof Anthropic.RateLimitError) return new AIUserError("The AI is busy right now. Try again in a minute.");
  if (e instanceof Anthropic.APIConnectionError) return new AIUserError("Couldn't reach the AI service. Check your internet connection.");
  // Anthropic reports an empty balance as a 400 whose message mentions the credit balance.
  if (e instanceof Anthropic.BadRequestError && /credit balance/i.test(e.message)) {
    return new AIUserError("The AI account is out of credit. Add credit in the Anthropic Console, then try again.");
  }
  return e;
}

export function anthropicProvider(opts: { call?: AICall; model?: string; effort?: string } = {}): AIProvider {
  const call = opts.call ?? realCall;
  const model = opts.model || process.env.ANTHROPIC_MODEL || DEFAULT_MODEL;
  const wanted = opts.effort || process.env.ANTHROPIC_EFFORT;
  const effort: Effort = (EFFORTS as readonly string[]).includes(wanted ?? "") ? (wanted as Effort) : "medium";

  return {
    name: "anthropic",
    async json(req, options) {
      // A long answer can use up its whole allowance on thinking and get cut off. Once, try again thinking less, which leaves room to finish.
      const attempts: Effort[] = effort === "low" ? ["low"] : [effort, "low"];
      let res!: AIResponse;
      for (const level of attempts) {
        try {
          res = await call(
            { model, max_tokens: MAX_TOKENS, system: SYSTEM, output_config: { effort: level }, messages: [{ role: "user", content: "image" in req ? [{ type: "image", source: { type: "base64", media_type: req.image.mime, data: req.image.base64 } }, { type: "text", text: req.prompt }] : req.prompt }] },
            { signal: options?.signal },
          );
        } catch (e) {
          throw translate(e, model);
        }
        // Server-side record of what each call used, so spend can be checked against the Anthropic Console.
        if (res.usage) console.info(`[ai] ${req.kind} ${model} in=${res.usage.input_tokens} out=${res.usage.output_tokens}`);
        if (res.stop_reason !== "max_tokens") break;
      }

      if (res.stop_reason === "refusal") throw new AIUserError("The AI declined to write this. Try rewording your idea.");
      if (res.stop_reason === "max_tokens") throw new Error("The AI's answer was cut off before it finished.");

      const text = res.content.filter((b) => b.type === "text").map((b) => b.text ?? "").join("");
      const json = extractJson(text);
      if (json === undefined) throw new Error("The AI's answer wasn't valid JSON.");
      return json;
    },
  };
}
