# RigRadarRepo
led by Luka Puskaric

## RigRadar - Data Ingestion, Pipeline, Provenance and Search (DAT-01 to DAT-04)

This module handles the data ingestion pipeline and price provenance tracking for RigRadar, transforming raw multi-store PC component catalogues into a normalized, high-performance SQLite database (`rigradar.db`) to support historical tracking, price status filtering, and reliable real-time price comparisons.

---

## Repository Structure

* `pc_parts_multistore_cork.xlsx` - Master multi-store catalogue containing multi-retailer PC components (including retailers like MemoryC, Amazon, and Caseking with image URLs and store links).

* `schema.sql` - Relational database schema defining the normalized `products` and `price_offers` tables with provenance rules and price status constraints.

* `import_catalogue.py` - Automated Python ingestion script that validates records, sets up the normalized SQLite schema, and populates both tables with timestamps and status tracking.

* `test_provenance.py` - Dedicated unit test suite verifying price provenance handling, multi-price/single-price/zero-price scenarios, and status filtering (`live`, `old`, `research_only`, `missing`).

* `query_provenance.sql` - Lists the latest `live` price per product and store.

* `query_review.sql` - Lists every rejected and uncertain record with its reason and original values (DAT-02).

* `query_review_summary.sql` - Counts flagged rows per reason (DAT-02).

* `show_review.py` - Runs the review queries and prints the result, so no extra tools are needed (DAT-02).

* `parse_specs.py` - Splits the free-text specs into searchable fields such as socket, cores and capacity (DAT-04).

* `search_catalogue.py` - Search and filter function (name, category, store, budget, spec fields, sorting) that reads the `v_catalogue` view (DAT-04).

* `check_searches.py` - Runs the common searches on `rigradar.db` and prints the result counts and times (DAT-04).

* `test_search.py` - Tests the spec parser, the search filters, the views and the indexes (DAT-04).

* `test_import_safety.py` - Tests that a failed import keeps the existing database and that rejected rows do not supply specs or images to accepted products.

* `test_review_records.py` - Runs the real import on a small test spreadsheet and checks the review tables and queries (DAT-02).

* `.gitignore` - Ignores transient local build artifacts (such as `rigradar.db` and Python caches).

---

## Database Architecture (DAT-03)

The database uses a normalized relational model to support historical tracking and trust:
* **`products`**: Stores core static component metadata (`product_id`, `category`, `name`, `architecture`, `specs`, `image_url`).
* **`price_offers`**: Stores dynamic pricing details linked via `product_id`, tracking source name, store link, price, currency, status (`live`, `old`, `research_only`, `missing`), `date_collected` and `avg_rating` (1 to 5, empty when unknown). Only records marked as `live` are treated as active for current price displays.
* **`product_specs`** (DAT-04): The specs split into fields, one row per product and field (see "Search fields, names and units" below).
* **`v_catalogue`** (DAT-04): View with one row per listing (product + store). Use this view to search and filter.
* **`v_product_summary`** (DAT-04): View with one row per product, with offer count, store count, cheapest price and whether it has an image.
* **Indexes** (DAT-04): on category, product name, store, price, price status and the spec fields.
* **`review_reasons`** (DAT-02): The list of reasons a record can be rejected or uncertain.
* **`review_records`** (DAT-02): One row per flagged spreadsheet row and reason, with the original spreadsheet values (`original_*` columns) and a plain-English `reason_detail`. Uncertain records link to their stored offer through `offer_id`. Rejected records were not stored, so `offer_id` is empty.

---

## Prerequisites

Ensure you have Python 3.x installed along with the required libraries for spreadsheet and database management:

```bash
pip install pandas openpyxl
```

---

## Running the import

Run from `services/data`. The import rebuilds `rigradar.db` from `schema.sql` and the spreadsheet every time. It reads and checks the spreadsheet first, builds the new database in a separate file (`rigradar.db.building`), and replaces `rigradar.db` only when the whole import has succeeded.

```bash
cd services/data
python import_catalogue.py
```

The summary shows how many rows were imported, rejected and flagged (`Review records saved`).

