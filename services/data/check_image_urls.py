"""Check every product image URL in rigradar.db and report which ones load.

Read-only: it never changes the database. Run it from services/data:

    python check_image_urls.py

It writes image_check.csv (one row per product) and prints a summary by
category and by store. A URL counts as OK when the server answers 200 and
says the content is an image.

Note: this tests the link from Python, not from a browser page. A link that is
OK here can still fail inside a web page if the page uses fetch() and the store
does not send CORS headers, or if the store blocks hotlinking.
"""
import csv
import sqlite3
import urllib.request
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlparse

DB_FILE = "rigradar.db"
OUTPUT_FILE = "image_check.csv"
TIMEOUT_SECONDS = 15
BROWSER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/120.0 Safari/537.36"
)


def check_url(url):
    """Return (result, detail) for one image URL."""
    request = urllib.request.Request(url, headers={"User-Agent": BROWSER_AGENT})
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
            content_type = response.headers.get("Content-Type", "")
            if response.status == 200 and content_type.lower().startswith("image/"):
                return "OK", content_type
            return "NOT_IMAGE", f"{response.status} {content_type}"
    except urllib.error.HTTPError as error:
        return "HTTP_ERROR", str(error.code)
    except Exception as error:  # timeouts, DNS, SSL
        return "FAILED", type(error).__name__


def main():
    conn = sqlite3.connect(DB_FILE)
    products = conn.execute(
        "SELECT product_id, category, name, image_url FROM products"
    ).fetchall()
    conn.close()

    to_check = [p for p in products if (p[3] or "").strip()]
    print(f"{len(products)} products, {len(to_check)} with an image URL. Checking...")

    with ThreadPoolExecutor(max_workers=8) as pool:
        outcomes = list(pool.map(lambda p: check_url(p[3].strip()), to_check))

    results = {p[0]: o for p, o in zip(to_check, outcomes)}

    by_category = defaultdict(Counter)
    by_store = defaultdict(Counter)
    with open(OUTPUT_FILE, "w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(["product_id", "category", "name", "image_url", "result", "detail"])
        for product_id, category, name, image_url in products:
            url = (image_url or "").strip()
            if not url:
                result, detail = "NO_URL", ""
            else:
                result, detail = results[product_id]
            store = urlparse(url).netloc if url else "(none)"
            by_category[category][result] += 1
            by_store[store][result] += 1
            writer.writerow([product_id, category, name, url, result, detail])

    print("\nBy category:")
    for category in sorted(by_category):
        print(f"  {category}: {dict(by_category[category])}")
    print("\nBy store:")
    for store in sorted(by_store):
        print(f"  {store}: {dict(by_store[store])}")
    print(f"\nFull list written to {OUTPUT_FILE}")


if __name__ == "__main__":
    main()
