export const VOICES = [
  { id: "qwen_ryan", name: "Ryan", note: "Qwen · Rhythmic" },
  { id: "qwen_aiden", name: "Aiden", note: "Qwen · Bright" },
  { id: "qwen_vivian", name: "Vivian", note: "Qwen · Lively" },
  { id: "qwen_serena", name: "Serena", note: "Qwen · Warm" },
  { id: "qwen_uncle_fu", name: "Uncle Fu", note: "Qwen · Mellow" },
  { id: "qwen_dylan", name: "Dylan", note: "Qwen · Youthful" },
  { id: "qwen_eric", name: "Eric", note: "Qwen · Expressive" },
  { id: "qwen_ono_anna", name: "Ono Anna", note: "Qwen · Playful" },
  { id: "qwen_sohee", name: "Sohee", note: "Qwen · Clear" },
  { id: "af_heart", name: "Heart", note: "Kokoro · American · female" },
  { id: "am_michael", name: "Michael", note: "Kokoro · American · male" },
  { id: "af_bella", name: "Bella", note: "Kokoro · American · female" },
  { id: "am_fenrir", name: "Fenrir", note: "Kokoro · American · male" },
  { id: "af_sarah", name: "Sarah", note: "Kokoro · American · female" },
  { id: "am_puck", name: "Puck", note: "Kokoro · American · male" },
  { id: "bf_emma", name: "Emma", note: "Kokoro · British · female" },
  { id: "bm_george", name: "George", note: "Kokoro · British · male" },
] as const;

// Existing videos retain the original narrator. New renders use a local voice.
export const renderVoice = (id: string) => VOICES.find((v) => v.id === id) ?? VOICES[0];
export const voiceName = (id: string) => VOICES.find((v) => v.id === id || `kokoro:${v.id}` === id)?.name ?? id.match(/^en-US-(\w+)Neural$/)?.[1] ?? id;
