// Server only. Reads one of the signed-in person's own saved screenshots so it can be shown to the AI.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AIImage } from "@/lib/ai/provider";
import { BUCKET, MAX_IMAGE_BYTES, parseImageParts } from "@/lib/slide-images";

/**
 * The picture at an address like /api/slide-image/<user>/<lesson>/<name>.webp, as base64, or null when it isn't the person's
 * own, isn't there, or is too big. The storage rules also only show them their own folder; the user-id check is a second lock.
 */
export async function readOwnImage(supabase: SupabaseClient, userId: string, src: unknown): Promise<AIImage | null> {
  const m = typeof src === "string" ? src.match(/^\/api\/slide-image\/([0-9a-f-]{36})\/([0-9a-f-]{36})\/([A-Za-z0-9_-]{4,40}\.(?:webp|png|jpg))$/) : null;
  if (!m || m[1] !== userId) return null;
  const parts = parseImageParts(m[1], m[2], m[3]);
  if (!parts) return null;
  const { data, error } = await supabase.storage.from(BUCKET).download(parts.path);
  if (error || !data || data.size > MAX_IMAGE_BYTES) return null;
  return { mime: parts.type, base64: Buffer.from(await data.arrayBuffer()).toString("base64") };
}
