import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { isValidRenderToken } from "@/lib/render-token";
import { isConfigured, supabaseKey, supabaseUrl } from "@/lib/supabase/env";

// /dev-preview shows screens with sample data so they can be checked without signing in. Development only.
// /render is the hidden page the video worker photographs slides from; it protects itself with RENDER_TOKEN.
// /privacy and /terms must be readable without signing in: Google's consent screen links to them.
const PUBLIC_PATHS = ["/login", "/signup", "/auth", "/render", "/privacy", "/terms", ...(process.env.NODE_ENV === "development" ? ["/dev-preview"] : [])];

/** Keeps the login session fresh and sends signed-out visitors to /login. */
export async function updateSession(request: NextRequest) {
  // The worker's slide page: a plain 404 unless the token is right. Checked here, before the page starts streaming,
  // so a bad token gets a real 404 status instead of a 200 that merely shows "not found".
  if (request.nextUrl.pathname.startsWith("/render") && !isValidRenderToken(request.headers.get("x-render-token") ?? request.nextUrl.searchParams.get("token"))) {
    return new NextResponse(null, { status: 404 });
  }

  if (["/privacy", "/terms", "/render/slide"].includes(request.nextUrl.pathname)) return NextResponse.next();

  // Until the keys are pasted into .env.local, let everything through so the page can show a setup note.
  if (!isConfigured()) return NextResponse.next({ request });

  let response = NextResponse.next({ request });
  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(list) {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // getClaims checks the token signature, so this is safe to rely on for redirects.
  const { data } = await supabase.auth.getClaims();
  const signedIn = !!data?.claims;
  const path = request.nextUrl.pathname;
  const isPublic = PUBLIC_PATHS.some((p) => path === p || path.startsWith(p + "/"));

  if (!signedIn && !isPublic) {
    if (path.startsWith("/api/")) return NextResponse.json({ error: "Sign in again to continue." }, { status: 401 });
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  if (signedIn && (path === "/login" || path === "/signup")) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    return NextResponse.redirect(url);
  }
  return response;
}
