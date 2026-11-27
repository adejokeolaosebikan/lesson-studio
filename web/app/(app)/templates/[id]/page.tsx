import { Suspense } from "react";
import { notFound } from "next/navigation";
import TemplateForm from "@/components/TemplateForm";
import { TopBar } from "@/components/ui";
import { getTemplate } from "@/lib/templates";

async function Edit({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await getTemplate(id);
  if (!t) notFound();
  return (
    <>
      <div className="grid gap-1">
        <h1 className="text-2xl font-extrabold sm:text-3xl">Edit template</h1>
        <p className="text-muted">Changes apply to every lesson that uses this template, including videos you make from now on.</p>
      </div>
      <TemplateForm id={t.id} initial={{ name: t.name, theme: t.theme, source: t.source }} importable={false} />
    </>
  );
}

export default function EditTemplatePage({ params }: PageProps<"/templates/[id]">) {
  return (
    <div className="grid gap-6">
      <TopBar back="/templates" />
      <Suspense fallback={<div className="h-64 animate-pulse rounded-[28px] bg-blue-soft" />}>
        <Edit params={params} />
      </Suspense>
    </div>
  );
}
