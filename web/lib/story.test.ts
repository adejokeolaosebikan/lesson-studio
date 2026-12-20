import { expect, it } from "vitest";
import { designRulesText, normalizeSection } from "./ai/prompts";
import { clampPlan } from "./ai/validate";
import { motionFor, treatments, draftBeat } from "./motion";
import { attachScreens } from "./screens";
import { series, type Story } from "./story";
import { buildCut, type Cut } from "./cut";
import { DEFAULTS } from "./timing";

type Pair = [string,string];
const samples: Record<Story, Pair[]> = {
  table: [["North","23"],["South","12"]],
  bars: [["East","−3 °C"],["West","0 °C"],["South","4.5 °C"]],
  trend: [["Mon"," 0 "],["Tue","0"],["Wed","-7"]],
  share: [["Coast","33.3%"],["Valley","66.7%"]],
  gauge: [["Floor A","0%"],["Floor B","100 %"]],
  waterfall: [["In","+9 L"],["Out","-12 L"]],
  timeline: [["1999","First build"],["2011","Public opening"]],
  process: [["","Rinse the cup."],["","Drain the cup."]],
  cycle: [["吸水","根"],["蒸発","葉"]],
  stack: [["Surface","Stone"],["Cover","Sand"]],
  decision: [["إلغاء","ارجع إلى LAB-12"],["متابعة","احفظ"]],
  checklist: [["","  bolts  "],["","seals ✓"]],
  compare: [["PDF","Fixed page"],["HTML","Reflows"]],
  terminal: [["Input","printf '%s' '<b>'"],["Output","<b>"]],
  equation: [["Convert","1 h = 60 min"],["Double","2 h = 120 min"]],
  recall: [["Question","Which way?"],["Answer","North"]],
  dialogue: [["Ren","Do we have time?"],["Sam","Yes."],["Ren","Thanks."]],
  spotlight: [["Clause A","Keep the key."],["Clause B","Keep the key."]],
};

function section(treatment: string | undefined, pairs: Pair[]) {
  return normalizeSection({design:"cards", treatment, heading:"Example", narration:"Follow the two examples.",
    cards:pairs.map(([title,body])=>({title,body}))});
}

it("keeps twenty-one styles independent of automatic and original layout choices", () => {
  expect(Object.keys(treatments).filter(k => !["auto","classic"].includes(k))).toHaveLength(21);
});

for (const [name, pairs] of Object.entries(samples)) {
  it(`retains ${name} from the writing prompt through clamping, draft seeking and saving`, () => {
    expect(designRulesText()).toContain(`"${name}"`);
    const scene = clampPlan({title:"Test",objective:"",sections:[section(name,pairs)]}).sections[0];
    expect(motionFor(scene)).toBe(name);
    const source: Cut = {title:"Test",objective:"",revision:1,settings:{...DEFAULTS,music:false},sections:[scene]};
    expect(buildCut(source,source,()=>false,()=>false)?.sections[0].treatment).toBe(name);
    for (const t of [8,0,8]) {
      expect(draftBeat(scene,{start:0,speech:1,stop:7,voice:"af_heart"},t,scene)).toBe(t?pairs.length:0);
    }
    expect(motionFor({...scene,overrides:{heading:{hidden:true}}})).toBe("classic");
    expect(motionFor({...scene,cards:scene.cards?.slice(0,1)})).toBe("classic");
  });
}

it.each([
  ["share","45%","54%"], ["share","0%","100%"], ["share","40","60"],
  ["gauge","50%","101%"], ["gauge","-1%","99%"], ["gauge","??","5%"],
  ["trend","8ms","1s"], ["trend","1.0","NaN"], ["trend","1e4","4"],
  ["bars","l0","9"], ["bars","3O","2O"], ["bars","1,200","900"],
  ["bars","4 kg","4 KG"], ["bars","   ","1"], ["bars","10+5","8"],
  ["waterfall","12","[missing]"], ["waterfall","1.2.3","4"],
  ["waterfall","9%","1"], ["waterfall","Inf","-1"], ["waterfall","30","1000000000"],
])("declines %s for %s and %s without replacing the source", (kind, a, b) => {
  const scene = section(kind,[["A",a],["B",b]]);
  expect(motionFor(scene)).toBe("classic");
  expect(scene.cards?.map(c=>c.body)).toEqual([a,b]);
});

it("recognizes safe relationships without guessing whether totals represent parts of a whole", () => {
  expect(motionFor(section(undefined,samples.share))).toBe("bars");
  expect(motionFor(section(undefined,samples.timeline))).toBe("timeline");
  expect(motionFor(section(undefined,samples.recall))).toBe("recall");
  expect(motionFor({...section(undefined,samples.process), design:"steps"})).toBe("process");
  expect(motionFor(section("bars",[["Echo","1"],["Echo","2"]]))).toBe("classic");
  expect(motionFor(section("dialogue",[["One","A"],["Two","B"],["Three","C"]]))).toBe("classic");
  expect(motionFor(section("compare",samples.trend))).toBe("classic");
  expect(series("bars",section("bars",samples.bars).cards!)).toEqual([-3,0,4.5]);
});

it("keeps a confirmed screen target when an outline also proposed a card style", () => {
  const scene = section("process",samples.process);
  const step = {...scene,screen:1,narration:"Select Next."};
  const screen = {click:"Next",src:"capture.png",ok:true,w:1000,h:500,box:{x:.4,y:.5,w:.1,h:.1}};
  expect(motionFor(attachScreens([scene,step],[screen]).sections[1])).toBe("guide");
  expect(motionFor(attachScreens([scene,{...step,treatment:"classic" as const}],[screen]).sections[1])).toBe("classic");
});

it("preserves every dated sample when a writer sends a long series as cards", () => {
  const samples: Pair[] = [["2025-01","8"],["2025-02","3"],["2025-03","0"],["2025-04","2"]];
  const scene = section("trend", samples);
  const [out] = clampPlan({title:"Traffic",objective:"",sections:[scene]}).sections;
  expect(out.cards?.map(c=>[c.title,c.body])).toEqual(samples);
  expect(motionFor(out)).toBe("trend");
});
