import { Analysis, Item, SlotInfo } from "./types";

const q = (s: string) => `\u201C${s}\u201D`;
export const isHidden = (i: Item) => ["BLOCKED","NOT_APPLICABLE","IRRELEVANT"].includes(i.code ?? "") || (i.status === "MISSING" && i.tier === "NICE");
export const visibleItems = (items: Item[]) => items.filter((i) => !isHidden(i));

export interface Question {
  id: string;
  text: string;
  options?: string[];
  tier: string;
}

/** Questions for everything not yet confirmed, most important first. A parent is always asked before its child. */
export function buildQuestions(items: Item[], max = 10): Question[] {
  const eligible = items.filter(i=>i.status!=="CONFIRMED" && i.q && !isHidden(i))
    .sort((a,b)=>(a.rank??500)-(b.rank??500));
  const seen=new Set<string>(), result:Question[]=[];
  for (const i of eligible) {
    const key=i.q!.text.toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({id:i.id,text:i.q!.text,options:i.q!.options,tier:i.tier??"IMPORTANT"});
    if (result.length>=max) break;
  }
  return result;
}

export function questionsToText(qs: Question[]): string {
  return qs
    .map((x, k) => `${k + 1}. ${x.text}${x.options?.length ? "\n   Options: " + x.options.join(" / ") : ""}`)
    .join("\n");
}

export interface ChecklistRow {
  slotId: string;
  label: string;
  tier: string;
  state: "Confirmed" | "Unclear" | "To be confirmed";
  detail?: string;
  why: string;
  source?: string;
  deliverable?: boolean;
}

/** One row per decision a project of this type needs, with its current state. */
export function buildChecklist(slots: SlotInfo[], items: Item[]): ChecklistRow[] {
  const rows:ChecklistRow[] = [];
  const vis=visibleItems(items);
  for (const i of vis.filter(i=>i.status==="CONFIRMED" && !i.excluded && ["Deliverable","Feature"].includes(i.kind) && i.text.trim())) {
    rows.push({slotId:"deliverable:"+i.id,label:i.text,tier:i.tier??"IMPORTANT",state:"Confirmed",
      detail:i.edited||i.source==="user"?i.clarification:undefined,why:"Explicit deliverable or feature to track.",
      source:i.edited||i.source==="user"?"Recorded by you":"Original request",deliverable:true});
  }
  for (const s of slots) {
    const it=items.find(i=>i.slotId===s.id);
    if (it && isHidden(it)) continue;
    if (it && it.status==="CONFIRMED" && !it.excluded && ["Deliverable","Feature"].includes(it.kind) && it.text.trim()) continue;
    const state=!it||it.status==="MISSING"?"To be confirmed":it.status==="CONFIRMED"?"Confirmed":"Unclear";
    rows.push({slotId:s.id,label:s.label,tier:s.tier,state,detail:state==="To be confirmed"?undefined:it&&(it.edited||it.source==="user")?(it.clarification??it.text):it?.quote,
      why:s.why,source:it&&(it.edited||it.source==="user")?"Recorded by you":undefined});
  }
  return rows;
}

const kindTitle: Record<string, string> = {
  Deliverable: "Deliverable",
  Feature: "Features",
  Date: "Dates",
  Budget: "Budget",
  Responsibility: "Responsibilities",
  Constraint: "Other confirmed details",
  Style: "Other confirmed details",
  Other: "Other confirmed details",
};

export function buildBrief(a: Pick<Analysis, "text" | "typeName" | "typePhrase" | "slots">, items: Item[]): string {
  const vis = visibleItems(items);
  const confirmed = vis.filter((i) => i.status === "CONFIRMED" && i.text.trim() && !i.edited && i.source!=="user");
  const recorded=vis.filter(i=>i.status==="CONFIRMED" && i.text.trim() && (i.edited || i.source==="user"));
  const open = vis.filter((i) => i.status !== "CONFIRMED" && i.text.trim());
  const L: string[] = [];
  L.push("# Project brief (draft)", "");
  L.push("This draft separates client wording from details recorded by you. Anything not settled says \"To be confirmed\".", "");
  L.push(`**Project type:** ${a.typeName}${a.typePhrase ? ` (from the words ${q(a.typePhrase)})` : " (suggested or selected; verify)"}`, "");
  L.push("## Confirmed by the client", "");
  if (!confirmed.length) L.push("- Nothing could be confirmed from this message.");
  const groups = new Map<string, Item[]>();
  for (const i of confirmed) {
    const t = i.excluded ? "Scope exclusions" : kindTitle[i.kind] ?? "Other confirmed details";
    groups.set(t, [...(groups.get(t) ?? []), i]);
  }
  for (const t of ["Deliverable", "Features", "Dates", "Budget", "Responsibilities", "Other confirmed details", "Scope exclusions"]) {
    const g = groups.get(t);
    if (!g) continue;
    L.push(`**${t}**`);
    for (const i of g) L.push(`- ${i.text}${i.quote && i.source !== "user" && !i.text.includes(i.quote) ? ` (${q(i.quote)})` : ""}`);
    L.push("");
  }
  if (recorded.length) {
    L.push("## Clarifications / edits recorded by you", "");
    for (const i of recorded) L.push(`- ${i.text} (user-recorded; not verified against the original request)`);
    L.push("");
  }
  L.push("## To be confirmed", "");
  if (!open.length) L.push("- Nothing outstanding.");
  for (const i of open) {
    const label = i.source === "user" ? i.text : i.label;
    const said = i.clarification ? ` (recorded response: ${q(i.clarification)})` : i.quote ? ` (client wrote ${q(i.quote)})` : "";
    L.push(`- ${label}: To be confirmed${said}`);
  }
  L.push("");
  return L.join("\n");
}

export function buildChecklistText(rows: ChecklistRow[], done: Record<string, boolean>): string {
  const mark = (r: ChecklistRow) => (done[r.slotId] ? "[x]" : "[ ]");
  return rows
    .map((r) => `- ${mark(r)} ${r.label} - ${r.state}${r.detail ? ` (${q(r.detail)})` : ""}${r.source? ` — ${r.source}`:""} [${r.tier.toLowerCase()}]`)
    .join("\n");
}

export function buildAll(a: Analysis, items: Item[], brief: string, checklist: string, questions: string): string {
  return [
    brief.trimEnd(),
    "",
    "## Deliverables checklist",
    "",
    "[x] = marked done by you. State shows what the client said.",
    "",
    checklist,
    "",
    "## Questions for the client",
    "",
    questions,
    "",
    "## Original request",
    "",
    a.text
      .split("\n")
      .map((l) => `> ${l}`)
      .join("\n"),
    "",
  ].join("\n");
}
