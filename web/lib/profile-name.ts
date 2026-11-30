export const MAX_NAME = 40;

/** What a typed name becomes: trimmed, spaces collapsed, cut to 40 letters. Empty means "use the part of my email". */
export const cleanName = (raw: string) => raw.replace(/\s+/g, " ").trim().slice(0, MAX_NAME);
