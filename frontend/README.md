# Commands to Run Website
1. Terminal 1
	1. ``cd services\data`` 	
	2. ``python import_catalogue.py``
2. Terminal 2
	1. ``cd services\core`` 
	2. ``npm start``
3. Terminal 3
	1. ``cd frontend``
	2. ``npm run dev``

# Statistics

The Statistics page (`/statistics`) lets a user pick one statistic and see it as a chart. Every chart is built when it is selected, from data returned by the API. No values are hard-coded in the front end.

### How it works

1. The page requests `GET /api/statistics` and lists the available statistics with a short description.
2. When the user selects one, the page requests `GET /api/statistics/:id`, with optional filters such as `?category=GPU&search=AMD`.
3. The response is drawn with Chart.js as a bar chart, histogram or scatter chart.
4. Selecting a different statistic removes the old chart and loads the new one without reloading the page.

### The statistics

| Id | Chart | Question it answers | Filters |
| -- | ----- | ------------------- | ------- |
| `avg-price-by-category` | Bar | Which kinds of part cost the most on average? | None |
| `price-distribution` | Histogram | How are prices spread across products in a category? | `category` |
| `brand-comparison` | Bar | How does the average price differ between brands of CPU or GPU? | `category` (CPU or GPU) |
| `store-gap-by-category` | Bar | How much more does the dearest store charge than the cheapest, on average, in each category? | None |
| `store-gap-scatter` | Scatter | Does the store you pick change what you pay? | None |

**What each chart shows**

- **Average price by category:** each bar is the average price of one category, in euros.
- **Price distribution:** each bar counts how many products fall in a price range. Taller bars are the most common prices.
- **Brand comparison:** each bar is the average price of one brand within the chosen category, in euros.
- **Store gap by category:** each bar is the average percentage difference between the cheapest and the dearest store, for products sold in two or more stores.
- **Store gap scatter:** each dot is one product sold in two or more stores. The x axis is its cheapest store price and the y axis is its dearest store price. A dashed y = x line shows "same price everywhere". A dot above the line means the dearest store charges more, and the higher it is, the more you overpay.

### Database fields used

| Table | Fields |
| ----- | ------ |
| `products` | `product_id`, `category`, `name` <!-- confirm how brand is worked out for brand-comparison --> |
| `price_offers` | `product_id`, `source_name`, `price`, `price_status`, `date_collected` |

### Data rules

- Each product counts once, at its cheapest listing, so a product sold in several stores is not counted twice. The two store-gap statistics are the exception, because they compare a product's cheapest and dearest listings.
- Every listing that has a price is used, whatever its price status. Currently all prices are `old`.
- Because of this, the page states that the figures use saved prices and are not live prices. No chart presents a price as live.
- Listings with no price are left out.
- `n` in each response is the number of products that went into the chart, and it is shown under the chart.
- Filters are optional and only apply to the statistics that list them. `category` is an exact category name. `search` matches part of the product name.

### What the user sees

- A title, labelled axes with units, a plain-language explanation and a one-line summary from the API.
- The number of products used and the collection date, when the API provides it.
- A "View the data as a table" section under each chart, as a text alternative to the canvas.
- Separate messages for loading, no data, too little data (fewer than 3 products) and service errors. Raw errors are never shown.

### API errors

| Code | When | What the user sees |
| ---- | ---- | ------------------ |
| `UNKNOWN_STATISTIC` (404) | The statistic id does not exist | "This statistic is no longer available." |
| `INVALID_FILTER` (400) | A filter value is not accepted | "Those filters are not valid." |
| `DATABASE_UNAVAILABLE` (503) | The database cannot be read | "Statistics are temporarily unavailable." with Retry |

### Accessibility

- The statistic selector is a group of buttons that works by keyboard.
- Each chart has an `aria-label` and a data table.
- Bars and dots are told apart by position, labels and a dashed line, not by colour alone.
- Charts do not animate when the user prefers reduced motion.

### Code

| File | Purpose |
| ---- | ------- |
| `frontend/src/pages/Statistics.jsx` | Page, selector, filters and the loading, empty and error states |
| `frontend/src/components/StatisticChart.jsx` | Draws the chart with Chart.js |
| `frontend/src/components/StatisticTable.jsx` | Table version of the chart data |
| `frontend/src/utils/statisticInfo.js` | Descriptions and explanations per statistic id |