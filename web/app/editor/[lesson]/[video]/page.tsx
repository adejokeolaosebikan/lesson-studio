import { Suspense } from "react";
import { notFound } from "next/navigation";
import { workspace } from "@/lib/video-edit";
import { LINK_SECONDS } from "@/lib/video-data";
import Editor from "@/components/editor/Editor";

type Props = { params: Promise<{ lesson: string; video: string }> };

async function Workspace({ params }: Props) {
  const { lesson, video } = await params;
  const edit = await workspace(lesson,video);
  if (!edit) notFound();
  const { db, item, original, saved, revision, chapters } = edit;
  const { data } = await db.storage.from("videos").createSignedUrl(item.storage_path,LINK_SECONDS);
  if (!data) notFound();
  return <Editor key={video} lesson={lesson} video={video} url={data.signedUrl} audition={!!process.env.AUDITION_URL} source={original} chapters={chapters}
    seconds={item.seconds ?? 0} initial={saved ?? original} revision={revision} />;

}

export default function Page({ params }: Props) {
  return <Suspense fallback={<p>Opening editor…</p>}><Workspace params={params} /></Suspense>;
}
