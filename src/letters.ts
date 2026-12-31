/** Finds the letters that sentence case keeps large. CSS can only do this for the first letter of some blocks. */

const ABBREVIATION = /(?:^|[^\p{L}])(?:e\.g|i\.e|vs|etc|cf|ca|approx|no|nos|fig|vol|ed|st|dr|mr|mrs|ms)\.$/iu;
const START = /(^|[.!?…]["'”’)\]]*\s)([^\p{L}\p{N}]*)(\p{L})/gu;
const PRONOUN = /(^|[^\p{L}\p{N}])I(?![\p{L}\p{N}])/gu;

/** Positions of the letters to capitalize. `fresh` is false when the text continues a sentence. */
export function capitals(text: string, fresh = true): number[] {
  const found = new Set<number>();
  for (const m of text.matchAll(START)) {
    const at = m.index + m[0].length - m[3].length;
    if (m[1] ? ABBREVIATION.test(text.slice(0, m.index + 1)) : !fresh) continue;
    if (!/^(?:https?|obsidian|file|mailto):/i.test(text.slice(at, at + 12))) found.add(at);
  }
  for (const m of text.matchAll(PRONOUN)) found.add(m.index + m[1].length);
  return [...found].sort((a, b) => a - b);
}

const BLOCK = /^\s*(?:>\s*)*(?:\[![^\]]*\][+-]?\s*)?(?:(?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?)?(?:#{1,6}\s+)?/;
/** Parts of a line that Live Preview hides: a link's target and its address. */
const HIDDEN = [/\[\[[^\]|]*\|/g, /\]\([^)]*\)/g];

/** The same for one line of Markdown, given the line above it. */
export function lineCapitals(line: string, before: string): number[] {
  const marks = BLOCK.exec(line)?.[0] ?? "";
  const above = before.trim();
  const fresh = marks.trim() !== "" || !above || /^#{1,6}\s/.test(above) || /[.!?…:]["'”’)\]*_]*$/.test(above);
  let text = " ".repeat(marks.length) + line.slice(marks.length);
  for (const pattern of HIDDEN) text = text.replace(pattern, (s) => "_".repeat(s.length));
  return capitals(text, fresh);
}
