import sqlite3
import pandas as pd
import openpyxl
import os
from datetime import date

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_FILE = os.path.join(BASE_DIR, "rigradar.db")
EXCEL_FILE = os.path.join(BASE_DIR, "pc_parts_multistore_cork.xlsx")
SCHEMA_FILE = os.path.join(BASE_DIR, "schema.sql")

MAIN_SHEET = "PC Parts Multi-Store Full"
VERIFICATION_SHEET = "Verification"

# A verified price checked more than this many days ago is labelled 'old'
STALE_AFTER_DAYS = 7


def read_link_urls(path, sheet_name, column_name):
    """Return the real URL behind each hyperlink cell in a column.

    pandas only sees the cell text (e.g. 'View Store'), so the URLs have to be
    read with openpyxl. The list is in sheet order, one entry per data row.
    """
    workbook = openpyxl.load_workbook(path)
    sheet = workbook[sheet_name]
    headers = [cell.value for cell in sheet[1]]
    column_number = headers.index(column_name) + 1

    urls = []
    for row_number in range(2, sheet.max_row + 1):
        link = sheet.cell(row=row_number, column=column_number).hyperlink
        urls.append(link.target if link is not None else None)
    return urls


def decide_status(price, date_checked, today):
    """Work out the price_status label for one offer."""
    if price is None or price <= 0:
        return "missing"
    if pd.isna(date_checked):
        return "research_only"
    age_in_days = (today - date_checked.date()).days
    return "old" if age_in_days > STALE_AFTER_DAYS else "live"


def run_import(today=None):
    today = today or date.today()

    # 1. Reset database for a clean rebuild from scratch
    if os.path.exists(DB_FILE):
        os.remove(DB_FILE)
        print(f"[-] Removed existing database '{DB_FILE}' to ensure a clean run.")

    conn = sqlite3.connect(DB_FILE)
    cursor = conn.cursor()

    # 2. Create the schema from schema.sql so there is only one definition of it
    with open(SCHEMA_FILE, encoding="utf-8") as schema_file:
        cursor.executescript(schema_file.read())
    conn.commit()
    print("[+] Database provenance schema created successfully.")

    # 3. Read both sheets and join the verification dates onto the main sheet
    try:
        df = pd.read_excel(EXCEL_FILE, sheet_name=MAIN_SHEET)
        verification = pd.read_excel(EXCEL_FILE, sheet_name=VERIFICATION_SHEET)
        df["link_url"] = read_link_urls(EXCEL_FILE, MAIN_SHEET, "Store Link")
    except Exception as e:
        print(f"[!] Error reading Excel file: {e}")
        conn.close()
        return

    verification = verification[["Product ID", "Store / seller", "Date checked"]].copy()
    verification["Product ID"] = verification["Product ID"].astype(str).str.strip()
    verification["Store / seller"] = verification["Store / seller"].astype(str).str.strip()
    verification["Date checked"] = pd.to_datetime(verification["Date checked"])

    df["_product_key"] = df["Product ID"].astype(str).str.strip()
    df["_store_key"] = df["Store Name"].astype(str).str.strip()

    # Left join keeps every main-sheet row. Rows nobody verified get an empty date.
    df = df.merge(
        verification,
        how="left",
        left_on=["_product_key", "_store_key"],
        right_on=["Product ID", "Store / seller"],
        suffixes=("", "_verification"),
        validate="m:1",
    )

    imported_count = 0
    rejected_count = 0
    rejections = []
    status_counts = {"live": 0, "old": 0, "research_only": 0, "missing": 0}

    # 4. Iterate, validate, and insert records into normalized tables
    for index, row in df.iterrows():
        row_num = index + 2  # Excel row offset

        product_id = str(row["Product ID"]).strip() if pd.notna(row["Product ID"]) else None
        category = str(row["Category"]).strip() if pd.notna(row["Category"]) else None
        name = str(row["Name"]).strip() if pd.notna(row["Name"]) else None
        store_name = str(row["Store Name"]).strip() if pd.notna(row["Store Name"]) else None
        store_link = row["link_url"] if pd.notna(row["link_url"]) else None

        try:
            price = float(row["Price (€)"]) if pd.notna(row["Price (€)"]) else None
        except ValueError:
            price = None

        # Validation checks: only rows that cannot be stored at all are rejected.
        # A bad or empty price is NOT rejected, it is saved with status 'missing'.
        if not product_id or not category or not name:
            rejected_count += 1
            rejections.append((row_num, name, "Missing essential identifying fields"))
            continue

        if not store_name:
            rejected_count += 1
            rejections.append((row_num, name, "Missing Store Name"))
            continue

        if not store_link:
            rejected_count += 1
            rejections.append((row_num, name, "Missing store link (no hyperlink in cell)"))
            continue

        date_checked = row["Date checked"]
        price_status = decide_status(price, date_checked, today)
        date_collected = None if pd.isna(date_checked) else date_checked.strftime("%Y-%m-%d")
        stored_price = None if price_status == "missing" else price

        # Insert core product metadata (ignoring duplicates if multiple stores list the same product_id)
        cursor.execute("""
            INSERT OR IGNORE INTO products (
                product_id, category, name, architecture, specs, image_url
            ) VALUES (?, ?, ?, ?, ?, ?)
        """, (
            product_id,
            category,
            name,
            str(row["Architecture"]) if pd.notna(row["Architecture"]) else "Universal",
            str(row["Specs / Attributes"]) if pd.notna(row["Specs / Attributes"]) else "",
            str(row["Image URL"]) if pd.notna(row["Image URL"]) else ""
        ))

        # Insert price offer with full provenance (DAT-03)
        cursor.execute("""
            INSERT INTO price_offers (
                product_id, source_name, store_link, price, currency, price_status, date_collected
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
        """, (
            product_id,
            store_name,
            store_link,
            stored_price,
            "EUR",
            price_status,
            date_collected
        ))

        status_counts[price_status] += 1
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
    print("\n" + "=" * 50)
    print("      DAT-03 PROVENANCE IMPORT SCRIPT EXECUTION LOG     ")
    print("=" * 50)
    print(f"Total rows processed : {len(df)}")
    print(f"Successfully imported: {imported_count}")
    print(f"Rejected records     : {rejected_count}")
    print(f"Unique Products DB   : {total_products}")
    print(f"Total Price Offers   : {total_offers}")
    print(f"\nPrice status (old = checked more than {STALE_AFTER_DAYS} days before {today}):")
    for status, count in status_counts.items():
        print(f" - {status}: {count}")
    print("\nCategory Breakdown:")
    for cat, count in category_breakdown:
        print(f" - {cat}: {count} listings")

    if rejections:
        print("\n[!] Rejections:")
        for r_num, p_name, reason in rejections:
            print(f" - Row {r_num} [{p_name}]: {reason}")
    else:
        print("\n[✓] Validation passed: 0 records rejected!")
    print("=" * 50)


if __name__ == "__main__":
    run_import()