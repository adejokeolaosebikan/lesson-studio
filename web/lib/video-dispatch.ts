import { isUuid } from "./ids";

const metadata = "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token";

export async function dispatchVideo(job: string, id: string) {
  if (!/^projects\/[a-z0-9-]+\/locations\/[a-z0-9-]+\/jobs\/[a-z0-9-]+$/.test(job) || !isUuid(id)) {
    throw new Error("Invalid video job configuration");
  }
  const auth = await fetch(metadata, {
    headers: { "Metadata-Flavor": "Google" },
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5000),
  });
  if (!auth.ok) throw new Error(`Worker identity unavailable (${auth.status})`);
  const token = (await auth.json()).access_token;
  if (!token) throw new Error("Missing worker identity");
  const response = await fetch(`https://run.googleapis.com/v2/${job}:run`, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(10000),
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ overrides: { containerOverrides: [{ env: [{ name: "VIDEO_JOB_ID", value: id }] }] } }),
  });
  if (!response.ok || (await response.json()).error) throw new Error(`Worker launch failed (${response.status})`);
}
