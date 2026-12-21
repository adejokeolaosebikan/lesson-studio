// Server only. Reads a saved screenshot of a lesson the signed-in person can open so it can be shown to the AI.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AIImage } from "@/lib/ai/provider";
import { BUCKET, MAX_IMAGE_BYTES, parseImageParts } from "@/lib/slide-images";

/**
 * The picture at an address like /api/slide-image/<user>/<lesson>/<name>.webp, as base64, or null when it isn't there, isn't
 * one the person may read, or is too big. The pictures sit in the lesson OWNER's folder, so the person is not necessarily that
 * user: the storage rules (migration 0013) only let the owner and the people on the lesson read it, and this runs as them.
 */
export async function readOwnImage(supabase: SupabaseClient, _userId: string, src: unknown): Promise<AIImage | null> {
  const m = typeof src === "string" ? src.match(/^\/api\/slide-image\/([0-9a-f-]{36})\/([0-9a-f-]{36})\/([A-Za-z0-9_-]{4,40}\.(?:webp|png|jpg))$/) : null;
  if (!m) return null;
  const parts = parseImageParts(m[1], m[2], m[3]);
  if (!parts) return null;
  const { data, error } = await supabase.storage.from(BUCKET).download(parts.path);
  if (error || !data || data.size > MAX_IMAGE_BYTES) return null;
  return { mime: parts.type, base64: Buffer.from(await data.arrayBuffer()).toString("base64") };
}
