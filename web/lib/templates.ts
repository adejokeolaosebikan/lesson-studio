import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_THEME, normalizeTheme, type Theme } from "@/lib/theme";

// Slide templates. A lesson uses the built-in Found42 look unless its settings name a template (settings.templateId).
// Reads go through the signed-in user's session, so row-level security returns only their own templates.

export type TemplateRow = { id: string; name: string; theme: Theme; source: "form" | "pptx"; created_at: string; isDefault: boolean };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isTemplateId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

type Db = Awaited<ReturnType<typeof createClient>>;
type Raw = { id: string; name: string; theme: unknown; source: string; created_at: string; is_default?: boolean };
const toRow = (r: Raw): TemplateRow => ({ id: r.id, name: r.name, theme: normalizeTheme(r.theme), source: r.source === "pptx" ? "pptx" : "form", created_at: r.created_at, isDefault: r.is_default === true });

const COLUMNS = "id, name, theme, source, created_at";

/**
 * The person's saved templates, newest first. `ready` is false when the templates table hasn't been created yet
 * (migration 0005). `canDefault` is false when the default-template column is missing (migration 0006): everything else
 * still works, only "set as default" is unavailable.
 */
export async function listTemplates(): Promise<{ templates: TemplateRow[]; ready: boolean; canDefault: boolean }> {
  await connection();
  const supabase = await createClient();
  let canDefault = true;
  type Result = { data: Raw[] | null; error: { code?: string; message: string } | null };
  let res = (await supabase.from("templates").select(`${COLUMNS}, is_default`).order("created_at", { ascending: false }).limit(100)) as unknown as Result;
  if (res.error?.code === "42703") { // column "is_default" does not exist: migration 0006 hasn't been run
    canDefault = false;
    res = (await supabase.from("templates").select(COLUMNS).order("created_at", { ascending: false }).limit(100)) as unknown as Result;
  }
  if (res.error) {
    // A missing table just means migration 0005 hasn't been run: the page says so. Don't log it as an error (in development
    // Next.js shows every logged error as a red overlay). Anything else is unexpected and is logged.
    if (res.error.code !== "PGRST205" && res.error.code !== "42P01") console.error(`[listTemplates] ${res.error.code} ${res.error.message}`);
    return { templates: [], ready: false, canDefault: false };
  }
  return { templates: (res.data ?? []).map(toRow), ready: true, canDefault };
}

/** The template new lessons should start with, or null for the built-in look. Never throws: no default is the safe answer. */
export async function defaultTemplateId(supabase: Db): Promise<string | null> {
  const { data, error } = await supabase.from("templates").select("id").eq("is_default", true).maybeSingle();
  return !error && data && isTemplateId((data as { id: unknown }).id) ? (data as { id: string }).id : null;
}

export async function getTemplate(id: string): Promise<TemplateRow | null> {
  await connection();
  if (!isTemplateId(id)) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("templates").select(COLUMNS).eq("id", id).maybeSingle();
  return data ? toRow(data as Raw) : null;
}

/** The look a lesson should be drawn with. Anything missing, deleted or invalid falls back to the built-in look. */
export async function themeForLesson(settings: { templateId?: unknown } | null | undefined, supabase?: Db): Promise<Theme> {
  const id = settings?.templateId;
  if (!isTemplateId(id)) return DEFAULT_THEME;
  const db = supabase ?? (await createClient());
  const { data } = await db.from("templates").select("theme").eq("id", id).maybeSingle();
  return data ? normalizeTheme((data as { theme: unknown }).theme) : DEFAULT_THEME;
}
