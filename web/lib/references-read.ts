import { MAX_ENTRY_BYTES, MAX_FILE_BYTES, referenceFromText, referencesFromZipEntries, type Reference } from "@/lib/references";

/**
 * Reads one chosen file in the browser, so nothing large is uploaded: only the text we keep is sent with the lesson.
 * Returns the references found, or a plain reason it couldn't be used.
 */
export async function readReferenceFile(file: File): Promise<{ refs: Reference[] } | { error: string }> {
  if (file.size > MAX_FILE_BYTES) return { error: `${file.name} is too large. Files can be up to 2 MB.` };
  const isZip = /\.(zip|skill)$/i.test(file.name);
  try {
    if (!isZip) {
      const r = referenceFromText(file.name, await file.text());
      return r ? { refs: [r] } : { error: `${file.name} has no text in it.` };
    }
    const { default: JSZip } = await import("jszip");
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const entries: { path: string; text: string }[] = [];
    for (const entry of Object.values(zip.files)) {
      if (entry.dir || !/\.(md|markdown|txt)$/i.test(entry.name)) continue;
      const text = await entry.async("string");
      if (text.length > MAX_ENTRY_BYTES) continue;
      entries.push({ path: entry.name, text });
      if (entries.length >= 200) break;
    }
    const refs = referencesFromZipEntries(entries);
    return refs.length ? { refs } : { error: `No skills or text files found in ${file.name}.` };
  } catch {
    return { error: `${file.name} couldn't be opened. Is it a valid ${isZip ? "zip" : "text"} file?` };
  }
}
