import sqlite3
import pandas as pd
import openpyxl
import os
import sys
from datetime import date

from parse_specs import extract_specs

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


def as_text(value):
    """The value exactly as it was in the spreadsheet, as text. Empty cells become None."""
    if value is None or pd.isna(value):
        return None
    if isinstance(value, pd.Timestamp):
        return value.strftime("%Y-%m-%d")
    return str(value)


class ImportFailed(Exception):
    """The import could not finish. The existing database is left untouched."""


REQUIRED_MAIN_COLUMNS = [
    "Product ID", "Category", "Name", "Architecture", "Specs / Attributes",
    "Image URL", "Store Name", "Price (€)", "Store Link",
]
REQUIRED_VERIFICATION_COLUMNS = ["Product ID", "Store / seller", "Date checked"]


def clean_text(value):
    """The cell as stripped text, or None when it is empty."""
    if value is None or pd.isna(value):
        return None
    text = str(value).strip()
    return text or None


def check_row(row):
    """Return (reason_code, detail, message) when a row cannot be stored, else None.

    The same check is used to choose which rows may supply shared product details
    (specs, image) and to reject rows, so a rejected row can never feed an
    accepted product.
    """
    if not clean_text(row["Product ID"]) or not clean_text(row["Category"]) or not clean_text(row["Name"]):
        return ("MISSING_IDENTITY", "Product ID, category or name is empty",
                "Missing essential identifying fields")
    if not clean_text(row["Store Name"]):
        return ("MISSING_STORE", "Store name is empty", "Missing Store Name")
    if pd.isna(row["link_url"]) or not row["link_url"]:
        return ("MISSING_LINK", "The Store Link cell has no hyperlink",
                "Missing store link (no hyperlink in cell)")
    return None


def load_catalogue():
    """Read and check the spreadsheet before anything is built (raises ImportFailed)."""
    if not os.path.exists(EXCEL_FILE):
        raise ImportFailed(f"Spreadsheet not found: {EXCEL_FILE}")

    try:
        df = pd.read_excel(EXCEL_FILE, sheet_name=MAIN_SHEET)
        verification = pd.read_excel(EXCEL_FILE, sheet_name=VERIFICATION_SHEET)
    except Exception as error:
        raise ImportFailed(f"Could not read the spreadsheet: {error}") from error

    for sheet_name, frame, required in (
            (MAIN_SHEET, df, REQUIRED_MAIN_COLUMNS),
            (VERIFICATION_SHEET, verification, REQUIRED_VERIFICATION_COLUMNS)):
        missing = [column for column in required if column not in frame.columns]
        if missing:
            raise ImportFailed(f"Sheet '{sheet_name}' is missing columns: {', '.join(missing)}")
    if df.empty:
        raise ImportFailed(f"Sheet '{MAIN_SHEET}' has no rows")

    try:
        df["link_url"] = read_link_urls(EXCEL_FILE, MAIN_SHEET, "Store Link")

        verification = verification[REQUIRED_VERIFICATION_COLUMNS].copy()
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
    except Exception as error:
        raise ImportFailed(f"The spreadsheet data is not valid: {error}") from error
    return df


