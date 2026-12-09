import { zaiPlanId, zaiPlanModels } from "../zai-plan";
import { apiHeaders, requireProvider, type CatalogProvider } from "./providers";
import type { Protocol, WritingModel } from "./types";

// The model endpoints differ in naming, units, and which fields they disclose.
export type ModelRow = {
  id?: string;
  name?: string;
  display_name?: string;
  displayName?: string;
  type?: string;
  active?: boolean;
  context_length?: number;
  context_window?: number;
  max_context_length?: number;
  max_input_tokens?: number;
  inputTokenLimit?: number;
  limit?: { context?: number };
  billing_model_name?: string;
  aliases?: string[];
  pricing?: { prompt?: string; completion?: string };
  cost?: { input?: number; output?: number; text?: { input?: { price?: number }; output?: { price?: number } } };
  modalities?: { input?: string[]; output?: string[] };
  architecture?: { input_modalities?: string[]; output_modalities?: string[] };
  input_modalities?: string[];
  output_modalities?: string[];
  supportedGenerationMethods?: string[];
  capabilities?: string[] | { completion_chat?: boolean };
  api?: Record<string, unknown>;
  remote_model?: string;
};
type Metadata = Record<string, { models: Record<string, ModelRow> }>;
async function json<T>(url: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(url, { ...init, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error(`Catalog returned HTTP ${r.status}.`);
  return r.json();
}

const TTL = 5 * 60 * 1000;
let metadata: { expires: number; value: Promise<Metadata> } | undefined;
function publishedSpecs() {
  if (!metadata || metadata.expires <= Date.now()) {
    metadata = {
      expires: Date.now() + TTL,
      value: json<Metadata>("https://models.dev/api.json").catch(() => {
        metadata = undefined;
        return {};
      }),
    };
  }
  return metadata.value;
}
const number = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null);
const perMillion = (n?: string) => (n?.trim() ? number(Number(n) * 1e6) : null);

// Provider-published exceptions to the secondary metadata feed. Sources and dates are
// recorded in docs/research/writing-model-catalogs.md. An unpublished price is null.
const publishedRates: Record<string, { input: number | null; output: number | null; source: string }> = {
  "groq/allam-2-7b": { input: null, output: null, source: "https://console.groq.com/docs/model/allam-2-7b" },
  "meta/muse-ember-1.1": {
    input: 0.07,
    output: 0.35,
    source: "https://dev.meta.ai/docs/pricing-rate-limits#muse-ember",
  },
  "ollama-cloud/beam": { input: 0.125, output: 0.4, source: "https://ollama.com/pricing" },
};

function modelPricing(p: CatalogProvider, id: string, row: ModelRow, spec: ModelRow) {
  const base = { priceSource: p.prices, variableRate: false };
  if (p.id === "ollama" && !row.remote_model && !/[-:]cloud$/.test(id)) {
    return { ...base, input: 0, output: 0 };
  }
  if (row.pricing?.prompt === "-1" || row.pricing?.completion === "-1") {
    return { ...base, variableRate: true, input: null, output: null };
  }
  const published = publishedRates[p.id + "/" + id];
  const input = number(row.cost?.text?.input?.price) ?? perMillion(row.pricing?.prompt);
  const output = number(row.cost?.text?.output?.price) ?? perMillion(row.pricing?.completion);
  if (input !== null || output !== null) return { ...base, input, output };
  if (published) return { ...base, priceSource: published.source, input: published.input, output: published.output };
  return {
    ...base,
    priceSource: spec.cost ? "https://models.dev" : null,
    input: number(spec.cost?.input),
    output: number(spec.cost?.output),
  };
}

function textModel(row: ModelRow, spec: ModelRow, id: string) {
  if (
    row.active === false ||
    (row.type && ["decision", "embedding", "transcription", "image", "video", "speech"].includes(row.type))
  )
    return false;
  if (row.supportedGenerationMethods && !row.supportedGenerationMethods.includes("generateContent")) return false;
  if (Array.isArray(row.capabilities) && !row.capabilities.includes("completion")) return false;
  if (row.capabilities && !Array.isArray(row.capabilities) && row.capabilities.completion_chat === false) return false;
  const input =
    row.architecture?.input_modalities ?? row.input_modalities ?? row.modalities?.input ?? spec.modalities?.input;
  const output =
    row.architecture?.output_modalities ?? row.output_modalities ?? row.modalities?.output ?? spec.modalities?.output;
  if ((input && !input.includes("text")) || (output && !output.includes("text"))) return false;
  return !/(?:^|[/:-])(?:sam-\d|whisper|orpheus|moderation|prompt-guard|safeguard|embedding|rerank|imagen|veo-|dall-e|transcribe|tts|realtime)|muse-(?:voice|image)|text-embedding|native-audio|image-preview|image-generation/i.test(
    id,
  );
}

export function normalizeRows(p: CatalogProvider, rows: ModelRow[], specs: Record<string, ModelRow>): WritingModel[] {
  const billing = new Map<string, ModelRow>();
  for (const row of rows)
    if (row.id && row.billing_model_name && specs[row.id]?.cost)
      billing.set(row.billing_model_name, specs[row.billing_model_name] ?? specs[row.id]);
  const models = new Map<string, WritingModel>();
  for (const row of rows) {
    const id = (row.id ?? row.name ?? "").replace(/^models\//, "");
    if (!id) continue;
    const spec =
      specs[id] ??
      (row.billing_model_name ? (specs[row.billing_model_name] ?? billing.get(row.billing_model_name)) : undefined) ??
      {};
    if (!textModel(row, spec, id)) continue;
    // Decision routers and batch-only SKUs cannot return an interactive lesson draft.
    if (
      p.id === "openrouter" &&
      (id === "typesafe/jev-router" || id.endsWith(":batch") || /nano-banana|gpt-image|gpt-[^/]*-image/.test(id))
    )
      continue;
    let protocol: Protocol = "chat";
    if (p.id === "opencode-go") {
      if (row.type !== "chat") continue;
      if (row.api?.["chat-completions"]) protocol = "chat";
      else if (row.api?.responses) protocol = "responses";
      else if (row.api?.messages) protocol = "messages";
      else if (row.api?.["generate-content"]) protocol = "generate";
      else continue;
    } else if (p.id === "anthropic") protocol = "messages";
    else if (p.id === "gemini") protocol = "generate";
    else if (p.id === "openai") protocol = "responses";

    models.set(id, {
      id,
      name:
        row.display_name ??
        row.displayName ??
        (row.name?.startsWith("models/") ? undefined : row.name) ??
        spec.name ??
        id,
      context: number(
        row.context_length ??
          row.context_window ??
          row.max_context_length ??
          row.inputTokenLimit ??
          row.max_input_tokens ??
          row.limit?.context ??
          spec.limit?.context ??
          (p.id === "meta" && id === "muse-ember-1.1" ? 1048576 : null),
      ),
      protocol,
      ...modelPricing(p, id, row, spec),
    });
  }
  return [...models.values()].sort((a, b) => a.id.localeCompare(b.id));
}

async function rowsFor(p: CatalogProvider): Promise<ModelRow[]> {
  const headers = apiHeaders(p);
  if (p.id === "ollama" || p.id === "ollama-cloud") {
    const base = p.base.replace(/\/v1$/, "");
    const { models } = await json<{ models: ModelRow[] }>(base + "/api/tags", { headers });
    return Promise.all(
      models.map(async (row) => {
        const info = await json<{
          capabilities?: string[];
          model_info?: Record<string, unknown>;
          remote_model?: string;
        }>(base + "/api/show", {
          method: "POST",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify({ model: row.name }),
        });
        const length = Object.entries(info.model_info ?? {}).find(([key]) => key.endsWith(".context_length"));
        return {
          ...row,
          capabilities: info.capabilities ?? row.capabilities,
          context_length: number(length?.[1]) ?? undefined,
          remote_model: info.remote_model ?? row.remote_model,
        };
      }),
    );
  }
  const url = new URL(p.base + (p.id === "openrouter" ? "/models/user" : "/models"));
  if (p.id === "gemini") url.searchParams.set("pageSize", "1000");
  const rows: ModelRow[] = [];
  const seen = new Set<string>();
  while (!seen.has(url.href)) {
    seen.add(url.href);
    const page = await json<{
      data?: ModelRow[];
      models?: ModelRow[];
      nextPageToken?: string;
      has_more?: boolean;
      last_id?: string;
    }>(url.href, { headers });
    const batch = page.data ?? page.models;
    if (!Array.isArray(batch)) throw new Error("The provider returned an unreadable model list.");
    rows.push(...batch);
    if (page.nextPageToken) url.searchParams.set("pageToken", page.nextPageToken);
    else if (page.has_more && page.last_id) url.searchParams.set("after_id", page.last_id);
    else return rows;
  }
  throw new Error("The provider returned a repeated catalog page.");
}

const catalogs = new Map<string, { expires: number; value: Promise<WritingModel[]> }>();
export function listModels(id: string, refresh = false) {
  const p = requireProvider(id);
  if (id === zaiPlanId) return Promise.resolve(zaiPlanModels);
  const cached = catalogs.get(id);
  if (!refresh && cached && cached.expires > Date.now()) return cached.value;
  const value = Promise.all([rowsFor(p), publishedSpecs()]).then(([rows, data]) =>
    normalizeRows(p, rows, data[p.metadata ?? id]?.models ?? {}),
  );
  catalogs.set(id, { expires: Date.now() + TTL, value });
  value.catch(() => {
    if (catalogs.get(id)?.value === value) catalogs.delete(id);
  });
  return value;
}
