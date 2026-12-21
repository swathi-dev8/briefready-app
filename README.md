# BriefReady (Round 2 build)

Paste a vague client request. Get confirmed / unclear / missing items with the client's own words quoted, an editable draft brief ("To be confirmed" for anything unresolved), a deliverables checklist and ranked client questions. Everything can be edited and copied.

## Run it

    npm install
    npm run dev        # http://localhost:3000
    npm test           # engine and verification checks (no network)

Works with no configuration (rule-based engine). To add the model step, set an environment variable and redeploy:

    GEMINI_API_KEY=your-key       # optional
    GEMINI_MODEL=gemini-2.5-flash # optional

With a key, the model proposes claims; our code then drops any claim whose quote is not in the request, demotes claims whose numbers are not in the quote, and a second "blind" call (shown only the quote and claim) can demote the rest. Without a key the page says so.

## Deploy (Vercel)

1. Push this folder to a GitHub repository.
2. In Vercel: New Project, import the repo, framework Next.js, deploy.
3. (Optional) add `GEMINI_API_KEY` under Settings > Environment Variables and redeploy.
4. Open the URL in a private window and run the sample requests to check it works with no help.

## Layout

- `lib/engine.ts`: rule-based extraction, slot checks, hidden-dependency triggers ("raised because you said..."), vague-word and open-ended detection, conflicts
- `lib/checklists.ts`: project types and their decision checklists (tier, why it matters, dependencies)
- `lib/lexicon.ts`: vague words with concrete readings, relative dates, hedges, ranges
- `lib/verify.ts`: quote location and value checks (code, not model)
- `lib/llm.ts`, `lib/pipeline.ts`: optional model step behind one adapter, validated with Zod
- `lib/derive.ts`: brief, checklist and question builders (run in the browser so edits update them live)
- `tests/gold-set.json`: our 24 planned test requests

## Honest status

- The model path has been tested only with fabricated model output (unit checks), not against the live API.
- Rule-based extraction is a deliberately simple fallback. It will miss phrasing the patterns do not cover.
- Checklists exist for six project types plus a general one.
- Not built yet: client-reply update, change-request check, two-sided comparison (stretch goals in the proposal).

## AI use

This code was written with an AI assistant (Claude). Disclose this in the submission as the rules require.
