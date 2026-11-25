// Supabase settings come from .env.local. The publishable key is the new name for the "anon" key.
export const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

/** False until the owner has pasted the project URL and key into web/.env.local. */
export const isConfigured = () => supabaseUrl.startsWith("http") && supabaseKey.length > 20;
