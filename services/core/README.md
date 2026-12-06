# RigRadar Core API

Led by Jakub Orlowski

Express API that serves the RigRadar catalogue from the SQLite database built by `services/data/import_catalogue.py`. The database is opened read-only.

## Running

```
cd services/core
npm install
cp .env.example .env
npm start
npm test
```

`.env` settings:

| Setting | Default | Meaning |
|---|---|---|
| `DB_PATH` | `../data/rigradar.db` | Path to the catalogue database, relative to `services/core` |
| `PORT` | `3000` | Port the API listens on |

## Endpoints

### GET /api/health

Checks that the API is running and the database can be opened.

| Status | Body |
|---|---|
| 200 | `{ "api": "ok", "database": "ok", "message": "..." }` |
| 503 | `{ "api": "ok", "database": "unavailable", "message": "API is running, but the database could not be opened." }` |

### GET /api/products

One page of listings. A listing is one store's offer for one product, so the same product sold by two stores appears twice with different `id`s and the same `productId`.

**Query parameters** (all optional)

| Parameter | Rule | Example |
|---|---|---|
| `page` | Whole number, 1 or more. Default 1 | `page=2` |
| `pageSize` | Whole number, 1 to 100. Default 20 | `pageSize=50` |
| `category` | Exact category, any case | `category=GPU` |
| `search` | Part of the product name, any case | `search=ryzen` |
| `store` | Exact store name, any case | `store=Amazon DE` |
| `minPrice` | EUR, 0 or more, up to 2 decimals. Inclusive | `minPrice=100` |
| `maxPrice` | EUR, 0 or more, up to 2 decimals. Inclusive | `maxPrice=399.99` |
| `priceStatus` | `live`, `old`, `research_only` or `missing` | `priceStatus=live` |
| `sort` | `price_asc`, `price_desc` or `name`. Default is listing id | `sort=price_asc` |

- Filters combine with AND.
- Empty values (`category=`) and unknown parameters are ignored.
- A price filter leaves out listings that have no price.
- Price sorts put listings with no price last.
- Text filters are limited to 100 characters, and every parameter may appear only once.

**200 response**

```json
{
  "data": [
    {
      "id": 1,
      "productId": "cpu_01",
      "category": "CPU",
      "name": "AMD Ryzen 7 7800X3D",
      "architecture": "Ryzen",
      "specs": "AM5, 8-Core / 16-Thread",
      "storeName": "Amazon DE",
      "price": 389,
      "currency": "EUR",
      "priceStatus": "research_only",
      "dateCollected": null,
      "avgRating": null,
      "imageUrl": "https://...",
      "storeUrl": "https://www.amazon.de/dp/B0BTZB7F88"
    }
  ],
  "page": 1,
  "pageSize": 20,
  "total": 901,
  "totalPages": 46
}
```

- `total` and `totalPages` count only the listings that match the filters.
- A page past the end, or no matches, returns 200 with an empty `data` list.
- `imageUrl` is `null` when the product has no image, so the frontend can show a placeholder.
- `avgRating` is always `null` for now, because the current schema has no ratings.

### GET /api/products/:productId

One product with its details and every store offer.

`productId` must be 1 to 50 letters, numbers, underscores or hyphens, for example `cpu_01`.

**200 response**

```json
{
  "data": {
    "productId": "gpu_01",
    "category": "GPU",
    "name": "NVIDIA RTX 4070",
    "architecture": "Ada",
    "specs": "12GB GDDR6X",
    "imageUrl": "https://...",
    "cheapestLivePrice": 599,
    "offers": [
      {
        "id": 12,
        "storeName": "The IT Store",
        "storeUrl": "https://...",
        "price": 599,
        "currency": "EUR",
        "priceStatus": "live",
        "dateCollected": "2026-11-03"
      }
    ]
  }
}
```

- Offers are sorted cheapest first, with offers that have no price last.
- `cheapestLivePrice` only uses `live` prices. It is `null` when there is no live price.
- Missing details (`architecture`, `specs`, `imageUrl`) are returned as `null` and never guessed.
- A product with no offers returns an empty `offers` list.

### GET /api/statistics

The graphs the frontend can show.

```json
{
  "data": [
    { "id": "price-distribution", "title": "Price distribution", "chartType": "histogram", "filters": ["category", "search"] }
  ]
}
```

### GET /api/statistics/:id

One graph, ready to draw. Optional filters, only where the graph lists them:

| Parameter | Rule |
|---|---|
| `category` | Exact category, any case |
| `search` | Part of the product name, any case |

| id | Chart | Filters | Shows |
|---|---|---|---|
| `avg-price-by-category` | bar | search | Average price in each category |
| `price-distribution` | histogram | category, search | How prices are spread |
| `brand-comparison` | bar | category (CPU or GPU, default CPU), search | Average price by brand |
| `store-gap-by-category` | bar | search | Average % gap between the cheapest and dearest store |
| `store-gap-scatter` | scatter | category, search | Cheapest vs dearest store price for each product (hypothesis graph) |

**200 response**

```json
{
  "data": {
    "id": "store-gap-scatter",
    "title": "Cheapest vs dearest store price",
    "chartType": "scatter",
    "xLabel": "Cheapest store price",
    "yLabel": "Dearest store price",
    "unit": "EUR",
    "n": 77,
    "summary": "Buying at a random store costs 6.81% more than the cheapest store on average (77 products).",
    "data": { "points": [{ "x": 107.72, "y": 129, "productId": "case_14", "name": "..." }] }
  }
}
```

