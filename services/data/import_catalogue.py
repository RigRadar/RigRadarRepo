import sqlite3
import pandas as pd
import os

DB_FILE = "rigradar.db"
EXCEL_FILE = "pc_parts_multistore_cork.xlsx"

def run_import():
    # 1. Reset database for a clean rebuild from scratch
    if os.path.exists(DB_FILE):
        os.remove(DB_FILE)
        print(f"[-] Removed existing database '{DB_FILE}' to ensure a clean run.")

    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()

    # 2. Create schema matching our multi-store columns
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS products (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id VARCHAR(50) NOT NULL,
        category VARCHAR(50) NOT NULL,
        name VARCHAR(255) NOT NULL,
        architecture VARCHAR(50),
        specs TEXT,
        store_name VARCHAR(100) NOT NULL,
        price DECIMAL(10, 2) NOT NULL,
        avg_rating DECIMAL(2, 1),
        image_url TEXT,
        store_url TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    """)
    conn.commit()
    print("[+] Database schema created successfully.")

    # 3. Read spreadsheet data
    try:
        df = pd.read_excel(EXCEL_FILE)
    except Exception as e:
        print(f"[!] Error reading Excel file: {e}")
        return

    imported_count = 0
    rejected_count = 0
    rejections = []

    # 4. Iterate, validate, and insert records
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

        # Insert valid record
        cursor.execute("""
            INSERT INTO products (
                product_id, category, name, architecture, specs, 
                store_name, price, avg_rating, image_url, store_url
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            product_id,
            category,
            name,
            str(row['Architecture']) if pd.notna(row['Architecture']) else 'Universal',
            str(row['Specs / Attributes']) if pd.notna(row['Specs / Attributes']) else '',
            store_name,
            price,
            float(row['Avg Rating (1-5)']) if pd.notna(row['Avg Rating (1-5)']) else 0.0,
            str(row['Image URL']) if pd.notna(row['Image URL']) else '',
            str(row['Store Link']) if pd.notna(row['Store Link']) else ''
        ))
        imported_count += 1

    conn.commit()

    # 5. Verify record counts (DAT-01-T3 check)
    cursor.execute("SELECT COUNT(*) FROM products;")
    total_records = cursor.fetchone()[0]

    cursor.execute("SELECT category, COUNT(*) FROM products GROUP BY category;")
    category_breakdown = cursor.fetchall()

    conn.close()

    # 6. Print Summary Log
    print("\n" + "="*50)
    print("          DAT-01 IMPORT SCRIPT EXECUTION LOG         ")
    print("="*50)
    print(f"Total rows processed : {len(df)}")
    print(f"Successfully imported: {imported_count}")
    print(f"Rejected records     : {rejected_count}")
    print(f"Total in SQLite DB   : {total_records}")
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