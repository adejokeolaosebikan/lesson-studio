import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { ownsZaiPlan, zaiPlanId } from "@/lib/ai/zai-plan";
import { Suspense } from "react";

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
    <div className="account-page">
      <Link href="/profile" className="account-button account-back"><ArrowLeft size={16} aria-hidden /> Account</Link>
      <header className="account-heading">
        <h1>Writing model</h1>
        <p className="text-muted">Choose the model for your next idea, outline, or slide revision.</p>
      </header>
      <Suspense fallback={<p>Loading your preference…</p>}>
        <Settings />
      </Suspense>
    </div>
  );
}
