-- DAT-02: list every rejected and uncertain record, rejected first.
-- Shows the reason and the original spreadsheet values, so the team can review
-- the data without opening the spreadsheet.
-- offer_id is empty for rejected records (they were not stored).
SELECT
    rr.review_id,
    rs.review_type,
    rr.reason_code,
    rr.reason_detail,
    rr.sheet_row,
    rr.offer_id,
    rr.original_product_id,
    rr.original_category,
    rr.original_name,
    rr.original_architecture,
    rr.original_specs,
    rr.original_image_url,
    rr.original_store_name,
    rr.original_store_link,
    rr.original_price,
    rr.original_date_checked
FROM review_records rr
JOIN review_reasons rs ON rs.reason_code = rr.reason_code
ORDER BY
    CASE rs.review_type WHEN 'rejected' THEN 0 ELSE 1 END,
    rr.reason_code,
    rr.sheet_row;
