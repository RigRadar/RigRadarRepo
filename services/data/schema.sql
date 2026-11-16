-- RigRadar SQLite Database Schema (DAT-03 Provenance Update, DAT-02 Review Records)

DROP TABLE IF EXISTS review_records;
DROP TABLE IF EXISTS review_reasons;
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

-- DAT-02: the list of reasons a record can be rejected or uncertain.
--   rejected  the record could not be stored, so it is not in products/price_offers
--   uncertain the record was stored, but it should not be fully trusted
CREATE TABLE review_reasons (
    reason_code TEXT PRIMARY KEY,
    review_type TEXT NOT NULL CHECK(review_type IN ('rejected', 'uncertain')),
    meaning TEXT NOT NULL
);

INSERT INTO review_reasons (reason_code, review_type, meaning) VALUES
    ('MISSING_IDENTITY',    'rejected',  'Product ID, category or name is empty'),
    ('MISSING_STORE',       'rejected',  'Store name is empty'),
    ('MISSING_LINK',        'rejected',  'The Store Link cell has no hyperlink'),
    ('NOT_VERIFIED',        'uncertain', 'No row in the Verification sheet, so no date checked'),
    ('NO_PRICE',            'uncertain', 'Price is empty, zero or negative'),
    ('CONFLICTING_DETAILS', 'uncertain', 'Same product ID has a different name, specs or image than the stored one'),
    ('MISSING_IMAGE',       'uncertain', 'Image URL is empty'),
    ('DUPLICATE_LINK',      'uncertain', 'The same store link is used on more than one row');

-- DAT-02: one row per flagged spreadsheet row and reason. The original_* columns
-- hold the values exactly as they were in the spreadsheet (as text, before any
-- cleaning or defaults), so the team can review them without opening the file.
-- offer_id is set for uncertain records (they were stored) and NULL for rejected ones.
CREATE TABLE review_records (
    review_id INTEGER PRIMARY KEY AUTOINCREMENT,
    sheet_row INTEGER NOT NULL,
    reason_code TEXT NOT NULL,
    reason_detail TEXT NOT NULL,
    offer_id INTEGER,
    original_product_id TEXT,
    original_category TEXT,
    original_name TEXT,
    original_architecture TEXT,
    original_specs TEXT,
    original_image_url TEXT,
    original_store_name TEXT,
    original_store_link TEXT,
    original_price TEXT,
    original_date_checked TEXT,
    FOREIGN KEY (reason_code) REFERENCES review_reasons(reason_code),
    FOREIGN KEY (offer_id) REFERENCES price_offers(offer_id)
);