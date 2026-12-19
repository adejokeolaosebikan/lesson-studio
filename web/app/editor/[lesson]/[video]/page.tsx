import { Suspense } from "react";
import { notFound } from "next/navigation";
import { authorStore } from "@/lib/sqlite/server";
import { editSource } from "@/lib/sqlite/cuts";
import Editor from "@/components/editor/Editor";

type Props = { params: Promise<{ lesson: string; video: string }> };

async function Workspace({ params }: Props) {
  const { lesson, video } = await params;
  const store = await authorStore();
  const source = editSource(store, lesson, video);
  const item = store.entry("video", lesson, video);
  if (!source || !item) notFound();
  const draft = store.videoDraft(lesson, video);
  return <Editor key={video} lesson={lesson} video={video} source={source} chapters={item.chapters ?? []}
    seconds={item.seconds ?? 0} initial={draft?.cut ?? source} revision={draft?.revision ?? 0} />;
}

export default function Page({ params }: Props) {
  return <Suspense fallback={<p>Opening editor…</p>}><Workspace params={params} /></Suspense>;
}
