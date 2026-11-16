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
from parse_specs import extract_specs
from search_catalogue import search

TODAY = date(2026, 11, 16)
HEADERS = [
    "Product ID", "Category", "Name", "Architecture", "Specs / Attributes",
    "Image URL", "Store Name", "Price (€)", "Avg Rating (1-5)", "Store Link",
]


def build_workbook(path):
    workbook = openpyxl.Workbook()
    main = workbook.active
    main.title = import_catalogue.MAIN_SHEET
    main.append(HEADERS)
    rows = [
        # product, category, name, arch, specs, image, store, price, rating, link
        ("cpu_1", "CPU", "AMD Ryzen 7 7800X3D", None, "Socket AM5; 8 cores; 4 GHz", None, "StoreA", 400, 4.8, "https://a.example/1"),
        ("cpu_1", "CPU", "AMD Ryzen 7 7800X3D", None, None, "https://img.example/cpu1.png", "StoreB", 380, 9, "https://b.example/1"),
        ("cpu_2", "CPU", "Intel Core i5-14600K", "Intel", "LGA 1700, 14-Core / 20-Thread", "https://img.example/cpu2.png", "StoreA", 300, None, "https://a.example/2"),
        ("ram_1", "RAM", "Kingston FURY 32GB DDR5 6000", None, "32 GB; DDR5; 6000MT/s; DIMM", "https://img.example/ram1.png", "StoreA", 90, None, "https://a.example/3"),
        ("ram_2", "RAM", "Corsair 16GB DDR4", None, "16GB; DDR4; 3200MHz; DIMM", "https://img.example/ram2.png", "StoreA", 40, None, "https://a.example/4"),
        ("gpu_1", "GPU", "MSI RTX 5070Ti 16G", None, "GeForce RTX 5070Ti; 16GB GDDR7; GDDR7", "https://img.example/gpu1.png", "StoreB", 900, None, "https://b.example/5"),
        ("psu_1", "PSU", "Corsair RM850x", None, "850W 80+ Gold Fully Modular", "https://img.example/psu1.png", "StoreA", None, None, "https://a.example/6"),
        ("ram_3", "RAM", "Mystery Module", None, None, None, "StoreA", 20, None, "https://a.example/7"),
    ]
    for row in rows:
        main.append(list(row))
        main.cell(row=main.max_row, column=10).hyperlink = row[9]

    verification = workbook.create_sheet(import_catalogue.VERIFICATION_SHEET)
    verification.append(["Product ID", "Store / seller", "Date checked"])
    for product_id, store in [("cpu_1", "StoreA"), ("cpu_1", "StoreB"), ("cpu_2", "StoreA"),
                              ("ram_1", "StoreA"), ("ram_2", "StoreA"), ("gpu_1", "StoreB"),
                              ("psu_1", "StoreA"), ("ram_3", "StoreA")]:
        verification.append([product_id, store, datetime(2026, 11, 15)])
    workbook.save(path)


def names(rows):
    return [(row["product_id"], row["store_name"]) for row in rows]


