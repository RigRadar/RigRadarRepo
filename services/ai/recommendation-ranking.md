# Catalogue search and ranking for AI-03

[AI-03 / SCRUM-26](https://rigradar.atlassian.net/browse/SCRUM-26)

The module takes AI-02's checked criteria, searches the stored catalogue, removes products that fail mandatory limits, and scores the eligible products using the user's preferences. Every result retains its product ID, offer ID, saved price source and specification evidence.

## Entry points

`recommend(request, options)` runs local-model extraction followed by catalogue search and ranking. It returns a promise.

`recommendFromCriteria(parsedRequest, originalRequest, options)` accepts the existing AI-02 result and its original request. It returns the recommendation result directly. It revalidates the criteria against that request before opening the database. Clarifications, unsupported requests and extraction errors pass through with an empty `recommendations` array.

Both functions are exported alongside `extractCriteria` from `require('../../ai')` when called from `services/core/src`.

Options include `dbPath` and the existing Ollama options for the full flow. The database path defaults to `services/data/rigradar.db` and can also be set with `RIGRADAR_DB_PATH`.

The optional `asOfDate` supports repeatable snapshot evaluation. Omit it for current recommendations. Catalogue results include the date used, so a historical evaluation can be identified.

## Catalogue adapter

`src/catalogue.js` reads the current `products` and `price_offers` tables through a read-only SQLite connection. The query binds the validated category as a parameter. The remaining limits are applied to the returned catalogue candidates.

For each product, retailer and store link, the adapter uses the most recently checked saved offer, with offer ID breaking equal-date ties. It excludes offers with an unusable status, currency, price, date or source link. Among eligible offers for a product it selects the cheapest, with offer ID breaking equal-price ties. A product occurs once in the result.

An eligible offer must have all of the following.

- `price_status` is `live`.
- Currency is EUR and the saved price is positive, finite and accurate to whole cents.
- The recorded check date is valid, at most seven days before `asOfDate`, and no later than that date.
- The source name and HTTP or HTTPS retailer link are present.

The seven-day window matches `STALE_AFTER_DAYS` in `services/data/import_catalogue.py`. An expired offer is excluded even if its saved status still says `live`.

The adapter reads specifications from stored text using explicit values and units.

| Category | Normalized field | Evidence used |
| --- | --- | --- |
| CPU and Motherboard | `socket` | Explicit socket tokens such as AM5 or LGA 1700 in saved specs or name |
| GPU | `vramGb` | Explicit GB values in saved specs |
| RAM | `capacityGb` | Explicit total capacity or a kit calculation such as 2 × 16 GB in saved specs or name |
| PSU | `wattage` | Explicit W or Watt values in saved specs or name |

Unknown or conflicting values become `null`. They fail a mandatory specification and earn no preference point. The RAM adapter excludes obvious USB drives and SD cards that were labelled RAM in the source catalogue. The source database remains unchanged.

## Filtering and scores

Every returned product must match the category, budget and all mandatory requirements. Budget comparisons use integer cents. “Under €100” excludes €100, while “up to €100” includes it.

Preferences affect ordering among eligible products. Each distinct preference condition earns one point when met. Identical repeated conditions count once. `maxScore` is the number of distinct preferences. A product with no recorded value for a preference earns zero for it and remains eligible when its mandatory requirements are met.

The order is descending `score`, ascending saved price, then product ID for equal scores and prices. With no preferences, every score is zero and saved price determines the order.

For a PSU request under €100 with a 750 W preference, a matching 750 W unit ranks ahead of a cheaper 650 W unit. The 650 W unit remains eligible. An offer at exactly €100 fails the strict budget limit.

## Response

| Field | Meaning |
| --- | --- |
| `status` | `matched`, `no_match`, or a clarification, unsupported or error status |
| `code` | A stable outcome code, or `null` for matches |
| `criteria` | The checked criteria used for the search |
| `recommendations` | Ranked product results, empty for other outcomes |
| `message` | User-facing clarification, no-match or error explanation |
| `asOfDate` | The date used to check offer freshness |
| `diagnostics` | Category and eligible-product counts, offer exclusions and mandatory-limit rejections |
| `extraction` | The provider and model from AI-02, when available |

Each recommendation includes `productId`, `name`, `category`, `specifications`, `specificationEvidence`, `offer`, `score`, `maxScore`, `matchedPreferences`, `unmatchedPreferences` and `reasons`.

The `offer` contains the database offer ID, price, currency, retailer name, retailer link, recorded status and check date. Reasons describe stored category/specification facts, budget eligibility, matched preferences and price provenance.

`NO_MATCH` identifies budget or specification limits that excluded the eligible candidates. `NO_ELIGIBLE_OFFERS` identifies a lack of sufficiently recent verified EUR offers or usable product records. The criteria are retained so the user can decide what to change.

Unreadable, missing or incompatible databases return `DATABASE_UNAVAILABLE`, with an empty result list and a safe message. Invalid criteria and invalid evaluation dates return `INVALID_CRITERIA` and `INVALID_DATE`.

## Verification

Run `npm --prefix services/ai test` for the controlled SQLite and AI-02 regression tests. Run `npm --prefix services/ai run evaluate:recommendations` for the local-model and real-catalogue evaluation.

The saved evaluation records historical-snapshot and current-date outcomes separately, with the catalogue hash. The November catalogue's saved `live` prices expire under the seven-day rule. Positive matching and scoring are also checked against controlled offers with explicit dates, including the R02 and R03 budget-boundary cases.
