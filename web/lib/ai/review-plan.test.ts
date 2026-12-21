import { afterEach, expect, it, vi } from "vitest";
import { submittedScreens, reviewPlan, correctClaims, directCases, recoverEvidence } from "./review-plan";
import { completeScreenPlan, screenProblems } from "./screen-plan";
import { normalizePlan, type Section } from "./prompts";
import { getProvider, imageProvider, mockProvider, type AIProvider } from "./provider";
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

it("keeps GitHub's subject and flags invented commands during script review", async () => {
  vi.stubEnv("AI_PROVIDER", "mock");
  const draft = { title: "Install it", objective: "Try it", sections: [{ ...section(), narration: "Run /invented and /real" }] };
  const reviewed = await reviewPlan(draft, { sources: "Name: Reporter\nKind: skill\nRun /real" }, [], "", false);
  expect(reviewed.title).toContain("Reporter");
  expect(reviewed.assumptions?.join(" ")).toContain("/invented");
  expect(reviewed.assumptions?.join(" ")).not.toContain("/real");
});

it("checks a correction separately and keeps it only when it reduces unsupported claims", async () => {
  const settings = { durationSec: 36, speed: "normal" as const };
  const line = Array(Math.round(targetWords(settings) / 3)).fill("place").join(" ");
  const sections = [section(), section(), section()].map((s,i) => ({
    ...s, design: i === 0 ? "cover" as const : "bullets" as const, points: ["Current folder"], narration: line,
    source: i === 1 ? "the current place" : undefined,
  }));
  const draft = { title: "Home", objective: "Print a path", sections };
  const claims = [{ slide: 1, claim: "always home", why: "only an example" }];
  const fixed = structuredClone(draft);
  fixed.title = fixed.sections[0].heading = "Current folder";
  const writer: AIProvider = { name: "writer", json: vi.fn(async () => fixed) };
  const verifier: AIProvider = { name: "verifier", json: vi.fn(async () => []) };
  const retry = () => correctClaims(draft, claims, "the current place", "Show where", verifier, { writer, settings });
  expect((await retry())?.draft.title).toBe("Current folder");
  expect(writer.json).toHaveBeenCalledOnce();
  expect(verifier.json).toHaveBeenCalledWith(expect.objectContaining({ kind: "verify" }));
  writer.json = async () => draft;
  expect(await retry()).toBeUndefined();
  expect(verifier.json).toHaveBeenCalledOnce();
  writer.json = async () => fixed;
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

it("only recovers a single relevant literal quote from the reference body", () => {
  const quote = "the folder where commands run";
  const draft = { title: "Paths", objective: "Identify a location", sections: [section(), { ...section(), narration: quote }, section()] };
  const text = "[Note: Commands and folders]\nHere is the folder where commands run. Another paragraph about clocks.";
  const recover = (evidence: unknown, sources = text) =>
    recoverEvidence(draft, sources, [], evidence).sections[1].source;
  const row = { slide: 2, quote };
  expect(recover([row])).toBe(quote);
  expect(draft.sections[1].source).toBeUndefined();
  expect(recover([row], "[Note: " + quote + "]\nOther text")).toBeUndefined();
  expect(recover([row, row])).toBeUndefined();
  expect(recover([null, { slide: 2, quote: "folder where run" }])).toBeUndefined();
  expect(recover([{ slide: 2, quote: "Another paragraph about clocks" }])).toBeUndefined();
  expect(recoverEvidence(draft, text, [{ slide: 2, claim: "all folders", why: "unknown" }], [row]).sections[1].source).toBeUndefined();
});

it("repairs quote-only drafts and rejects a final pass with a remaining claim", async () => {
  const settings = { durationSec: 36, speed: "normal" as const };
  const line = Array(Math.round(targetWords(settings) / 3)).fill("place").join(" ");
  const sections = [section(), section(), section()].map((s, i) => ({
    ...s, design: i ? "bullets" as const : "cover" as const, points: ["Current folder"], narration: line,
  }));
  const draft = { title: "Home", objective: "Print a path", sections };
  const sources = "the current place";
  const fixed = structuredClone(draft);
  fixed.sections[1].source = sources;
  const writer: AIProvider = { name: "writer", json: vi.fn(async () => fixed) };
  const verifier: AIProvider = { name: "check", json: vi.fn(async () => ({ problems: [] })) };
  const result = await correctClaims(draft, [], sources, "Where?", verifier, { writer, settings });
  expect(result?.draft.sections[1].source).toBe(sources);
  const problem = { slide: 1, claim: "always home", why: "only one example" };
  fixed.sections[0].heading = "Current folder";
  verifier.json = async () => [problem];
  const retry = () => correctClaims(draft, [problem, problem], sources, "Where?", verifier, { writer, settings }, true);
  expect(await retry()).toBeUndefined();
  expect(writer.json).toHaveBeenLastCalledWith(expect.objectContaining({
    prompt: expect.stringContaining("Rebuild from evidence"),
  }));
  expect(writer.json).toHaveBeenLastCalledWith(expect.objectContaining({
    prompt: expect.not.stringContaining(problem.claim),
  }));
  verifier.json = async () => [];
  expect((await retry())?.draft.sections[0].heading).toBe("Current folder");
});

it("keeps the original warnings on provider failure and skips corrections to edits or media", async () => {
  vi.stubEnv("AI_PROVIDER", "mock");
  const draft = { title: "Folder", objective: "Find it", sections: [section(), section(), section()] };
  const idea = { sources: "Open the current folder" };
  const call = vi.fn(async () => { throw new Error("timeout"); });
  const first = { writer: { name: "writer", json: call }, settings: { durationSec: 36, speed: "normal" as const } };
  for (const [s, note] of [[section(), "Keep my wording"], [{ ...section(), speaker: "af_heart" }, ""]] as const) {
    const plan = await reviewPlan({ ...draft, sections: [section(), s, section()] }, idea, [], note, false, first);
    expect(plan.sections[1]).toEqual(s);
  }
  expect(call).not.toHaveBeenCalled();
  const result = await reviewPlan(draft, idea, [], "", false, first);
  expect(call).toHaveBeenCalledOnce();
  expect(result.assumptions?.join()).toContain("isn't backed");
  expect(result.sections).toEqual(draft.sections);
});

it("limits rewrites and retains a checked revision when the last verification is malformed", async () => {
  vi.stubEnv("AI_PROVIDER", "mock");
  const settings = { durationSec: 36, speed: "normal" as const };
  const line = Array(Math.round(targetWords(settings) / 3)).fill("folder").join(" ");
  const draft = { title: "Folder", objective: "Read it", sections: [0,1,2].map((i) => ({
    design: i ? "bullets" as const : "cover" as const, heading: "Always home",
    points: ["Folder name"], narration: line, source: "the current folder",
  })) };
  const replacement = (heading: string) => ({ ...draft, sections: draft.sections.map(s => ({ ...s, heading })) });
  const writer = { name: "writer", json: vi.fn().mockResolvedValueOnce(replacement("Usually home"))
    .mockResolvedValueOnce(replacement("Current folder")) };
  const verify = vi.spyOn(mockProvider, "json")
    .mockResolvedValueOnce([{slide:1, claim:"Always", why:"too broad"}, {slide:2, claim:"home", why:"unsupported"}])
    .mockResolvedValueOnce([{slide:1, claim:"Usually", why:"too broad"}])
    .mockResolvedValueOnce({ evidence: [] });
  try {
    const reviewed = await reviewPlan(draft, { sources:"the current folder" }, [], "", false, { writer, settings });
    expect(verify).toHaveBeenCalledTimes(3);
    expect(writer.json).toHaveBeenCalledTimes(2);
    expect(reviewed.sections[0].heading).toBe("Usually home");
    expect(reviewed.assumptions?.join()).toContain("Usually");
    expect(reviewed.assumptions?.join()).not.toContain("Always");
  } finally {
    verify.mockRestore();
  }
});