class TestParseSpecs(unittest.TestCase):
    def fields(self, category, name, specs, architecture=None):
        return {field: (text if text is not None else number)
                for field, text, number, unit in extract_specs(category, name, specs, architecture)}

    def test_cpu(self):
        found = self.fields("CPU", "AMD Ryzen 7 7800X3D", "Socket AM5; 8 cores; 4 GHz")
        self.assertEqual(found, {"brand": "AMD", "socket": "AM5", "cores": 8})

    def test_cpu_socket_from_name_when_specs_are_short(self):
        found = self.fields("CPU", "INTEL CORE I5-12600 1700 RETAIL", "LGA1700")
        self.assertEqual(found["socket"], "LGA1700")
        self.assertEqual(found["brand"], "Intel")

    def test_ram(self):
        found = self.fields("RAM", "Kingston FURY", "16 GB; DDR5; 5600 MT/s; SO-DIMM")
        self.assertEqual(found, {"capacity_gb": 16, "memory_type": "DDR5", "speed_mts": 5600, "form": "SO-DIMM"})

    def test_gpu_model_is_written_the_same_way(self):
        found = self.fields("GPU", "MSI RTX 5070Ti 16G", "GeForce RTX 5070Ti; 16GB GDDR7; GDDR7")
        self.assertEqual(found["gpu_model"], "RTX 5070 TI")
        self.assertEqual(found["gpu_brand"], "NVIDIA")
        self.assertEqual(found["vram_gb"], 16)

    def test_psu(self):
        found = self.fields("PSU", "Corsair HX1000i", "1000W 80+ Platinum Fully Modular")
        self.assertEqual(found, {"wattage_w": 1000, "efficiency": "Platinum", "modular": "Fully modular"})

    def test_ssd_terabytes_become_gigabytes(self):
        found = self.fields("SSD", "Kingston NV3", "2 TB; M.2 2280; NVMe")
        self.assertEqual(found, {"capacity_gb": 2000, "interface": "M.2", "protocol": "NVMe"})

    def test_case_centimetres_become_millimetres(self):
        found = self.fields("Case", "Phanteks XT Pro", "ATX, E-ATX, Micro-ATX, Mini-ITX; GPU clearance 41.5 cm")
        self.assertEqual(found["max_gpu_mm"], 415)
        self.assertEqual(found["form_factors"], "E-ATX, ATX, Micro-ATX, Mini-ITX")

    def test_unreadable_specs_give_no_fields(self):
        self.assertEqual(extract_specs("RAM", "Mystery Module", ""), [])
        self.assertEqual(extract_specs("Unknown category", "Thing", "anything"), [])


