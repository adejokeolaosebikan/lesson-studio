import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { publicOrigin } from "@/lib/origin";

// Both the confirmation-email link and "Continue with Google" come back here with a one-time code. It is traded for a
// login, then the person continues to the app. If it doesn't work (the link expired, or Google sign-in was cancelled)
// they go back to the login page with a short explanation (a code, never text taken from the address).
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  // Not `new URL(request.url).origin`: behind Firebase's proxy that is the container's inside address (0.0.0.0:8080).
  const origin = publicOrigin(request.headers, request.url);
  const code = searchParams.get("code");
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}/`);
    return NextResponse.redirect(`${origin}/login?error=link`);
  }
  // No code: the provider reported a problem, for example the person pressed "Cancel" on Google's page.
  return NextResponse.redirect(`${origin}/login${searchParams.get("error") ? "?error=oauth" : ""}`);
}
