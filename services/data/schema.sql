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

CREATE TABLE price_offers (
    offer_id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id TEXT NOT NULL,
    source_name TEXT NOT NULL,
    store_link TEXT NOT NULL,
    price REAL NOT NULL,
    currency TEXT NOT NULL DEFAULT 'EUR',
    price_status TEXT NOT NULL CHECK(price_status IN ('live', 'old', 'research_only', 'missing')),
    date_collected TEXT NOT NULL,
    FOREIGN KEY (product_id) REFERENCES products(product_id)
);