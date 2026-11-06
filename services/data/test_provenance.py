import sqlite3
import unittest
import os

class TestPriceProvenance(unittest.TestCase):
    
    def setUp(self):
        # Set up an in-memory SQLite database for testing provenance rules
        self.conn = sqlite3.connect(":memory:")
        self.cursor = self.conn.cursor()
        
        # Create schema matching DAT-03
        self.cursor.executescript("""
        CREATE TABLE products (
            product_id TEXT PRIMARY KEY,
            category TEXT NOT NULL,
            name TEXT NOT NULL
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
        """)
        self.conn.commit()

    def tearDown(self):
        self.conn.close()

    def test_price_scenarios(self):
        # Scenario 1: Product with several prices (Multi-store)
        # Scenario 2: Product with one price
        # Scenario 3: Product with no price (or missing status)
        
        self.cursor.execute("INSERT INTO products VALUES ('CPU-01', 'CPU', 'Test Processor Multi');")
        self.cursor.execute("INSERT INTO products VALUES ('CPU-02', 'CPU', 'Test Processor Single');")
        self.cursor.execute("INSERT INTO products VALUES ('CPU-03', 'CPU', 'Test Processor None');")
        
        # Several prices for CPU-01
        self.cursor.execute("INSERT INTO price_offers (product_id, source_name, store_link, price, price_status, date_collected) VALUES ('CPU-01', 'StoreA', 'urlA', 250.0, 'live', '2026-05-02 12:00:00');")
        self.cursor.execute("INSERT INTO price_offers (product_id, source_name, store_link, price, price_status, date_collected) VALUES ('CPU-01', 'StoreB', 'urlB', 240.0, 'live', '2026-05-02 12:00:00');")
        
        # One price for CPU-02
        self.cursor.execute("INSERT INTO price_offers (product_id, source_name, store_link, price, price_status, date_collected) VALUES ('CPU-02', 'StoreA', 'urlA', 150.0, 'live', '2026-05-02 12:00:00');")
        
        # No live price for CPU-03 (status is missing)
        self.cursor.execute("INSERT INTO price_offers (product_id, source_name, store_link, price, price_status, date_collected) VALUES ('CPU-03', 'StoreX', 'urlX', 0.0, 'missing', '2026-05-02 12:00:00');")
        
        self.conn.commit()

        # Query checking several prices count for CPU-01
        c1 = self.cursor.execute("SELECT COUNT(*) FROM price_offers WHERE product_id = 'CPU-01' AND price_status = 'live';").fetchone()[0]
        self.assertEqual(c1, 2)

        # Query checking single price for CPU-02
        c2 = self.cursor.execute("SELECT COUNT(*) FROM price_offers WHERE product_id = 'CPU-02' AND price_status = 'live';").fetchone()[0]
        self.assertEqual(c2, 1)

        # Query checking zero live prices for CPU-03
        c3 = self.cursor.execute("SELECT COUNT(*) FROM price_offers WHERE product_id = 'CPU-03' AND price_status = 'live';").fetchone()[0]
        self.assertEqual(c3, 0)

    def test_non_live_price_filtering(self):
        # Test that old, research_only, and missing prices are labelled and excluded from live queries
        self.cursor.execute("INSERT INTO products VALUES ('GPU-TEST', 'GPU', 'Status Test GPU');")
        
        self.cursor.executemany("INSERT INTO price_offers (product_id, source_name, store_link, price, currency, price_status, date_collected) VALUES (?, ?, ?, ?, ?, ?, ?);", [
            ("GPU-TEST", "StoreA", "https://storea.com", 500.00, "EUR", "live", "2026-05-02 10:00:00"),
            ("GPU-TEST", "StoreB", "https://storeb.com", 450.00, "EUR", "old", "2026-05-01 10:00:00"),
            ("GPU-TEST", "StoreC", "https://storec.com", 420.00, "EUR", "research_only", "2026-05-02 09:00:00"),
            ("GPU-TEST", "StoreD", "https://stored.com", 0.00, "EUR", "missing", "2026-05-02 08:00:00")
        ])
        self.conn.commit()

        # Run provenance query filtering WHERE price_status = 'live'
        query = """
            SELECT po.source_name, po.price_status
            FROM products p
            JOIN price_offers po ON p.product_id = po.product_id
            WHERE p.product_id = 'GPU-TEST' AND po.price_status = 'live';
        """
        results = self.cursor.execute(query).fetchall()

        # Assertions: Only the 'live' price is returned, excluding old, research_only, and missing
        self.assertEqual(len(results), 1)
        self.assertEqual(results[0][0], "StoreA")
        self.assertEqual(results[0][1], "live")

if __name__ == "__main__":
    unittest.main()