def build_database(conn, df, today):
    """Create the tables in an empty database and fill them from the spreadsheet rows."""
    cursor = conn.cursor()

    # Create the schema from schema.sql so there is only one definition of it
    with open(SCHEMA_FILE, encoding="utf-8") as schema_file:
        cursor.executescript(schema_file.read())
    conn.commit()
    print("[+] Database provenance schema created successfully.")


    # DAT-04: a product is listed by several stores and each may fill in different
    # details. Keep the first non-empty specs and image text found for each product,
    # so one store's empty cell does not hide another store's value. Only rows that
    # will be accepted may supply them: a rejected row never feeds an accepted product.
    best_specs = {}
    best_image = {}
    for _, listing in df.iterrows():
        if check_row(listing) is not None:
            continue
        listing_id = as_text(listing["Product ID"])
        if not listing_id:
            continue
        listing_id = listing_id.strip()
        specs_text = as_text(listing["Specs / Attributes"])
        image_text = as_text(listing["Image URL"])
        if specs_text and specs_text.strip() and listing_id not in best_specs:
            best_specs[listing_id] = specs_text
        if image_text and image_text.strip() and listing_id not in best_image:
            best_image[listing_id] = image_text

    # DAT-02: how often each store link appears, to spot DUPLICATE_LINK
    link_counts = df["link_url"].value_counts()
    # DAT-02: the product details that were actually stored (the first row seen
    # for each product ID wins, because of INSERT OR IGNORE)
    stored_details = {}
    specs_done = set()
    review_count = 0

    def flag(row, row_num, code, detail, offer_id=None):
        """Save one flagged row with its original spreadsheet values (DAT-02)."""
        nonlocal review_count
        cursor.execute("""
            INSERT INTO review_records (
                sheet_row, reason_code, reason_detail, offer_id,
                original_product_id, original_category, original_name,
                original_architecture, original_specs, original_image_url,
                original_store_name, original_store_link, original_price,
                original_date_checked
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            row_num, code, detail, offer_id,
            as_text(row["Product ID"]), as_text(row["Category"]), as_text(row["Name"]),
            as_text(row["Architecture"]), as_text(row["Specs / Attributes"]),
            as_text(row["Image URL"]), as_text(row["Store Name"]),
            as_text(row["link_url"]), as_text(row["Price (€)"]),
            as_text(row["Date checked"]),
        ))
        review_count += 1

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
        problem = check_row(row)
        if problem:
            reason_code, detail, message = problem
            rejected_count += 1
            rejections.append((row_num, name, message))
            flag(row, row_num, reason_code, detail)
            continue

        date_checked = row["Date checked"]
        price_status = decide_status(price, date_checked, today)
        date_collected = None if pd.isna(date_checked) else date_checked.strftime("%Y-%m-%d")
        stored_price = None if price_status == "missing" else price

        # DAT-02: compare with the details already stored for this product ID.
        # An empty specs or image cell is missing data, not a conflict, so only
        # two different non-empty values count as CONFLICTING_DETAILS.
        stored_specs = best_specs.get(product_id, "")
        stored_image = best_image.get(product_id, "")
        new_details = (
            name,
            as_text(row["Specs / Attributes"]) or "",
            as_text(row["Image URL"]) or "",
        )
        differences = []
        if product_id in stored_details:
            first_name, _, _ = stored_details[product_id]
            if first_name != new_details[0]:
                differences.append("name")
            if new_details[1] and new_details[1] != stored_specs:
                differences.append("specs")
            if new_details[2] and new_details[2] != stored_image:
                differences.append("image")
        else:
            stored_details[product_id] = new_details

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
            stored_specs,
            stored_image
        ))

        # DAT-04: split the specs text into searchable fields (once per product)
        if product_id not in specs_done:
            specs_done.add(product_id)
            architecture = as_text(row["Architecture"])
            for field, text_value, number_value, unit in extract_specs(
                    category, name, stored_specs, architecture):
                cursor.execute("""
                    INSERT INTO product_specs (product_id, spec_name, value_text, value_number, unit)
                    VALUES (?, ?, ?, ?, ?)
                """, (product_id, field, text_value, number_value, unit))

        # A rating outside 1 to 5 is treated as missing (DAT-04)
        try:
            rating = float(row["Avg Rating (1-5)"]) if pd.notna(row["Avg Rating (1-5)"]) else None
        except (ValueError, KeyError):
            rating = None
        if rating is not None and not 1 <= rating <= 5:
            rating = None

        # Insert price offer with full provenance (DAT-03)
        cursor.execute("""
            INSERT INTO price_offers (
                product_id, source_name, store_link, price, currency, price_status,
                date_collected, avg_rating
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            product_id,
            store_name,
            store_link,
            stored_price,
            "EUR",
            price_status,
            date_collected,
            rating
        ))

        offer_id = cursor.lastrowid

        # DAT-02: stored, but flagged as uncertain, with the original values kept
        if price_status == "research_only":
            flag(row, row_num, "NOT_VERIFIED",
                 "No date checked in the Verification sheet", offer_id)
        if price_status == "missing":
            flag(row, row_num, "NO_PRICE", "Price is empty, zero or negative", offer_id)
        if differences:
            flag(row, row_num, "CONFLICTING_DETAILS",
                 "Different " + ", ".join(differences) +
                 " than the stored details for " + product_id + " (original values kept here)",
                 offer_id)
        if product_id not in best_image:
            flag(row, row_num, "MISSING_IMAGE", "No store has an image URL for this product", offer_id)
        if link_counts[store_link] > 1:
            flag(row, row_num, "DUPLICATE_LINK",
                 f"Store link is used on {link_counts[store_link]} rows", offer_id)

        status_counts[price_status] += 1
        imported_count += 1

    conn.commit()

    # Verify record counts across tables
    cursor.execute("SELECT COUNT(*) FROM products;")
    total_products = cursor.fetchone()[0]

    cursor.execute("SELECT COUNT(*) FROM price_offers;")
    total_offers = cursor.fetchone()[0]

    cursor.execute("SELECT COUNT(DISTINCT product_id) FROM product_specs;")
    products_with_specs = cursor.fetchone()[0]

    cursor.execute("SELECT p.category, COUNT(*) FROM products p JOIN price_offers po ON p.product_id = po.product_id GROUP BY p.category;")
    category_breakdown = cursor.fetchall()

    return {
        "total_rows": len(df),
        "imported": imported_count,
        "rejected": rejected_count,
        "review": review_count,
        "products": total_products,
        "offers": total_offers,
        "with_specs": products_with_specs,
        "status_counts": status_counts,
        "categories": category_breakdown,
        "rejections": rejections,
    }


