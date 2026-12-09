// The public address people typed (for example https://lesson-studio--….hosted.app), worked out from the request headers.
//
// Why not just `new URL(request.url).origin`? On a host like Firebase App Hosting / Cloud Run the app runs inside a container
// that listens on 0.0.0.0:8080, and a proxy in front of it forwards the visitor's real address in the "x-forwarded-*" headers.
// `request.url` shows the container's own inside address, so redirecting to it sends people to https://0.0.0.0:8080/, which
// nobody can open. The forwarded headers carry the address the visitor actually used.
export function publicOrigin(headers: Pick<Headers, "get">, fallbackUrl: string): string {
  // A proxy may list several values ("a.com, b.com"); the first is the one the visitor used.
  const first = (v: string | null) => v?.split(",")[0]?.trim() || null;
  const host = first(headers.get("x-forwarded-host")) ?? first(headers.get("host"));
  if (!host) return new URL(fallbackUrl).origin;
  const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host);
  const forwardedProto = first(headers.get("x-forwarded-proto"));
  const proto = forwardedProto === "http" || forwardedProto === "https" ? forwardedProto : local ? "http" : "https";
  return `${proto}://${host}`;
}
