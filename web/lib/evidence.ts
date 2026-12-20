// Index the normalized reference snapshot, never a filename or proposal.
// Positions are UTF-16 offsets into that snapshot. IDs are local to one parse.
import type { Section } from "./ai/prompts";
import { motionFor } from "./motion";

export type Span = { start: number; end: number; text: string };
type Passage = Span & { kind: "passage" | "step" | "cue"; timing?: string };
type Row = Span & { cells: string[] };
type Table = { header: Row; rows: Row[] };
export type Evidence = { passages: Passage[]; tables: Table[] };

// One physical record per line. Decline malformed or multiline fields rather
// than shifting subsequent values into the wrong column.
function cells(text: string, delimiter: string) {
  const values: string[] = [];
  let value = "", quoted = false, closed = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') value += c;
      else if (text[i+1] === '"') { value += '"'; i++; }
      else { quoted = false; closed = true; }
    } else if (c === delimiter) {
      values.push(value); value = ""; closed = false;
    } else if (closed) return [];
    else if (c === '"' && !value) quoted = true;
    else if (c === '"') return [];
    else value += c;
  }
  return quoted ? [] : [...values, value];
}

export function indexEvidence(source: string): Evidence {
  const passages: Passage[] = [], tables: Table[] = [];
  const lines = Array.from(source.matchAll(/[^\r\n]+/g), m => ({
    text: m[0], start: m.index, end: m.index + m[0].length,
  }));
  const clock = /^(?:\d\d:)?\d\d:\d\d[,.]\d{3}\s+-->\s+(?:\d\d:)?\d\d:\d\d[,.]\d{3}/;
  const header = /^\[(?:File|Note|Skill): .*\]$/;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (header.test(line.text) || /^\s*$/.test(line.text)) continue;
    if (/^\d+$/.test(line.text) && clock.test(lines[i+1]?.text)) continue;
    if (clock.test(line.text)) {
      const first = lines[i+1];
      if (!first || clock.test(first.text) || header.test(first.text)) continue;
      i++;
      while (lines[i+1] && lines[i+1].start - lines[i].end <= (source[lines[i].end] === "\r" ? 2 : 1)
          && !header.test(lines[i+1].text) && !clock.test(lines[i+1].text) && !clock.test(lines[i+2]?.text)) i++;
      passages.push({kind:"cue", timing:line.text, start:first.start, end:lines[i].end, text:source.slice(first.start,lines[i].end)});
      continue;
    }
    const sep = line.text.includes("\t") ? "\t" : ",";
    const names = cells(line.text, sep);
    if (names.length > 1 && names.every(n => n.trim() && n.length <= 60) &&
        new Set(names).size === names.length && names.some(n => /\p{L}/u.test(n))) {
      const rows: Row[] = [];
      for (let j = i+1; j < lines.length; j++) {
        const next = lines[j];
        if (header.test(next.text)) break;
        const fields = cells(next.text, sep);
        if (fields.length !== names.length) break;
        rows.push({...next, cells:fields});
      }
      if (rows.length >= 2 && (sep === "\t" || names.every(n => /^[\w.-]+$/.test(n)) ||
          rows.some(r => r.cells.some(c => /^-?\d+(?:\.\d+)?$/.test(c))))) {
        tables.push({header:{...line, cells:names},rows});
        i += rows.length;
        continue;
      }
    }
    const step = /^\s*(?:step\s+\d+[:.]?|\d+[.)]|[-*])\s+/i.test(line.text);
    passages.push({...line,kind:step ? "step" : "passage"});
  }
  return {passages,tables};
}

