import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import TemplateForm from "@/components/TemplateForm";
import { getTemplate } from "@/lib/templates";

async function Edit({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await getTemplate(id);
  if (!t) notFound();
  return (
    <>
      <header className="account-heading">
        <h1>Edit template</h1>
        <p className="text-muted">Changes apply to every lesson that uses this template, including videos you make from now on.</p>
      </header>
      <TemplateForm id={t.id} initial={{ name: t.name, theme: t.theme, source: t.source }} importable={false} />
    </>
  );
}

export default function EditTemplatePage({ params }: PageProps<"/templates/[id]">) {
  return (
    <div className="account-page">
      <Link href="/templates" className="account-button account-back"><ArrowLeft size={16} aria-hidden /> Templates</Link>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-[28px] bg-blue-soft" />}>
        <Edit params={params} />
      </Suspense>
    </div>
  );
}
