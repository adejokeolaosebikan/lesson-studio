import { NextResponse, type NextRequest } from "next/server";
import { fetchGithubSource, GithubError, type FetchLike } from "@/lib/github-source";
import { createClient } from "@/lib/supabase/server";

// Reads a public GitHub skill or plugin repository and returns its files as references. Only signed-in people can use it,
// and it only ever talks to api.github.com and raw.githubusercontent.com (the address is parsed, never used as a URL).
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Sign in again to continue." }, { status: 401 });

  const body = (await request.json().catch(() => null)) as { address?: unknown } | null;
  const address = typeof body?.address === "string" ? body.address.slice(0, 300) : "";
  try {
    const result = await fetchGithubSource(address, ((url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(15000), cache: "no-store" })) as FetchLike, process.env.GITHUB_TOKEN || undefined);
    return NextResponse.json(result);
  } catch (e) {
    if (e instanceof GithubError) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error(`[github-source] ${(e as Error).message}`);
    return NextResponse.json({ error: "Couldn't reach GitHub just now. Try again, or upload the files instead." }, { status: 502 });
  }
}
