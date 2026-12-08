// Sends a picture to the server. The server checks who you are with a call to the sign-in service, and that call can fail for a
// moment (a slow connection). Those failures say "sign in again" or "try again", but nothing is wrong with the sign-in, so
// try once more before showing it. Safe to repeat: a failed upload keeps nothing.
export type PostedImage = { src?: string; error?: string };

export async function postImage(body: FormData): Promise<{ ok: boolean; out: PostedImage | null }> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch("/api/slide-image", { method: "POST", body });
    const out = (await res.json().catch(() => null)) as PostedImage | null;
    const hiccup = res.status === 401 || res.status === 503;
    if (hiccup && attempt === 0) { await new Promise((r) => setTimeout(r, 1500)); continue; }
    // Still signed out after a second try: the session really ended (another tab signed out, or it expired). Say what to do, and that nothing here is lost.
    if (res.status === 401) return { ok: false, out: { error: "Your sign-in ended. Open Lesson Studio in a new tab, sign in, then add the picture again here. Nothing on this page is lost." } };
    return { ok: res.ok && !!out?.src, out };
  }
}
