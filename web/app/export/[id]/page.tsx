import { Suspense } from "react";
import { notFound } from "next/navigation";
import ExportView from "@/components/ExportView";
import { getLessonRow } from "@/lib/lessons";
import { themeForLesson } from "@/lib/templates";

async function Slides({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const row = await getLessonRow(id);
  if (!row?.plan) notFound();
  const theme = await themeForLesson(row.settings);
  return <ExportView lessonId={row.id} title={row.title} sections={row.plan.sections} theme={theme} />;
}

/**
 * The lesson's slides laid out for printing: one 16:9 page per slide, no app around them. "Save as PDF" in the print window
 * gives a PDF with real, selectable text. Only the lesson's owner (or an admin) can open it, the same as the lesson itself.
 * The slides are read inside Suspense because they are per-user data, which can't be prepared ahead of time.
 */
export default function ExportPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<div className="p-10 text-center text-muted">Getting your slides ready…</div>}>
      <Slides params={params} />
    </Suspense>
  );
}
