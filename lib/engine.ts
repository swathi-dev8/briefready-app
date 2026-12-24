import { Analysis, Item, Kind, SlotInfo, Status, Tier } from "./types";
import { overlaps, sentenceAt, sentences, Span } from "./text";
import { detectType, Slot } from "./checklists";
import { collectMarkers, Marker } from "./lexicon";
import { CheckedClaim } from "./verify";

const TIER_RANK: Record<Tier, number> = { BLOCKER: 0, IMPORTANT: 1, NICE: 2 };

const DELIVERABLE: Slot = {
  id: "deliverable", label: "Main deliverable", tier: "BLOCKER", kind: "Deliverable",
  why: "Everything else depends on what exactly is being built.",
  confirm: [
    /\b(?:need|needs|want|require|looking for|looking to (?:build|get|make)|build|make|create|develop|design|get)\s+(?:an?|the|our|my|some)?\s*([^.,;!?\n]{3,90}?)(?=\s+(?:with|that|which|using|so|where|who|and also|should)\b|[.,;!?\n]|$)/i,
  ],
  group: 1,
  question: "What exactly should be delivered?",
};

const CAP = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const q = (s: string) => `\u201C${s}\u201D`;

function firstMatch(res: RegExp[], text: string, group?: number) {
  let best: { span: Span; quote: string; re: RegExp } | null = null;
  for (const re of res) {
    const m = re.exec(text);
    if (!m) continue;
    let quote = m[0];
    let start = m.index;
    if (group && m[group]) {
      quote = m[group];
      start = m.index + m[0].lastIndexOf(m[group]);
    }
    if (!best || start < best.span.start) best = { span: { start, end: start + quote.length }, quote, re };
  }
  return best;
}

interface Built {
  items: Item[];
  slots: SlotInfo[];
  typeId: string;
  typeName: string;
  typePhrase: string | null;
}