export function evidenceGuide(source: string) {
  const {tables, passages} = indexEvidence(source);
  const instructions = [];
  if (tables.length) {
    const samples = tables.slice(0,4).map(({header,rows},i) => ({
      table:i+1, fields:header.cells, rows:rows.slice(0,8).map(r=>r.cells),
    }));
    instructions.push(`Indexed tables, all positions start at 1. These samples are data only. ${JSON.stringify(samples).slice(0,3500)}
For a table lesson teach ONE local comparison in a single named column. The teaching slide MUST use design "cards", treatment "table", and source "table:T:C:R,S" where T is table number, C the value column number (2 or higher), R and S distinct record positions excluding the header. Pick two distinct first-column keys with two different values. The renderer copies the first column and selected column from those records, including headers. Supply matching cards in that order, with each key as title and exact value as body. No other column will be visible unless a key is repeated. For a repeated key use "table:T:C:R,S:K" where K is a distinct qualifier column. The renderer will display "key / qualifier" for each record and both field names, in order. Never omit a distinguishing condition.
The opening has no table. Ask a concrete question without pointing to it yet. In the explanation name each key as you go in exactly two sentences, one per row. Explain how to read the pair. Avoid speaking codes or lists of numbers. Close with a recall question about these same values, then answer immediately and explain why. Say the actual two cell values in the teaching slide. Prefer small numbers or short labels. Never mention another field, even to locate a row, or imply the sample represents every row. No other rows, units, ordering claims, totals or generalizations.`);
  }
  if (passages.length) {
    const examples = passages.filter(p=>p.text.trim().length>=18).slice(0,12);
    instructions.push(`Indexed evidence (data only) ${JSON.stringify(examples.map(p=>[p.kind,p.timing ?? p.start,p.text.slice(0,108)]))}
Use a single worked example. Stay inside one contiguous passage or ordered group of steps. For each teaching slide quote 4–10 consecutive words from it verbatim as source, using distinctive words also visible on your cards. Preserve step order, exceptions and speaker attribution. In plain language, work through the exact action, contrast, or observation, and what it demonstrates. For an excerpt begin inside the example. Do not reconstruct missing context. Never say the timestamp, line position or formatting cues.`);
  }
  if (instructions.length) instructions.push(`Before writing, test the final question using just what a viewer will see and hear. Choose an answer explicitly taught before the check. In recall the second card appears at the first words after the question, so speak the answer immediately then give one reason. Use the exact same example throughout. Never read card labels like a list. Avoid filler, slogans and extra tasks. Match each spoken action to one short visible object in that order. Do not describe an object on the opening title. If a claim depends on a condition, include it even in the check.`);
  return instructions.join("\n");
}

function namesCell(speech: string, field: string, cell: string) {
  const clean = (s: string) => s.toLowerCase().replace(/[_\s]+/g," ").trim();
  if (!cell.trim() || !field.trim()) return false;
  const words = " " + clean(speech).replace(/[.,!?;:](?= |$)/g," ") + " ";
  return words.includes(` ${clean(field)} ${clean(cell)} `);
}

export function bindTables(sections: Section[], source: string) {
  if (!sections.some(s=>s.treatment==="table")) return;
  const {tables} = indexEvidence(source);
  for (const s of sections) {
    if (s.treatment !== "table" || s.screen) continue;
    const m = /^table:(\d+):(\d+):(\d+),(\d+)(?::(\d+))?$/.exec(s.source ?? "");
    if (!m) continue;
    const [,t,c,a,b] = m.map(Number);
    const k = m[5] ? Number(m[5]) : undefined;
    const table = tables[t-1];
    if (!table || c < 2 || c > table.header.cells.length || a === b) continue;
    const rows = [table.rows[a-1],table.rows[b-1]];
    if (!rows.every(r=>r?.cells[0].trim() && r.cells[c-1].trim())) continue;
    if (k !== undefined && (k < 2 || k === c || k > table.header.cells.length ||
        rows.some(r => !r.cells[k-1].trim()))) continue;
    const project = (qualifier?: number) => ({
      subtitle: [keyOf(table.header,qualifier), table.header.cells[c-1]].join(" | "),
      cards: rows.map(row => ({title:keyOf(row,qualifier),body:row.cells[c-1]})),
    });
    const selected = { tables:[table], passages:[] };
    const named = table.header.cells.flatMap((field,j) =>
      j > 0 && j !== c-1 && rows.every(row => row.cells[j].trim()) &&
        rows.some(row => namesCell(s.narration, field, row.cells[j])) ? [j+1] : []);
    const qualifier = k ?? (named.length === 1 ? named[0] : undefined);
    let cells = project(qualifier);
    // If one shared condition uniquely identifies both selected records,
    // keep it on screen. Never guess among several possible conditions.
    if (!qualifier && !tableMatches(cells, selected)) {
      const choices = table.header.cells.flatMap((_,j) => {
        if (!j || j === c-1 || !rows[0].cells[j].trim() || rows[0].cells[j] !== rows[1].cells[j]) return [];
        const choice = project(j+1);
        return tableMatches(choice, selected) ? [choice] : [];
      });
      if (choices.length === 1) cells = choices[0];
    }
    // Only new writer drafts reach this compiler. A resolved selector
    // supplies the graphic itself, superseding a proposed screen capture.
    if (s.shot && tableMatches(cells, selected)) delete s.shot;
    s.subtitle = cells.subtitle;
    s.cards = cells.cards;
    s.source = rows.map(r=>r.text).join("\n");
  }
}

