import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft, Plus } from "lucide-react";
import DeleteTemplateButton from "@/components/DeleteTemplateButton";
import Slide from "@/components/slide/Slide";
import TemplateCardActions from "@/components/TemplateCardActions";
import { normalizeSection } from "@/lib/ai/prompts";
import { listTemplates } from "@/lib/templates";
import { DEFAULT_THEME } from "@/lib/theme";

const COVER = normalizeSection({ design: "cover", heading: "Your brand lesson", points: ["A short subtitle"], narration: "" });

const Badge = () => <span className="rounded-md border border-blue/40 bg-blue-soft px-2 py-1 text-xs font-semibold text-blue">Default for new lessons</span>;

async function Templates() {
  const { templates, ready, canDefault } = await listTemplates();
  const anyDefault = templates.some((t) => t.isDefault);
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <header className="account-heading">
          <h1>Templates</h1>
          <p className="max-w-xl text-muted">Set the colours, fonts, logo, and footer for your slides. You can choose a different template in any lesson’s Slides step.</p>
        </header>
        <Link href="/templates/new" className="account-button" data-variant="primary"><Plus size={18} aria-hidden /> New template</Link>
      </div>

      {!ready && (
        <p role="status" className="account-status" data-tone="notice">
          Templates aren&apos;t set up yet. Run <code className="font-semibold">supabase/migrations/0005_templates.sql</code> in the Supabase SQL Editor, then reload this page.
        </p>
      )}
      {ready && !canDefault && (
        <p role="status" className="account-status" data-tone="notice">
          To choose a default template for new lessons, run <code className="font-semibold">supabase/migrations/0006_default_template.sql</code> in the Supabase SQL Editor, then reload this page.
        </p>
      )}

      <ul className="template-grid">
        <li className="account-panel grid gap-3">
          <div className="min-w-0 overflow-hidden rounded-lg border border-line"><Slide content={COVER} theme={DEFAULT_THEME} /></div>
          <div className="grid gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-bold">Found42</p>
              {!anyDefault && canDefault && <Badge />}
            </div>
            <p className="text-xs text-muted">Built-in template. Make a copy to customise it.</p>
            {ready && <TemplateCardActions id="builtin" isDefault={!anyDefault} canDefault={canDefault} />}
          </div>
        </li>
        {templates.map((t) => (
          <li key={t.id} className="account-panel grid gap-3">
            <div className="min-w-0 overflow-hidden rounded-lg border border-line"><Slide content={COVER} theme={t.theme} /></div>
            <div className="grid gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-bold [overflow-wrap:anywhere]">{t.name}</p>
                {t.isDefault && <Badge />}
              </div>
              <p className="text-xs text-muted">{t.source === "pptx" ? "From a PowerPoint" : "Made here"}</p>
              <div className="flex flex-wrap items-start gap-2">
                <TemplateCardActions id={t.id} isDefault={t.isDefault} canDefault={canDefault} />
                <Link href={`/templates/${t.id}`} className="account-button">Edit</Link>
                <DeleteTemplateButton id={t.id} name={t.name} />
              </div>
            </div>
          </li>
        ))}
      </ul>
      {ready && templates.length === 0 && <p className="text-sm text-muted">You haven&apos;t made a template yet. Choose “New template” to set up your brand, import it from a PowerPoint, or make a copy of Found42 to start from.</p>}
    </>
  );
}

export default function TemplatesPage() {
  return (
    <div className="account-page">
      <Link href="/profile" className="account-button account-back"><ArrowLeft size={16} aria-hidden /> Account</Link>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-[28px] bg-blue-soft" />}>
        <Templates />
      </Suspense>
    </div>
  );
}
