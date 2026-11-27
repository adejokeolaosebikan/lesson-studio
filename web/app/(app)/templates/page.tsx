import { Suspense } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import DeleteTemplateButton from "@/components/DeleteTemplateButton";
import Slide from "@/components/slide/Slide";
import { TopBar } from "@/components/ui";
import { normalizeSection } from "@/lib/ai/prompts";
import { listTemplates } from "@/lib/templates";
import { DEFAULT_THEME } from "@/lib/theme";

const COVER = normalizeSection({ design: "cover", heading: "Your brand lesson", points: ["A short subtitle"], narration: "" });

async function Templates() {
  const { templates, ready } = await listTemplates();
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid gap-1">
          <h1 className="text-2xl font-extrabold sm:text-3xl">Templates</h1>
          <p className="max-w-xl text-muted">A template is your brand on every slide and video: colours, fonts, logo and footer. Pick one on a lesson&apos;s Slides step.</p>
        </div>
        <Link href="/templates/new" className="inline-flex items-center gap-2 rounded-2xl bg-blue px-5 py-3 text-sm font-bold text-white transition hover:bg-blue-deep"><Plus size={18} aria-hidden /> New template</Link>
      </div>

      {!ready && (
        <p role="status" className="rounded-2xl bg-[#fff2d6] px-4 py-3 text-sm text-[#8e5b00]">
          Templates aren&apos;t set up yet. Run <code className="font-semibold">supabase/migrations/0005_templates.sql</code> in the Supabase SQL Editor, then reload this page.
        </p>
      )}

      <ul className="grid gap-4 sm:grid-cols-2">
        <li className="grid gap-3 rounded-3xl border border-line p-4">
          <div className="overflow-hidden rounded-xl border border-line"><Slide content={COVER} theme={DEFAULT_THEME} /></div>
          <div className="flex items-center justify-between gap-2">
            <div><p className="font-bold">Found42</p><p className="text-xs text-muted">Built in · used when a lesson has no template</p></div>
          </div>
        </li>
        {templates.map((t) => (
          <li key={t.id} className="grid gap-3 rounded-3xl border border-line p-4">
            <div className="overflow-hidden rounded-xl border border-line"><Slide content={COVER} theme={t.theme} /></div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0"><p className="font-bold [overflow-wrap:anywhere]">{t.name}</p><p className="text-xs text-muted">{t.source === "pptx" ? "From a PowerPoint" : "Made here"}</p></div>
              <div className="flex items-center gap-2">
                <Link href={`/templates/${t.id}`} className="rounded-xl border border-line px-3 py-1.5 text-xs font-semibold transition hover:bg-blue-soft">Edit</Link>
                <DeleteTemplateButton id={t.id} name={t.name} />
              </div>
            </div>
          </li>
        ))}
      </ul>
      {ready && templates.length === 0 && <p className="text-sm text-muted">You haven&apos;t made a template yet. Choose “New template” to set up your brand, or import it from a PowerPoint.</p>}
    </>
  );
}

export default function TemplatesPage() {
  return (
    <div className="grid gap-6">
      <TopBar back="/profile" />
      <Suspense fallback={<div className="h-64 animate-pulse rounded-[28px] bg-blue-soft" />}>
        <Templates />
      </Suspense>
    </div>
  );
}
