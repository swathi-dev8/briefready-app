
import { Analysis } from "./types";
import { analyze } from "./engine";
import { verifyClaims, CheckedClaim } from "./verify";
import {
  blindSupport,
  proposeClaims,
  classifyProject,
  reviewGaps
} from "./llm";
import { detectType, TYPES } from "./checklists";

export async function runPipeline(
  text: string,
  type?: string,
  useModel = true
): Promise<Analysis> {

  const key = process.env.GEMINI_API_KEY;

  let claims: CheckedClaim[] = [];
  let dropped = 0;
  let demoted = 0;
  let checked = 0;
  let note: string | undefined;
  let mode: Analysis["stats"]["mode"] = "rules";

  let detectedType = TYPES.some((t) => t.id === type)
    ? type
    : undefined;

  if (key && useModel) {

    // Step 1: AI project classification
    if (!detectedType) {
      try {
        const predictedType = await classifyProject(text, key);

        if (predictedType !== "general") {
          detectedType = predictedType;
        }

        console.log("AI project classification:", predictedType);

      } catch (e) {
        console.warn(
          "AI classification failed. Using rule-based detection."
        );
      }
    }

    // Fall back to rule-based classification
    if (!detectedType) {
      detectedType = detectType(text).type.id;
    }

    // Step 2: Checklist-aware requirement extraction
    try {
      const raw = await proposeClaims(
        text,
        key,
        detectedType
      );

      checked = raw.length;

      console.log("Selected project type:", detectedType);

      console.log(
        "AI slot mappings:",
        raw.map((c) => ({
          label: c.label,
          status: c.status,
          slotId: c.slotId
        }))
      );

      // Step 3: Verify original quotes
      const v = verifyClaims(text, raw);

      dropped = v.dropped;
      demoted = v.demoted;

      // Step 4: Blind support verification
      const confirmed = v.ok.filter(
        (c) => c.status === "CONFIRMED"
      );

      const support = await blindSupport(confirmed, key);

      confirmed.forEach((c, i) => {
        if (!support[i]) {
          c.status = "UNCLEAR";
          c.reason =
            "A second check, shown only the quote, did not find the claim stated clearly.";
          demoted++;
        }
      });

      claims = v.ok;
      mode = "model+rules";

    } catch (e) {
      note = `Model step skipped (${
        e instanceof Error ? e.message : "error"
      }). Showing rule-based requirement results.`;
    }

  } else if (!key) {
    note =
      "No model key is set, so this run uses the rule-based engine only.";
  }

  // Step 5: Rule-based analysis
  const a = analyze(text, {
    type: detectedType,
    claims
  });


  // ---- AI gap verification
  if (key && useModel && mode === "model+rules") {
    try {
      const gapReviews = await reviewGaps(
        text,
        a.typeName,
        a.items,
        key
      );

      console.log(
        "AI gap verification:",
        gapReviews.map((review) => ({
          requirement: a.items.find(
            (item) => item.id === review.id
          )?.label,
          relevant: review.relevant,
          reason: review.reason
        }))
      );

    } catch (e) {
      console.warn(
        "AI gap verification failed. Keeping rule-based gaps."
      );
    }
  }


  return {
    ...a,
    stats: {
      mode,
      quotesChecked:
        checked + a.items.filter((i) => i.quote).length,
      dropped,
      demoted,
      note
    },
  };
}
