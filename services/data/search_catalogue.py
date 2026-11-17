"""Search and filter the product catalogue (DAT-04).

search() reads the v_catalogue view (one row per product and store) and the
product_specs table. Every value goes in as a query parameter, never into the SQL
text, and sort and comparison choices are checked against a fixed list.

    from search_catalogue import search
    search(conn, text="ryzen 7", category="CPU", max_price=400, specs={"socket": "AM5"})
"""

SORT_OPTIONS = {
    "price_asc": "c.price IS NULL, c.price ASC, c.name",
    "price_desc": "c.price IS NULL, c.price DESC, c.name",
    "name": "c.name COLLATE NOCASE, c.price",
}
NUMBER_OPERATORS = {">=", "<=", "="}


def _escape_like(word):
    return word.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def search(conn, text=None, category=None, store=None, min_price=None, max_price=None,
           price_status=None, specs=None, sort="price_asc", limit=50, offset=0):
    """Return matching listings as a list of dicts.

    text          every word must appear in the product name (any case)
    category      exact category, for example "GPU"
    store         exact store name
    min_price     lowest price in EUR; max_price: highest price in EUR (listings with
                  no price are left out as soon as a price limit is used)
    price_status  'live', 'old', 'research_only' or 'missing'
    specs         {field: value}; a text value must match exactly (any case), and a
                  number test is written as (">=", 8), ("<=", 500) or ("=", 16)
    sort          'price_asc', 'price_desc' or 'name'
    """
    if sort not in SORT_OPTIONS:
        raise ValueError(f"sort must be one of {sorted(SORT_OPTIONS)}")

    where, params = [], []

    for word in (text or "").split():
        where.append("c.name LIKE ? ESCAPE '\\' COLLATE NOCASE")
        params.append(f"%{_escape_like(word)}%")
    if category:
        where.append("c.category = ?")
        params.append(category)
    if store:
        where.append("c.store_name = ?")
        params.append(store)
    if price_status:
        where.append("c.price_status = ?")
        params.append(price_status)
    if min_price is not None:
        where.append("c.price >= ?")
        params.append(float(min_price))
    if max_price is not None:
        where.append("c.price <= ?")
        params.append(float(max_price))

    for field, wanted in (specs or {}).items():
        if isinstance(wanted, tuple):
            operator, number = wanted
            if operator not in NUMBER_OPERATORS:
                raise ValueError(f"operator must be one of {sorted(NUMBER_OPERATORS)}")
            where.append(
                "EXISTS (SELECT 1 FROM product_specs s WHERE s.product_id = c.product_id "
                f"AND s.spec_name = ? AND s.value_number {operator} ?)")
            params.extend([field, float(number)])
        else:
            where.append(
                "EXISTS (SELECT 1 FROM product_specs s WHERE s.product_id = c.product_id "
                "AND s.spec_name = ? AND s.value_text = ? COLLATE NOCASE)")
            params.extend([field, str(wanted)])

    sql = "SELECT c.* FROM v_catalogue c"
    if where:
        sql += " WHERE " + " AND ".join(where)
    sql += f" ORDER BY {SORT_OPTIONS[sort]} LIMIT ? OFFSET ?"
    params.extend([int(limit), int(offset)])

    cursor = conn.execute(sql, params)
    columns = [column[0] for column in cursor.description]
    return [dict(zip(columns, row)) for row in cursor.fetchall()]
