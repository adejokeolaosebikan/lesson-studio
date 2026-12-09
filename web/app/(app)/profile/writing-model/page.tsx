import { ownsZaiPlan, zaiPlanId } from "@/lib/ai/zai-plan";
import { Suspense } from "react";
import { TopBar } from "@/components/ui";
import ModelPicker from "@/components/ModelPicker";
import { configuredProviders } from "@/lib/ai/catalog/providers";
import { aiLabel } from "@/lib/events";
import { writingProfile } from "@/lib/ai/writing-choice";

async function Settings() {
  const profile = await writingProfile();
  return (
    <ModelPicker
      current={profile.writing_model ?? null}
      defaultLabel={aiLabel()}
      defaultProvider={process.env.AI_PROVIDER ?? "mock"}
      providers={configuredProviders()
        .filter((p) => p.id !== zaiPlanId || ownsZaiPlan(profile.id))
        .map(({ id, name, prices }) => ({ id, name, prices }))}
    />
  );
}

export default function WritingModelSettings() {
  return (
    <div className="grid min-w-0 gap-5">
      <TopBar back="/profile" />
      <div>
        <h1 className="text-3xl font-extrabold">Writing model</h1>
        <p className="mt-2 text-muted">Choose the model for your next idea, outline, or slide revision.</p>
      </div>
      <Suspense fallback={<p>Loading your preference…</p>}>
        <Settings />
      </Suspense>
    </div>
  );
}
