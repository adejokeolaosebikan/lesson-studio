import { expect, it } from "vitest";
import { changedWords, draftBeat, movePicture, motionFor } from "./motion";
import { buildCut, type Cut, type Scene } from "./cut";
import { DEFAULTS } from "./timing";
import { normalizeSection } from "./ai/prompts";
import { attachScreens } from "./screens";

const pair: Scene = { design: "cards", heading: "Revise", points: [], narration: "Before and after.",
  cards: [{title: "Before", body: "Call soon."}, {title: "After", body: "Call by Friday."}] };

it("keeps animation choices bounded when normalizing a generated lesson", () => {
  expect(motionFor(normalizeSection(pair))).toBe("rewrite");
  expect(motionFor(normalizeSection({...pair, treatment:"map"}))).toBe("map");
  expect(normalizeSection({...pair, treatment:"script"}).treatment).toBeUndefined();
  expect(motionFor({...pair, treatment:"classic"})).toBe("classic");
  expect(motionFor({...pair, treatment:"rewrite", cards:pair.cards!.slice(1)})).toBe("classic");
  expect(motionFor({...pair, overrides:{ heading:{ hidden:true } }})).toBe("classic");
  expect(motionFor({...pair, cards:[{title:"Before lunch",body:"Walk"}, {title:"After lunch",body:"Read"}]})).toBe("map");
});

it("requires one visible marker inside a captured image and keeps its spoken label", () => {
  const intro: Scene = { ...pair, design:"cover" };
  const step: Scene = { heading:"Save", design:"bullets", screen:1, narration:"Choose Save.", points:[] };
  const s = attachScreens([intro, step], [{click:"Save", src:"capture.png", ok:true,
    w:1000,h:500,box:{x:.4,y:.5,w:.1,h:.1}}]).sections[1];
  expect(s.targetLabel).toBe("Save");
  expect(motionFor(s)).toBe("guide");
  const [image,mark] = s.extras!;
  for (const extras of [[image], [mark], [image, mark, mark], [image, {...mark, x:2000}],
    [image,mark,{...mark,x:0,y:0,w:960,h:540,mark:"blur" as const}]]) {
    expect(motionFor({...s, extras, treatment:"guide"})).toBe("classic");
  }
});

it("locates unchanged words by occurrence and keeps a new word in the middle distinct", () => {
  const [old, next] = changedWords("go go home","go straight home");
  expect(old.size).toBe(2);
  expect(next).toEqual(new Set([0,2]));
});

it("saves only bounded scene controls and supports nonsequential draft seeks", () => {
  const source: Cut = {title:"Example", objective:"", revision:1, settings:{...DEFAULTS,music:true}, sections:[pair]};
  const scene: Scene = {...pair,treatment:"rewrite",offset:.2,travel:.8,placement:-20,focusX:100,focusY:0,beatSound:"click"};
  const save = (s:Scene) => buildCut(source,{...source,sections:[s]},()=>false,()=>false);
  expect(save(scene)?.sections[0]).toMatchObject(scene);
  for(const patch of [{treatment:"unknown"},{offset:1},{travel:0},{beatSound:"bad"},{placement:NaN},{focusX:null},{focusY:101}])
    expect(save({...scene,...patch} as Scene)).toBeNull();
  const ch = {voice:"af_heart",start:0,end:6,animation:{kind:"rewrite",starts:[1,4],durations:[.8,.8]}};
  for (const [time,beat] of [[6,2],[1.4,.5],[.1,0],[4.4,1.5]])
    expect(draftBeat(scene,ch,time,scene)).toBeCloseTo(beat);
});

it("moves a screen marker and a blur with the only picture, leaving the caption alone", () => {
  const extras = [
    { id:"i-demo", type:"image" as const, x:10,y:10,w:200,h:100 },
    { id:"m-demo", type:"mark" as const, mark:"ring" as const,x:30,y:20,w:40,h:20 },
    { id:"m-hide", type:"mark" as const, mark:"blur" as const,x:50,y:40,w:80,h:30 },
    { id:"t-note", type:"text" as const,x:60,y:120,w:120,h:30 },
  ];
  const moved = movePicture(extras,"i-demo",{x:5,y:50,w:400,h:200});
  expect(moved[1]).toMatchObject({x:45,y:70,w:80,h:40});
  expect(moved[2]).toMatchObject({x:85,y:110,w:160,h:60});
  expect(moved[3]).toBe(extras[3]);
});

it("retries an exported fallback when its layout or narration changes", () => {
  const original = { ...pair, heading: "A very long heading ".repeat(20) };
  const chapter = { voice:"af_heart", start:0, end:6, animation:{
    kind:"classic", reason:"Text would overflow the animated layout", starts:[], durations:[],
  } };
  expect(draftBeat({...original}, chapter, 5, original)).toBeUndefined();
  expect(draftBeat(pair, chapter, 5, original)).toBe(2);
  expect(draftBeat({...pair, narration:"Compare the edits."}, chapter, 5, pair)).toBe(2);
});

it("keeps a short answer hidden until its measured onset when scrubbing or adjusting travel", () => {
  const scene: Scene = { ...pair, treatment:"recall", narration:"True? No.",
    cards:[{title:"Question",body:"True?"},{title:"Answer",body:"No."}] };
  const chapter = { voice:"af_heart", start:0, speech:.4, stop:3.4, end:4,
    words:[{text:"True?",start:.5,end:1},{text:"No.",start:3.2,end:3.4}],
    animation:{kind:"recall",starts:[.316,3.2],durations:[.2,.2]} };
  expect(draftBeat(scene, chapter, 3.1, scene)).toBe(1);
  expect(draftBeat(scene, chapter, 3.3, scene)).toBeCloseTo(1.5);
  expect(draftBeat(scene, { ...chapter, words:undefined }, 3.1, scene)).toBe(1);
  expect(draftBeat({ ...scene, travel:1 }, chapter, 3.1, scene)).toBe(1);
  expect(draftBeat({ ...scene, offset:-.2 }, chapter, 3.1, scene)).toBeCloseTo(1.5);
});
