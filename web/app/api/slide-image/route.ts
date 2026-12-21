import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { failed, loadLesson } from "@/lib/lesson-access";
import { BUCKET, IMAGE_TYPES, MAX_IMAGE_BYTES, imageAddress, newImageName, sniffImage, storagePath } from "@/lib/slide-images";

const UUID = /^[0-9a-f-]{36}$/;

// Saves a picture a person added to one of their slides. The browser shrinks it first; here it is checked again (size,
// and that it really is a picture), then kept in the lesson owner's private folder. Returns the address the slide keeps.
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Sign in again to add pictures." }, { status: 401 });

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const lessonId = String(form?.get("lessonId") ?? "");
  if (!(file instanceof File) || !UUID.test(lessonId)) return NextResponse.json({ error: "That didn't upload. Try again." }, { status: 400 });
  if (file.size > MAX_IMAGE_BYTES) return NextResponse.json({ error: "That picture is too large. Try a smaller one." }, { status: 413 });

  // The person must be able to edit the lesson (its owner, or an editor). Files always go in the lesson OWNER's folder, so the
  // slides and the video maker find them in one place whoever added them.
  const access = await loadLesson(lessonId, "edit");
  if (failed(access)) return NextResponse.json({ error: access.error }, { status: access.error.includes("wasn't found") ? 404 : 403 });
  const ownerId = access.row.owner_id ?? access.userId;

  const bytes = new Uint8Array(await file.arrayBuffer());
  const ext = sniffImage(bytes);
  if (!ext) return NextResponse.json({ error: "Use a PNG, JPG or WebP picture." }, { status: 415 });

  const name = newImageName();
  const { error } = await supabase.storage.from(BUCKET).upload(storagePath(ownerId, lessonId, name, ext), bytes, { contentType: IMAGE_TYPES[ext], upsert: false });
  if (error) {
    console.error(`[slide-image] upload failed: ${error.message}`);
    return NextResponse.json({ error: "Couldn't save the picture. Try again." }, { status: 500 });
  }
  return NextResponse.json({ src: imageAddress(ownerId, lessonId, name, ext) });
}
