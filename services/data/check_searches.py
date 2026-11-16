"""Run the common searches against rigradar.db and show the result count and time (DAT-04-T3).

    python check_searches.py
"""
import os
import sqlite3
import sys
import time

from search_catalogue import search

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_FILE = os.path.join(BASE_DIR, "rigradar.db")

# (description, search arguments, check applied to every returned listing)
COMMON_SEARCHES = [
    ("Name contains 'ryzen 7'", {"text": "ryzen 7"}, lambda r: "ryzen" in r["name"].lower()),
    ("All GPUs", {"category": "GPU", "limit": 500}, lambda r: r["category"] == "GPU"),
    ("RAM under 100 EUR", {"category": "RAM", "max_price": 100, "limit": 500},
     lambda r: r["category"] == "RAM" and r["price"] <= 100),
    ("CPUs on socket AM5", {"category": "CPU", "specs": {"socket": "AM5"}, "limit": 500},
     lambda r: r["category"] == "CPU"),
    ("DDR5 RAM, 32 GB or more", {"category": "RAM", "specs": {"memory_type": "DDR5", "capacity_gb": (">=", 32)}, "limit": 500},
     lambda r: r["category"] == "RAM"),
    ("GPUs with 16 GB or more under 800 EUR",
     {"category": "GPU", "max_price": 800, "specs": {"vram_gb": (">=", 16)}, "limit": 500},
     lambda r: r["price"] <= 800),
    ("PSUs of 750 W or more, Gold", {"category": "PSU", "specs": {"wattage_w": (">=", 750), "efficiency": "Gold"}, "limit": 500},
     lambda r: r["category"] == "PSU"),
    ("SSD NVMe, 1 TB or more, cheapest first",
     {"category": "SSD", "specs": {"protocol": "NVMe", "capacity_gb": (">=", 1000)}, "limit": 500},
     lambda r: r["category"] == "SSD"),
    ("Motherboard AM5, Micro-ATX, DDR5",
     {"category": "Motherboard", "specs": {"socket": "AM5", "form_factor": "Micro-ATX", "memory_type": "DDR5"}, "limit": 500},
     lambda r: r["category"] == "Motherboard"),
]
SLOW_LIMIT_SECONDS = 0.5  # 'quickly enough for the demonstration'


def main():
    if not os.path.exists(DB_FILE):
        sys.exit("rigradar.db not found. Run 'python import_catalogue.py' first.")
    conn = sqlite3.connect(DB_FILE)
    problems = 0
    print(f"{'Search':<42}{'Rows':>6}{'Time':>10}  Check")
    for description, arguments, check in COMMON_SEARCHES:
        started = time.perf_counter()
        rows = search(conn, **arguments)
        elapsed = time.perf_counter() - started
        correct = all(check(row) for row in rows)
        fast = elapsed < SLOW_LIMIT_SECONDS
        if not correct or not fast or not rows:
            problems += 1
        verdict = "ok" if correct and fast and rows else ("NO RESULTS" if not rows else "CHECK FAILED" if not correct else "SLOW")
        print(f"{description:<42}{len(rows):>6}{elapsed * 1000:>8.1f}ms  {verdict}")
    conn.close()
    print("\nAll searches ok." if not problems else f"\n{problems} search(es) need attention.")


if __name__ == "__main__":
    main()
