-- RigRadar SQLite Database Schema (DAT-03 Provenance Update)

DROP TABLE IF EXISTS price_offers;
DROP TABLE IF EXISTS products;

CREATE TABLE products (
    product_id TEXT PRIMARY KEY,
    category TEXT NOT NULL,
    name TEXT NOT NULL,
    architecture TEXT,
    specs TEXT,
    image_url TEXT
);

-- price_status meanings:
--   live          price checked recently (within STALE_AFTER_DAYS in import_catalogue.py)
--   old           price was checked, but longer ago than STALE_AFTER_DAYS
--   research_only price was never verified (no date checked); never show as a live price
--   missing       no usable price; price is NULL
-- date_collected is the date the price was checked (YYYY-MM-DD), NULL when never verified.
CREATE TABLE price_offers (
    offer_id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id TEXT NOT NULL,
    source_name TEXT NOT NULL,
    store_link TEXT NOT NULL,
    price REAL,
    currency TEXT NOT NULL DEFAULT 'EUR',
    price_status TEXT NOT NULL CHECK(price_status IN ('live', 'old', 'research_only', 'missing')),
    date_collected TEXT,
    FOREIGN KEY (product_id) REFERENCES products(product_id),
    -- a live or old price must always have both a price and a date
    CHECK(price_status NOT IN ('live', 'old') OR (price IS NOT NULL AND date_collected IS NOT NULL))
);