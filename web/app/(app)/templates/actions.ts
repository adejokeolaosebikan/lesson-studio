"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isTemplateId } from "@/lib/templates";
import { DEFAULT_THEME } from "@/lib/theme";
import { MAX_PPTX_BYTES, themeFromPptx, type PptxLook } from "@/lib/pptx-theme";
import { createClient } from "@/lib/supabase/server";
import { normalizeTheme } from "@/lib/theme";

export type TemplateState = { error?: string } | null;
export type ImportState = { error?: string; look?: PptxLook } | null;

const MAX_THEME_JSON = 400_000;
const MAX_TEMPLATES = 30;

/** Create or update a template. The theme arrives as JSON from the form and is checked here, never trusted. */
export async function saveTemplate(_prev: TemplateState, fd: FormData): Promise<TemplateState> {
  const name = String(fd.get("name") ?? "").trim().slice(0, 60);
  if (!name) return { error: "Give the template a name." };
  const raw = String(fd.get("theme") ?? "");
  if (raw.length > MAX_THEME_JSON) return { error: "That template is too big. Use a smaller logo." };
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return { error: "That template couldn't be read. Reload the page and try again." }; }
  const theme = normalizeTheme(parsed);
  const source = fd.get("source") === "pptx" ? "pptx" : "form";
  const id = String(fd.get("id") ?? "");

  const supabase = await createClient();
  if (id) {
    if (!isTemplateId(id)) return { error: "That template wasn't found." };
    const { data, error } = await supabase.from("templates").update({ name, theme }).eq("id", id).select("id");
    if (error) { console.error(`[saveTemplate] ${error.code} ${error.message}`); return { error: setupMessage(error.code) ?? "Couldn't save the template. Try again." }; }
    if (!data?.length) return { error: "That template wasn't found." };
  } else {
    const { count } = await supabase.from("templates").select("id", { count: "exact", head: true });
    if ((count ?? 0) >= MAX_TEMPLATES) return { error: `You can keep up to ${MAX_TEMPLATES} templates. Delete one first.` };
    const { data: user } = await supabase.auth.getUser();
    if (!user.user) return { error: "You're signed out. Sign in again." };
    const { error } = await supabase.from("templates").insert({ owner_id: user.user.id, name, theme, source });
    if (error) { console.error(`[saveTemplate] ${error.code} ${error.message}`); return { error: setupMessage(error.code) ?? "Couldn't save the template. Try again." }; }
  }
  revalidatePath("/templates");
  redirect("/templates");
}

/** "relation does not exist" / "table not in schema cache": migration 0005 hasn't been run. */
const setupMessage = (code: string | undefined) =>
  code === "42P01" || code === "PGRST205" ? "Templates aren't set up yet. Run supabase/migrations/0005_templates.sql in the Supabase SQL Editor, then try again." : null;

export async function deleteTemplate(_prev: TemplateState, fd: FormData): Promise<TemplateState> {
  const id = String(fd.get("id") ?? "");
  if (!isTemplateId(id)) return { error: "That template wasn't found." };
  const supabase = await createClient();
  const { error } = await supabase.from("templates").delete().eq("id", id);
  if (error) { console.error(`[deleteTemplate] ${error.code} ${error.message}`); return { error: "Couldn't delete the template. Try again." }; }
  // Lessons that used it quietly go back to the built-in look (see themeForLesson).
  revalidatePath("/templates");
  return null;
}

/** Reads the look out of an uploaded .pptx and hands it back to the form to review. Nothing is saved yet. */
export async function importPptx(_prev: ImportState, fd: FormData): Promise<ImportState> {
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a PowerPoint file (.pptx) first." };
  if (!/\.pptx$/i.test(file.name)) return { error: "That isn't a .pptx file. In PowerPoint, choose File > Save As > PowerPoint Presentation." };
  if (file.size > MAX_PPTX_BYTES) return { error: "That file is over 15 MB. Remove large pictures or videos and try again." };
  try {
    return { look: await themeFromPptx(new Uint8Array(await file.arrayBuffer()), file.name) };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

/**
 * "Make a copy": a new template that starts as a duplicate of the built-in look (`from` = "builtin") or of one of the
 * person's own, then opens it for editing. This is how the built-in Found42 look becomes editable.
 */
export async function copyTemplate(_prev: TemplateState, fd: FormData): Promise<TemplateState> {
  const from = String(fd.get("from") ?? "");
  const supabase = await createClient();
  const { data: user } = await supabase.auth.getUser();
  if (!user.user) return { error: "You're signed out. Sign in again." };
  const { count } = await supabase.from("templates").select("id", { count: "exact", head: true });
  if ((count ?? 0) >= MAX_TEMPLATES) return { error: `You can keep up to ${MAX_TEMPLATES} templates. Delete one first.` };

  let name = DEFAULT_THEME.name, theme: unknown = DEFAULT_THEME, source = "form";
  if (from !== "builtin") {
    if (!isTemplateId(from)) return { error: "That template wasn't found." };
    const { data } = await supabase.from("templates").select("name, theme, source").eq("id", from).maybeSingle();
    if (!data) return { error: "That template wasn't found." };
    name = data.name as string; theme = data.theme; source = data.source as string;
  }
  const copyName = `${name} copy`.slice(0, 60);
  const { data: made, error } = await supabase
    .from("templates")
    .insert({ owner_id: user.user.id, name: copyName, theme: normalizeTheme({ ...(theme as object), name: copyName }), source: source === "pptx" ? "pptx" : "form" })
    .select("id")
    .single();
  if (error || !made) { console.error(`[copyTemplate] ${error?.code} ${error?.message}`); return { error: setupMessage(error?.code) ?? "Couldn't make a copy. Try again." }; }
  revalidatePath("/templates");
  redirect(`/templates/${made.id}`);
}

/** Choose which template new lessons start with. `id` = "builtin" means none: new lessons use the built-in look. */
export async function setDefaultTemplate(_prev: TemplateState, fd: FormData): Promise<TemplateState> {
  const id = String(fd.get("id") ?? "");
  if (id !== "builtin" && !isTemplateId(id)) return { error: "That template wasn't found." };
  const supabase = await createClient();
  // Clear the current default first: a database rule allows only one, so setting the new one before clearing would be refused.
  const cleared = await supabase.from("templates").update({ is_default: false }).eq("is_default", true);
  if (cleared.error) {
    console.error(`[setDefaultTemplate] ${cleared.error.code} ${cleared.error.message}`);
    return { error: cleared.error.code === "42703" ? "Default templates aren't set up yet. Run supabase/migrations/0006_default_template.sql in the Supabase SQL Editor, then try again." : "Couldn't change the default. Try again." };
  }
  if (id !== "builtin") {
    const { data, error } = await supabase.from("templates").update({ is_default: true }).eq("id", id).select("id");
    if (error || !data?.length) { console.error(`[setDefaultTemplate] ${error?.code} ${error?.message}`); return { error: "Couldn't change the default. Try again." }; }
  }
  revalidatePath("/templates");
  return null;
}
