# RigRadarRepo
led by Luka Puskaric

#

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

* `test_review_records.py` - Runs the real import on a small test spreadsheet and checks the review tables and queries (DAT-02).

* `.gitignore` - Ignores transient local build artifacts (such as `rigradar.db` and Python caches).

---

## Database Architecture (DAT-03)

The database uses a normalized relational model to support historical tracking and trust:
* **`products`**: Stores core static component metadata (`product_id`, `category`, `name`, `architecture`, `specs`, `image_url`).
* **`price_offers`**: Stores dynamic pricing details linked via `product_id`, tracking source name, store link, price, currency, status (`live`, `old`, `research_only`, `missing`), and `date_collected`. Only records marked as `live` are treated as active for current price displays.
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

Run from `services/data`. The import deletes and rebuilds `rigradar.db` from `schema.sql` and the spreadsheet every time.

```bash
cd services/data
python import_catalogue.py
```

The summary shows how many rows were imported, rejected and flagged (`Review records saved`).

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
| `MISSING_IMAGE` | Uncertain | Image URL is empty |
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