import { VOICES, isKnownVoice } from "./voices";

// Keep recognized legacy voices until the local-only catalog is deployed.
export const storedVoice = (id: string) =>
  typeof id === "string" && id && !isKnownVoice(id) && !id.startsWith("kokoro:") ? VOICES[0].id : id;
