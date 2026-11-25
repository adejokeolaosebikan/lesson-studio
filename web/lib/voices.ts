// The 8 voices from the artifact (Microsoft neural voices). Azure Speech serves the same ids.
export const VOICES = [
  { id: "en-US-JennyNeural", name: "Jenny", note: "Friendly and clear · female" },
  { id: "en-US-AvaNeural", name: "Ava", note: "Warm and expressive · female" },
  { id: "en-US-EmmaNeural", name: "Emma", note: "Cheerful and conversational · female" },
  { id: "en-US-AriaNeural", name: "Aria", note: "Confident, newsreader style · female" },
  { id: "en-US-BrianNeural", name: "Brian", note: "Casual and approachable · male" },
  { id: "en-US-AndrewNeural", name: "Andrew", note: "Warm and confident · male" },
  { id: "en-US-GuyNeural", name: "Guy", note: "Energetic · male" },
  { id: "en-US-ChristopherNeural", name: "Christopher", note: "Calm and authoritative · male" },
] as const;

export const voiceName = (id: string) => VOICES.find((v) => v.id === id)?.name ?? id;