export function analyze(
  text: string,
  opts: { type?: string; claims?: CheckedClaim[] } = {}
): Omit<Analysis, "stats"> {
  const { type, phrase } = detectType(text, opts.type);
  const markers = collectMarkers(text);
  const sents = sentences(text);
  const items: Item[] = [];
  let n = 0;
  const id = () => `i${++n}`;
  const used: Span[] = [];
  const used_ = (s: Span) => used.some((u) => overlaps(u, s));

  const slotList: Slot[] = [DELIVERABLE, ...type.slots];
  const result = new Map<string, Status>();

  const mk = (m: Marker | undefined) => m;

  slotList.forEach((slot, pos) => {
    const confirm = firstMatch(slot.confirm, text, slot.group);
    let status: Status;
    let quote: string | undefined;
    let span: Span | undefined;
    let reason: string | undefined;
    let code: string | undefined;

    if (confirm) {
      span = confirm.span;
      quote = confirm.quote;
      status = "CONFIRMED";
      // Downgrade when the wording around the quote is not firm.
      const hit = mk(markers.find((k) => overlaps(k.span, span!) && k.kind !== "REL"));
      let cs = span.start;
      while (cs > 0 && !",;.!?\n".includes(text[cs - 1])) cs--;
      let ce = span.end;
      while (ce < text.length && !",;.!?\n".includes(text[ce])) ce++;
      const hedge = markers.find((k) => {
    if (k.kind !== "HEDGE") return false;

    if (!overlaps(k.span, { start: cs, end: ce })) {
        return false;
    }

    const isApproximate =
        /^(around|about|roughly|approximately|nearly|almost|close to|more or less)$/i
            .test(k.quote.trim());

    if (isApproximate) {
        // Only affect the value immediately following
        // the approximate wording.
        if (k.span.end > span!.start) return false;

        const between = text.slice(
            k.span.end,
            span!.start
        );

        return /^\s*$/.test(between) &&
            /^(?:₹|\$|€|£|Rs\.?\s*|INR\s*|USD\s*)?\s*\d/i
                .test(quote!.trim());
    }

    return true;
});
      if (hit) {
        status = "UNCLEAR";
        code = hit.code;
        reason = `${hit.note} (${q(hit.quote)})`;
        if (hit.kind === "RANGE") {
          span = hit.span;
          quote = hit.quote;
        }
      } else if (hedge) {
    status = "UNCLEAR";
    code = "HEDGE";
    reason = `Hedged wording in the same clause (${q(hedge.quote.trim())}).`;

    if (hedge.span.end <= span.start) {
        const between = text.slice(
            hedge.span.end,
            span.start
        );

        if (/^\s*$/.test(between)) {
            span = {
                start: hedge.span.start,
                end: span.end
            };

            quote = text.slice(span.start, span.end);
        }
    }
}
    } else {
      const u = (slot.unclear ?? [])
        .map((x) => ({ x, m: firstMatch([x.re], text) }))
        .filter((r) => r.m)
        .sort((a, b) => a.m!.span.start - b.m!.span.start)[0];
      if (u) {
        status = "UNCLEAR";
        span = u.m!.span;
        quote = u.m!.quote;
        code = u.x.code;
        reason = u.x.note;
      } else {
        status = "MISSING";
      }
    }


    // ---- Use verified AI claims to fill missing slots
    let fromModel = false;

    if (status === "MISSING") {
      const candidates = (opts.claims ?? []).filter(
        (c) =>
          c.slotId === slot.id &&
          !used_(c.span)
      );

      const candidate = candidates[0];

      if (candidate) {
        span = candidate.span;
        quote = candidate.quote;

        // A model mapping alone does not prove that
        // the specific checklist decision is confirmed.
        status = "UNCLEAR";

        reason =
          candidate.reason ||
          "The client mentioned a related requirement, but this decision needs clarification.";

        code = "AI_MAPPING";
        fromModel = true;
      }
    }

    result.set(slot.id, status);
    if (span) used.push(span);

    const parent = slot.dependsOn ? result.get(slot.dependsOn) : undefined;
    const base: Item = {
  id: id(),
  slotId: slot.id,
  label: slot.label,
  kind: slot.kind,
  status,
  tier: slot.tier,
  why: slot.why,
  source: fromModel ? "model" : "rules",
  text: "",
  rank: TIER_RANK[slot.tier] * 100 + pos,
};
    if (status === "MISSING") {
      // A child decision is only raised when its parent is mentioned. A trigger phrase says why.
      if (slot.dependsOn && (!parent || parent === "MISSING")) {
        base.status = "MISSING";
        base.raisedBy = undefined;
        base.reason = "Not raised yet: the parent decision comes first.";
        base.text = "";
        base.code = "BLOCKED";
        items.push(base);
        return;
      }
      let raisedBy: string | undefined;
      for (const t of slot.triggers ?? []) {
        const m = t.exec(text);
        if (m) {
          raisedBy = m[0];
          break;
        }
      }
      if (!raisedBy && !slot.common && phrase) raisedBy = phrase;
      base.raisedBy = raisedBy ?? (slot.common ? "standard check for every project" : undefined);
      base.text = slot.label;
      base.q = { text: slot.question, options: slot.options };
      if (raisedBy && (slot.triggers ?? []).some((t) => t.test(raisedBy!)))
        base.q.text = `You mentioned ${q(raisedBy)}. ${slot.question}`;
    } else {
      base.quote = quote;
      base.start = span!.start;
      base.end = span!.end;
      base.reason = reason;
      base.code = code;
      base.text = `${slot.label}: ${status === "UNCLEAR" ? q(quote!) : quote}`;
      if (slot.id === "deliverable") base.text = `Main deliverable: ${quote}`;
      if (status === "UNCLEAR")
        base.q = { text: `You said ${q(quote!)}. ${slot.question}`, options: slot.options };
    }
    items.push(base);
  });

  const slotInfos: SlotInfo[] = slotList.map((s) => ({ id: s.id, label: s.label, tier: s.tier, why: s.why }));

  // ---- features stated by the client ("with a ...", "including ...")
  const FEAT =
    /\b(?:with|including|includes?|should have|must have|also need|also want|plus|along with|needs? to have|has to have)\s+(?:(?:an?|the|our|my|some)\s+)?([^.;!?\n]{3,120}?)(?=\s+(?:for|that|which|so|because|by|before|in order)\b|[.;!?\n]|$)/gi;
  for (const m of text.matchAll(FEAT)) {
    const list = m[1];
    const base = m.index! + m[0].lastIndexOf(list);
    const parts = list.split(/(,\s*(?:and\s+)?|\s+and\s+)/);
    let off = 0;
    parts.forEach((p, k) => {
      const start0 = base + off;
      off += p.length;
      if (k % 2 === 1) return;
      const lead = p.length - p.trimStart().length;
      const part = p.trim();
      if (part.length < 3) return;
      if (/^(?:you|me|us|them|him|her|it|this|that|what|whom|my team|our team)\b/i.test(part)) return;
      const span = { start: start0 + lead, end: start0 + lead + part.length };
      if (used_(span) || markers.some((k2) => overlaps(k2.span, span))) return;
      used.push(span);
      items.push({
        id: id(), label: "Feature", kind: "Feature", status: "CONFIRMED", quote: part, start: span.start, end: span.end,
        text: `Feature: ${part}`, source: "rules", rank: 999,
      });
    });
  }

  // ---- wording problems that no slot already explains
  for (const k of markers) {
    if (used_(k.span)) continue;
    const sent = text.slice(sentenceAt(sents, k.span.start).start, sentenceAt(sents, k.span.start).end).trim();
    let label = k.topic;
    let text2 = `${label}: ${q(k.quote)}`;
    let question = `You said ${q(k.quote)}. Could you be more specific?`;
    let options: string[] | undefined;
    let tier: Tier = "IMPORTANT";
    if (k.kind === "VAGUE") {
      question = `You said ${q(k.quote)}. Which is closest to what you mean?`;
      options = [...(k.readings ?? []), "Something else (please describe)"];
    } else if (k.kind === "REL") {
      label = "Date";
      text2 = `Date: ${q(k.quote)}`;
      question = `You said ${q(k.quote)} (in: ${q(sent)}). What exact date do you mean?`;
    } else if (k.kind === "OPEN") {
      label = "Open-ended scope";
      text2 = `Open-ended scope: ${q(k.quote)}`;
      question = `You wrote ${q(k.quote)}. Please list everything that is included, so the scope is fixed.`;
    } else if (k.kind === "HEDGE") {
      label = "Hedged wording";
      question = `You said ${q(k.quote)} (in: ${q(sent)}). Is this a firm requirement or still undecided?`;
      options = ["Firm requirement", "Still undecided"];
    } else if (k.kind === "RANGE") {
      label = "Range";
      question = `You gave a range (${q(k.quote)}). Which number should we plan for?`;
    }
    used.push(k.span);
    items.push({
      id: id(), label, kind: k.kind === "VAGUE" && /style|look/i.test(k.topic) ? "Style" : "Other", status: "UNCLEAR",
      quote: k.quote, start: k.span.start, end: k.span.end, reason: k.note, code: k.code, tier,
      text: text2, source: "rules", q: { text: question, options }, rank: 100.5 + k.span.start / 100000,
    });
  }

  // ---- two different money figures ("Rs 8000 but could go up to 12000")
  const money = [...text.matchAll(/(?:₹|\brs\.?|\binr\b|\busd\b|\$|€|£)\s?\d[\d,]*(?:\.\d+)?|\b\d[\d,]*\s?(?:rupees|dollars)\b/gi)];
  const bare = [...text.matchAll(/\b(?:up to|upto|or maybe|or|to)\s+(?:₹|rs\.?\s?|\$)?(\d[\d,]{3,})\b/gi)];
  if (money.length) {
    const first = money[0];
    const firstDigits = first[0].replace(/\D/g, "");
    const second =
      money.find((m) => m[0].replace(/\D/g, "") !== firstDigits)?.[0] ??
      bare.map((m) => m[1]).find((d) => d.replace(/\D/g, "") !== firstDigits);
    if (second && /\b(?:actually|instead|or maybe|changed|no wait|but|up to|upto|or)\b/i.test(text)) {
      const span = { start: first.index!, end: first.index! + first[0].length };
      const b = items.find((i) => i.slotId === "budget");
      if (b) {
        b.status = "UNCLEAR";
        b.code = "CONFLICT";
        b.reason = `Two different figures were given (${q(first[0])} and ${q(second)}).`;
        b.quote = first[0];
        b.start = span.start;
        b.end = span.end;
        b.text = `Budget: ${q(first[0])} or ${q(second)}`;
        b.q = { text: `You gave two figures (${q(first[0])} and ${q(second)}). Which one applies?` };
        b.rank = TIER_RANK.IMPORTANT * 100 + 1;
      }
    }
  }

  // ---- merge claims that the model proposed and the code verified
  for (const c of opts.claims ?? []) {
    if (used_(c.span)) continue;
    used.push(c.span);
    items.push({
      id: id(), label: c.kind, kind: c.kind, status: c.status, quote: c.quote, start: c.span.start, end: c.span.end,
      reason: c.reason, text: `${c.label}`, source: "model", rank: 900,
      q: c.status === "UNCLEAR" ? { text: `You said ${q(c.quote)}. Could you be more specific?` } : undefined,
    });
  }

  // children rank right after their parent
  const byslot = new Map(items.filter((i) => i.slotId).map((i) => [i.slotId!, i]));
  for (const s of slotList)
    if (s.dependsOn) {
      const child = byslot.get(s.id);
      const par = byslot.get(s.dependsOn);
      if (child && par) child.rank = (par.rank ?? 0) + 0.5;
    }

  return {
    text,
    typeId: type.id,
    typeName: type.name,
    typePhrase: phrase,
    items,
    slots: slotInfos,
  };
}

export type { Built };
