import { describe, expect, it, vi } from "vitest";
import { cloudJobName, isCloudWorkerConfigured, startVideoJob } from "./cloud-job";

const JOB = "projects/lesson-studio-found42/locations/us-central1/jobs/lesson-worker";

/** A fake `fetch` that answers the metadata server (the site's own login token) and then Google's job API. */
function fakeFetch(opts: { tokenStatus?: number; runStatus?: number; throwOn?: "token" | "run" } = {}) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fn = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    calls.push({ url: u, init });
    if (u.includes("metadata.google.internal")) {
      if (opts.throwOn === "token") throw new Error("no metadata server");
      return new Response(JSON.stringify({ access_token: "tok-123", expires_in: 3000 }), { status: opts.tokenStatus ?? 200 });
    }
    if (opts.throwOn === "run") throw new Error("network down");
    return new Response("{}", { status: opts.runStatus ?? 200 });
  });
  return { fn: fn as unknown as typeof fetch, calls };
}

describe("the cloud job setting", () => {
  it("is off when CLOUD_RUN_JOB is missing or blank", () => {
    expect(cloudJobName({})).toBeNull();
    expect(cloudJobName({ CLOUD_RUN_JOB: "   " })).toBeNull();
    expect(isCloudWorkerConfigured({})).toBe(false);
  });

  it("is on only for a well-formed job name", () => {
    expect(cloudJobName({ CLOUD_RUN_JOB: JOB })).toBe(JOB);
    expect(isCloudWorkerConfigured({ CLOUD_RUN_JOB: ` ${JOB} ` })).toBe(true);
    for (const bad of ["lesson-worker", "projects/x/jobs/y", "https://evil.example/projects/p/locations/l/jobs/j", `${JOB}/../x`, `${JOB}?x=1`]) {
      expect(cloudJobName({ CLOUD_RUN_JOB: bad })).toBeNull();
    }
  });
});

describe("starting the cloud job", () => {
  it("does nothing, and makes no web requests, when it isn't set up", async () => {
    const { fn, calls } = fakeFetch();
    expect(await startVideoJob({ fetchImpl: fn, env: {} })).toEqual({ started: false, reason: "not-configured" });
    expect(calls).toHaveLength(0);
  });

  it("gets the site's own token, then asks Google to run the job", async () => {
    const { fn, calls } = fakeFetch();
    expect(await startVideoJob({ fetchImpl: fn, env: { CLOUD_RUN_JOB: JOB } })).toEqual({ started: true });
    expect(calls[0].url).toBe("http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token");
    expect((calls[0].init?.headers as Record<string, string>)["Metadata-Flavor"]).toBe("Google");
    expect(calls[1].url).toBe(`https://run.googleapis.com/v2/${JOB}:run`);
    expect(calls[1].init?.method).toBe("POST");
    expect((calls[1].init?.headers as Record<string, string>).Authorization).toBe("Bearer tok-123");
  });

  it("reports a refusal from Google without throwing, and never includes the token", async () => {
    const { fn } = fakeFetch({ runStatus: 403 });
    const r = await startVideoJob({ fetchImpl: fn, env: { CLOUD_RUN_JOB: JOB } });
    expect(r).toMatchObject({ started: false, reason: "error" });
    expect(JSON.stringify(r)).toContain("403");
    expect(JSON.stringify(r)).not.toContain("tok-123");
  });

  it("reports a missing login token without throwing", async () => {
    for (const opts of [{ throwOn: "token" as const }, { tokenStatus: 404 }]) {
      const r = await startVideoJob({ fetchImpl: fakeFetch(opts).fn, env: { CLOUD_RUN_JOB: JOB } });
      expect(r).toMatchObject({ started: false, reason: "error" });
    }
  });

  it("reports a network failure while starting the job without throwing", async () => {
    const r = await startVideoJob({ fetchImpl: fakeFetch({ throwOn: "run" }).fn, env: { CLOUD_RUN_JOB: JOB } });
    expect(r).toMatchObject({ started: false, reason: "error" });
  });
});
