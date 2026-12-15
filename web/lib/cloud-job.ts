// Starts the video maker in Google Cloud (a Cloud Run Job) when someone asks for a video.
//
// The job has no web address of its own, so this calls Google's Cloud Run API. The website runs on Google Cloud too, so it
// can ask the metadata server for its own short-lived login token: no key is stored anywhere. Its service account needs
// the "Cloud Run Invoker" role on this one job.
//
// Safe by design: with VIDEO_WORKER_JOB unset nothing happens (the PC video maker keeps working), and nothing here throws,
// because failing to start the job must never stop a video from being queued. A queued video simply waits for the next run.

const METADATA_TOKEN_URL = "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token";
// The setting is not called CLOUD_RUN_JOB: Google reserves that name (and K_SERVICE, PORT, CLOUD_RUN_EXECUTION ...) and rejects a
// deploy that sets it. Learned the hard way on the first rollout.
const JOB_NAME = /^projects\/[a-z][a-z0-9-]{4,}\/locations\/[a-z0-9-]+\/jobs\/[a-z][a-z0-9-]*$/;

type Env = Record<string, string | undefined>;

/** The job's full name (`projects/<project>/locations/<region>/jobs/<job>`), or null when it isn't set up or is malformed. */
export function cloudJobName(env: Env = process.env): string | null {
  const name = env.VIDEO_WORKER_JOB?.trim();
  return name && JOB_NAME.test(name) ? name : null;
}

export const isCloudWorkerConfigured = (env: Env = process.env): boolean => cloudJobName(env) !== null;

export type StartResult = { started: true } | { started: false; reason: "not-configured" } | { started: false; reason: "error"; detail: string };

/** Asks Google to run the video maker job once. It makes every video that is waiting, then stops. */
export async function startVideoJob({ fetchImpl = fetch, env = process.env }: { fetchImpl?: typeof fetch; env?: Env } = {}): Promise<StartResult> {
  const job = cloudJobName(env);
  if (!job) return { started: false, reason: "not-configured" };

  try {
    const tokenResponse = await fetchImpl(METADATA_TOKEN_URL, { headers: { "Metadata-Flavor": "Google" }, signal: AbortSignal.timeout(3000) });
    if (!tokenResponse.ok) return { started: false, reason: "error", detail: `no login token (${tokenResponse.status})` };
    const token = ((await tokenResponse.json()) as { access_token?: string }).access_token;
    if (!token) return { started: false, reason: "error", detail: "no login token in the reply" };

    const run = await fetchImpl(`https://run.googleapis.com/v2/${job}:run`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: "{}",
      signal: AbortSignal.timeout(8000),
    });
    if (!run.ok) return { started: false, reason: "error", detail: `Google refused to start the job (${run.status})` };
    return { started: true };
  } catch (e) {
    // Only the error's own message: never the token or the request.
    return { started: false, reason: "error", detail: e instanceof Error ? e.message : "request failed" };
  }
}
