import { timingSafeEqual } from "node:crypto";

/**
 * The video worker draws slides through a hidden page, so that page can't sit behind the normal login.
 * Instead it needs a shared secret (RENDER_TOKEN in .env.local, known only to the app and the worker on this machine).
 * With no token configured, or a short one, the page is simply off.
 */
export function isValidRenderToken(given: string | undefined | null, expected: string | undefined = process.env.RENDER_TOKEN?.trim()): boolean {
  if (!expected || expected.length < 16 || !given) return false;
  const a = Buffer.from(given), b = Buffer.from(expected);
  // timingSafeEqual needs equal lengths, and compares in constant time so the answer can't be guessed from response speed.
  return a.length === b.length && timingSafeEqual(a, b);
}
