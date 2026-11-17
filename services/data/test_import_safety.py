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

TODAY = date(2026, 11, 16)
HEADERS = [
    "Product ID", "Category", "Name", "Architecture", "Specs / Attributes",
    "Image URL", "Store Name", "Price (€)", "Store Link",
]


def build_workbook(path, rows, headers=HEADERS, verification_rows=None, with_verification=True):
    """rows: (product, category, name, arch, specs, image, store, price, link)"""
    workbook = openpyxl.Workbook()
    main = workbook.active
    main.title = import_catalogue.MAIN_SHEET
    main.append(headers)
    for row in rows:
        main.append(list(row))
        link = row[8]
        if link and "Store Link" in headers:
            main.cell(row=main.max_row, column=headers.index("Store Link") + 1).hyperlink = link
    if with_verification:
        verification = workbook.create_sheet(import_catalogue.VERIFICATION_SHEET)
        verification.append(["Product ID", "Store / seller", "Date checked"])
        for product_id, store in (verification_rows or []):
            verification.append([product_id, store, datetime(2026, 11, 15)])
    workbook.save(path)


class ImportTestCase(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.excel_path = os.path.join(self.temp_dir.name, "catalogue.xlsx")
        self.db_path = os.path.join(self.temp_dir.name, "rigradar.db")
        self.saved = (import_catalogue.DB_FILE, import_catalogue.EXCEL_FILE)
        import_catalogue.DB_FILE = self.db_path
        import_catalogue.EXCEL_FILE = self.excel_path

    def tearDown(self):
        import_catalogue.DB_FILE, import_catalogue.EXCEL_FILE = self.saved
        self.temp_dir.cleanup()

    def run_quietly(self):
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            return import_catalogue.main()

    def make_existing_database(self):
        conn = sqlite3.connect(self.db_path)
        conn.execute("CREATE TABLE keep_me (note TEXT)")
        conn.execute("INSERT INTO keep_me VALUES ('existing database')")
        conn.commit()
        conn.close()
        with open(self.db_path, "rb") as db_file:
            return db_file.read()

    def assert_existing_database_kept(self, original_bytes):
        with open(self.db_path, "rb") as db_file:
            self.assertEqual(db_file.read(), original_bytes)
        self.assertFalse(os.path.exists(self.db_path + ".building"))


class TestFailedImportKeepsDatabase(ImportTestCase):
    GOOD_ROW = ("cpu_1", "CPU", "Ryzen", None, "AM5", "img", "StoreA", 100, "https://a.example/1")

    def test_missing_spreadsheet(self):
        original = self.make_existing_database()
        self.assertEqual(self.run_quietly(), 1)
        self.assert_existing_database_kept(original)

    def test_file_that_is_not_a_spreadsheet(self):
        with open(self.excel_path, "w") as bad_file:
            bad_file.write("this is not an xlsx file")
        original = self.make_existing_database()
        self.assertEqual(self.run_quietly(), 1)
        self.assert_existing_database_kept(original)

    def test_missing_sheet(self):
        build_workbook(self.excel_path, [self.GOOD_ROW], with_verification=False)
        original = self.make_existing_database()
        self.assertEqual(self.run_quietly(), 1)
        self.assert_existing_database_kept(original)

    def test_missing_column(self):
        build_workbook(self.excel_path, [self.GOOD_ROW], verification_rows=[("cpu_1", "StoreA")])
        workbook = openpyxl.load_workbook(self.excel_path)
        workbook[import_catalogue.MAIN_SHEET].delete_cols(HEADERS.index("Category") + 1)  # remove a required column
        workbook.save(self.excel_path)
        original = self.make_existing_database()
        self.assertEqual(self.run_quietly(), 1)
        self.assert_existing_database_kept(original)

    def test_duplicate_verification_rows(self):
        build_workbook(self.excel_path, [self.GOOD_ROW],
                       verification_rows=[("cpu_1", "StoreA"), ("cpu_1", "StoreA")])
        original = self.make_existing_database()
        self.assertEqual(self.run_quietly(), 1)
        self.assert_existing_database_kept(original)

    def test_every_row_rejected(self):
        no_link = ("cpu_1", "CPU", "Ryzen", None, "AM5", "img", "StoreA", 100, None)
        build_workbook(self.excel_path, [no_link], verification_rows=[("cpu_1", "StoreA")])
        original = self.make_existing_database()
        self.assertEqual(self.run_quietly(), 1)
        self.assert_existing_database_kept(original)

    def test_failed_import_with_no_existing_database_leaves_none(self):
        self.assertEqual(self.run_quietly(), 1)
        self.assertFalse(os.path.exists(self.db_path))
        self.assertFalse(os.path.exists(self.db_path + ".building"))

    def test_failure_raises_import_failed(self):
        with self.assertRaises(import_catalogue.ImportFailed):
            with contextlib.redirect_stdout(io.StringIO()):
                import_catalogue.run_import(today=TODAY)

    def test_successful_import_replaces_the_database(self):
        build_workbook(self.excel_path, [self.GOOD_ROW], verification_rows=[("cpu_1", "StoreA")])
        self.make_existing_database()
        self.assertEqual(self.run_quietly(), 0)
        conn = sqlite3.connect(self.db_path)
        tables = {row[0] for row in conn.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
        self.assertNotIn("keep_me", tables)
        self.assertEqual(conn.execute("SELECT COUNT(*) FROM price_offers").fetchone()[0], 1)
        conn.close()
        self.assertFalse(os.path.exists(self.db_path + ".building"))


class TestRejectedRowsDoNotFeedProducts(ImportTestCase):
    def import_rows(self, rows, verified):
        build_workbook(self.excel_path, rows, verification_rows=verified)
        with contextlib.redirect_stdout(io.StringIO()):
            import_catalogue.run_import(today=TODAY)
        return sqlite3.connect(self.db_path)

    def test_rejected_row_does_not_supply_specs_or_image(self):
        rows = [
            # accepted row with no specs and no image
            ("cpu_1", "CPU", "Ryzen 7", None, None, None, "StoreA", 300, "https://a.example/1"),
            # rejected row (no hyperlink) with the same ID and the details
            ("cpu_1", "CPU", "Ryzen 7", None, "Socket AM5; 8 cores", "https://img.example/x.png", "StoreB", 290, None),
        ]
        conn = self.import_rows(rows, [("cpu_1", "StoreA"), ("cpu_1", "StoreB")])
        product = conn.execute("SELECT specs, image_url FROM products WHERE product_id = 'cpu_1'").fetchone()
        self.assertEqual(product, ("", ""))
        fields = {row[0] for row in conn.execute("SELECT spec_name FROM product_specs WHERE product_id = 'cpu_1'")}
        self.assertNotIn("socket", fields)
        self.assertNotIn("cores", fields)
        # the accepted product is listed as missing an image, and the rejected row is recorded
        reasons = {row[0] for row in conn.execute("SELECT reason_code FROM review_records")}
        self.assertIn("MISSING_IMAGE", reasons)
        self.assertIn("MISSING_LINK", reasons)
        self.assertEqual(conn.execute("SELECT COUNT(*) FROM price_offers").fetchone()[0], 1)
        conn.close()

    def test_rejected_row_keeps_its_original_values_in_the_review_table(self):
        rows = [
            ("cpu_1", "CPU", "Ryzen 7", None, None, None, "StoreA", 300, "https://a.example/1"),
            ("cpu_1", "CPU", "Ryzen 7", None, "Socket AM5; 8 cores", "https://img.example/x.png", "StoreB", 290, None),
        ]
        conn = self.import_rows(rows, [("cpu_1", "StoreA")])
        original = conn.execute(
            "SELECT original_specs, original_image_url FROM review_records WHERE reason_code = 'MISSING_LINK'").fetchone()
        self.assertEqual(original, ("Socket AM5; 8 cores", "https://img.example/x.png"))
        conn.close()

    def test_a_valid_row_can_still_supply_specs_and_image(self):
        rows = [
            ("cpu_1", "CPU", "Ryzen 7", None, None, None, "StoreA", 300, "https://a.example/1"),
            ("cpu_1", "CPU", "Ryzen 7", None, "Socket AM5; 8 cores", "https://img.example/ok.png", "StoreB", 290, "https://b.example/1"),
        ]
        conn = self.import_rows(rows, [("cpu_1", "StoreA"), ("cpu_1", "StoreB")])
        product = conn.execute("SELECT specs, image_url FROM products WHERE product_id = 'cpu_1'").fetchone()
        self.assertEqual(product, ("Socket AM5; 8 cores", "https://img.example/ok.png"))
        socket = conn.execute(
            "SELECT value_text FROM product_specs WHERE product_id = 'cpu_1' AND spec_name = 'socket'").fetchone()
        self.assertEqual(socket, ("AM5",))
        conn.close()


if __name__ == "__main__":
    unittest.main()
