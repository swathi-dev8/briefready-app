# BriefReady — Round 3 source

BriefReady turns a single, informal client request into a reviewable project brief. The user pastes the request, reviews Confirmed / Unclear / Missing decisions beside the source, records client clarifications, edits the outputs and copies or downloads a draft. No registration, server database, or automatic messages.

## Quick start

Requirements: Node.js 20.9 or later (Node 22 recommended), npm, and optionally a Gemini API key.

```bash
npm ci
cp .env.example .env.local
npm run dev
```

Visit http://localhost:3000. Try a sample request or paste your own. The local rules engine works without any key. For Gemini, edit **.env.local** with your own `GEMINI_API_KEY` and a model enabled for that key. The default model is `gemini-3.5-flash-lite`, carried over from the existing repository; set `GEMINI_MODEL` explicitly if your key uses a different supported model. Keep the key on the server; never commit it. Restart the server after changing environment variables.

```bash
npm test             # original invariant checks + targeted regression tests
npm run typecheck
npm run evaluate     # partial development-set rule benchmark; no network
npm run build
npm start            # serve the built app
```

### Browser tests

```bash
npx playwright install chromium
npm run build
npm run test:e2e
```

These tests launch a local production server on port 3100, without an AI key. They exercise empty input, analysis, editable output and refresh, and recording a client answer. If the browser download is unavailable, the shell/unit tests still run. The browser suite requires Chromium and a host that permits it. An existing compatible Chromium binary can be selected using the CHROMIUM_PATH environment variable.

Optional live model comparison (uses the API and may consume quota; run with your own key and non-confidential synthetic test cases):

```bash
node --env-file=.env.local --import tsx scripts/evaluate.ts --live --limit=3
```

The command writes a separate live evaluation report. It tests only the requested sample; fallback runs and failures are counted. Do not describe the partial annotation score as full accuracy.

## Deploy

1. Push the source to your existing GitHub repository. Preserve its prior commit history.
2. In Vercel, import or redeploy the Next.js project.
3. Set `GEMINI_API_KEY` and `GEMINI_MODEL` in the project's server environment variables (optional for rule-only mode). Redeploy after changes.
4. Open the deployed link in a fresh/incognito browser. Try the candle-store example, the cash-on-delivery case in `scripts/regression.ts`, an empty request, and a request whose answers have been edited. Refresh and reopen it. Review the analysis, copy outputs and test on mobile.
5. Publish only measured results. The distributed ZIP contains no credentials or deployment state.

## Architecture

```text
Browser: Next.js / React review workspace
    | one POST /api/analyze (input checks, rate limit)
    v
Backend: project classification + rule engine + optional Gemini extraction
    | Zod parsing, quote spans, number/currency checks
    v
Combined evidence review: independent model check of quote + local context
    | unsupported items demoted; failed model review -> labelled rules fallback
    v
Project checklist + deterministic parent/child decisions
    | advisory gap review applied only with explicit, relevant source evidence
    v
Browser: review, human-recorded clarifications, brief, questions and checklist
    | local storage (up to 12 analyses), Markdown download / copy
```

- `lib/engine.ts`, `lib/context.ts`: rule-based extraction, context/negation handling, conflict detection, date roles, dependencies.
- `lib/checklists.ts`, `lib/lexicon.ts`: six project categories and a general checklist, vague language/meaning options, dependency rules.
- `lib/llm.ts`, `lib/verify.ts`, `lib/pipeline.ts`: optional Gemini adapter, Zod parsing, source/span checks, semantic review, bounded timeout and fallback.
- `lib/clarify.ts`, `lib/derive.ts`: recorded answers update requirement decisions, dependent questions and generated outputs; actual confirmed deliverables are listed separately from open decisions.
- `lib/storage.ts`, `components/Workspace.tsx`, `components/ClarificationPanel.tsx`: persisted drafts, question edits, checkmarks and active review, with clear user provenance.
- `components/ReliabilityReport.tsx`: measured local test results, with explicit limitations.
- `scripts/test.ts`, `scripts/regression.ts`, `scripts/evaluate.ts`, `tests/e2e`: verification tests, mocked model path, evaluation and optional real-browser tests.

## Improvements since the downloaded Round 2 source

1. Evidence: preserve exclusion polarity, separate content dates from deadlines, flag conflicting dates, retain exact source evidence and review BOTH rule and model confirmations. Model support failures are downgraded or fall back. User edits are not represented as verified original quotes.
2. Relevant gaps: distinguish unavailable/excluded parent decisions from missing decisions; apply supported nonessential gap-review results instead of logging them only. Add provider/refund and login/recovery branches with reversible omitted suggestions.
3. Clarifications: record actual client answers, retain unresolved responses, recalculate dependent questions and the generated brief/checklist, keep manually edited text intact until explicitly rebuilt.

Other finishing work includes persistent editable output, refresh recovery, responsive source highlights with keyboard focus, API validation, rate-limit/timeout handling, improved checklist output, test scripts, CI configuration, environment-example file and dependency update within Next.js 14.

## Evaluation and honest status

- The original source's rules-only development metric was 39/81 quote + status matches. The updated rule engine is evaluated against the same partial annotations by `npm run evaluate`; see `tests/evaluation-results.json`. The dataset is a draft (one of 24 cases is skipped); the metric allows substring matches and does not establish complete extraction accuracy, user utility, or false-confirmed rate.
- `tests/regression-results.json` records targeted code tests, including mocked API success/failure. Mocked calls are **not** evidence of the live Gemini model's quality.
- The production build, TypeScript check, 15 targeted regression tests and all four Playwright browser/API tests passed in the development environment. Browser tests ran against the production server in rule-only mode. See ROUND3-TESTING.md.
- The final model comparison has **not** been run with a real key by this review. Run the live evaluation and repeat the browser tests on your deployed project before submitting. Do not invent results or claim full accuracy.
- The exact three improvements recorded in the Round 2 form must be checked by the team; the three above are improvements to the provided source, not a verified copy of those commitments.

## Privacy and security

Client text is sent to the analysis endpoint and, when enabled, to the model provider. No persistent client data is stored on the server by the application; saved projects are in the current browser and can be deleted. Avoid sensitive client data and review the provider's data policy. A best-effort per-instance rate limiter is not a distributed abuse-control system. Prompt/data separation, source checks and manual oversight mitigate but cannot eliminate prompt injection or semantic errors. Reviewed quotes are traceable, not legal verification. No source edit automatically changes an agreed contract. Manual text edits are labelled in the exported draft. Saved requests are not encrypted or synchronized across devices; clearing browser data removes them.

## Known limitations and roadmap

Rules only cover common English request phrasing and six main project types. Complex multi-party requests, mixed-language text, nuanced negation and multi-feature dependencies may still require human correction. Gemini may fail or be unavailable due to quota/model selection; fallback is explicitly shown. Quote presence alone does not prove semantic truth. Advanced project change tracking, two-sided expectation comparison, cross-device sharing and integrations remain outside the current implementation. Future work: fuller independent labels and user testing, calibrated semantic verification, broader dependencies, multilingual input, and approved-brief comparison.

## Disclosure

The original Round 2 repository disclosed Claude-generated assistance. Round 3 changes in this archive were implemented with ChatGPT coding assistance. The team should review and understand all code, accurately report individual contributions, save the relevant commit history, and disclose AI assistance as the event requires. This archive is not a claim of independent student authorship or a completed competition submission.
