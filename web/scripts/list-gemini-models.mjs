// Lists the Gemini models your AI_API_KEY can use (read-only; never prints the key).
// Run it when a model stops working: npm run ai:models
import fs from "node:fs";
const env = Object.fromEntries(fs.readFileSync(".env.local", "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.split("=")[0], l.slice(l.indexOf("=") + 1)]));
const raw = env.AI_API_KEY ?? "";
const key = raw.trim().replace(/^["']|["']$/g, "");
const kind = !key ? "EMPTY" : /^AIza/.test(key) ? "looks like a Google key" : /^sk-ant-/.test(key) ? "looks like an Anthropic key" : /^gsk_/.test(key) ? "looks like a Groq key" : "unknown prefix";
console.log(`AI_PROVIDER = ${env.AI_PROVIDER}; AI_API_KEY: ${key.length} chars, ${kind}${raw !== raw.trim() ? " (has stray whitespace)" : ""}; AI_MODEL = ${env.AI_MODEL || "(empty)"}`);
if (!key) process.exit(0);

let token = "", all = [];
for (let page = 0; page < 5; page++) {
  const url = "https://generativelanguage.googleapis.com/v1beta/models?pageSize=200" + (token ? `&pageToken=${token}` : "");
  const res = await fetch(url, { headers: { "x-goog-api-key": key } });
  if (!res.ok) { console.log(`Google answered ${res.status}: ${(await res.text()).replace(key, "<key>").slice(0, 300)}`); process.exit(0); }
  const j = await res.json();
  all.push(...(j.models ?? []));
  token = j.nextPageToken ?? "";
  if (!token) break;
}
const usable = all.filter((m) => (m.supportedGenerationMethods ?? []).includes("generateContent"));
console.log(`\n${all.length} models visible, ${usable.length} can generate text. Text models:\n`);
for (const m of usable) console.log(`${m.name.replace("models/", "").padEnd(42)} in:${String(m.inputTokenLimit ?? "?").padEnd(8)} out:${m.outputTokenLimit ?? "?"}  ${m.displayName ?? ""}`);
