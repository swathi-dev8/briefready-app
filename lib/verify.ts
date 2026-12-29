import { Claim } from "./types";
import { locate, Span } from "./text";
import { contextOf, isPromptInstruction, negated } from "./context";

export interface CheckedClaim extends Claim {
  span: Span;
}

// Ignore grouping separators, but preserve decimal points and signs.
const digits = (s:string) => (s.match(/[-+]?\d[\d,]*(?:\.\d+)?/g)??[]).map(d=>d.replace(/,/g,"").replace(/^\+/,""));
const currency = (s:string) => {
  const tokens=[...s.matchAll(/₹|\$|€|£|\b(?:INR|USD|EUR|GBP|rupees?|dollars?|rs\.?)\b/gi)].map(m=>m[0].toLowerCase());
  return new Set(tokens.map(t=>/₹|inr|rupee|^rs/.test(t)?"INR":/\$|usd|dollar/.test(t)?"USD":/€|eur/.test(t)?"EUR":"GBP"));
};
export function valuesSupported(claimText: string, quote: string): boolean {
  const numbers=new Set(digits(quote));
  const qc=currency(quote);
  return digits(claimText).every(d=>numbers.has(d)) && [...currency(claimText)].every(c=>qc.has(c));
}
/**
 * Code-side checks on model output (stages 4 of the pipeline):
 * 1. the quote must be found in the original text, otherwise the claim is dropped;
 * 2. numbers in a CONFIRMED claim must appear in its quote, otherwise it is demoted.
 */
export function verifyClaims(text: string, claims: Claim[]) {
  const ok: CheckedClaim[] = [];
  let dropped = 0;
  let demoted = 0;
  for (const c of claims) {
    const span = locate(text, c.quote);
    if (!span || isPromptInstruction(contextOf(text,span))) {
      dropped++;
      continue;
    }
    const quote = text.slice(span.start, span.end);
    let status = c.status;
    let reason = c.reason;
    if (status === "CONFIRMED" && !valuesSupported(c.label, quote)) {
      status = "UNCLEAR";
      reason = "A number or date in this claim is not in the quoted words.";
      demoted++;
    }
    if (status === "CONFIRMED" && negated(text,span) && !/\b(?:no|not|without|excluded?|don't|doesn't|must not)\b/i.test(c.label)) {
      status="UNCLEAR"; reason="The surrounding wording may exclude the requirement.";demoted++;
    }
    ok.push({ ...c, status, reason, quote, span });
  }
  return { ok, dropped, demoted };
}
