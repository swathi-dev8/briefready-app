import { Analysis, Item, Kind, SlotInfo, Status, Tier } from "./types";
import { overlaps, sentenceAt, sentences, Span } from "./text";
import { detectType, Slot, DATE_RE } from "./checklists";
import { collectMarkers, Marker } from "./lexicon";
import { CheckedClaim } from "./verify";
import { contextOf, contextSpan, contentContext, deadlineContext, negated, uncertain, isPromptInstruction } from "./context";

const TIER_RANK: Record<Tier, number> = { BLOCKER: 0, IMPORTANT: 1, NICE: 2 };

const DELIVERABLE: Slot = {
  id: "deliverable", label: "Main deliverable", tier: "BLOCKER", kind: "Deliverable",
  why: "Everything else depends on what exactly is being built.",
  confirm: [
    /\b(?:need|needs|want|require|looking for|looking to (?:build|get|make)|build|make|create|develop|design|get)\s+(?:an?|the|our|my|some)?\s*([^.,;!?\n]{3,90}?)(?=\s+(?:with|that|which|using|so|where|who|and also|should|by|before|due|quickly)\b|[.,;!?\n]|$)/i,
  ],
  group: 1,
  question: "What exactly should be delivered?",
};

const CAP = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const q = (s: string) => `\u201C${s}\u201D`;

