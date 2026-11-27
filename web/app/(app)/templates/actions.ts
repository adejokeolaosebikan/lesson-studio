"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isTemplateId } from "@/lib/templates";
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
