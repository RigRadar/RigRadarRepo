import contextlib
import io
import os
import sqlite3
import sys
import tempfile
import unittest
from datetime import date, datetime

import openpyxl

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import import_catalogue

DATA_DIR = os.path.dirname(os.path.abspath(__file__))
TODAY = date(2026, 11, 16)

MAIN_HEADERS = [
    "Product ID", "Category", "Name", "Architecture", "Specs / Attributes",
    "Image URL", "Store Name", "Price (€)", "Store Link",
]

LINK_A = "https://store-a.example/a"
LINK_B = "https://store-b.example/b"
LINK_C = "https://store-c.example/c"


def build_test_workbook(path):
    """A small spreadsheet where every kind of problem appears once."""
    workbook = openpyxl.Workbook()
    main = workbook.active
    main.title = import_catalogue.MAIN_SHEET
    main.append(MAIN_HEADERS)

    # (product, category, name, arch, specs, image, store, price, link)
    rows = [
        # row 2: fine, but its link is reused on row 9
        ("cpu_1", "CPU", "Ryzen A", "AM5", "6 cores", "img1", "StoreA", 100, LINK_A),
        # row 3: same product, different name -> CONFLICTING_DETAILS
        ("cpu_1", "CPU", "Ryzen A (other name)", "AM5", "6 cores", "img1", "StoreB", 105, LINK_B),
        # row 4: never verified, no image -> NOT_VERIFIED + MISSING_IMAGE
        ("gpu_1", "GPU", "Card A", "PCIe", "8 GB", None, "StoreA", 300, LINK_C),
        # row 5: no name -> MISSING_IDENTITY (rejected)
        ("ram_1", "RAM", None, "DDR5", "16 GB", "img4", "StoreA", 80, "https://x.example/ram"),
        # row 6: no store -> MISSING_STORE (rejected)
        ("ssd_1", "SSD", "Drive A", "NVMe", "1 TB", "img5", None, 70, "https://x.example/ssd"),
        # row 7: no hyperlink -> MISSING_LINK (rejected)
        ("psu_1", "PSU", "Power A", "ATX", "750 W", "img6", "StoreA", 90, None),
        # row 8: no price -> NO_PRICE
        ("cpu_2", "CPU", "Ryzen B", "AM5", "8 cores", "img7", "StoreA", None, "https://x.example/cpu2"),
        # row 9: reuses LINK_A -> DUPLICATE_LINK
        ("cpu_3", "CPU", "Ryzen C", "AM5", "4 cores", "img8", "StoreC", 50, LINK_A),
    ]
    for row in rows:
        main.append(list(row))
        link = row[8]
        if link:
            main.cell(row=main.max_row, column=9).hyperlink = link

    verification = workbook.create_sheet(import_catalogue.VERIFICATION_SHEET)
    verification.append(["Product ID", "Store / seller", "Date checked"])
    checked = datetime(2026, 11, 15)
    for product_id, store in [("cpu_1", "StoreA"), ("cpu_1", "StoreB"),
                              ("cpu_2", "StoreA"), ("cpu_3", "StoreC"),
                              ("ram_1", "StoreA"), ("psu_1", "StoreA")]:
        verification.append([product_id, store, checked])

    workbook.save(path)


