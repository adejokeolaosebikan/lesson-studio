import { describe, expect, it } from "vitest";
import { publicOrigin } from "./origin";

const h = (o: Record<string, string>) => new Headers(o);

describe("publicOrigin", () => {
  it("uses the forwarded address, not the container's inside address", () => {
    expect(publicOrigin(h({ "x-forwarded-host": "app.example.com", "x-forwarded-proto": "https", host: "0.0.0.0:8080" }), "https://0.0.0.0:8080/auth/callback"))
      .toBe("https://app.example.com");
  });

  it("takes the first value when a proxy lists several", () => {
    expect(publicOrigin(h({ "x-forwarded-host": "a.com, b.com", "x-forwarded-proto": "https, http" }), "http://x/")).toBe("https://a.com");
  });

  it("falls back to the Host header, https for a real domain", () => {
    expect(publicOrigin(h({ host: "app.example.com" }), "http://x/")).toBe("https://app.example.com");
  });

  it("keeps plain http for localhost so development still works", () => {
    expect(publicOrigin(h({ host: "localhost:3000" }), "http://localhost:3000/")).toBe("http://localhost:3000");
  });

  it("ignores a made-up protocol", () => {
    expect(publicOrigin(h({ host: "app.example.com", "x-forwarded-proto": "javascript" }), "http://x/")).toBe("https://app.example.com");
  });

  it("uses the request's own address when there are no host headers", () => {
    expect(publicOrigin(h({}), "https://fallback.example.com/auth/callback?code=1")).toBe("https://fallback.example.com");
  });
});
