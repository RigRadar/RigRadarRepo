-- DAT-02: how many flagged rows there are for each reason.
SELECT
    rs.review_type,
    rs.reason_code,
    COUNT(rr.review_id) AS flagged_rows
FROM review_reasons rs
LEFT JOIN review_records rr ON rr.reason_code = rs.reason_code
GROUP BY rs.review_type, rs.reason_code
ORDER BY
    CASE rs.review_type WHEN 'rejected' THEN 0 ELSE 1 END,
    rs.reason_code;