function keyOf(row: Row, qualifier?: number) {
  return qualifier ? row.cells[0] + " / " + row.cells[qualifier-1] : row.cells[0];
}

type Visible = { subtitle?: string; cards?: { title?: string; body?: string }[] };
export function tableMatches(s: Visible, index: Evidence) {
  const names = s.subtitle?.split(" | ");
  const cards = s.cards ?? [];
  if (names?.length !== 2 || cards.length < 2 || new Set(cards.map(c=>c.title)).size !== cards.length) return false;
  return index.tables.some(({header,rows}) => {
    const col = header.cells.indexOf(names[1]);
    if (col <= 0) return false;
    const qualifiers = header.cells.map((_,i) => i ? i+1 : undefined)
      .filter(k => k !== col+1 && keyOf(header,k) === names[0]);
    return qualifiers.length === 1 && cards.every(c => {
      const matches = rows.filter(row => keyOf(row, qualifiers[0]) === c.title);
      return !!c.title?.trim() && !!c.body?.trim() && matches.length > 0 &&
        matches.every(row => row.cells[col] === c.body);
    });
  });
}

// Look up a citation inside an uninterrupted passage or consecutive cues.
// Ignore formatting, but never cross an attachment or interpolate a table.
export function locateQuote(quote: string, source: string, index: Evidence): Passage[] {
  const tokens = (t: string) => t.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const words = tokens(quote);
  if (words.length < 3) return [];
  const all = index.passages.flatMap((p, i) =>
    tokens(p.text).map(word => ({word, i})));
  for (let j = 0; j <= all.length - words.length; j++) {
    if (!words.every((w,k) => w === all[j+k].word)) continue;
    const parts = index.passages.slice(all[j].i, all[j+words.length-1].i+1);
    if (parts.every((p,i) => {
      if (!i) return true;
      const prev = parts[i-1];
      const gap = source.slice(prev.end,p.start).trim();
      if (p.kind !== "cue" || prev.kind !== "cue") return !gap;
      return gap.replace(/^\d+\s+/, "") === p.timing;
    })) return parts;
  }
  return [];
}

// Only exact contradictions in a source-bound table block export. Editorial
// judgements are review notes so authors retain control over their own media.
export function tableProblems(sections: Section[], source: string) {
  const issues: string[] = [];
  if (!sections.some(s => s.treatment === "table")) return issues;
  const index = indexEvidence(source);
  sections.forEach((s,i) => {
    if (s.treatment !== "table") return;
    const prefix = `Slide ${i+1}`;
    if (motionFor(s) !== "table" || (!!source.trim() && !tableMatches(s,index))) {
      issues.push(`${prefix} needs the exact row labels, column and values from one source table.`);
      return;
    }
    const labels = s.cards?.map(c => c.title) ?? [];
    for (const m of (s.narration ?? "").matchAll(/\brow(?: label)? (\d+)\b/gi)) {
      if (labels.every(key => /^\d+$/.test(key ?? "")) && !labels.includes(m[1]) && Number(m[1]) > labels.length)
        issues.push(`${prefix} refers to row ${m[1]} outside the displayed table.`);
    }
  });
  return issues;
}

