import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { createClient, getSession } from "@/lib/supabase/server";
import { activeProfile } from "@/lib/config";
import { isUuid } from "@/lib/ids";
import { ReviewRoom } from "@/components/DraftReview";

async function Draft({ params }: PageProps<"/drafts/[id]">) {
  const { id } = await params;
  const { profile } = await getSession();
  if (!activeProfile(profile) || !isUuid(id)) notFound();
  const db = await createClient();
  const { data: draft } = await db.from("draft_reviews").select("*").eq("video_id", id).maybeSingle();
  if (!draft) notFound();
  const owner = profile.id === draft.owner_id;
  const [media, comments] = await Promise.all([
    db.storage.from("videos").createSignedUrl(draft.storage_path, 900),
    db.from("draft_notes").select("id, author_id, seconds, note").eq("review_id", draft.id).order("created_at"),
  ]);
  if (!media.data || comments.error) notFound();
  const notes = comments.data.map(n => ({ id: n.id, mine: n.author_id === profile.id, seconds: n.seconds, note: n.note }));
  return <section className="grid gap-4">
    <Link className="text-sm font-bold text-blue" href={owner ? `/lessons/${draft.lesson_id}?step=review` : "/"}>
      {owner ? "Back to Review" : "Back to Home"}
    </Link>
    <p className="text-xs font-semibold uppercase tracking-wider text-muted">Draft review</p>
    <h1 className="text-2xl font-extrabold">{draft.title}</h1>
    <ReviewRoom id={id} review={draft.id} url={media.data.signedUrl} notes={notes} />
    {owner && <Link className="font-bold text-blue" href={`/lessons/${draft.lesson_id}?step=video`}>Edit the current script and voice</Link>}
  </section>;
}

export default function Page(props: PageProps<"/drafts/[id]">) {
  return <Suspense fallback={<p>Opening draft…</p>}><Draft {...props} /></Suspense>;
}
