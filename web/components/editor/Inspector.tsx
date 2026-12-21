import { useRef, useState } from "react";
import type { Chapter, Cut, Scene } from "@/lib/cut";
import { DEFAULT_THEME } from "@/lib/theme";
import { musicEnabled, musicSettings } from "@/lib/music";
import { VOICES } from "@/lib/voices";
import { SPEEDS } from "@/lib/timing";
import { imageExtra, MAX_EXTRAS, type Extra } from "@/lib/extras";
import { usePictureUpload } from "../usePictureUpload";
import { movePicture, motionFor, treatments, type Treatment } from "@/lib/motion";
import { isStory, stories, isChart } from "@/lib/story";
import { TourEditor } from "./TourEditor";
import { pictures, newStep, tourFor } from "@/lib/walkthrough";
import { Slider } from "./VoicePanel";

export const tabs = ["Voice", "Tweaks", "Mix", "Theme", "Media"] as const;
export type Tab = typeof tabs[number];

type Props = {
  last?: Chapter["animation"];
  lesson: string; tab: Tab; cut: Cut; scene: Scene; patch: (fields: Partial<Scene>) => void;
  update: (cut: Cut) => void; lock: (v: boolean) => void;
};

function Pictures({ lesson, scene, patch, lock }: Props) {
  const extras = scene.extras ?? [];
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  // The upload hook calls back once per file. Commit the successful files
  // together so each paste has one undo step, even after a partial failure.
  const additions = useRef<Extra[]>([]);
  const { upload, uploading } = usePictureUpload(lesson, false, MAX_EXTRAS - extras.length, p => {
    const ids = [...extras, ...additions.current].map(e => e.id);
    additions.current.push(imageExtra(p.src, p.width, p.height, "", ids));
  }, setError, busy => {
    if (!busy && additions.current.length) {
      patch({ extras: [...extras, ...additions.current] });
      additions.current = [];
    }
    lock(busy);
  });
  return <fieldset className="stack" disabled={uploading}>
    <button onClick={() => file.current?.click()}>{uploading ? "Adding…" : "Add picture"}</button>
    <input hidden multiple ref={file} type="file" accept="image/png,image/jpeg,image/webp" onChange={e => {
      void upload(Array.from(e.target.files ?? [])); e.target.value = "";
    }}/>
    {error && <p role="alert">{error}</p>}
    {extras.filter(e => e.type === "image").map((pic, i) => {
      const set = (next: Partial<Extra>) => patch({ extras: movePicture(extras, pic.id, next) });
      return <div key={pic.id} className="stack">
        <label>Picture {i + 1} description<input value={pic.alt ?? ""} maxLength={200} onChange={e => set({ alt: e.target.value })}/></label>
        <Slider label="Left" min={-200} max={960} step={1} value={pic.x} suffix="" change={x => set({ x })}/>
        <Slider label="Top" min={-200} max={540} step={1} value={pic.y} suffix="" change={y => set({ y })}/>
        <Slider label="Width" min={40} max={Math.max(40, Math.min(960, Math.floor(540 * pic.w / pic.h)))} step={1}
          value={pic.w} suffix="" change={w => set({ w, h: w * pic.h / pic.w })}/>
        <button disabled={scene.tour?.steps.some(s=>s.picture===pic.id)} onClick={() => patch({ extras: extras.filter(e => e !== pic) })}>Remove picture</button>
        {scene.tour?.steps.some(s=>s.picture===pic.id) && <p>Choose Animated walkthrough in Tweaks and remove this picture from its steps first.</p>}
      </div>;
    })}
  </fieldset>;
}