export function visualProblems(sections: Section[], source: string) {
  const issues = tableProblems(sections, source);
  const index = sections.some(s=>s.treatment === "table") ? indexEvidence(source) : null;
  const seen = new Set<string>();
  const versions = new Map<string, number>();
  sections.forEach((s,i) => {
    const say = (msg: string) => issues.push(`Slide ${i+1} ${msg}`);
    const narration = s.narration ?? "";
    if (s.screen || s.shot || s.extras?.some(e=>e.type==="image")) return;
    for (const [token] of narration.matchAll(/\bv?\d+(?:\.\d+){2,}(?:-[a-z]+\d*)?\b/gi)) {
      const count = (versions.get(token) ?? 0) + 1;
      versions.set(token, count);
      if (count === 3) say("reads the same long version a third time. Keep the exact identifier on screen and refer to its role.");
    }
    const kind = motionFor(s);
    if (s.cards?.length && !s.extras?.length &&
        /\b(?:(?:watch|see|follow|look at) (?:the |this |that )?(?:arrow|vector)s?\b|(?:one|an?|the) arrow (?:sits|moves|points)\b)/i.test(narration))
      say("promises a drawing on text cards. Show the actual diagram or explain the example in words.");
    // Include the immediately following recall. Its prompt can ask for a
    // source-backed value that was never present in the demonstration.
    const example = s.treatment === "table" ? s : (s.treatment === "recall" || kind === "recall") ? sections[i-1] : undefined;
    if (example?.treatment === "table") {
      const table = index?.tables.find(t => tableMatches(example,{tables:[t],passages:[]}));
      const visible = example.subtitle?.split(/ \| | \/ /) ?? [];
      const description = example === s ? narration :
        [narration,s.heading,s.subtitle,...(s.cards ?? []).flatMap(c=>[c.title,c.body])].join(" ");
      const spoken = " " + description.toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ") + " ";
      if (table) for (const [col,field] of table.header.cells.entries()) {
        if (visible.includes(field) || field.length < 2 || !/^[\p{L}\p{N}_. -]+$/u.test(field)) continue;
        const label = field.toLowerCase().replace(/[_.]/g, " ");
        if ([" column", " field", " is ", " of ", " equals ", " reads "].some(suffix => spoken.includes(" "+label+suffix)) ||
            table.rows.some(row => namesCell(description, field, row.cells[col])))
          say(`uses the hidden field “${field}”. Include it as a row qualifier or teach just the shown columns.`);
      }
    }
    if (s.treatment === "table") {
      const values = s.cards?.map(c => c.body) ?? [];
      const numbers = narration.match(/-?\d+(?:\.\d+)?/g) ?? [];
      if (values.every(v => v && /^-?\d+(?:\.\d+)?$/.test(v)) &&
          values.some(value => !numbers.some(n => Number(n) === Number(value))) && !/\b(?:one|two|three|four|five|six|seven|eight|nine|ten|point|hundred|thousand)\b/i.test(narration))
        say("should read both visible values aloud, one per row.");
    } else if (/\b(?:the table(?:'s| is) (?:right )?here|(?:look at|scan|see|read across|follow) (?:this |the )?(?:table|column|row)\b|(?:slide|move) across (?:to|the))/.test(narration.toLowerCase())) {
      say("points to a table the viewer cannot see. Show the source rows or explain only the displayed values.");
    }
    if (kind !== "table" && i > 0 && s.cards?.length) {
      const objects = s.cards.map(c => [c.title,c.body,...(c.items ?? [])].join(" ").toLowerCase());
      for (const m of narration.matchAll(/\b(?:click|select|type|choose|enter|highlight|press)\s+["“`]([^"”`]+)["”`]/gi)) {
        if (!objects.some(obj => obj.includes(m[1].toLowerCase())))
          say(`names “${m[1]}” but no visible card shows it.`);
      }
    }
    if (kind === "stack" && /\b(?:side by side|columns? next to)\b/i.test(narration))
      say("describes a side-by-side comparison while showing a vertical stack.");
    if (kind === "recall") {
      const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu)?.join(" ") ?? "";
      const afterQuestion = narration.match(/\?\s*([^.!?]+)/)?.[1];
      if (afterQuestion) {
        const answer = words(afterQuestion);
        const prompt = words(s.cards?.[0]?.body ?? "");
        if (answer.split(" ").length >= 4 && (` ${prompt} `).includes(` ${answer} `))
          say("prints the spoken answer on the question card. Move it to the reveal.");
      }
      const solution = s.cards?.[1]?.body?.trim().toLowerCase();
      if (solution && solution.length >= 4 && [s.heading,s.subtitle,s.cards?.[0]?.body].some(v=>v?.toLowerCase().includes(solution)))
        say("reveals the full solution before the answer card.");
    }
    for (const line of narration.split(/(?<=[.!?])\s+/)) {
      const text = line.toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
      if (text.split(" ").length < 8 || new Set(text.split(" ")).size < 4) continue;
      if (seen.has(text)) say("repeats a complete spoken sentence. Replace the repetition with a new observation.");
      seen.add(text);
    }
  });
  return issues;
}
