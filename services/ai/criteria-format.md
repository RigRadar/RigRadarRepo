# Search criteria for AI-02

[AI-02-T1 / SCRUM-56](https://rigradar.atlassian.net/browse/SCRUM-56)

Proposed format for review with Jakub. The local parser implements this format. AI-02-T1 requires the backend developer's agreement before the subtask can be considered complete.

`extractCriteria(request, options)` returns a promise containing the following result.

```json
{
  "status": "ready",
  "code": null,
  "criteria": {
    "category": "GPU",
    "categoryEvidence": "graphics card",
    "budget": {
      "amount": 500,
      "currency": "EUR",
      "inclusive": false,
      "evidence": "under €500"
    },
    "requirements": [
      {
        "field": "vramGb",
        "operator": "gte",
        "value": 12,
        "evidence": "at least 12 GB of VRAM"
      }
    ],
    "preferences": [],
    "sortBy": "price_asc"
  },
  "message": null,
  "extraction": {
    "provider": "ollama",
    "model": "qwen3:4b-instruct-2507-q4_K_M"
  }
}
```

## Status handling

| Status | Caller behaviour |
| --- | --- |
| `ready` | Search the catalogue using the validated category, budget and mandatory requirements. Pass preferences to ranking. |
| `clarification_required` | Show `message` and ask for a revised request. `criteria` retains the supported information already supplied, such as the budget in a ratings request. |
| `unsupported` | Explain the supported categories using `message` and ask for a supported request. |
| `error` | Handle the stable error `code`. `criteria` is `null`. BE-04 can use this status to trigger its labelled fallback. |

The caller must check `status === 'ready'` before searching. Partial criteria in any other status need a user response first. `extraction` identifies the configured provider and model when a model response was parsed. Errors before that point can omit it.

## Fields and units

| Field | Meaning and allowed values |
| --- | --- |
| `category` | One of `CPU`, `GPU`, `Motherboard`, `RAM` or `PSU`. A request awaiting clarification may have `null`. These values match catalogue category labels. |
| `categoryEvidence` | Code finds the category wording in the original request after checking the model's category. An already-owned part provides context. |
| `budget` | `null` when absent, otherwise an upper price limit in EUR. `amount` is a positive number in euros with at most two decimal places. |
| `budget.inclusive` | `false` for “under” or “below”, so price must be `< amount`. `true` for “up to” or “or less”, so price may be `<= amount`. |
| `requirements` | All mandatory specifications. A missing product specification cannot satisfy a requirement. |
| `preferences` | Desired specifications that affect ordering among eligible products. They do not remove a product from the search. |
| `sortBy` | `price_asc`. AI-03 applies stated preferences first, then ascending price within each group. |
| `evidence` | An excerpt copied from the original request. Validation checks that it is present and contains the extracted value. |

Socket values are normalized, for example `LGA 1700` becomes `LGA1700`. The parser accepts the socket forms `AM1`–`AM5`, `LGA` followed by three or four digits, `TR4`, `sTRX4` and `sTR5`. These are syntax checks. A matching catalogue record establishes availability.

| Category | Specification field | Unit and operators |
| --- | --- | --- |
| CPU | `socket` | Normalized socket string, `eq` |
| Motherboard | `socket` | Normalized socket string, `eq` |
| GPU | `vramGb` | Positive integer GB, `eq`, `gte`, `gt`, `lte`, `lt` |
| RAM | `capacityGb` | Positive integer GB for the full kit, same numeric operators |
| PSU | `wattage` | Positive integer W, same numeric operators |

`eq` means exactly equal, `gte` means greater than or equal, `gt` means greater than, `lte` means less than or equal, and `lt` means less than. A `2 x 16 GB` RAM kit has a total capacity of `32`.

For R05, the €100 ceiling is in `budget`, `requirements` is empty, and a `wattage gte 750` condition belongs in `preferences`. An eligible 650 W PSU remains a possible result.

## Validation and clarification

The [JSON schema](src/criteria.schema.json) defines the model output structure. Ajv checks its required fields, numeric types, enums, additional fields and monetary precision. JavaScript checks category-specific fields, quoted evidence, amount/value grounding, strict budget boundaries and incompatible specification limits. It adds `categoryEvidence` and `sortBy`, and derives the public status and message from a fixed reason code. Ambiguous categories are cleared, and explicit foreign-currency budgets require a EUR amount.

Validation also reads explicit budgets and supported specifications from the full request, independently of the model's quoted excerpts. Before returning `ready`, it checks that all these limits are present, that comparisons and requirement/preference roles match, and that the selected purchase category excludes owned or contextual parts. For example, quoting only “12 GB” cannot turn “at least 12 GB” into an exact match or an optional preference. A GB or W value cannot become a budget. Numeric bounds, RAM kit totals, euro amounts with a decimal point or decimal comma, and explicit socket tokens retain their stated meaning.

Conditions the format cannot represent, including socket exclusions such as “not AM4”, require clarification. Model criteria that change or omit an explicit supported limit return `INVALID_MODEL_OUTPUT` before catalogue access. Conflicting user requirements retain the `CONFLICTING_REQUIREMENTS` clarification. The same validation runs again when `recommendFromCriteria` receives an existing `ready` result and its original request.

The model uses `none` only for a fully supported request. Other reason codes identify missing or ambiguous categories, uncertain budgets, conflicting requirements, unsupported categories, ratings, performance claims, specifications or currency. Messages come from code so that a clarification cannot introduce a model-generated product or price.

Empty, non-string and overlong requests return `INVALID_REQUEST`. Unreachable or failing Ollama requests return `MODEL_UNAVAILABLE`. A timeout returns `MODEL_TIMEOUT`. Invalid, incomplete, truncated or unverifiable model output returns `INVALID_MODEL_OUTPUT`.

The schema and evidence checks verify the structure and grounding of extracted fields. The live evaluation checks how the selected model interprets the supported requests. The model can still misinterpret unfamiliar wording, so the evaluation records the model and actual output for review.

## Catalogue handoff

The criteria use public field names independent of SQL. DAT-04 and the backend can map them to their agreed searchable fields and use parameterized queries.

Use the eligible saved EUR offers defined in the [recommendation scope](recommendation-scope.md), excluding old, research-only and missing prices from price checks and ordering. A budget tests the saved price. Product records, price provenance, no-match responses and ranking are handled when catalogue search and AI-03 consume these criteria.

The parser reads the user's request and local model response. It returns the same criteria format regardless of which catalogue records are available. As a result, R09 can be `ready` even when the later search has no matching GPU.

The implementation uses Ollama's documented JSON-schema `format` option with non-streaming chat responses and thinking disabled. [Ollama structured outputs](https://docs.ollama.com/capabilities/structured-outputs), [chat API](https://docs.ollama.com/api/chat), [Ajv](https://github.com/ajv-validator/ajv)
