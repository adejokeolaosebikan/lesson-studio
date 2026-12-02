import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { BUCKET, IMAGE_TYPES, MAX_IMAGE_BYTES, imageAddress, newImageName, sniffImage, storagePath } from "@/lib/slide-images";

const UUID = /^[0-9a-f-]{36}$/;

// Saves a picture a person added to one of their slides. The browser shrinks it first; here it is checked again (size,
// and that it really is a picture), then kept in the person's own private folder. Returns the address the slide keeps.
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Sign in again to add pictures." }, { status: 401 });

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const lessonId = String(form?.get("lessonId") ?? "");
  if (!(file instanceof File) || !UUID.test(lessonId)) return NextResponse.json({ error: "That didn't upload. Try again." }, { status: 400 });
  if (file.size > MAX_IMAGE_BYTES) return NextResponse.json({ error: "That picture is too large. Try a smaller one." }, { status: 413 });

  // The lesson must be the person's own (the database only shows them their lessons).
  const { data: lesson } = await supabase.from("lessons").select("id").eq("id", lessonId).maybeSingle();
  if (!lesson) return NextResponse.json({ error: "Couldn't find that lesson." }, { status: 404 });

  const bytes = new Uint8Array(await file.arrayBuffer());
  const ext = sniffImage(bytes);
  if (!ext) return NextResponse.json({ error: "Use a PNG, JPG or WebP picture." }, { status: 415 });

  const name = newImageName();
  const { error } = await supabase.storage.from(BUCKET).upload(storagePath(auth.user.id, lessonId, name, ext), bytes, { contentType: IMAGE_TYPES[ext], upsert: false });
  if (error) {
    console.error(`[slide-image] upload failed: ${error.message}`);
    return NextResponse.json({ error: "Couldn't save the picture. Try again." }, { status: 500 });
  }
  return NextResponse.json({ src: imageAddress(auth.user.id, lessonId, name, ext) });
}