If the import fails (for example the spreadsheet is missing, a sheet or column is missing, or no row can be imported), it prints `[!] Import failed: ...`, exits with status 1, and leaves the existing `rigradar.db` unchanged. On Windows the import also fails safely if another program (such as the API server) has `rigradar.db` open: close it and run the import again.

---

## Running the tests

```bash
cd services/data
python -m unittest -v
```

---

## Reviewing rejected and uncertain records (DAT-02)

A record is **rejected** when it cannot be stored (so it is not in `products` or `price_offers`) and **uncertain** when it is stored but should not be fully trusted. Every flagged row keeps its original spreadsheet values and a reason, so the team can review it without opening the spreadsheet.

| Code | Type | Meaning |
|---|---|---|
| `MISSING_IDENTITY` | Rejected | Product ID, category or name is empty |
| `MISSING_STORE` | Rejected | Store name is empty |
| `MISSING_LINK` | Rejected | The Store Link cell has no hyperlink |
| `NOT_VERIFIED` | Uncertain | No row in the Verification sheet, so no date checked |
| `NO_PRICE` | Uncertain | Price is empty, zero or negative |
| `CONFLICTING_DETAILS` | Uncertain | Same product ID has a different name, specs or image than the stored one |
| `MISSING_IMAGE` | Uncertain | No store has an image URL for this product |
| `DUPLICATE_LINK` | Uncertain | The same store link is used on more than one row |

The reasons are also stored in the `review_reasons` table. See `DAT-02-T1_review_reasons.md` for the reasoning behind the list.

**List every flagged record** (run `import_catalogue.py` first):

```bash
python show_review.py
```

**Count flagged rows per reason:**

```bash
python show_review.py --summary
```

Or run the SQL yourself in any SQLite tool (for example the sqlite3 command line or the database tool in PyCharm):

```sql
-- contents of query_review.sql
SELECT rr.review_id, rs.review_type, rr.reason_code, rr.reason_detail, rr.sheet_row,
       rr.offer_id, rr.original_product_id, rr.original_name, rr.original_store_name,
       rr.original_store_link, rr.original_price, rr.original_date_checked
FROM review_records rr
JOIN review_reasons rs ON rs.reason_code = rr.reason_code
ORDER BY CASE rs.review_type WHEN 'rejected' THEN 0 ELSE 1 END, rr.reason_code, rr.sheet_row;
```

`sheet_row` is the row number in the spreadsheet's main sheet. The full query in `query_review.sql` also returns the remaining original columns (category, architecture, specs, image URL, date checked).

Old prices (`old`, checked more than 7 days ago) are not review records. They are a normal ageing status and stay visible in `price_offers.price_status`.

---

## Searching and filtering (DAT-04)

Search the `v_catalogue` view, which has one row per listing (a product at one store). The `search()` function in `search_catalogue.py` shows how to combine the filters:

```python
import sqlite3
from search_catalogue import search

conn = sqlite3.connect("rigradar.db")
search(conn, text="ryzen 7", category="CPU", max_price=400, specs={"socket": "AM5", "cores": (">=", 8)})
```

| Filter | Meaning |
|---|---|
| `text` | Every word must appear in the product name (any case) |
| `category` | Exact category, for example `GPU` |
| `store` | Exact store name |
| `min_price`, `max_price` | Price range in EUR. Listings with no price are left out when a price limit is used |
| `price_status` | `live`, `old`, `research_only` or `missing` |
| `specs` | `{field: value}`. Text values match exactly (any case). Numbers use `(">=", 8)`, `("<=", 500)` or `("=", 16)` |
| `sort` | `price_asc`, `price_desc` or `name` |

Check the common searches on your database (counts and time for each):

```bash
python check_searches.py
```

In plain SQL, a spec filter is an `EXISTS` on `product_specs`:

```sql
SELECT c.* FROM v_catalogue c
WHERE c.category = 'CPU'
  AND EXISTS (SELECT 1 FROM product_specs s
              WHERE s.product_id = c.product_id AND s.spec_name = 'socket' AND s.value_text = 'AM5')
ORDER BY c.price;
```

### Search fields, names and units

`product_specs` has one row per product and field: `spec_name`, `value_text` (text fields), `value_number` (number fields) and `unit`.

