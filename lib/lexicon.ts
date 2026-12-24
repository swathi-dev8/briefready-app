import { Span } from "./text";

export type MarkerKind = "REL" | "RANGE" | "OPEN" | "VAGUE" | "HEDGE";

export interface Marker {
  kind: MarkerKind;
  span: Span;
  quote: string;
  code: string; // reason code
  topic: string;
  note: string;
  readings?: string[];
}

interface VagueEntry {
  re: RegExp;
  topic: string;
  readings: string[];
}

const DAYS = "monday|tuesday|wednesday|thursday|friday|saturday|sunday";
const MONTHS =
  "January|February|March|April|May|June|July|August|September|October|November|December";

/** Words whose meaning differs from person to person. Each comes with concrete readings to choose from. */
export const VAGUE: VagueEntry[] = [
  { re: /\bmodern\b/gi, topic: "Visual style", readings: ["Clean and minimal", "Bold, with animation and strong colour", "Like a site or app you will send us"] },
  { re: /\b(?:clean|simple|minimalist)\b/gi, topic: "Visual style", readings: ["Few elements and lots of white space", "Easy to use, even if it looks busy", "Like a site or app you will send us"] },
  { re: /\b(?:professional|corporate)\b/gi, topic: "Look and feel", readings: ["Formal and serious", "Friendly but tidy", "Like a company you will name"] },
  { re: /\b(?:beautiful|attractive|nice[- ]looking|stylish|good[- ]looking|eye[- ]catching)\b/gi, topic: "Visual style", readings: ["Colourful and playful", "Elegant and minimal", "Like a site or app you will send us"] },
  { re: /\b(?:premium|high[- ]end|luxury|luxurious)\b/gi, topic: "Look and feel", readings: ["Dark, elegant and spacious", "Bright with high-quality photography", "Like a brand you will name"] },
  { re: /\b(?:user[- ]friendly|easy to use|intuitive)\b/gi, topic: "Ease of use", readings: ["Fewer than three clicks to the main task", "Usable by someone with no training", "Passes a test with your own users"] },
  { re: /\b(?:fast|quick|quickly|speedy)\b/gi, topic: "Speed", readings: ["A deadline for delivery", "Pages that load in about two seconds", "Both"] },
  { re: /\b(?:secure|safe)\b/gi, topic: "Security", readings: ["Login and encrypted connection only", "Protection for payment or personal data", "A formal security review"] },
  { re: /\b(?:scalable|robust|powerful)\b/gi, topic: "Scale", readings: ["Dozens of users", "Thousands of users", "More than that"] },
  { re: /\b(?:unique|creative|innovative|out of the box)\b/gi, topic: "Originality", readings: ["A custom design with no template", "A template adapted to your brand", "Similar to something you will name"] },
  { re: /\b(?:nothing fancy|basic|bare[- ]bones)\b/gi, topic: "Scope", readings: ["A single page", "A few standard pages", "Only the features you list"] },
  { re: /\b(?:cheap|affordable|low[- ]cost|low budget|tight budget|reasonable price)\b/gi, topic: "Budget", readings: ["Under a figure you will give", "Cheaper than a quote you already have", "Flexible if the result is good"] },
  { re: /\b(?:a lot of|lots of|many|several|a few|multiple)\s+\w+/gi, topic: "Quantity", readings: ["Under 10", "10 to 50", "More than 50"] },
  { re: /\b(?:like|similar to|same as|inspired by)\s+(?:the\s+)?[A-Z][\w.]*(?:\s+[A-Z][\w.]*)?/g, topic: "Reference", readings: ["Copy the layout", "Copy the style only", "Copy specific features (please list them)"] },
];

export const OPEN_RE =
  /\betc\b\.?|\band so on\b|\band more\b|\band such\b|\bwhatever you (?:think|prefer|like)\b|\banything else\b|\bas needed\b|\byou decide\b|\byour choice\b|\bup to you\b/gi;

export const REL_I =
  new RegExp(
    String.raw`\b(?:(?:next|this|last|coming)\s+(?:week|month|weekend|year|${DAYS})|by\s+(?:${DAYS}|tomorrow|tonight|eod|end of (?:the )?(?:day|week|month))|tomorrow|tonight|asap|as soon as possible|end of (?:the )?(?:week|month)|in\s+(?:a|an|\d+|one|two|three|a few|few)\s+(?:days?|weeks?|months?)|within\s+\d+\s+(?:days?|weeks?|months?)|soon|urgent(?:ly)?|right away)\b`,
    "gi"
  );

/** "before Pongal", "after Diwali": a named event instead of a date. Months and weekdays are excluded. */
export const REL_CAP = new RegExp(
  String.raw`\b(?:before|by|after|during|around|until|till)\s+(?!(?:${MONTHS}|${DAYS.replace(/(^|\|)(\w)/g, (_m, a, b) => a + b.toUpperCase())})\b)[A-Z][a-z]{2,}\b`,
  "g"
);

export const HEDGE_RE =
  /\b(?:maybe|probably|perhaps|possibly|i think|not sure|might|could be|or something|something like|roughly|approximately|around|about|nearly|almost|close to|more or less)\b(?=\s*\S|$)/gi;

export const RANGE_RE = /(?<![-\/.\d])\d[\d,.]*\s?(?:-|\u2013|to)\s?\d[\d,.]*(?![-\/.]\d)(?:\s?(?:k\b|lakhs?\b))?(?:\s+[A-Za-z]+)?/g;

function all(re: RegExp, text: string) {
  return [...text.matchAll(new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g"))];
}

const RANK: Record<MarkerKind, number> = { REL: 0, RANGE: 1, OPEN: 2, VAGUE: 3, HEDGE: 4 };

/** Find every wording problem in the text. Earlier kinds win when two overlap. */
export function collectMarkers(text: string): Marker[] {
  const found: Marker[] = [];
  const push = (m: RegExpMatchArray, mk: Omit<Marker, "span" | "quote">) =>
    found.push({ ...mk, span: { start: m.index!, end: m.index! + m[0].length }, quote: m[0] });

  for (const m of all(REL_I, text))
    push(m, { kind: "REL", code: /asap|soon|urgent|right away|as soon/i.test(m[0]) ? "VAGUE_TERM" : "RELATIVE_DATE", topic: "Date", note: "A relative date with no calendar date to anchor it." });
  for (const m of all(REL_CAP, text))
    push(m, { kind: "REL", code: "RELATIVE_DATE", topic: "Date", note: "A named event, not a calendar date." });
  for (const m of all(RANGE_RE, text))
    push(m, { kind: "RANGE", code: "RANGE", topic: "Range", note: "A range, so no single value is confirmed." });
  for (const m of all(OPEN_RE, text))
    push(m, { kind: "OPEN", code: "OPEN_ENDED", topic: "Scope", note: "Open-ended wording: the scope is not fixed." });
  for (const v of VAGUE)
    for (const m of all(v.re, text))
      push(m, { kind: "VAGUE", code: "VAGUE_TERM", topic: v.topic, readings: v.readings, note: "A word that different people read differently." });
  for (const m of all(HEDGE_RE, text))
    push(m, { kind: "HEDGE", code: "HEDGE", topic: "Hedged wording", note: "The client sounds unsure." });

  found.sort((a, b) => RANK[a.kind] - RANK[b.kind] || a.span.start - b.span.start);
  const kept: Marker[] = [];
  for (const f of found)
    if (!kept.some((k) => f.span.start < k.span.end && k.span.start < f.span.end)) kept.push(f);
  return kept.sort((a, b) => a.span.start - b.span.start);
}
