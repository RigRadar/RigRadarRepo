SELECT 
    p.product_id,
    p.name AS product_name,
    p.category,
    po.source_name,
    po.store_link,
    po.price,
    po.currency,
    po.price_status,
    po.date_collected
FROM products p
JOIN price_offers po ON p.product_id = po.product_id
INNER JOIN (
    SELECT product_id, source_name, MAX(date_collected) AS max_date
    FROM price_offers
    WHERE price_status = 'live'
    GROUP BY product_id, source_name
) latest ON po.product_id = latest.product_id 
        AND po.source_name = latest.source_name 
        AND po.date_collected = latest.max_date
ORDER BY p.category, p.name, po.price ASC;