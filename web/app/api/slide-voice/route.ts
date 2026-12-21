import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { failed, loadLesson } from "@/lib/lesson-access";
import { MAX_VOICE_BYTES, VOICE_BUCKET, VOICE_TYPES, newVoiceName, sniffVoice, voiceAddress, voicePath } from "@/lib/slide-voice";

const UUID = /^[0-9a-f-]{36}$/;

// Saves a voiceover a person recorded (or uploaded) for one of their slides. Checked here for size and container format,
// then kept in the lesson owner's private folder. Returns the address the slide keeps.
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Sign in again to save your recording." }, { status: 401 });

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const lessonId = String(form?.get("lessonId") ?? "");
  if (!(file instanceof File) || !UUID.test(lessonId)) return NextResponse.json({ error: "That didn't upload. Try again." }, { status: 400 });
  if (file.size > MAX_VOICE_BYTES) return NextResponse.json({ error: "That recording is too long. Record this slide in a shorter take." }, { status: 413 });

  // The person must be able to edit the lesson (its owner, or an editor). Files always go in the lesson OWNER's folder, so the
  // slides and the video maker find them in one place whoever added them.
  const access = await loadLesson(lessonId, "edit");
  if (failed(access)) return NextResponse.json({ error: access.error }, { status: access.error.includes("wasn't found") ? 404 : 403 });
  const ownerId = access.row.owner_id ?? access.userId;

  const bytes = new Uint8Array(await file.arrayBuffer());
  const ext = sniffVoice(bytes, file.type.startsWith("video/"));
  if (!ext) return NextResponse.json({ error: "Use a recording made here, or an audio file (MP3, M4A, WAV, OGG or WebM)." }, { status: 415 });

  const name = newVoiceName();
  const { error } = await supabase.storage.from(VOICE_BUCKET).upload(voicePath(ownerId, lessonId, name, ext), bytes, { contentType: VOICE_TYPES[ext], upsert: false });
  if (error) {
    console.error(`[slide-voice] upload failed: ${error.message}`);
    return NextResponse.json({ error: "Couldn't save the recording. Try again." }, { status: 500 });
  }
  return NextResponse.json({ src: voiceAddress(ownerId, lessonId, name, ext) });
}