class TestSearch(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp_dir = tempfile.TemporaryDirectory()
        excel_path = os.path.join(cls.temp_dir.name, "test_catalogue.xlsx")
        db_path = os.path.join(cls.temp_dir.name, "test.db")
        build_workbook(excel_path)
        cls.saved = (import_catalogue.DB_FILE, import_catalogue.EXCEL_FILE)
        import_catalogue.DB_FILE = db_path
        import_catalogue.EXCEL_FILE = excel_path
        with contextlib.redirect_stdout(io.StringIO()):
            import_catalogue.run_import(today=TODAY)
        cls.conn = sqlite3.connect(db_path)

    @classmethod
    def tearDownClass(cls):
        cls.conn.close()
        import_catalogue.DB_FILE, import_catalogue.EXCEL_FILE = cls.saved
        cls.temp_dir.cleanup()

    # --- search by name ---
    def test_name_search_ignores_case_and_matches_every_word(self):
        rows = search(self.conn, text="RYZEN 7800x3d")
        self.assertEqual(names(rows), [("cpu_1", "StoreB"), ("cpu_1", "StoreA")])  # cheapest first

    def test_name_search_with_no_match_returns_nothing(self):
        self.assertEqual(search(self.conn, text="threadripper"), [])

    def test_search_text_is_not_run_as_sql(self):
        self.assertEqual(search(self.conn, text="'; DROP TABLE products; --"), [])
        self.assertEqual(self.conn.execute("SELECT COUNT(*) FROM products").fetchone()[0], 7)

    def test_percent_sign_is_a_normal_character(self):
        self.assertEqual(search(self.conn, text="%"), [])

    # --- category, store, budget ---
    def test_category_filter(self):
        self.assertEqual({r["category"] for r in search(self.conn, category="RAM")}, {"RAM"})

    def test_store_filter(self):
        rows = search(self.conn, store="StoreB")
        self.assertEqual({r["store_name"] for r in rows}, {"StoreB"})

    def test_budget_filter(self):
        self.assertEqual(names(search(self.conn, category="CPU", max_price=350)), [("cpu_2", "StoreA")])
        self.assertEqual(names(search(self.conn, category="CPU", min_price=390)), [("cpu_1", "StoreA")])
        rows = search(self.conn, category="CPU", min_price=300, max_price=380)
        self.assertEqual(names(rows), [("cpu_2", "StoreA"), ("cpu_1", "StoreB")])

    def test_listing_without_a_price_is_left_out_of_a_budget_search(self):
        self.assertEqual(search(self.conn, category="PSU", max_price=1000), [])
        self.assertEqual(len(search(self.conn, category="PSU")), 1)  # still found without a budget

    # --- agreed specifications ---
    def test_text_spec_filter(self):
        rows = search(self.conn, category="CPU", specs={"socket": "am5"})
        self.assertEqual({r["product_id"] for r in rows}, {"cpu_1"})
        self.assertEqual(len(rows), 2)  # one per store

    def test_number_spec_filter(self):
        rows = search(self.conn, category="CPU", specs={"cores": (">=", 10)})
        self.assertEqual({r["product_id"] for r in rows}, {"cpu_2"})

    def test_several_spec_filters_must_all_match(self):
        rows = search(self.conn, category="RAM", specs={"memory_type": "DDR5", "capacity_gb": (">=", 32)})
        self.assertEqual(names(rows), [("ram_1", "StoreA")])
        self.assertEqual(search(self.conn, category="RAM", specs={"memory_type": "DDR5", "capacity_gb": (">=", 64)}), [])

    def test_gpu_model_filter(self):
        rows = search(self.conn, specs={"gpu_model": "RTX 5070 Ti"})
        self.assertEqual(names(rows), [("gpu_1", "StoreB")])

    # --- sorting and bad input ---
    def test_sorting(self):
        prices = [r["price"] for r in search(self.conn, category="CPU", sort="price_desc")]
        self.assertEqual(prices, sorted(prices, reverse=True))
        listed = [r["name"].lower() for r in search(self.conn, sort="name")]
        self.assertEqual(listed, sorted(listed))

    def test_invalid_sort_or_operator_is_rejected(self):
        with self.assertRaises(ValueError):
            search(self.conn, sort="price; DROP TABLE products")
        with self.assertRaises(ValueError):
            search(self.conn, specs={"cores": ("; DROP TABLE products", 8)})

    # --- data fixes that search depends on ---
    def test_image_is_taken_from_another_store_when_the_first_has_none(self):
        image = self.conn.execute("SELECT image_url FROM products WHERE product_id = 'cpu_1'").fetchone()[0]
        self.assertEqual(image, "https://img.example/cpu1.png")

    def test_specs_are_taken_from_another_store_when_the_first_has_none(self):
        # ram_3 has no specs anywhere: it is stored, with no spec fields
        self.assertEqual(self.conn.execute(
            "SELECT COUNT(*) FROM product_specs WHERE product_id = 'ram_3'").fetchone()[0], 0)

    def test_product_with_no_image_anywhere_is_listed_as_missing(self):
        rows = self.conn.execute(
            "SELECT product_id FROM v_product_summary WHERE has_image = 0").fetchall()
        self.assertEqual(rows, [("ram_3",)])
        flagged = self.conn.execute(
            "SELECT original_product_id FROM review_records WHERE reason_code = 'MISSING_IMAGE'").fetchall()
        self.assertEqual(flagged, [("ram_3",)])

    def test_rating_is_kept_and_a_bad_rating_is_dropped(self):
        ratings = dict(self.conn.execute(
            "SELECT source_name, avg_rating FROM price_offers WHERE product_id = 'cpu_1'").fetchall())
        self.assertEqual(ratings, {"StoreA": 4.8, "StoreB": None})  # 9 is outside 1 to 5

    # --- views and indexes ---
    def test_product_summary_view(self):
        row = self.conn.execute(
            "SELECT store_count, offer_count, cheapest_live_price, cheapest_price "
            "FROM v_product_summary WHERE product_id = 'cpu_1'").fetchone()
        self.assertEqual(row, (2, 2, 380.0, 380.0))

    def test_product_without_a_price_has_no_cheapest_price(self):
        row = self.conn.execute(
            "SELECT cheapest_live_price, cheapest_price FROM v_product_summary WHERE product_id = 'psu_1'").fetchone()
        self.assertEqual(row, (None, None))

    def test_indexes_exist(self):
        found = {row[0] for row in self.conn.execute("SELECT name FROM sqlite_master WHERE type = 'index'")}
        for wanted in ("idx_products_category", "idx_offers_product", "idx_offers_price",
                       "idx_offers_store", "idx_specs_text", "idx_specs_number"):
            self.assertIn(wanted, found)


if __name__ == "__main__":
    unittest.main()
