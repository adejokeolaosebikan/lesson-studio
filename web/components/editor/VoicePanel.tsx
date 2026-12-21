import { useEffect, useRef, useState } from "react";
import { suggestLine } from "@/app/editor/actions";
import { editPassage, type Cut, type Scene } from "@/lib/cut";
import { pickerVoices, voiceName } from "@/lib/voices";
import VoiceRecorder from "../VoiceRecorder";

export function Slider({ label, value, min, max, step, suffix, change }: {
  label: string; value: number; min: number; max: number; step: number; suffix: string; change: (n: number) => void;
}) {
  return <label className="slider">{label}<input type="range" aria-label={label} min={min} max={max}
    step={step} value={value} onChange={e => change(+e.target.value)}/><output>{value}{suffix}</output></label>;
}

type Props = {
  audition: boolean;
  scene: Scene; settings: Cut["settings"]; lesson: string; video: string;
  patch: (change: Partial<Scene>) => void; lock: (busy: boolean) => void;
  selection?: { start: number; end: number }; clear: () => void; pause: () => void;
};

function Audition({ scene, lesson, video, settings, pause }: Props) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => { abort.current?.abort(); if (url) URL.revokeObjectURL(url); }, [url]);
  async function preview() {
    pause();
    const controller = new AbortController();
    abort.current = controller;
    setPending(true);
    setError("");
    try {
      const result = await fetch("/api/audition", {
        method: "POST", signal: controller.signal, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lesson, video, scene, speaker: scene.speaker ?? settings.voice, speed: settings.speed }),
      });
      if (!result.ok) return setError((await result.json()).error);
      const audio = await result.blob();
      if (!controller.signal.aborted) setUrl(URL.createObjectURL(audio));
    } catch { if (!controller.signal.aborted) setError("Couldn’t load preview. Try again."); }
    finally { setPending(false); }
  }
  return <>
    {!url && <button onClick={pending ? () => abort.current?.abort() : preview}>{pending ? "Cancel voice preview" : "Preview scene audio"}</button>}
    {url && <audio aria-label="Scene audition" controls autoPlay src={url}/>}
    {error && <p role="alert">{error}</p>}
  </>;
}

function Rewrite({ text, lesson, video, replace }: { text: string; lesson: string; video: string; replace: (s: string) => void }) {
  const [prompt, setPrompt] = useState("");
  const [result, setResult] = useState<Awaited<ReturnType<typeof suggestLine>>>();
  const [busy, setBusy] = useState(false);
  return <details>
    <summary>Suggest a rewrite</summary>
    <p>Sends this passage and instruction to your writing provider.</p>
    <input placeholder="Make it more conversational" aria-label="Rewrite instruction" maxLength={1000}
      value={prompt} onChange={e => { setPrompt(e.target.value); setResult(undefined); }} disabled={busy}/>
    <button disabled={busy || !prompt.trim()} onClick={async () => {
      setBusy(true);
      setResult(await suggestLine(lesson, video, text, prompt).catch(() => ({ error: "Try again." })));
      setBusy(false);
    }}>{busy ? "Writing…" : "Suggest"}</button>
    {result?.error && <p role="alert">{result.error}</p>}
    {result?.text && <><p>{result.label} · {result.text}</p><button onClick={() => replace(result.text!)}>Use suggestion</button></>}
  </details>;
}