export default function Inspector(props: Props) {
  const { tab, cut, scene, patch, update } = props;
  const settings = cut.settings;
  const mix = (values: Partial<typeof settings>) => update({ ...cut, settings: { ...settings, ...values } });
  const theme = cut.theme ?? DEFAULT_THEME;
  if (tab === "Media") return <Pictures {...props}/>;
  if (tab === "Theme") return <div className="stack">
    <strong>All scenes · {theme.name}</strong>
    {(["primary", "dark", "panel", "text"] as const).map(k => <label key={k} className="row capitalize">
      <input type="color" value={theme.colors[k]} onChange={e => update({ ...cut, theme: {
        ...theme, colors: { ...theme.colors, [k]: e.target.value },
      } })}/>{k} · {theme.colors[k]}
    </label>)}
  </div>;
  if (tab === "Mix") return <div className="stack">
    <strong>Entire video</strong>
    <label>Default voice<select value={settings.voice} onChange={e => mix({ voice: e.target.value })}>
      {VOICES.map(v => <option key={v.id} value={v.id}>{v.name} · {v.note}</option>)}
    </select></label>
    <label>Generated speech<select value={settings.speed} onChange={e => mix({ speed: e.target.value as typeof settings.speed })}>
      {SPEEDS.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
    </select></label>
    <button onClick={() => update({ ...cut, sections: cut.sections.map(s => ({ ...s, speaker: undefined })) })}>Clear scene voice overrides</button>
    <label><input type="checkbox" checked={settings.captions} onChange={e => mix({ captions: e.target.checked })}/> Word captions</label>
    {musicEnabled() && <>
      <strong>Background music</strong>
      {settings.music ? <>
        <Slider label="Music level" min={1} max={20} step={1} suffix="%" value={settings.musicLevel ?? 2}
          change={musicLevel => mix({ musicLevel })}/>
        <button onClick={() => mix(musicSettings({ music: false }))}>Remove music track</button>
      </> : <button onClick={() => mix(musicSettings({ music: true, musicTrack: "studio" }))}>Add music track</button>}
      <p>Playback uses the original audio. Music changes apply to the next export.</p>
    </>}
  </div>;
  const style = scene.treatment;
  const kind = motionFor(scene);
  const hint = isStory(style) ? stories[style][1] + (isChart(style)
    ? " Use distinct titles and one value per body in matching units." : "") : "";
  const movement = { focusX: scene.focusX, focusY: scene.focusY, push: scene.push ?? 3.5, shake: scene.shake ?? 0, ease: scene.ease ?? "smooth" };
  return <div className="stack">
    <label>Scene title<input value={scene.heading} maxLength={500} onChange={e => patch({ heading: e.target.value })}/></label>
    <strong>Animation</strong>
    {props.last?.reason && <p>Last export · {props.last.reason}</p>}
    <label>Scene style<select value={scene.treatment ?? "auto"} onChange={e => {
      const treatment = e.target.value as Treatment;
      const image = pictures(scene)[0];
      const tour = scene.tour ?? tourFor(scene) ?? (image ? {steps:[newStep(image)]} : undefined);
      patch({ treatment, tour: treatment === "walkthrough" ? tour : scene.tour });
    }}>
      {Object.entries(treatments).map(([value,label]) => <option key={value} value={value} disabled={value==="walkthrough" && !pictures(scene).length}>{label}</option>)}
    </select></label>
    {(kind==="walkthrough" || style==="walkthrough") && <TourEditor scene={scene} patch={patch}/>}
    {hint && <p>{hint}</p>}
    <p role="status">{treatments[kind]} · {kind === "classic"
      ? style === "classic" ? "Standard reveals." : hint
        ? "This slide needs compatible plain cards. The original layout will be used."
        : "Use plain cards for branches, two versions for a rewrite, or one marked screenshot for a pointer."
      : "Scrub the draft to preview. Export checks fit and speech timing."}</p>
    {kind !== "classic" && <>
      <Slider label="Travel" value={scene.travel ?? (kind === "walkthrough" ? 1 : .6)} min={.3} max={1.2} step={.05} suffix="s" change={travel => patch({ travel })}/>
      <Slider label="Cue offset" value={scene.offset ?? 0} min={-.6} max={.6} step={.05} suffix="s" change={offset => patch({ offset })}/>
      {kind!=="walkthrough" && <Slider label={kind === "guide" ? "Pointer entry" : "Row position"} value={scene.placement ?? 0} min={-30} max={30} step={1} suffix=" pt" change={placement => patch({ placement })}/>}
      <label>On each reveal<select value={scene.beatSound ?? "none"} onChange={e => patch({ beatSound: e.target.value as Scene["beatSound"] })}>
        <option value="none">None</option><option value="click">Click</option><option value="chime">Chime</option>
      </select></label>
    </>}
    <strong>Camera</strong>
    {(["focusX","focusY"] as const).map(k => <Slider key={k} label={k === "focusX" ? "Focus across" : "Focus down"}
      value={scene[k] ?? 50} min={0} max={100} step={1} suffix="%" change={v => patch({ [k]: v })}/>)}
    <label>Easing<select value={movement.ease} onChange={e => patch({ ease: e.target.value as Scene["ease"] })}>
      <option value="smooth">Smooth</option><option value="linear">Linear</option>
    </select></label>
    <Slider label="Push in" value={movement.push} min={0} max={8} step={.5} suffix="%" change={push => patch({ push })}/>
    <Slider label="Shake" value={movement.shake} min={0} max={2} step={.1} suffix="%" change={shake => patch({ shake })}/>
    <button onClick={() => update({ ...cut, sections: cut.sections.map(s => ({ ...s, ...movement })) })}>Apply movement to all scenes</button>
    <label>Opening sound<select value={scene.cue ?? "none"} onChange={e => patch({ cue: e.target.value as Scene["cue"] })}>
      <option value="none">None</option><option value="click">Click</option><option value="chime">Chime</option>
    </select></label>
  </div>;
}
