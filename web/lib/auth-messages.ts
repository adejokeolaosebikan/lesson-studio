/**
 * Messages the sign-in page can show after being sent back from another page (for example when Google sign-in didn't
 * finish). The page is given a short code, never free text, so nothing from the address bar is ever printed on the page.
 */
export const AUTH_NOTICES = {
  oauth: "Google sign-in didn't finish. Please try again.",
  link: "That sign-in link has expired or was already used. Please log in again.",
} as const;

export type AuthNoticeCode = keyof typeof AUTH_NOTICES;

/** The message for a code from the address bar, or null for anything unknown. */
export function authNotice(code: string | string[] | undefined): string | null {
  const c = Array.isArray(code) ? code[0] : code;
  return c && Object.prototype.hasOwnProperty.call(AUTH_NOTICES, c) ? AUTH_NOTICES[c as AuthNoticeCode] : null;
}
