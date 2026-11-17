-- RigRadar SQLite Database Schema (DAT-03 Provenance, DAT-02 Review Records, DAT-04 Search)

DROP VIEW IF EXISTS v_product_summary;
DROP VIEW IF EXISTS v_catalogue;
DROP TABLE IF EXISTS product_specs;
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
    avg_rating REAL CHECK(avg_rating IS NULL OR (avg_rating >= 1 AND avg_rating <= 5)),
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
    ('MISSING_IMAGE',       'uncertain', 'No store has an image URL for this product'),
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

-- DAT-04: the free-text specs split into searchable fields, one row per product and field.
-- value_text holds text values (socket = 'AM5'), value_number holds numbers (cores = 8)
-- with the unit in unit. A field that could not be read has no row (unknown, never guessed).
-- The field names and units are listed in README.md.
CREATE TABLE product_specs (
    product_id TEXT NOT NULL,
    spec_name TEXT NOT NULL,
    value_text TEXT,
    value_number REAL,
    unit TEXT,
    PRIMARY KEY (product_id, spec_name),
    FOREIGN KEY (product_id) REFERENCES products(product_id),
    CHECK(value_text IS NOT NULL OR value_number IS NOT NULL)
);

-- DAT-04: indexes for the common searches (category, store, price, spec filters, joins)
CREATE INDEX idx_products_category ON products(category);
CREATE INDEX idx_products_name ON products(name COLLATE NOCASE);
CREATE INDEX idx_offers_product ON price_offers(product_id);
CREATE INDEX idx_offers_store ON price_offers(source_name);
CREATE INDEX idx_offers_price ON price_offers(price);
CREATE INDEX idx_offers_status ON price_offers(price_status);
CREATE INDEX idx_specs_text ON product_specs(spec_name, value_text);
CREATE INDEX idx_specs_number ON product_specs(spec_name, value_number);

-- DAT-04: one row per listing (product + store). This is the view to search and filter.
-- price is NULL when price_status is 'missing'. Nothing is hidden by status: the
-- price_status column says how far each price can be trusted.
CREATE VIEW v_catalogue AS
SELECT
    po.offer_id,
    p.product_id,
    p.category,
    p.name,
    p.architecture,
    p.specs,
    NULLIF(p.image_url, '') AS image_url,
    po.source_name AS store_name,
    po.store_link,
    po.price,
    po.currency,
    po.price_status,
    po.date_collected,
    po.avg_rating
FROM price_offers po
JOIN products p ON p.product_id = po.product_id;

-- DAT-04: one row per product, with its price range and whether it has an image.
-- cheapest_live_price only counts 'live' prices. cheapest_price counts any price
-- (live, old or research_only) so the catalogue is not empty when nothing is live.
CREATE VIEW v_product_summary AS
SELECT
    p.product_id,
    p.category,
    p.name,
    NULLIF(p.image_url, '') AS image_url,
    CASE WHEN p.image_url IS NULL OR p.image_url = '' THEN 0 ELSE 1 END AS has_image,
    COUNT(po.offer_id) AS offer_count,
    COUNT(DISTINCT po.source_name) AS store_count,
    MIN(CASE WHEN po.price_status = 'live' THEN po.price END) AS cheapest_live_price,
    MIN(po.price) AS cheapest_price,
    MAX(po.date_collected) AS latest_check
FROM products p
LEFT JOIN price_offers po ON po.product_id = p.product_id
GROUP BY p.product_id;