| Category | Field | Type | Unit | Example |
|---|---|---|---|---|
| CPU | `brand` | text | | AMD, Intel |
| CPU | `socket` | text | | AM5, LGA1700 |
| CPU | `cores` | number | cores | 8 |
| Motherboard | `socket` | text | | AM5, LGA1851 |
| Motherboard | `chipset` | text | | B850, Z790 |
| Motherboard | `form_factor` | text | | ATX, Micro-ATX, Mini-ITX, E-ATX |
| Motherboard | `memory_type` | text | | DDR4, DDR5 |
| RAM | `capacity_gb` | number | GB | 32 |
| RAM | `memory_type` | text | | DDR4, DDR5 |
| RAM | `speed_mts` | number | MT/s | 6000 |
| RAM | `form` | text | | DIMM, SO-DIMM |
| GPU | `gpu_brand` | text | | NVIDIA, AMD, Intel |
| GPU | `gpu_model` | text | | RTX 5070 TI, RX 9070 XT |
| GPU | `vram_gb` | number | GB | 16 |
| GPU | `memory_type` | text | | GDDR6, GDDR7 |
| PSU | `wattage_w` | number | W | 850 |
| PSU | `efficiency` | text | | Bronze, Silver, Gold, Platinum, Titanium |
| PSU | `modular` | text | | Fully modular, Semi-modular, Non-modular |
| SSD | `capacity_gb` | number | GB (1 TB = 1000 GB) | 2000 |
| SSD | `interface` | text | | M.2, SATA |
| SSD | `protocol` | text | | NVMe, SATA |
| CPU Cooler | `cooler_type` | text | | Air, AIO liquid |
| CPU Cooler | `radiator_mm` | number | mm | 360 |
| CPU Cooler | `height_mm` | number | mm | 156 |
| CPU Cooler | `sockets` | text | | AM4 / AM5 / LGA1700 |
| Case | `form_factors` | text | | E-ATX, ATX, Micro-ATX, Mini-ITX |
| Case | `max_gpu_mm` | number | mm | 415 |
| Case Fan | `size_mm` | number | mm | 120 |
| Case Fan | `pwm`, `rgb` | text | | yes |
| Wi-Fi Card | `wifi_standard` | text | | Wi-Fi 6E, Wi-Fi 7 |
| Wi-Fi Card | `interface` | text | | PCIe, M.2 |

### Missing-value rules

* **Spec fields:** a field that cannot be read from the text has no row, which means unknown. Nothing is guessed. A filter on that field leaves the product out. CPU clock speed (GHz) is not stored because the source values are unreliable.
* **Price:** empty when the price is missing (`price_status` is `missing`). The views never hide a status: `price_status` says how far a price can be trusted. `cheapest_live_price` only counts `live` prices, while `cheapest_price` counts any price.
* **Image:** if a product has no image at one store, the image from another accepted store row is used. Rejected rows never supply specs or images. A product with no image at any store has an empty `image_url` in the views, `has_image = 0` in `v_product_summary`, and a `MISSING_IMAGE` review record.
* **Rating:** empty when unknown or outside 1 to 5.
* **Architecture:** `Universal` when the spreadsheet cell is empty.
* **Units:** prices in EUR, sizes in mm (cm is converted), capacity in GB (TB is converted), wattage in W.
* **Limit:** the spec fields come from the spreadsheet text. If the text is wrong, the field is wrong.

---

## Which database is the source of truth (DAT-04)

* `pc_parts_multistore_cork.xlsx` is the source data. Fix data problems there.
* `rigradar.db` is generated. `import_catalogue.py` deletes it and rebuilds it from the spreadsheet and `schema.sql` on every run, so never edit it by hand.
* A copy of `rigradar.db` is committed so the API works straight after cloning. After changing the spreadsheet, `schema.sql` or the import, run `python import_catalogue.py` and commit the rebuilt file.
* The core API (`services/core`) reads `products` and `price_offers` from this file (path set by `DB_PATH`). It can switch to `v_catalogue` and `v_product_summary` when the team agrees.

## Building the database

rigradar.db is not stored in git. After cloning or pulling, run python import_catalogue.py in services/data to build it from the spreadsheet.