`data` depends on `chartType`:

| chartType | data |
|---|---|
| `bar` | `{ "labels": [...], "values": [...] }`, biggest value first |
| `histogram` | `{ "bins": [{ "from", "to", "count" }] }`. The last bin has `"to": null` and holds products above the 95th percentile |
| `scatter` | `{ "points": [{ "x", "y", "productId", "name" }] }` |

- Each product is counted once, at its cheapest listed price.
- Every listing with a price is used, whatever its `priceStatus`.
- The store-gap graphs only use products sold in 2 or more stores.
- `n` is the number of products used. With no matches, `n` is 0, `summary` is `null` and `data` is empty.

### POST /api/recommend

Recommends products from a plain-language request. Tries the AI service (`services/ai`) first, and falls back to a rule-based search when the AI is unavailable, too slow, fails, or finds no recently checked prices.

**Request body**

| Field | Rule |
|---|---|
| `request` | Required. Text of 1 to 2000 characters |
| `category` | Optional. One of the catalogue categories, e.g. `GPU`. Used by the fallback |
| `budget` | Optional. EUR number above 0 and up to 100000. Used by the fallback |

```json
{ "request": "I need a gaming GPU under €400" }
```

**200 response**

```json
{
  "data": {
    "source": "fallback",
    "fallbackReason": "AI_ERROR",
    "status": "matched",
    "message": "These are the cheapest matching products using the latest saved prices, which may be out of date.",
    "criteria": { "category": "GPU", "budget": 400 },
    "recommendations": [
      {
        "productId": "gpu_97",
        "name": "MSI GT 710 2GD3H LP",
        "category": "GPU",
        "price": 74.99,
        "currency": "EUR",
        "storeName": "PC Foundry",
        "storeUrl": "https://...",
        "priceStatus": "old",
        "dateCollected": "2026-11-05",
        "score": null,
        "maxScore": null,
        "reasons": ["GPU product from the stored catalogue.", "..."]
      }
    ]
  }
}
```

| Field | Values |
|---|---|
| `source` | `ai` or `fallback` |
| `status` | `matched`, `no_match`, `clarification_required` or `unsupported` |
| `fallbackReason` | Only when `source` is `fallback`: `AI_UNAVAILABLE`, `AI_TIMEOUT`, `AI_ERROR` or `NO_RECENT_PRICES` |
| `criteria` | From the AI: its checked criteria. From the fallback: `{ category, budget }` |
| `score`, `maxScore` | How many preferences the product meets. `null` for fallback results |

- The AI and the fallback return the same recommendation shape.
- The fallback finds the category and budget from the body, then the AI's criteria, then keywords in the request. With no category, or two, it asks which part the user wants.
- The fallback returns the 5 cheapest matching products at their cheapest store, using every saved price. Each result shows its `priceStatus` and date.
- `RECOMMEND_TIMEOUT_MS` sets how long to wait for the AI (default 20000).

## Price status

| Status | Meaning | Show as current price? |
|---|---|---|
| `live` | Checked recently | Yes |
| `old` | Checked, but not recently | No, label it as old |
| `research_only` | Never verified, no date | No, label it |
| `missing` | No usable price (`price` is `null`) | No |

## Errors

Every error has the same shape:

```json
{ "error": { "code": "INVALID_FILTER", "message": "sort must be one of: price_asc, price_desc, name." } }
```

| Status | Code | When |
|---|---|---|
| 400 | `INVALID_PAGINATION` | `page` or `pageSize` is not valid |
| 400 | `INVALID_FILTER` | A filter value is not valid, or `minPrice` is greater than `maxPrice` |
| 400 | `INVALID_PRODUCT_ID` | The product id has characters that are not allowed |
| 400 | `INVALID_FILTER` | A statistics filter is repeated or too long, or `brand-comparison` has a category other than CPU or GPU |
| 400 | `INVALID_REQUEST` | `request` is missing, empty or over 2000 characters |
| 400 | `INVALID_CATEGORY` | `category` is not a catalogue category |
| 400 | `INVALID_BUDGET` | `budget` is not a number above 0 and up to 100000 |
| 404 | `UNKNOWN_STATISTIC` | No statistic has that id |
| 404 | `PRODUCT_NOT_FOUND` | No product has that id |
| 503 | `DATABASE_UNAVAILABLE` | Also returned by the statistics endpoints |
| 503 | `DATABASE_UNAVAILABLE` | The database could not be read. Details go to the server log only |

## Tests

```
npm test
```

| File | Covers |
|---|---|
| `tests/health.test.js` | Health check with a working, missing and invalid database |
| `tests/products.test.js` | Pagination, field names, price statuses, empty and database-error cases |
| `tests/productFilters.test.js` | Each filter, combined filters, sorting, filtered totals and invalid values |
| `tests/productDetails.test.js` | Product details, offer order, cheapest live price, missing details, unknown and invalid ids |
| `tests/statistics.test.js` | Every statistic, filters, the outlier bin, empty results, unknown statistic, invalid filters and database errors |
| `tests/recommend.test.js` | Request checks, AI results, fallback on AI failure, timeout and no recent prices, category and budget reading, database errors. The AI is mocked |

`tests/helpers/testDb.js` builds small test databases with the same tables as `services/data/schema.sql`. The tests marked "real catalogue" also run against `services/data/rigradar.db` when it is present.
