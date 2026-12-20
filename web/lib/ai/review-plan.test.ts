import { afterEach, expect, it, vi } from "vitest";
import { submittedScreens, reviewPlan, correctClaims, directCases } from "./review-plan";
import { completeScreenPlan, screenProblems } from "./screen-plan";
import { normalizePlan, type Section } from "./prompts";
import { getProvider, imageProvider, type AIProvider } from "./provider";
import { targetWords } from "../timing";

const row = { owner_id: "11111111-1111-4111-8111-111111111111", id: "22222222-2222-4222-8222-222222222222" };
const screen = { src: `/api/slide-image/${row.owner_id}/${row.id}/abcd1234.webp`, ok: true, note: "Open the draft", w: 640, h: 400 };
const screens = [screen, { ...screen, note: "Read it" }];
const section = (screen?: number): Section => ({ screen, design: "bullets", narration: `Step ${screen ?? ""}`, heading: "Lesson", points: [] });
const slides = [section(), section(2), section(1), section()];

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it("rejects missing, oversized, unconfirmed and foreign screen lists before writing", () => {
  const submit = (value: unknown) => submittedScreens(JSON.stringify(value), undefined, row, 120);
  expect(submit(screens)).toEqual(screens);
  for (const invalid of [[null], Array(7).fill(screen), [{ ...screen, ok: false }], [{ ...screen, note: "" }],
    [{ ...screen, src: screen.src.replace(row.id, row.owner_id) }]]) expect(typeof submit(invalid)).toBe("string");
  expect(submittedScreens("[", screens, row, 120)).toMatch(/read/);
  expect(submittedScreens(null, screens, row, 120)).toEqual(screens);
});

it("keeps narration with its picture and allows reordering only when requested", () => {
  expect(screenProblems(slides, 2)).toEqual([]);
  expect(screenProblems(slides, 2, true)).toHaveLength(1);
  const fixed = completeScreenPlan(slides, screens, true);
  expect(fixed[1].narration).toBe("Step 1");
  expect(screenProblems(fixed, 2, true)).toEqual([]);
});

it("recovers an omitted step using confirmed words and strips cover, recap, duplicate and unknown numbers", () => {
  const bad = [section(1), section(2), section(2), section(3), section(1)];
  const fixed = completeScreenPlan(bad, screens, true);
  expect(screenProblems(fixed, 2, true)).toEqual([]);
  expect(fixed.find(s => s.screen === 1)?.narration).toBe("Open the draft");
  expect(normalizePlan({ sections: [section(), null, section()] }, "Draft")).toBeNull();
});

it("keeps the lesson usable and warns when verification fails", async () => {
  vi.stubEnv("AI_PROVIDER", "mock");
  const draft = { title: "Draft", objective: "Read it", sections: slides };
  const reviewed = await reviewPlan(draft, {}, screens, "", false);
  expect(reviewed.sections.filter(s => s.extras?.some(e => e.type === "image"))).toHaveLength(2);
  vi.stubEnv("AI_PROVIDER", "unconfigured");
  const unchecked = await reviewPlan(draft, { sources: "Read it" }, [], "", false);
  expect(unchecked.assumptions?.join(" ")).toContain("double-check");
});

it("separates vision from writing and never forwards the dedicated key to a custom base", async () => {
  vi.stubEnv("AI_PROVIDER", "openrouter").stubEnv("AI_MODEL", "deepseek/deepseek-v4.1-flash")
    .stubEnv("OPENROUTER_API_KEY", "fixture").stubEnv("AI_API_KEY", "").stubEnv("AI_BASE_URL", "")
    .stubEnv("IMAGE_PROVIDER", "anthropic").stubEnv("ANTHROPIC_API_KEY", "test");
  const send = vi.fn().mockResolvedValue(Response.json({ choices: [{ message: { content: "{}" } }] }));
  vi.stubGlobal("fetch", send);
  expect(imageProvider().name).toBe("anthropic");
  await getProvider().json({ kind: "ideas", prompt: "Teach", idea: "Reading" });
  expect(send.mock.calls[0][0]).toBe("https://openrouter.ai/api/v1/chat/completions");
  expect(send.mock.calls[0][1].headers.Authorization).toBe("Bearer fixture");
  vi.stubEnv("AI_BASE_URL", "https://example.org/v1");
  expect(() => getProvider()).toThrow(/key/);
});

it("replaces invented capture targets but keeps source-backed controls", async () => {
  vi.stubEnv("AI_PROVIDER", "mock");
  const shot = { capture: "Open the Skills page", point: "the Upload skill button" };
  const step = { ...section(), shot };
  const draft = { title: "Draft", objective: "Read it", sections: [step, step, step] };
  const reviewed = await reviewPlan(draft, {}, [], "", false);
  expect(reviewed.sections.map(s => s.shot?.point)).toEqual([undefined, "", undefined]);
  expect(reviewed.assumptions?.join(" ")).toContain("Upload skill");
  const sourced = await reviewPlan(draft, { sources: "Skills page and Upload skill" }, [], "", false);
  expect(sourced.sections[1].shot).toEqual(shot);
});

it("checks a correction separately and keeps it only when it reduces unsupported claims", async () => {
  const settings = { durationSec: 36, speed: "normal" as const };
  const line = Array(Math.round(targetWords(settings) / 3)).fill("place").join(" ");
  const sections = [section(), section(), section()].map((s,i) => ({
    ...s, design: i === 0 ? "cover" as const : "bullets" as const, narration: line,
    source: i === 1 ? "the current place" : undefined,
  }));
  const draft = { title: "Home", objective: "Print a path", sections };
  const claims = [{ slide: 1, claim: "always home", why: "only an example" }];
  const fixed = { ...draft, title: "Current folder" };
  const writer: AIProvider = { name: "writer", json: vi.fn(async () => fixed) };
  const verifier: AIProvider = { name: "verifier", json: vi.fn(async () => []) };
  const retry = () => correctClaims(draft, claims, "the current place", "Show where", verifier, { writer, settings });
  expect((await retry())?.draft.title).toBe("Current folder");
  expect(writer.json).toHaveBeenCalledOnce();
  expect(verifier.json).toHaveBeenCalledWith(expect.objectContaining({ kind: "verify" }));
  verifier.json = async () => claims;
  expect(await retry()).toBeUndefined();
  writer.json = async () => ({ ...fixed, sections: sections.slice(0, 2) });
  expect(await retry()).toBeUndefined();
  const shorter = structuredClone(fixed);
  shorter.sections[1].narration = "Here.";
  writer.json = async () => shorter;
  verifier.json = vi.fn(async () => []);
  expect(await retry()).toBeUndefined();
  const withMedia = structuredClone(fixed);
  withMedia.sections[1].screen = 1;
  writer.json = async () => withMedia;
  expect(await retry()).toBeUndefined();
  expect(verifier.json).not.toHaveBeenCalled();
  expect(draft.title).toBe("Home");
});

it("directs complete numbered conditions and leaves steps and explicit layouts alone", () => {
  const cases: Section = { ...section(), design: "numbered-list", cards: [
    { title: "x < 0", body: "Below" }, { title: "x == 0", body: "Equal" }, { title: "else", body: "Above" },
  ] };
  expect(directCases(cases).treatment).toBe("decision");
  expect(directCases({ ...cases, treatment: "classic" }).treatment).toBe("classic");
  expect(directCases({ ...cases, cards: cases.cards?.slice(0, 2) }).treatment).toBeUndefined();
  expect(directCases({ ...cases, note: "Keep this" }).treatment).toBeUndefined();
});
