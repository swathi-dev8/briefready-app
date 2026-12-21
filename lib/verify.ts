import { Claim } from "./types";
import { locate, Span } from "./text";

export interface CheckedClaim extends Claim {
  span: Span;
}

const digits = (s: string) => (s.match(/\d[\d,.]*/g) ?? []).map((d) => d.replace(/\D/g, ""));

/** Every number in a claim must also appear in its quote. */
export function valuesSupported(claimText: string, quote: string): boolean {
  const q = quote.replace(/\D/g, " ");
  const qDigits = new Set((quote.match(/\d[\d,.]*/g) ?? []).map((d) => d.replace(/\D/g, "")));
  void q;
  return digits(claimText).every((d) => qDigits.has(d));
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
    if (!span) {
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
    ok.push({ ...c, status, reason, quote, span });
  }
  return { ok, dropped, demoted };
}
