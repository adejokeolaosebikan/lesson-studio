/**
 * Reads the JSON out of a model's text answer. Tolerates the usual slips: a ```json fence around it,
 * or a sentence before or after it. Returns undefined when there is no valid JSON to find.
 */
export function extractJson(text: string): unknown {
  const trimmed = text.trim();
  if (!trimmed) return undefined;

  const attempts: string[] = [trimmed];
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) attempts.push(fenced[1].trim());

  // From the first [ or { to its matching closer, ignoring brackets inside strings.
  const start = trimmed.search(/[[{]/);
  if (start >= 0) {
    const end = matchingEnd(trimmed, start);
    if (end > start) attempts.push(trimmed.slice(start, end + 1));
  }

  for (const a of attempts) {
    try {
      return JSON.parse(a);
    } catch {
      /* try the next shape */
    }
  }
  return undefined;
}

function matchingEnd(s: string, start: number): number {
  const open = s[start], close = open === "[" ? "]" : "}";
  let depth = 0, inString = false, escaped = false;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (c === "\\") escaped = true;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') inString = true;
    else if (c === open) depth++;
    else if (c === close && --depth === 0) return i;
  }
  return -1;
}
