# DAT-02-T1: Reasons a record can be rejected or uncertain

Source: `services/data/import_catalogue.py` and `pc_parts_multistore_cork.xlsx` (901 offers, 815 products).
Counts are from running the import on 16 Nov 2026.

- **Rejected** means the record cannot be stored at all, so the import skips it.
- **Uncertain** means the record is stored, but it should not be fully trusted.

| Code | What it means | Type | Rows today |
|---|---|---|---|
| `MISSING_IDENTITY` | Product ID, category or name is empty | Rejected | 0 |
| `MISSING_STORE` | Store name is empty | Rejected | 0 |
| `MISSING_LINK` | The Store Link cell has no hyperlink | Rejected | 0 |
| `NOT_VERIFIED` | No row in the Verification sheet, so no date checked (`research_only`) | Uncertain | 94 |
| `NO_PRICE` | Price is empty, zero or negative (`missing`) | Uncertain | 0 |
| `CONFLICTING_DETAILS` | The same product ID has a different name, or a different non-empty specs or image, than the stored one | Uncertain | 69 |
| `MISSING_IMAGE` | No store has an image URL for this product | Uncertain | 35 |
| `DUPLICATE_LINK` | The same store link is used on more than one row | Uncertain | 8 rows (4 links) |

## Notes

- The first five codes already exist in the import code. The three rejection checks only print to the console, and the two price statuses (`research_only` and `missing`) are saved without a reason.
- `CONFLICTING_DETAILS`, `MISSING_IMAGE` and `DUPLICATE_LINK` are new. At the moment the import loses or hides this data without telling anyone (`INSERT OR IGNORE` keeps only the first store's product details).
- Old prices (`old`, checked more than 7 days ago) are not on the review list. They are a normal ageing status, already saved in `price_offers.price_status`, and listing them would put every verified row (807 today) on the list.
- A defaulted architecture (empty cell filled in as "Universal") is not flagged, because it affects almost every row (807) and would bury the real problems.
- Missing model number (53 rows) and missing GTIN (160 rows) were left out as low value.
