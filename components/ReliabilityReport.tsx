import results from "@/tests/evaluation-results.json";
import regression from "@/tests/regression-results.json";

export default function ReliabilityReport(){
  return <div className="flex flex-col gap-gutter-sm">
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
      {[
        ["Regression scenarios",`${regression.passed}/${regression.total}`,"Targeted code and mocked-API tests"],
        ["Rule quote + status matches",`${results.rule.hits}/${results.rule.total}`,"Partial development annotations"],
        ["Exact source quotes",`${results.rule.valid}/${results.rule.quotes}`,"Rule-based output on the test requests"],
      ].map(([name,value,detail])=><div key={name} className="rounded-md border border-dark-outline-variant p-gutter-md">
        <p className="font-label text-label-sm text-dark-on-surface-variant">{name}</p>
        <p className="font-title text-title-sm text-dark-primary">{value}</p>
        <p className="text-body-sm text-dark-on-surface-variant">{detail}</p>
      </div>)}
    </div>
    <p className="text-body-sm text-dark-on-surface-variant">The original rule-based engine matched {results.priorRound2.hits}/{results.priorRound2.total} of the same annotated quote/status expectations. This version matches {results.rule.hits}/{results.rule.total}. {results.executedCases} of {results.datasetCases} draft cases were executable. This is not an end-to-end AI accuracy measurement; no live model benchmark is claimed.</p>
    <ul className="list-disc pl-gutter-lg text-body-sm text-dark-on-surface-variant flex flex-col gap-gutter-xs">
      <li>Exact source wording is checked by code. The model-based review also considers local context and may downgrade a claim.</li>
      <li>Unsupported, excluded and not-applicable decisions are handled separately. Review all results before sharing.</li>
      <li>Without a configured or responding model, the simpler rules engine runs. It may miss complex or unusual wording.</li>
      <li>Client answers and manual edits are recorded separately and are not marked as verified against the original request.</li>
    </ul>
  </div>
}