export default function VoicePanel(props: Props) {
  const { scene, lesson, video, settings, selection, patch, lock, clear } = props;
  const [taking, setTaking] = useState(false);
  const text = selection ? scene.narration.slice(selection.start, selection.end) : scene.narration;
  const [pitch, setPitch] = useState(0);
  const [gain, setGain] = useState(0);
  const replace = (s: string) => {
    patch(selection ? editPassage(scene, selection, s, pitch, gain) : { narration: s, tones: undefined });
    clear();
  };
  const passageInput = useRef<HTMLTextAreaElement>(null);
  const editingPassage = !!selection;
  useEffect(() => {
    if (editingPassage) passageInput.current?.focus();
  }, [editingPassage]);
  const [line, setLine] = useState(text);
  const spoken = selection ? line : text;
  const change = selection ? setLine : replace;
  const own = scene.recording;
  const [consent, setConsent] = useState(false);
  return <div className="stack">
    <fieldset disabled={taking} className="stack">
      <label>{selection ? "Selected passage" : "Narration"}
        <textarea ref={passageInput} spellCheck rows={selection ? 3 : 5} value={spoken} maxLength={5000}
          onChange={e => change(e.target.value)}/>
      </label>
      {selection && <>
        <strong>Selected words only</strong>
        <Slider label="Pitch" value={pitch} min={-4} max={4} step={.5} suffix=" st" change={setPitch}/>
        <Slider label="Level" value={gain} min={-24} max={6} step={1} suffix=" dB" change={setGain}/>
        {!!scene.tones?.length && <p>This replaces any overlapping tone adjustments.</p>}
        <div className="row"><button onClick={() => replace(line)}>Replace passage</button><button onClick={clear}>Cancel</button></div></>}
      {spoken.trim() && !/[.!?…]["’”']?$/.test(spoken.trim()) && <button onClick={() => change(spoken.trimEnd() + ".")}>Add a final period</button>}
      <Rewrite key={spoken} text={spoken} lesson={lesson} video={video} replace={change}/>
      {own && <p>Text changes captions only. Retake the scene to change the spoken words.</p>}
      {!selection && <>
      {!!scene.tones?.length && <div>
        <p>Typing in Narration resets passage adjustments. Undo restores them.</p>
        {scene.tones.map(t => <button key={t.first} onClick={() => patch({ tones: scene.tones!.filter(x => x !== t) })}>
          Words {t.first+1}–{t.end} · {t.pitch} st · {t.gain} dB · Remove
        </button>)}
      </div>}
      {!own && !scene.reference && <label>Scene voice
        <select value={scene.speaker ?? ""} onChange={e => patch({ speaker: e.target.value || undefined })}>
          <option value="">Default · {voiceName(settings.voice)}</option>
          {pickerVoices(scene.speaker ?? settings.voice).map(v => <option key={v.id} value={v.id}>{v.name} · {v.note}</option>)}
        </select>
      </label>}
      {scene.reference && <button onClick={() => patch({ reference: undefined })}>Personal Qwen voice · Remove</button>}
      {props.audition && <Audition {...props} key={JSON.stringify([scene, settings.voice, settings.speed])}/>}
      <Slider label="Pace" value={Math.round((scene.pace ?? 1) * 100)} min={75} max={125} step={1} suffix="%" change={v => patch({ pace: v / 100 })}/>
      <Slider label="Pitch" value={scene.pitch ?? 0} min={-4} max={4} step={.5} suffix=" st" change={pitch => patch({ pitch })}/>
      <Slider label="Level" value={scene.gain ?? 0} min={-24} max={6} step={1} suffix=" dB" change={gain => patch({ gain })}/>
      <label><input type="checkbox" checked={scene.denoise ?? own?.denoise ?? false} onChange={e => patch({ denoise: e.target.checked })}/> Reduce noise</label>
      </>}
    </fieldset>
    {!selection && <>
      <VoiceRecorder lessonId={lesson} recording={own} disabled={false} onChange={recording => {
        patch({ recording, reference: undefined, denoise: recording?.denoise }); setConsent(false);
      }} onBusy={v => { if (v) props.pause(); setTaking(v); lock(v); }}/>
      {process.env.NEXT_PUBLIC_QWEN === "1" && own && !taking && <details><summary>Use my voice with Qwen</summary>
        <p>Use a clean 3–90 second take as a voice reference on the video worker. Requires Qwen Base. Studio will synthesize this scene from the text.</p>
        <label><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)}/> This is my voice and I agree to synthesize it.</label>
        <button disabled={!consent} onClick={() => patch({ reference: own, recording: undefined })}>Use as reference</button>
      </details>}
    </>}
  </div>;
}
