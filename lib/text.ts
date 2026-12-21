export interface Span {
  start: number;
  end: number;
}

export const overlaps = (a: Span, b: Span) => a.start < b.end && b.start < a.end;

const norm = (s: string) =>
  s
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\s+/g, " ")
    .trim();

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Find a quote inside the original text. Exact match first; then a tolerant
 * match that only forgives case, spacing and curly quotes. Returns the span of
 * the ORIGINAL text, so what we display is always the client's real wording.
 */
export function locate(text: string, quote: string): Span | null {
  if (!quote || !quote.trim()) return null;
  const i = text.indexOf(quote);
  if (i >= 0) return { start: i, end: i + quote.length };
  const words = norm(quote)
    .split(" ")
    .filter(Boolean)
    .map((w) => esc(w).replace(/'/g, "['\u2018\u2019]").replace(/"/g, '["\u201C\u201D]'));
  if (!words.length) return null;
  const m = new RegExp(words.join("\\s+"), "i").exec(text);
  return m ? { start: m.index, end: m.index + m[0].length } : null;
}

export function sentences(text: string): Span[] {
  const out: Span[] = [];
  const re = /[^.!?\n]+(?:[.!?]+|\n|$)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m[0].trim()) out.push({ start: m.index, end: m.index + m[0].length });
    if (m[0].length === 0) re.lastIndex++;
  }
  return out;
}

export const sentenceAt = (sents: Span[], pos: number): Span =>
  sents.find((s) => pos >= s.start && pos < s.end) ?? { start: 0, end: 0 };
