// The voice picker offers only the voices the team approved by ear (the others sounded shaky or flat). "kokoro:" voices are
// Kokoro, a free voice the video maker runs itself; "gemini:" voices are Google's premium voices (they cost a little per video and
// need a Google key on the video maker); the others are Microsoft's free neural voices (Azure Speech serves the same ids).
// If a voice can't run, the video maker makes the video with a voice of the same gender instead (Fola falls back to Heart).
export const VOICES = [
  { id: "kokoro:af_heart", name: "Heart", note: "Natural · female · recommended" },
  { id: "gemini:Fola", name: "Fola", note: "Premium · most natural · female" },
  { id: "en-US-EmmaMultilingualNeural", name: "Emma", note: "Clear · female" },
  { id: "en-US-AndrewNeural", name: "Andrew", note: "Warm and confident · male" },
  { id: "en-US-EricNeural", name: "Eric", note: "Clear and even · male" },
  { id: "en-US-RogerNeural", name: "Roger", note: "Calm and measured · male" },
] as const;

// Voices lessons may already be using. They stay valid (so such a lesson still saves and shows a proper name) but are no
// longer offered as a new choice, because the team found them shaky.
export const LEGACY_VOICES = [
  { id: "en-US-JennyNeural", name: "Jenny", note: "Older voice · female" },
  { id: "en-US-AvaNeural", name: "Ava", note: "Older voice · female" },
  { id: "en-US-EmmaNeural", name: "Emma (older)", note: "Older voice · female" },
  { id: "en-US-AriaNeural", name: "Aria", note: "Older voice · female" },
  { id: "en-US-BrianNeural", name: "Brian", note: "Older voice · male" },
  { id: "en-US-GuyNeural", name: "Guy", note: "Older voice · male" },
  { id: "en-US-ChristopherNeural", name: "Christopher", note: "Older voice · male" },
] as const;

export type VoiceChoice = { readonly id: string; readonly name: string; readonly note: string };

const ALL: readonly VoiceChoice[] = [...VOICES, ...LEGACY_VOICES];

export const voiceName = (id: string) => ALL.find((v) => v.id === id)?.name ?? id;

/** Whether a voice id may be saved on a lesson: an approved voice, or an older one a lesson may still use. */
export const isKnownVoice = (id: string) => ALL.some((v) => v.id === id);

/** The voices to show on a lesson: the approved ones, plus the lesson's current voice if it is an older one, so it isn't silently dropped. */
export function pickerVoices(current: string): readonly VoiceChoice[] {
  if (VOICES.some((v) => v.id === current)) return VOICES;
  const legacy = LEGACY_VOICES.find((v) => v.id === current);
  return [...VOICES, legacy ?? { id: current, name: current, note: "Older voice" }];
}
