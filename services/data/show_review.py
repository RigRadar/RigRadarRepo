"""Print the rejected and uncertain records (DAT-02) from rigradar.db.

    python show_review.py            list every flagged record
    python show_review.py --summary  count flagged rows per reason
"""
import os
import sqlite3
import sys

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_FILE = os.path.join(BASE_DIR, "rigradar.db")


def main():
    # some Windows consoles cannot print every character; show a ? instead of crashing
    sys.stdout.reconfigure(errors="replace")
    summary = "--summary" in sys.argv
    query_file = "query_review_summary.sql" if summary else "query_review.sql"

    if not os.path.exists(DB_FILE):
        sys.exit("rigradar.db not found. Run 'python import_catalogue.py' first.")

    with open(os.path.join(BASE_DIR, query_file), encoding="utf-8") as sql_file:
        query = sql_file.read()

    conn = sqlite3.connect(DB_FILE)
    cursor = conn.execute(query)
    columns = [column[0] for column in cursor.description]
    rows = cursor.fetchall()
    conn.close()

    for row in rows:
        if summary:
            print(f"{row[0]:<10} {row[1]:<22} {row[2]}")
        else:
            print("-" * 60)
            for column, value in zip(columns, row):
                print(f"{column:<24}: {value}")
    print(f"\n{len(rows)} row(s) from {query_file}")


if __name__ == "__main__":
    main()