type Match = { span: Span; quote: string; re: RegExp };
function matches(res: RegExp[], text: string, group?: number): Match[] {
  const found: Match[] = [];
  for (const re of res) {
    const global = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");
    for (const m of text.matchAll(global)) {
      let quote = m[0], start = m.index!;
      if (group && m[group]) {
        quote = m[group]; start += m[0].lastIndexOf(m[group]);
      }
      const span = {start, end: start + quote.length};
      if (!isPromptInstruction(contextOf(text,span))) found.push({span,quote,re});
    }
  }
  return found.sort((a,b)=>a.span.start-b.span.start);
}
function firstMatch(res: RegExp[], text: string, group?: number, predicate?: (m:Match)=>boolean) {
  return matches(res,text,group).find(m=>!predicate || predicate(m)) ?? null;
}
function fullMatch(text:string, m: Match): Match {
  const span = contextSpan(text,m.span);
  return {...m, span, quote:text.slice(span.start,span.end)};
}
const COD = /\b(?:cash on delivery|cod|pay (?:in cash )?on delivery)\b/i;
const ONLINE = /\b(?:online payments?|payments? online|payment gateway|pay online|upi|razorpay|stripe|paypal|paytm|phonepe|cashfree)\b/i;
const AUTH = /\b(?:log ?in|sign[- ]?(?:in|up)|authentication|user accounts?|registration)\b/i;
function capabilityDecision(text:string, slot:Slot): {match:Match; status:Status; excluded?:boolean; reason?:string; code?:string} | null {
  if (slot.id !== "payments" && slot.id !== "auth") return null;
  const isPay = slot.id === "payments";
  const terms = matches([isPay ? ONLINE : AUTH, ...(isPay ? [COD] : [])],text);
  if (!terms.length) return null;
  const positives:Match[] = [], negatives:Match[] = [], unsure:Match[] = [];
  let codOnly:Match|undefined, cod:Match|undefined;
  for (const m of terms) {
    const clause = contextOf(text,m.span);
    if (uncertain(clause)) {unsure.push(m);continue}
    if (isPay && COD.test(m.quote)) {
      if (!negated(text,m.span)) {
        cod=m;
        if (/\bonly\b/i.test(clause) || /\b(?:no|without) online payments?\b/i.test(clause)) codOnly=m;
      }
      continue;
    }
    if (negated(text,m.span) || (!isPay && /\b(?:guest checkout only|no account|without (?:an? )?account)\b/i.test(clause))) negatives.push(m);
    else positives.push(m);
  }
  if ((positives.length && (negatives.length || codOnly)) || (unsure.length && (positives.length || negatives.length))) {
    const evidence = [terms[0],terms[terms.length-1]].map(m=>contextSpan(text,m.span));
    const span={start:Math.min(...evidence.map(e=>e.start)),end:Math.max(...evidence.map(e=>e.end))};
    return {match:{...terms[0],span,quote:text.slice(span.start,span.end)},status:"UNCLEAR",code:"CONFLICT",reason:"The request contains conflicting or conditional choices. Confirm the intended method."};
  }
  if (unsure.length) return {match:fullMatch(text,unsure[0]),status:"UNCLEAR",code:"HEDGE",reason:"The client has not made a firm decision."};
  if (negatives.length || codOnly) {
    const m=fullMatch(text,codOnly??negatives[0]);
    return { match:m, status:"CONFIRMED", excluded:true,code:"EXCLUDED",reason:isPay?"Online payment is explicitly excluded; do not assume a gateway.":"Login is explicitly excluded."};
  }
  if (positives.length) {
    const m=positives[0];
    if (isPay && /^(?:payment gateway|online payments?|pay online|upi)$/i.test(m.quote)) return {match:m,status:"CONFIRMED"};
    return {match:fullMatch(text,m),status:"CONFIRMED"};
  }
  if (cod) return {match:fullMatch(text,cod),status:"CONFIRMED",reason:"Cash on delivery is stated; online payment is not yet decided.",code:"COD_UNRESOLVED"};
  return null;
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
  const result = new Map<string, Item>();

  const mk = (m: Marker | undefined) => m;

  slotList.forEach((slot, pos) => {
    const relevant = (m: Match) => slot.id !== "deadline" || deadlineContext(contextOf(text,m.span));
    const specific = capabilityDecision(text,slot);
    let confirm = firstMatch(slot.confirm, text, slot.group, relevant);
    if (!confirm && slot.id==="deliverable" && type.id!=="general") {
      const m=firstMatch([type.detect],text);
      if(m && m.span.start<12 && !uncertain(contextOf(text,m.span))) confirm=m;
    }
    let status: Status;
    let quote: string | undefined;
    let span: Span | undefined;
    let reason: string | undefined;
    let code: string | undefined;

    let excluded = false;
    if (specific) {
      ({status, reason, code, excluded = false} = specific);
      ({span, quote}=specific.match);
    } else if (confirm) {
      span = confirm.span;
      quote = confirm.quote;
      status = "CONFIRMED";
      // Downgrade when the wording around the quote is not firm.
      const hit = mk(markers.find((k) => overlaps(k.span, span!) && k.kind !== "REL" && !(slot.id === "deliverable" && k.kind === "VAGUE")));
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
      if (negated(text,span) && !uncertain(contextOf(text,span))) {
        span = contextSpan(text,span); quote = text.slice(span.start,span.end);
        status = "CONFIRMED"; excluded = true; code = "EXCLUDED";
        reason = "The client explicitly excludes this item; it is not a requested feature.";
      } else if (hit) {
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
      // A bare topic such as "domain" or "script" is evidence of mention, not a resolved decision.
      if (status === "CONFIRMED" && !excluded && ["hosting","assets","cms","shipping","tax","stores","backend","material","brand_info","approver","revisions"].includes(slot.id)) {
        const clause = contextOf(text,span!);
        if (!/\b(?:need|want|must|should|will|have|already|provide|send|use|hosted|existing|only|require|include|give|supply|by|unlimited|\d+)\b/i.test(clause)) {
          status="UNCLEAR"; code="INCOMPLETE"; reason="This topic is mentioned, but the actual decision is not stated.";
        } else if (clause.length <= 250) {
          span=contextSpan(text,span!);quote=text.slice(span.start,span.end);
        }
      }
    } else {
      const u = (slot.unclear ?? [])
        .map((x) => ({ x, m: firstMatch([x.re], text, undefined, relevant) }))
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
    let mappingClaim:CheckedClaim|undefined;

    if (status === "MISSING") {
      const candidates = (opts.claims ?? []).filter(
        (c) =>
          c.slotId === slot.id &&
          !used_(c.span) &&
          (slot.id !== "deadline" || deadlineContext(contextOf(text,c.span))) &&
          (slot.id !== "assets" || /\b(?:logo|brand colou?rs?|brand guidelines|style guide|figma|mockups?|wireframes?)\b/i.test(c.quote))
      );

      const candidate = candidates[0];

      if (candidate) {
        span = candidate.span;
        quote = candidate.quote;

        // This provisional decision is reviewed by the separate support stage
        // before the pipeline can return model-generated confirmations.
        status = candidate.status;
        mappingClaim=candidate;

        reason =
          candidate.reason ||
          "The client mentioned a related requirement, but this decision needs clarification.";

        code = "AI_MAPPING";
        fromModel = true;
      }
    }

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
  dependsOn:slot.dependsOn,
  excluded,
  verification: "code",
  q: {text:slot.question, options:slot.options},
};
    result.set(slot.id,base);
    if (status === "MISSING") {
      // A child decision is only raised when its parent is mentioned. A trigger phrase says why.
      if (slot.dependsOn && (!parent || parent.status !== "CONFIRMED" || parent.excluded || parent.code === "COD_UNRESOLVED")) {
        base.status = "MISSING";
        base.raisedBy = undefined;
        base.reason = parent?.excluded ? "Not applicable: the parent capability is excluded." : "Not raised yet: the parent decision comes first.";
        base.text = slot.label;
        base.code = parent?.excluded ? "NOT_APPLICABLE" : "BLOCKED";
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
      if (excluded) base.text = `${slot.id==="payments"?"Payment constraint":slot.label+" (excluded)"}: ${quote}`;
      if (slot.id==="payments" && code==="COD_UNRESOLVED") {
        base.status="UNCLEAR";base.q={text:"Cash on delivery is stated. Should customers also be able to pay online?",options:["Cash on delivery only","Both cash on delivery and online payment","Not decided"]};
      }
      if (slot.id === "deliverable") {
        const scope=quote!.replace(/\b(?:modern|simple|basic|professional|beautiful|attractive|quickly|fast|clean|premium)\b/gi,"").replace(/\s+/g," ").trim();
        base.text=`Main deliverable: ${scope||quote}`;
      }
      if (mappingClaim) base.text=mappingClaim.label;
      if (status === "UNCLEAR" && code !== "COD_UNRESOLVED")
        base.q = { text: `You said ${q(quote!)}. ${slot.question}`, options: slot.options };
    }
    items.push(base);
  });

  const slotInfos: SlotInfo[] = slotList.map((s) => ({ id: s.id, label: s.label, tier: s.tier, why: s.why, dependsOn:s.dependsOn }));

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
      if (used_(span) || isPromptInstruction(contextOf(text,span))) return;
      if (markers.some((k2) => overlaps(k2.span, span))) return;
      const clause = contextOf(text,span);
      const isNegative=negated(text,span);
      const isUncertain=uncertain(clause);
      const evidence=(isNegative||isUncertain)?contextSpan(text,span):span;
      const exact=text.slice(evidence.start,evidence.end);
      if (used_(evidence)) return;
      used.push(evidence);
      items.push({
        id:id(),label:isNegative?"Excluded feature":"Feature",kind:isNegative?"Constraint":"Feature",
        status:isUncertain?"UNCLEAR":"CONFIRMED",quote:exact,start:evidence.start,end:evidence.end,
        excluded:isNegative&&!isUncertain,verification:"code",
        text:`${isNegative?"Excluded feature":"Feature"}: ${exact}`,source:"rules",rank:999,
        q:isUncertain?{text:`You said ${q(exact)}. Is this a firm requirement?`}:undefined
      });
    });
  }

  // Dates attached to content are not launch deadlines.
  for (const m of matches([DATE_RE],text)) {
    if (!contentContext(contextOf(text,m.span))) continue;
    const evidence=contextSpan(text,m.span);
    const quote=text.slice(evidence.start,evidence.end);
    const notFirm=uncertain(quote)||negated(text,m.span);
    items.push({id:id(),label:"Content delivery date",kind:"Date",status:notFirm?"UNCLEAR":"CONFIRMED",
      quote,start:evidence.start,end:evidence.end,text:`Content delivery date: ${m.quote}`,source:"rules",verification:"code",rank:130,
      q:notFirm?{text:"When will the content be delivered?"}:undefined});
    used.push(m.span);
  }
  for (const sent of sents) {
    const quote=text.slice(sent.start,sent.end).trim().replace(/[.!?]+$/,"");
    if (!quote || isPromptInstruction(quote) || uncertain(quote)) continue;
    if (!/\b(?:no|without|do not want|don't want|must not|do not need|don't need|exclude)\b.{0,160}\b(?:payments?|gateway|log ?in|accounts?|registration|chatbot|notifications?|tracking|ads|advertisements?|app|features?)\b/i.test(quote)) continue;
    if (items.some(i=>i.excluded && i.quote && (i.quote.includes(quote)||quote.includes(i.quote)))) continue;
    const start=text.indexOf(quote,sent.start);
    if (start<0) continue;
    items.push({id:id(),label:"Explicit scope exclusion",kind:"Constraint",status:"CONFIRMED",quote,start,end:start+quote.length,
      text:`Scope exclusion: ${quote}`,source:"rules",excluded:true,verification:"code",rank:400});
  }
  // ---- wording problems that no slot already explains
  for (const k of markers) {
    if (isPromptInstruction(contextOf(text,k.span))) continue;
    // A broad deliverable or model span must not swallow the ambiguity itself.
    if (used_(k.span) && !items.some(i=>i.slotId==="deliverable" && i.start!==undefined && overlaps({start:i.start,end:i.end!},k.span) && k.kind==="VAGUE")) continue;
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
      label = contentContext(contextOf(text,k.span)) ? "Content delivery date" : "Date";
      text2 = `${label}: ${q(k.quote)}`;
      question = `You said ${q(k.quote)} (in: ${q(sent)}). ${label==="Content delivery date"?"When exactly will you supply the content?":"What exact date do you mean?"}`;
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

  const deadlines=matches([DATE_RE],text).filter(m=>deadlineContext(contextOf(text,m.span)));
  const dateValues=[...new Set(deadlines.map(m=>m.quote.toLowerCase()))];
  if(dateValues.length>1) {
    const d=items.find(i=>i.slotId==="deadline");
    if(d) {
      const span={start:deadlines[0].span.start,end:deadlines[deadlines.length-1].span.end};
      const quote=text.slice(span.start,span.end);
      Object.assign(d,{status:"UNCLEAR",code:"CONFLICT",excluded:false,quote,start:span.start,end:span.end,
        text:`Deadline: ${dateValues.join(" / ")}`,reason:"More than one possible project deadline is stated.",
        q:{text:`The request mentions ${dateValues.join(" and ")}. Which date is the actual delivery deadline?`}});
    }
  }
  // Capture simple user actions that don't use "with" or "includes".
  const actionPattern=/\b(?:customers?|users?|teachers?|students?|admins?|administrators?|members?|visitors?|staff|owners?)\s+(?:can|should|must|need to|will be able to|should be able to)\s+[^.;!?\n]{3,100}/gi;
  for (const m of matches([actionPattern],text)) {
    if(items.some(i=>i.quote===m.quote)) continue;
    const clause=contextOf(text,m.span);
    if(uncertain(clause)||negated(text,m.span)) continue;
    // Retain the stated action, even when a checklist slot uses a smaller source span.
    items.push({id:id(),label:"User action",kind:"Feature",status:"CONFIRMED",quote:m.quote,
      start:m.span.start,end:m.span.end,text:m.quote,source:"rules",verification:"code",rank:900});
    used.push(m.span);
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
    const clause=contextOf(text,c.span);
    if (isPromptInstruction(clause)) continue;
    if (c.slotId && items.some(i=>i.slotId===c.slotId && i.status!=="MISSING" && i.quote===c.quote)) continue;
    if (items.some(i=>i.quote===c.quote && (i.kind===c.kind || i.text.toLowerCase().includes(c.label.toLowerCase())))) continue;
    if (used_(c.span) && items.some(i=>i.start!==undefined && i.end!==undefined && i.kind===c.kind && i.start<=c.span.start && i.end>=c.span.end && i.status===c.status)) continue;
    // Keep exclusions in context; never turn a cut-out phrase into a new positive feature.
    const neg=negated(text,c.span);
    const labelNeg=/\b(?:no|not|without|exclude[sd]?|doesn't|do not|must not)\b/i.test(c.label);
    if (neg && !labelNeg && c.status==="CONFIRMED") continue;
    const evidence=neg?contextSpan(text,c.span):c.span;
    const exact=text.slice(evidence.start,evidence.end);
    if (items.some(i=>i.excluded && i.quote===exact && neg)) continue;
    used.push(evidence);
    items.push({
      id:id(),label:c.label,kind:neg&&labelNeg?"Constraint":c.kind,status:c.status,quote:exact,start:evidence.start,end:evidence.end,
      reason:c.reason,text:c.label,source:"model",verification:"code",excluded:neg&&labelNeg,rank:900,
      q:c.status==="UNCLEAR"?{text:`You said ${q(exact)}. Could you clarify ${c.label.toLowerCase()}?`}:undefined,
    });
  }

  // children rank right after their parent
  const byslot = new Map(items.filter((i) => i.slotId).map((i) => [i.slotId!, i]));
  for (const s of slotList)
    if (s.dependsOn) {
      const child = byslot.get(s.id);
      const par = byslot.get(s.dependsOn);
      if (child && par) child.rank = Math.max(child.rank ?? 0,(par.rank ?? 0)+0.5);
    }

  for (const item of items) {
    if (item.quote && item.start!==undefined && item.end!==undefined) item.verification="code";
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
