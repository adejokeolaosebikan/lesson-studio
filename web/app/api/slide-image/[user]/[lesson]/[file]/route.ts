import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { BUCKET, parseImageParts } from "@/lib/slide-images";

// Shows a stored picture to the person it belongs to. The storage rules only let someone read their own folder, so
// asking for anyone else's picture finds nothing.
export async function GET(_request: NextRequest, { params }: { params: Promise<{ user: string; lesson: string; file: string }> }) {
  const { user, lesson, file } = await params;
  const parts = parseImageParts(user, lesson, file);
  if (!parts) return new NextResponse(null, { status: 404 });

  const supabase = await createClient();
  const { data, error } = await supabase.storage.from(BUCKET).download(parts.path);
  if (error || !data) return new NextResponse(null, { status: 404 });

  return new NextResponse(data, {
    headers: { "Content-Type": parts.type, "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" },
  });
}
