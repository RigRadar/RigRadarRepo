Led by Adam O’Neill

# RigRadar request parser and recommendations

This is the local implementation of [AI-02 / SCRUM-28](https://rigradar.atlassian.net/browse/SCRUM-28). It turns a plain-language request into checked search criteria, or returns a clarification, unsupported request or model error.

[AI-03 / SCRUM-26](https://rigradar.atlassian.net/browse/SCRUM-26) uses those checked criteria to search the SQLite catalogue, apply mandatory limits and rank eligible products with explanations and saved price sources.

The parser uses Ollama with `qwen3:4b-instruct-2507-q4_K_M`. JavaScript validates the returned JSON, its category and units, the quoted evidence, and conflicting specification limits before returning a `ready` result.

The default model takes approximately 2.5 GB on disk. It was selected after the smaller models tested during development misread several supported requests.

## Run it

Use Node.js 22.13 or newer and a running Ollama installation. AI-03 uses Node's built-in SQLite module. Install the module's dependencies and model once.

```bash
cd services/ai
npm ci
ollama pull qwen3:4b-instruct-2507-q4_K_M
```

If Ollama is stopped, start the Ollama application or run `ollama serve` in another terminal.

From the repository root, try a request.

```bash
node services/ai/src/cli.js "I need a graphics card with at least 12 GB of VRAM under €500."
```

Or, from `services/ai`, run the same entry point through npm.

```bash
npm run parse -- "I need a power supply under €100. I'd prefer 750 W or more."
```

The CLI prints JSON. It exits with code 1 for invalid input or a model error. Clarification and unsupported results have exit code 0 and a message for the user.

`OLLAMA_MODEL` selects a different installed model. `OLLAMA_BASE_URL` changes the server address, which defaults to `http://127.0.0.1:11434`. The backend can also supply `model`, `baseUrl` and `timeoutMs` as options to `extractCriteria`. The default timeout is 60 seconds, including reading the response body. Requests must contain 1–2,000 characters.

## Use it from the backend

```javascript
const { extractCriteria } = require('../../ai');

const result = await extractCriteria(userRequest);
if (result.status === 'ready') {
  // Pass result.criteria to the agreed catalogue search.
}
```

The import above is relative to `services/core/src`. The [criteria format](criteria-format.md) describes the fields, units and handling for every status. It is a proposal for Jakub to review under AI-02-T1.

For example, R09 produces a valid GPU budget of €150 or less in the parser. AI-03 checks whether eligible catalogue products fit it. BE-04 adds the public recommendation endpoint and its labelled fallback.

## Check it

```bash
npm --prefix services/ai test
npm --prefix services/ai run evaluate
```

The automated tests run against controlled model responses and local HTTP test servers. The evaluation command calls the actual local model sequentially for R01–R10 and six additional requests covering RAM kit totals, conflicting requirements, approximate budgets, foreign currency, multiple requested parts and decimal prices.

To save a fresh evaluation from the repository root, run the following command. The path is relative to `services/ai`, where npm runs the script.

```bash
npm --prefix services/ai run evaluate -- --output evaluation-results.json
```

The saved [evaluation results](evaluation-results.json) record the request, actual returned criteria, duration and pass/fail check. R01–R10 follow the existing [expected outcomes](recommendation-expected-outcomes.md) for extraction. The original [recommendation test sheet](recommendation-test-sheet.md) covers the later product results as well.

During development, a nested conditional schema allowed the local model to omit the operator and evidence from a specification. The validator rejected that response. The schema now uses a simpler condition structure, and category-specific field/type checks remain in JavaScript. The prompt also includes both hard-constraint and preference examples.

The initial live runs also exposed RAM per-stick capacity being used as the kit total, wrong inclusive budget boundaries, ambiguous categories being filled in, and foreign amounts being labelled EUR. The regression tests cover these cases. Ambiguous categories are cleared, and an explicit foreign-currency budget asks for EUR without converting its amount.

## Get recommendations

From the repository root, run the full request-to-catalogue flow.

```bash
npm --prefix services/ai run recommend -- "I need a power supply under €100. I'd prefer 750 W or more."
```

The result contains `matched`, `no_match`, `clarification_required`, `unsupported` or `error` status. Matching products include their IDs, preference scores, normalized specifications, saved offer and reasons. The CLI exits with code 1 for errors, and code 0 for the other outcomes.

The backend can use the same module from `services/core/src`.

```javascript
const { recommend, recommendFromCriteria } = require('../../ai');

const result = await recommend(userRequest);

// If AI-02 has already run, pass its checked result and the original request.
const ranked = recommendFromCriteria(parsedRequest, userRequest);
```

`RIGRADAR_DB_PATH` or the `dbPath` option selects another database. The default resolves to `services/data/rigradar.db` regardless of the current directory. Database connections are read-only. The [ranking contract](recommendation-ranking.md) documents selection rules, scoring, provenance and response fields.

Offers must be marked `live`, have a positive EUR price and source, and have a valid check date within seven days. The date is checked again when recommendations run. A saved `live` label can expire after import.

The checked-in catalogue's verified offers are dated 4–5 November 2026. On 16 November they produce `no_match` with `NO_ELIGIBLE_OFFERS` because their checks are older than seven days. Fresh retailer verification is needed to make those offers eligible for current recommendations.

## Evaluate recommendations

```bash
npm --prefix services/ai test
npm --prefix services/ai run evaluate:recommendations -- --output recommendation-evaluation-results.json
```

The first command includes AI-02 regression tests and AI-03 tests against temporary SQLite databases. These cover real database access, budget cutoffs, preferences, unknown or conflicting specifications, RAM kit totals, duplicate offers, stale prices, no-match messages and failure handling.

The second command calls the actual local model for the 16 existing requests and searches the actual catalogue. It records a run at the catalogue's latest saved check date, clearly labelled as a historical snapshot when appropriate, and a second search with the same checked criteria at today's date. It audits returned IDs, offers, stored specifications, budgets, requirements, scoring and ordering, and verifies that the database bytes remain unchanged.

The [saved recommendation evaluation](recommendation-evaluation-results.json) includes both dates, model, Node version, catalogue hash and actual results. In the 5 November snapshot, R09 has seven matching GPUs. R04 has no eligible 32 GB RAM kit below €120. Current-date results reflect the expired offer dates. Controlled tests cover positive matches and guaranteed no-match cases independently of changes to catalogue stock and prices.
