// Every offered voice ships in the worker's local Kokoro bundle.
export const VOICES = [
  { id: "kokoro:af_heart", name: "Heart", note: "US · female" },
  { id: "kokoro:am_michael", name: "Michael", note: "US · male" },
  { id: "kokoro:af_bella", name: "Bella", note: "US · female" },
  { id: "kokoro:am_fenrir", name: "Fenrir", note: "US · male" },
  { id: "kokoro:af_sarah", name: "Sarah", note: "US · female" },
  { id: "kokoro:am_puck", name: "Puck", note: "US · male" },
  { id: "kokoro:bf_emma", name: "Emma", note: "UK · female" },
  { id: "kokoro:bm_george", name: "George", note: "UK · male" },
] as const;

export const isKnownVoice = (id: string) => VOICES.some(v => v.id === id);
export const voiceName = (id: string) => VOICES.find(v => v.id === id)?.name ?? id;

// Only for reading pre-Kokoro settings. New input must pass isKnownVoice.
export const storedVoice = (id: string) => typeof id === "string" && id && !id.startsWith("kokoro:") ? VOICES[0].id : id;
