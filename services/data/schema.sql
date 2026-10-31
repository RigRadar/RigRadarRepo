-- RigRadar SQLite Database Schema (DAT-01)

DROP TABLE IF EXISTS products;

CREATE TABLE products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id TEXT NOT NULL,
    category TEXT NOT NULL,
    name TEXT NOT NULL,
    architecture TEXT,
    specs TEXT,
    store_name TEXT NOT NULL,
    price REAL NOT NULL,
    avg_rating REAL,
    image_url TEXT,
    store_link TEXT NOT NULL
);