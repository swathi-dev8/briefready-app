import { Analysis } from "./types";
import { analyze } from "./engine";
import { verifyClaims, CheckedClaim } from "./verify";
import { blindSupport, proposeClaims } from "./llm";

/** Full pipeline. Without a model key it runs the rule-based engine only. */
export async function runPipeline(text: string, type?: string, useModel = true): Promise<Analysis> {
  const key = process.env.GEMINI_API_KEY;
  let claims: CheckedClaim[] = [];
  let dropped = 0;
  let demoted = 0;
  let checked = 0;
  let note: string | undefined;
  let mode: Analysis["stats"]["mode"] = "rules";

  if (key && useModel) {
    try {
      const raw = await proposeClaims(text, key);
      checked = raw.length;
      const v = verifyClaims(text, raw);
      dropped = v.dropped;
      demoted = v.demoted;
      const confirmed = v.ok.filter((c) => c.status === "CONFIRMED");
      const support = await blindSupport(confirmed, key);
      confirmed.forEach((c, i) => {
        if (!support[i]) {
          c.status = "UNCLEAR";
          c.reason = "A second check, shown only the quote, did not find the claim stated clearly.";
          demoted++;
        }
      });
      claims = v.ok;
      mode = "model+rules";
    } catch (e) {
      note = `Model step skipped (${e instanceof Error ? e.message : "error"}). Showing rule-based results.`;
    }
  } else if (!key) {
    note = "No model key is set, so this run uses the rule-based engine only.";
  }

  const a = analyze(text, { type, claims });
  return {
    ...a,
    stats: { mode, quotesChecked: checked + a.items.filter((i) => i.quote).length, dropped, demoted, note },
  };
}
