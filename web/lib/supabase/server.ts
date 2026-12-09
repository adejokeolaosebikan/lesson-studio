import { cache } from "react";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { supabaseKey, supabaseUrl } from "@/lib/supabase/env";

/** Supabase client for server components, server actions and route handlers. Uses the signed-in user's cookies. */
export async function createClient() {
  const store = await cookies();
  return createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll: () => store.getAll(),
      setAll(list) {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // Called from a server component, which can't set cookies. The proxy refreshes the session instead.
        }
      },
    },
  });
}

export type Profile = {
  id: string; email: string; display_name: string | null;
  writing_model?: import("@/lib/ai/catalog/types").Choice | null;
  is_admin: boolean; approved: boolean; suspended: boolean; daily_render_limit: number;
};

/** A friendly name: the chosen display name, else the part of the email before the @. */
export const displayName = (profile: Profile | null, email?: string) =>
  profile?.display_name?.trim() || (email ?? "there").split("@")[0];

/** The signed-in user and their profile row, or nulls. Cached for the length of one request. */
export const getSession = cache(async (): Promise<{ user: { id: string; email?: string } | null; profile: Profile | null }> => {
  // Who is logged in is different on every request, so never prerender this. (The Supabase library reads the clock
  // to check token expiry, which Next.js refuses to do during prerendering.)
  await connection();
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { user: null, profile: null };
  const { data: profile, error } = await supabase.from("profiles").select("*").eq("id", data.user.id).maybeSingle();
  // Server log only (never shown to the user): says why a profile couldn't be read, e.g. a missing permission.
  if (error) console.error(`[getSession] ${new Date().toISOString()} profile read failed: ${error.code} ${error.message}`);
  return { user: data.user, profile: (profile as Profile | null) ?? null };
});
