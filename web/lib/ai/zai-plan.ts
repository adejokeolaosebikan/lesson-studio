import { AIUserError } from "./errors";
import type { WritingModel } from "./catalog/types";

export const zaiPlanId = "zai-coding-plan";
export const zaiPlanBase = "https://api.z.ai/api/coding/paas/v4";
export const zaiPlanGuide = "https://docs.z.ai/devpack/overview";
export const zaiPlanNotice = "The regular Z.AI API is disabled. Select Z.AI Coding Plan in Profile → Writing model.";

// The provider publishes one roster for its personal plans. The general /models list also
// contains products billed separately. Check the plan guide when updating these entries.
const planRoster = [
  { id: "glm-5.4", name: "GLM-5.4", input: 4.6, output: 16 },
  { id: "glm-5.3", name: "GLM-5.3", input: 6.9, output: 24 },
  { id: "glm-5.3-flash", name: "GLM-5.3-Flash", input: 2.3, output: 8 },
];
export const zaiPlanModels: WritingModel[] = planRoster.map(({ id, name, input, output }) => ({
  id,
  name,
  context: 1_000_000,
  protocol: "chat",
  input: null,
  output: null,
  planCreditsPer10k: { input, output },
  priceSource: zaiPlanGuide,
  variableRate: false,
}));

export function isDirectZaiEndpoint(base: string | undefined): boolean {
  if (!base || !URL.canParse(base)) return false;
  return new URL(base).hostname.replace(/\.$/, "") === "api.z.ai";
}

export function ownsZaiPlan(profileId: string): boolean {
  return process.env.ZAI_CODING_PLAN_USER_ID?.trim() === profileId;
}

export function checkZaiPlanOwner(providerId: string, profileId: string) {
  if (providerId === zaiPlanId && !ownsZaiPlan(profileId)) {
    throw new AIUserError("This personal Coding Plan is reserved for its owner's Lesson Studio account.");
  }
}
