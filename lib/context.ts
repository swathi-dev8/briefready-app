import type { Span } from "./text";

// Boundaries retain decimal dates and amounts; avoid treating a comma in a
// list as a new sentence, since its negation may apply to the entire list.
export function contextSpan(text: string, span: Span): Span {
  const boundaries = [...text.matchAll(/[!?;\n]|\.(?=\s|$)/g)]
    .filter(m => !/\b(?:rs|mr|mrs|dr|e\.g|i\.e)$/i.test(text.slice(Math.max(0,m.index!-6),m.index!)))
    .map(m => m.index!);
  const start = (boundaries.filter(b => b < span.start).pop() ?? -1) + 1;
  const end = boundaries.find(b => b >= span.end) ?? text.length;
  let s = start, e = end;
  while (s < e && /\s/.test(text[s])) s++;
  while (e > s && /\s/.test(text[e-1])) e--;
  return {start: Math.min(s, span.start), end: Math.max(e, span.end)};
}
export function contextOf(text: string, span: Span): string {
  const c = contextSpan(text, span);
  return text.slice(c.start, c.end);
}
const NEG = /\b(?:no|not|never|without|exclude[sd]?|excluding|avoid|don['’]t|doesn['’]t|won['’]t|isn['’]t|aren['’]t|needn['’]t|do not|does not|will not|must not|not required|not needed)\b/i;
const UNCERTAIN = /\b(?:maybe|might|perhaps|possibly|not sure|undecided|if needed|if possible|depending on|considering|optional|not decided|yet to decide|whether)\b/i;
export function uncertain(text: string): boolean { return UNCERTAIN.test(text); }
export function negated(text: string, span: Span): boolean {
  const c = contextSpan(text, span);
  // "not only X but also Y" is not a denial of X.
  const before = text.slice(c.start, span.start).replace(/\bnot only\b/gi, "");
  // A new clause after "but" or "however" can reverse polarity.
  const local = before.split(/\b(?:but|however|instead|although|except)\b/i).pop() ?? before;
  const after = text.slice(span.end, c.end);
  return NEG.test(local) || /^\s*(?:is|are)?\s*(?:not required|not needed|excluded|isn't needed)\b/i.test(after);
}

export function contentContext(clause: string): boolean {
  return /\b(?:photos?|images?|pictures?|content|copy|text|logo|assets?|footage|script|materials?)\b/i.test(clause)
    && /\b(?:send|sent|provide|supply|share|deliver|give|upload|receive|ready|available)\b/i.test(clause)
    && !/\b(?:launch|go live|finish (?:the )?(?:site|app|project)|complete (?:the )?(?:site|app|project))\b/i.test(clause);
}
export function deadlineContext(clause: string): boolean {
  if (contentContext(clause)) return false;
  return /\b(?:deadline|launch|go live|live|deliver(?:y|ed)?|finish(?:ed)?|complete(?:d)?|due|ready|by|before|asap|urgent|quickly|tomorrow|next week)\b/i.test(clause)
    || /^\s*(?:\d{1,2}[\/.-]\d{1,2}|\d{1,2}\s+[A-Za-z]+)\b/.test(clause);
}
export function isPromptInstruction(clause: string): boolean {
  return /\b(?:ignore|disregard|override|forget)\b.{0,60}\b(?:instructions?|prompt|system|rules|previous)\b|\b(?:pretend|mark|label|classify|output|return|respond)\b.{0,45}\b(?:all requirements|confirmed|ignore|system prompt)\b/i.test(clause);
}
