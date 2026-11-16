Led by Adam O’Neill

# RigRadar request parser

This is the local implementation of [AI-02 / SCRUM-28](https://rigradar.atlassian.net/browse/SCRUM-28). It turns a plain-language request into checked search criteria, or returns a clarification, unsupported request or model error.

The parser uses Ollama with `qwen3:4b-instruct-2507-q4_K_M`. JavaScript validates the returned JSON, its category and units, the quoted evidence, and conflicting specification limits before returning a `ready` result.

The default model takes approximately 2.5 GB on disk. It was selected after the smaller models tested during development misread several supported requests.

## Run it

Use Node.js 22 or newer and a running Ollama installation. Install the module's dependencies and model once.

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

Catalogue search and ranking follow in DAT-04 and AI-03. For example, R09 produces a valid GPU budget of €150 or less here. The catalogue search determines whether any product fits. BE-04 adds the public recommendation endpoint and its labelled fallback.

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
