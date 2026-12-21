"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { requireApproval } from "@/lib/config";
import { cleanName } from "@/lib/profile-name";
import { isConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export type AuthState = { error?: string; message?: string } | null;

const NOT_CONFIGURED: AuthState = { error: "Supabase isn't connected yet. Paste your keys into web/.env.local and restart." };

function read(fd: FormData) {
  return { email: String(fd.get("email") ?? "").trim().toLowerCase(), password: String(fd.get("password") ?? "") };
}
const looksLikeEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

export async function login(_prev: AuthState, fd: FormData): Promise<AuthState> {
  if (!isConfigured()) return NOT_CONFIGURED;
  const { email, password } = read(fd);
  if (!looksLikeEmail(email) || !password) return { error: "Enter your email and password." };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    // Same wording for a wrong password and an unknown email, so the form doesn't reveal who has an account.
    return { error: /confirm/i.test(error.message) ? "Confirm your email first. Check your inbox for the link." : "That email and password don't match." };
  }
  redirect("/");
}

export async function signup(_prev: AuthState, fd: FormData): Promise<AuthState> {
  if (!isConfigured()) return NOT_CONFIGURED;
  const { email, password } = read(fd);
  const name = cleanName(String(fd.get("name") ?? ""));
  if (!name) return { error: "Tell us your name so we know what to call you." };
  if (!looksLikeEmail(email)) return { error: "Enter a valid email address." };
  if (password.length < 8) return { error: "Use a password of at least 8 characters." };

  const h = await headers();
  const origin = h.get("origin") ?? `http://${h.get("host") ?? "localhost:3000"}`;
  const supabase = await createClient();
  // The name travels with the sign-up. A database rule (migration 0008) copies it onto the new profile.
  const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: `${origin}/auth/callback`, data: { display_name: name } } });
  if (error) return { error: /rate|limit/i.test(error.message) ? "Too many sign-up emails right now. Wait a few minutes and try again." : "Couldn't create the account. Try a different email or password." };

  if (data.session) {
    // Signed in straight away: also save the name directly, so it works even before that database rule has been added.
    if (data.user) await supabase.from("profiles").update({ display_name: name }).eq("id", data.user.id);
    redirect("/"); // email confirmation is off: signed in straight away (the Gate sends unapproved users to /pending)
  }
  return { message: requireApproval() ? "Check your email for a confirmation link. After you confirm, the owner approves your account." : "Check your email for a confirmation link, then log in." };
}

/**
 * "Continue with Google": asks Supabase for Google's sign-in address and sends the person there. Google sends them back to
 * /auth/callback, which finishes the login. The same button signs up a new person and logs in a returning one.
 */
export async function signInWithGoogle(): Promise<AuthState> {
  if (!isConfigured()) return NOT_CONFIGURED;
  const h = await headers();
  const origin = h.get("origin") ?? `http://${h.get("host") ?? "localhost:3000"}`;
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${origin}/auth/callback` } });
  const notReady = { error: "Google sign-in isn't switched on yet. The owner needs to turn on the Google provider in Supabase." };
  if (error || !data.url) {
    console.error(`[signInWithGoogle] ${error?.message ?? "no address returned"}`);
    return notReady;
  }
  // The address is built without asking Supabase whether Google is enabled. Ask now (without following the redirect), so a
  // switched-off provider shows a clear message here instead of a raw error page after the click.
  try {
    const probe = await fetch(data.url, { redirect: "manual", signal: AbortSignal.timeout(8000) });
    if (probe.status >= 400) {
      console.error(`[signInWithGoogle] Supabase answered ${probe.status}: the Google provider is probably not enabled`);
      return notReady;
    }
  } catch {
    // Couldn't check (slow network): let the person try anyway.
  }
  redirect(data.url);
}

export async function signOut() {
  if (isConfigured()) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  redirect("/login");
}
