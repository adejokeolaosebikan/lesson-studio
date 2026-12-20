import { clampPlan } from "./ai/validate";
import { expect, it } from "vitest";
import type { Section } from "./ai/prompts";
import { bindTables, indexEvidence, locateQuote, tableMatches, tableProblems, visualProblems } from "./evidence";
import { checkGrounding, quoteFound } from "./grounding";

const sample = '[Note: rainfall]\r\nsite,day,mm\r\n"North, Bay",Mon,0.40\r\nSouth,Tue,9\r\nWest,Wed,7';
function table(source = "table:1:3:3,1"): Section {
  return { source, design:"cards", heading:"Compare rainfall", treatment:"table", narration:"West has 7. North, Bay has 0.40.", points:[] };
}

it("copies the selected cells and exact labels and rejects reassigned values after editing", () => {
  const slide = table();
  bindTables([slide], sample);
  expect(slide.subtitle).toBe("site | mm");
  expect(slide.cards).toEqual([{ title:"West", body:"7" }, { title:"North, Bay", body:"0.40" }]);
  expect(tableProblems([slide], sample)).toEqual([]);
  slide.cards![1].body = "9";
  expect(tableProblems([slide], sample)).toHaveLength(1);
  expect(checkGrounding([{design:"cover"}, slide],sample).notes).toHaveLength(1);
});

it("requires a qualifier to distinguish repeated row keys", () => {
  const data = "place,round,rank\nA,1,3\nB,1,2\nA,2,1";
  const plain = table("table:1:3:1,2"), qualified = table("table:1:3:1,3:2");
  bindTables([plain,qualified], data);
  expect(plain.subtitle).toBe("place / round | rank");
  expect(tableMatches(plain, indexEvidence(data))).toBe(true);
  expect(tableMatches({subtitle:"place | rank",cards:[{title:"A",body:"3"},{title:"B",body:"2"}]},indexEvidence(data))).toBe(false);
  expect(qualified.subtitle).toBe("place / round | rank");
  expect(qualified.cards?.[1].title).toBe("A / 2");
  expect(tableMatches(qualified,indexEvidence(data))).toBe(true);
});

it("rejects missing cells, malformed selectors, broken quotes and missing on-screen objects", () => {
  for (const key of ["table:1:3:2,2","table:1:1:1,2","table:9:1:2,1","table:1:2:1,700"]) {
    const slide = table(key);
    bindTables([slide],sample);
    expect(slide.cards).toBeUndefined();
  }
  expect(indexEvidence('a,b\n1,"x\n2,y').tables).toHaveLength(0);
  const screen = {...table(), treatment:"process" as const, narration:'Click "Submit".', cards:[{body:"Save"}, {body:"Exit"}]};
  expect(visualProblems([screen,screen],sample)).toHaveLength(1);
  expect(visualProblems([screen,{...screen,screen:1}],sample)).toEqual([]);
  const rows = table("table:1:2:1,2");
  const csv = "key\tcount\n33\t2\n34\t9";
  bindTables([rows],csv);
  rows.narration = "Find row 35.";
  expect(tableProblems([rows], csv)[0]).toMatch(/row 35/);
});

it("locates ordered steps and cue spans with their original offsets and timing", () => {
  const body = "Step 1: Choose a tool.\r\n2. Draw a box.\r\n\r\n5\r\n00:01.000 --> 00:02.000\r\nThe red\r\n\r\n6\r\n00:02.000 --> 00:03.000\r\nline bends.";
  const index = indexEvidence(body);
  expect(index.passages.map(p=>p.kind)).toEqual(["step","step","cue","cue"]);
  expect(locateQuote("Choose a tool",body,index)[0].start).toBe(0);
  const parts = locateQuote("red line bends",body,index);
  expect(parts.map(p=>body.slice(p.start,p.end))).toEqual(["The red","line bends."]);
  expect(parts[1].timing).toContain("00:02.000");
  const separate = "one two\n[File: three four five]\nsix seven";
  expect(locateQuote("one two six",separate,indexEvidence(separate))).toEqual([]);
  expect(quoteFound("three four five",separate)).toBe(false);
});

it("flags repeated version strings and contradictory spatial directions", () => {
  const version = {...table(), treatment:"classic" as const, narration:"Try v2.6.13-rc2."};
  expect(visualProblems([version,version],sample)).toEqual([]);
  expect(visualProblems([version,version,version],sample)[0]).toContain("third time");
  const stack = {...table(), treatment:"stack" as const, cards:[{title:"A",body:"2"},{title:"B",body:"1"}], narration:"Set both columns side by side."};
  expect(visualProblems([stack],sample)[0]).toContain("vertical stack");
});

it("distinguishes a true fact from a field the learner can actually see", () => {
  const data = "row,time,value\n25,1884,7\n26,1885,12";
  const visible = table("table:1:3:1,2:2"), hidden = table("table:1:2:1,2");
  bindTables([visible,hidden],data);
  hidden.narration = visible.narration = "For 1884 the value is 7. For 1885 the value is 12.";
  expect(visualProblems([hidden],data)[0]).toContain("hidden field");
  expect(visualProblems([visible],data)).toEqual([]);
});

it("preserves numbered and long keys, composite headers and literal cells through the final clamp", () => {
  const data = 'survey site with a long group name,original reading from the first inspection\n1. North, 7 \n2. South next to the old observatory building,9';
  const slide = table("table:1:2:1,2");
  bindTables([slide], data);
  const [final] = clampPlan({title:"Study",objective:"Compare",sections:[slide]}).sections;
  expect(final.cards).toEqual(slide.cards);
  expect(final.subtitle).toBe(slide.subtitle);
  expect(tableProblems([final], data)).toEqual([]);
});

it("shows the identifying column when the narration uses its literal cell to locate a row", () => {
  const data = "row,time,value\n25,1884,7\n26,1885,12";
  const slide = table("table:1:3:1,2");
  slide.narration = "The time 1884 row holds 7. The time 1885 row holds 12.";
  bindTables([slide],data);
  expect(slide.subtitle).toBe("row / time | value");
  expect(slide.cards?.[1]).toEqual({title:"26 / 1885",body:"12"});
  expect(visualProblems([slide], data)).toEqual([]);
});