def print_summary(stats, today):
    print("\n" + "=" * 50)
    print("      DAT-03 PROVENANCE IMPORT SCRIPT EXECUTION LOG     ")
    print("=" * 50)
    print(f"Total rows processed : {stats['total_rows']}")
    print(f"Successfully imported: {stats['imported']}")
    print(f"Rejected records     : {stats['rejected']}")
    print(f"Review records saved : {stats['review']}  (see table review_records)")
    print(f"Unique Products DB   : {stats['products']}")
    print(f"Total Price Offers   : {stats['offers']}")
    print(f"Products with specs  : {stats['with_specs']} (see table product_specs)")
    print(f"\nPrice status (old = checked more than {STALE_AFTER_DAYS} days before {today}):")
    for status, count in stats["status_counts"].items():
        print(f" - {status}: {count}")
    print("\nCategory Breakdown:")
    for cat, count in stats["categories"]:
        print(f" - {cat}: {count} listings")

    if stats["rejections"]:
        print("\n[!] Rejections:")
        for r_num, p_name, reason in stats["rejections"]:
            print(f" - Row {r_num} [{p_name}]: {reason}")
    else:
        print("\n[✓] Validation passed: 0 records rejected!")
    print("=" * 50)


def run_import(today=None):
    """Rebuild the database from the spreadsheet.

    The new database is built in a separate file and only replaces rigradar.db once
    the whole import has succeeded. If anything fails, the existing database is kept
    and ImportFailed is raised.
    """
    today = today or date.today()

    # 1. Read and check the spreadsheet first, before any database file is touched
    df = load_catalogue()

    # 2. Build the replacement database next to the real one
    building_path = DB_FILE + ".building"
    if os.path.exists(building_path):
        os.remove(building_path)
    conn = sqlite3.connect(building_path)
    try:
        stats = build_database(conn, df, today)
        conn.close()
        if stats["imported"] == 0:
            raise ImportFailed("No rows could be imported, so the existing database was kept")

        # 3. Only now replace the real database
        had_database = os.path.exists(DB_FILE)
        os.replace(building_path, DB_FILE)
    except ImportFailed:
        _discard(conn, building_path)
        raise
    except PermissionError as error:
        _discard(conn, building_path)
        raise ImportFailed(
            f"Could not replace '{DB_FILE}'. Close anything that is using it (for example "
            f"the API server) and run the import again: {error}") from error
    except Exception as error:
        _discard(conn, building_path)
        raise ImportFailed(f"Could not build the database: {error}") from error

    if had_database:
        print(f"[-] Replaced existing database '{DB_FILE}' with the new one.")
    print_summary(stats, today)


def _discard(conn, building_path):
    """Close and delete the half-built database."""
    try:
        conn.close()
    except Exception:
        pass
    if os.path.exists(building_path):
        os.remove(building_path)


def main():
    """Run the import. Returns 0 on success and 1 on failure (the exit status)."""
    try:
        run_import()
    except ImportFailed as error:
        print(f"[!] Import failed: {error}", file=sys.stderr)
        print("[!] The existing database was not changed.", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())