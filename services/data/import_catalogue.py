import sqlite3
import pandas as pd
import os
from datetime import datetime

DB_FILE = "rigradar.db"
EXCEL_FILE = "pc_parts_multistore_cork.xlsx"

def run_import():
    # 1. Reset database for a clean rebuild from scratch
    if os.path.exists(DB_FILE):
        os.remove(DB_FILE)
        print(f"[-] Removed existing database '{DB_FILE}' to ensure a clean run.")

    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()

    # 2. Create normalized schema for provenance (DAT-03)
    cursor.executescript("""
    CREATE TABLE IF NOT EXISTS products (
        product_id TEXT PRIMARY KEY,
        category TEXT NOT NULL,
        name TEXT NOT NULL,
        architecture TEXT,
        specs TEXT,
        image_url TEXT
    );

    CREATE TABLE IF NOT EXISTS price_offers (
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
    conn.commit()
    print("[+] Database provenance schema created successfully.")

    # 3. Read spreadsheet data
    try:
        df = pd.read_excel(EXCEL_FILE)
    except Exception as e:
        print(f"[!] Error reading Excel file: {e}")
        return

    imported_count = 0
    rejected_count = 0
    rejections = []
    timestamp_now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    # 4. Iterate, validate, and insert records into normalized tables
    for index, row in df.iterrows():
        row_num = index + 2  # Excel row offset
        
        product_id = str(row['Product ID']).strip() if pd.notna(row['Product ID']) else None
        category = str(row['Category']).strip() if pd.notna(row['Category']) else None
        name = str(row['Name']).strip() if pd.notna(row['Name']) else None
        store_name = str(row['Store Name']).strip() if pd.notna(row['Store Name']) else None
        
        try:
            price = float(row['Price (€)']) if pd.notna(row['Price (€)']) else None
        except ValueError:
            price = None

        # Validation checks
        if not product_id or not category or not name:
            rejected_count += 1
            rejections.append((row_num, name, "Missing essential identifying fields"))
            continue

        if price is None or price <= 0:
            rejected_count += 1
            rejections.append((row_num, name, f"Invalid price: {row['Price (€)']}"))
            continue

        if not store_name:
            rejected_count += 1
            rejections.append((row_num, name, "Missing Store Name"))
            continue

        # Insert core product metadata (ignoring duplicates if multiple stores list the same product_id)
        cursor.execute("""
            INSERT OR IGNORE INTO products (
                product_id, category, name, architecture, specs, image_url
            ) VALUES (?, ?, ?, ?, ?, ?)
        """, (
            product_id,
            category,
            name,
            str(row['Architecture']) if pd.notna(row['Architecture']) else 'Universal',
            str(row['Specs / Attributes']) if pd.notna(row['Specs / Attributes']) else '',
            str(row['Image URL']) if pd.notna(row['Image URL']) else ''
        ))

        # Insert price offer with full provenance (DAT-03)
        cursor.execute("""
            INSERT INTO price_offers (
                product_id, source_name, store_link, price, currency, price_status, date_collected
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
        """, (
            product_id,
            store_name,
            str(row['Store Link']) if pd.notna(row['Store Link']) else '',
            price,
            'EUR',
            'live',  # Default imported status is live
            timestamp_now
        ))
        
        imported_count += 1

    conn.commit()

    # 5. Verify record counts across tables
    cursor.execute("SELECT COUNT(*) FROM products;")
    total_products = cursor.fetchone()[0]

    cursor.execute("SELECT COUNT(*) FROM price_offers;")
    total_offers = cursor.fetchone()[0]

    cursor.execute("SELECT p.category, COUNT(*) FROM products p JOIN price_offers po ON p.product_id = po.product_id GROUP BY p.category;")
    category_breakdown = cursor.fetchall()

    conn.close()

    # 6. Print Summary Log
    print("\n" + "="*50)
    print("      DAT-03 PROVENANCE IMPORT SCRIPT EXECUTION LOG     ")
    print("="*50)
    print(f"Total rows processed : {len(df)}")
    print(f"Successfully imported: {imported_count}")
    print(f"Rejected records     : {rejected_count}")
    print(f"Unique Products DB   : {total_products}")
    print(f"Total Price Offers   : {total_offers}")
    print("\nCategory Breakdown:")
    for cat, count in category_breakdown:
        print(f" - {cat}: {count} listings")
    
    if rejections:
        print("\n[!] Rejections:")
        for r_num, p_name, reason in rejections:
            print(f" - Row {r_num} [{p_name}]: {reason}")
    else:
        print("\n[✓] Validation passed: 0 records rejected!")
    print("="*50)

if __name__ == "__main__":
    run_import()