class TestReviewRecords(unittest.TestCase):
    """Runs the real import on a small spreadsheet and checks the review tables."""

    @classmethod
    def setUpClass(cls):
        cls.temp_dir = tempfile.TemporaryDirectory()
        excel_path = os.path.join(cls.temp_dir.name, "test_catalogue.xlsx")
        cls.db_path = os.path.join(cls.temp_dir.name, "test.db")
        build_test_workbook(excel_path)

        # point the import at the test files, then restore the real paths afterwards
        cls.saved = (import_catalogue.DB_FILE, import_catalogue.EXCEL_FILE)
        import_catalogue.DB_FILE = cls.db_path
        import_catalogue.EXCEL_FILE = excel_path
        with contextlib.redirect_stdout(io.StringIO()):
            import_catalogue.run_import(today=TODAY)

        cls.conn = sqlite3.connect(cls.db_path)

    @classmethod
    def tearDownClass(cls):
        cls.conn.close()
        import_catalogue.DB_FILE, import_catalogue.EXCEL_FILE = cls.saved
        cls.temp_dir.cleanup()

    def test_every_problem_gets_the_right_reason(self):
        found = set(self.conn.execute(
            "SELECT sheet_row, reason_code FROM review_records").fetchall())
        expected = {
            (2, "DUPLICATE_LINK"),
            (3, "CONFLICTING_DETAILS"),
            (4, "NOT_VERIFIED"),
            (4, "MISSING_IMAGE"),
            (5, "MISSING_IDENTITY"),
            (6, "MISSING_STORE"),
            (7, "MISSING_LINK"),
            (8, "NO_PRICE"),
            (9, "DUPLICATE_LINK"),
        }
        self.assertEqual(found, expected)

    def test_rejected_records_are_not_stored_but_keep_original_values(self):
        row = self.conn.execute(
            "SELECT offer_id, original_product_id, original_name, original_store_name "
            "FROM review_records WHERE reason_code = 'MISSING_IDENTITY'").fetchone()
        self.assertIsNone(row[0])               # no offer was stored
        self.assertEqual(row[1], "ram_1")       # original value kept
        self.assertIsNone(row[2])               # the empty name stays empty
        self.assertEqual(row[3], "StoreA")
        stored = self.conn.execute(
            "SELECT COUNT(*) FROM products WHERE product_id = 'ram_1'").fetchone()[0]
        self.assertEqual(stored, 0)

    def test_uncertain_records_link_to_their_stored_offer(self):
        offer_id = self.conn.execute(
            "SELECT offer_id FROM review_records WHERE reason_code = 'NOT_VERIFIED'").fetchone()[0]
        status = self.conn.execute(
            "SELECT price_status FROM price_offers WHERE offer_id = ?", (offer_id,)).fetchone()[0]
        self.assertEqual(status, "research_only")

    def test_conflicting_record_keeps_the_original_name(self):
        stored_name = self.conn.execute(
            "SELECT name FROM products WHERE product_id = 'cpu_1'").fetchone()[0]
        original_name = self.conn.execute(
            "SELECT original_name FROM review_records WHERE reason_code = 'CONFLICTING_DETAILS'"
        ).fetchone()[0]
        self.assertEqual(stored_name, "Ryzen A")
        self.assertEqual(original_name, "Ryzen A (other name)")

    def test_every_reason_code_is_in_the_reason_list(self):
        unknown = self.conn.execute("""
            SELECT DISTINCT rr.reason_code FROM review_records rr
            LEFT JOIN review_reasons rs ON rs.reason_code = rr.reason_code
            WHERE rs.reason_code IS NULL""").fetchall()
        self.assertEqual(unknown, [])

    def test_review_query_lists_rejected_first(self):
        with open(os.path.join(DATA_DIR, "query_review.sql"), encoding="utf-8") as query_file:
            rows = self.conn.execute(query_file.read()).fetchall()
        self.assertEqual(len(rows), 9)
        types = [row[1] for row in rows]
        self.assertEqual(types, ["rejected"] * 3 + ["uncertain"] * 6)

    def test_summary_query_counts_each_reason(self):
        with open(os.path.join(DATA_DIR, "query_review_summary.sql"), encoding="utf-8") as query_file:
            counts = {row[1]: row[2] for row in self.conn.execute(query_file.read())}
        self.assertEqual(counts["DUPLICATE_LINK"], 2)
        self.assertEqual(counts["MISSING_LINK"], 1)
        self.assertEqual(sum(counts.values()), 9)


if __name__ == "__main__":
    unittest.main()
