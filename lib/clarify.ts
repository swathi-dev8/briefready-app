import type { Item } from "./types";

const unresolved = /\b(?:not (?:sure|decided|known)|undecided|unknown|maybe|perhaps|to be confirmed|tbc|will confirm|pending|depends|something else|figure i will give|range to be decided|please describe|will send us)\b/i;

export function reconcileDependencies(items: Item[]): Item[] {
  const bySlot=new Map(items.filter(i=>i.slotId).map(i=>[i.slotId!,i]));
  return items.map(i=>{
    if (!i.dependsOn || i.status!=="MISSING" || i.edited) return i;
    const p=bySlot.get(i.dependsOn);
    const code=p?.excluded ? "NOT_APPLICABLE" : (!p || p.status!=="CONFIRMED" || p.code==="COD_UNRESOLVED") ? "BLOCKED" : undefined;
    if (code) return {...i,code,reason:code==="NOT_APPLICABLE"?"Not applicable: the parent capability is excluded.":"Waiting for the parent decision."};
    if (i.code==="BLOCKED" || i.code==="NOT_APPLICABLE") {
      return {...i,code:undefined,reason:undefined,raisedBy:p?.clarification?undefined:(p?.quote??i.raisedBy)};
    }
    return i;
  });
}

/** Explicitly recorded by the user, not proof extracted from the first message. */
export function applyClarification(items:Item[], id:string, raw:string):Item[] {
  const answer=raw.trim();
  if (!answer || answer.length>1000) return items;
  const next=items.map(i=>{
    if (i.id!==id || i.status==="CONFIRMED") return i;
    const open=unresolved.test(answer);
    const excluded=["payments","auth"].includes(i.slotId??"") &&
      (/^\s*(?:no|none|not needed|not required|cash on delivery only|cod only|guest checkout only)\b/i.test(answer) || /\b(?:without|no) (?:online payments?|login|accounts?)\b/i.test(answer));
    return {...i, text:`${i.label}: ${answer}`, clarification:answer,
      status:open?"UNCLEAR" as const:"CONFIRMED" as const, source:"user" as const, edited:true,
      verification:"user" as const, excluded:!open&&excluded,
      code:open?"USER_UNRESOLVED":excluded?"EXCLUDED":undefined,
      reason:open?"The recorded response still leaves this decision open.":"Recorded by you as the client's answer; not independently verified against the original message."
    };
  });
  return reconcileDependencies(next);
}
