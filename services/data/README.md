# RigRadarRepo
led by Luka Puskaric

## RigRadar - Data Ingestion, Pipeline & Provenance (Sprint 1: DAT-01 & DAT-03)

This module handles the data ingestion pipeline and price provenance tracking for RigRadar, transforming raw multi-store PC component catalogues into a normalized, high-performance SQLite database (`rigradar.db`) to support historical tracking, price status filtering, and reliable real-time price comparisons.

---

## Repository Structure

* `pc_parts_multistore_cork.xlsx` - Master multi-store catalogue containing multi-retailer PC components (including retailers like MemoryC, Amazon, and Caseking with image URLs and store links).

* `schema.sql` - Relational database schema defining the normalized `products` and `price_offers` tables with provenance rules and price status constraints.

* `import_catalogue.py` - Automated Python ingestion script that validates records, sets up the normalized SQLite schema, and populates both tables with timestamps and status tracking.

* `test_provenance.py` - Dedicated unit test suite verifying price provenance handling, multi-price/single-price/zero-price scenarios, and status filtering (`live`, `old`, `research_only`, `missing`).

* `.gitignore` - Ignores transient local build artifacts (such as `rigradar.db` and Python caches).

---

## Database Architecture (DAT-03)

The database uses a normalized relational model to support historical tracking and trust:
* **`products`**: Stores core static component metadata (`product_id`, `category`, `name`, `architecture`, `specs`, `image_url`).
* **`price_offers`**: Stores dynamic pricing details linked via `product_id`, tracking source name, store link, price, currency, status (`live`, `old`, `research_only`, `missing`), and `date_collected`. Only records marked as `live` are treated as active for current price displays.

---

## Prerequisites

Ensure you have Python 3.x installed along with the required libraries for spreadsheet and database management:

```bash
pip install pandas openpyxl