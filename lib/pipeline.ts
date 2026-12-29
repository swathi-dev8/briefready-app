import type { Analysis, Item } from "./types";
import { analyze } from "./engine";
import { verifyClaims } from "./verify";
import { blindSupport, proposeClaims, classifyProject, reviewGaps } from "./llm";
import { detectType, TYPES } from "./checklists";
import { contextOf, isPromptInstruction } from "./context";
import { locate } from "./text";
import { reconcileDependencies } from "./clarify";

export interface GapVerdict {id:string;relevant:boolean;reason:string;evidence?:string}
const GAP_TERMS:Record<string,RegExp>={
  provider:/\b(?:payments?|gateway|provider|razorpay|stripe|paypal)\b/i,
  refunds:/\b(?:refunds?|payments?|gateway)\b/i,signin:/\b(?:login|log in|account|sign.?in)\b/i,
  recovery:/\b(?:login|log in|account|password|recovery)\b/i,
  hosting:/\b(?:domain|host(?:ing|ed)?)\b/i,shipping:/\b(?:shipping|delivery|pickup)\b/i,
  assets:/\b(?:logo|brand|assets|design)\b/i,content:/\b(?:content|photos?|text|images?)\b/i,
  integrations:/\b(?:integrations?|connect|external|api|tools?)\b/i,cms:/\b(?:edit|update|cms)\b/i,
  tax:/\b(?:tax|gst|invoices?)\b/i,offline:/\b(?:offline|internet)\b/i
};
const PROTECTED = new Set(["deliverable","deadline","budget","done"]);
/** The gap model is advisory. Only nonessential gaps with a real source phrase
 * explicitly excluding the decision can be hidden. Keep the item for audit. */
export function applyGapReviews(text:string,items:Item[],reviews:GapVerdict[]) {
  const byId=new Map(reviews.map(r=>[r.id,r]));
  let suppressed=0;
  const updated=items.map(i=>{
    const r=byId.get(i.id);
    if(!r || r.relevant || i.status!=="MISSING" || i.tier==="BLOCKER" ||
      PROTECTED.has(i.slotId??"") || ["BLOCKED","NOT_APPLICABLE","IRRELEVANT"].includes(i.code??"") ||
      !r.evidence || !locate(text,r.evidence)) return i;
    const span=locate(text,r.evidence)!;
    const context=contextOf(text,span);
    if (!GAP_TERMS[i.slotId??""]?.test(context) || isPromptInstruction(context) || !/\b(?:no|not|without|only|exclude[sd]?|don't|do not|already|not applicable)\b/i.test(context)) return i;
    suppressed++;
    return {...i,code:"IRRELEVANT",reason:r.reason,raisedBy:text.slice(span.start,span.end)};
  });
  return {items:updated,suppressed};
}
export async function runPipeline(text:string,type?:string,useModel=true):Promise<Analysis> {
  const key=process.env.GEMINI_API_KEY;
  const deadline=Date.now()+42000;
  let detectedType=TYPES.some(t=>t.id===type)?type:undefined;
  let note:string|undefined;
  let dropped=0, demoted=0, semanticChecked=0,suppressed=0;
  let mode:Analysis["stats"]["mode"]="rules";
  if(key&&useModel&&!detectedType) {
    try { detectedType=await classifyProject(text,key,deadline); }
    catch { /* Rule-based type detection is always available. */ }
  }
  detectedType??=detectType(text).type.id;
  const baseline=analyze(text,{type:detectedType});
  let a=baseline;
  if(key&&useModel) {
    try {
      const raw=await proposeClaims(text,key,detectedType,deadline);
      const verified=verifyClaims(text,raw);
      dropped=verified.dropped;demoted=verified.demoted;
      const assembled=analyze(text,{type:detectedType,claims:verified.ok});
      const candidates=assembled.items.filter(i=>i.quote&&i.start!==undefined&&i.end!==undefined&&
        (i.status==="CONFIRMED"||i.source==="model")).map(i=>({
          id:i.id,claim:i.text,quote:i.quote!,context:contextOf(text,{start:i.start!,end:i.end!}),
          slotLabel:i.slotId?i.label:undefined,status:i.status
        }));
      const support=await blindSupport(candidates,key,deadline);
      semanticChecked=candidates.length;
      const verdicts=new Map(support.map(v=>[v.id,v]));
      const items:Item[]=assembled.items.map(i=>{
        const v=verdicts.get(i.id);
        if(!v)return i;
        if(i.source==="model" && i.slotId && !v.slotSupported) {
          const original=baseline.items.find(b=>b.slotId===i.slotId);
          if(original) {
            if(i.status==="CONFIRMED")demoted++;
            return {...original,id:i.id};
          }
        }
        if(i.status==="CONFIRMED" && (!v.supported || !v.slotSupported)) {
          demoted++;
          return {...i,status:"UNCLEAR",excluded:false,code:"SUPPORT_FAILED",verification:"unverified",
            reason:"The independent support check could not confirm this statement in its original context.",
            q:i.q??{text:`You wrote “${i.quote}”. What exactly should be included?`}};
        }
        if(i.source==="model" && !v.supported) {
          dropped++;
          return {...i,code:"IRRELEVANT",status:"UNCLEAR",verification:"unverified",reason:"Model suggestion did not pass support review."};
        }
        return {...i,verification:"model-reviewed"};
      });
      a={...assembled,items:reconcileDependencies(items)};
      mode="model+rules";
      try {
        const reviews=await reviewGaps(text,a.typeName,a.items,key,deadline);
        const result=applyGapReviews(text,a.items,reviews);
        a={...a,items:result.items};suppressed=result.suppressed;
      } catch {note="Gap review was unavailable; using the project checklist and dependency rules.";}
    } catch {
      note="AI analysis or verification was unavailable. Showing rule-based results; review them before sharing.";
      a=baseline;
    }
  } else {
    note=useModel?"No model key is configured. Showing rule-based results; review them before sharing.":"Rule-based mode selected. Review results before sharing.";
  }
  return {...a,stats:{mode,quotesChecked:a.items.filter(i=>i.quote).length,dropped,demoted,semanticChecked,suppressed,note}};
}
