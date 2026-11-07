const express = require('express');
const { openDb } = require('../db');

const router = express.Router();

const DEFAULT_PAGE = 1;
const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

//============================================================================
// Reads a query value as a whole number. Returns null if it is not one.
// Only plain digits are accepted, so "abc", "1.5", "-1" and arrays are rejected.
//============================================================================
function parseWholeNumber(value, fallback) {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return null;
  return Number(value);
}

//============================================================================
// GET /api/products?page=1&pageSize=20
// Returns one page of catalogue listings (one entry per product per store).
//
// Data lives in two tables written by the importer:
//   products      (product_id, category, name, architecture, specs, image_url)
//   price_offers  (product_id, source_name, store_link, price, currency,
//                  price_status, date_collected)
// One listing = one price_offers row joined to its product.
//============================================================================
router.get('/products', (req, res) => {
  const page = parseWholeNumber(req.query.page, DEFAULT_PAGE);
  const pageSize = parseWholeNumber(req.query.pageSize, DEFAULT_PAGE_SIZE);

  if (page === null || page < 1 || pageSize === null || pageSize < 1 || pageSize > MAX_PAGE_SIZE) {
    return res.status(400).json({
      error: {
        code: 'INVALID_PAGINATION',
        message: `page must be a whole number of 1 or more, and pageSize a whole number from 1 to ${MAX_PAGE_SIZE}.`,
      },
    });
  }

  const offset = (page - 1) * pageSize;
  let db;
  try {
    db = openDb();

    // A listing is one price offer, so the total counts offers, not products.
    const { total } = db.prepare('SELECT COUNT(*) AS total FROM price_offers').get();

    // Parameterised query: page values never get concatenated into the SQL.
    // po.rowid is a unique id for each listing (a product has one per store)
    // and keeps the order stable between requests.
    // avg_rating has no source table yet, so it is returned as NULL.
    const rows = db
      .prepare(
        `SELECT po.rowid       AS id,
                p.product_id   AS productId,
                p.category,
                p.name,
                p.architecture,
                p.specs,
                po.source_name AS storeName,
                po.price,
                po.price_status AS priceStatus,
                po.date_collected AS dateCollected,
                NULL           AS avgRating,
                p.image_url    AS imageUrl,
                po.store_link  AS storeUrl
           FROM price_offers po
           JOIN products p ON p.product_id = po.product_id
          ORDER BY po.rowid
          LIMIT ? OFFSET ?`
      )
      .all(pageSize, offset);

    return res.status(200).json({
      data: rows,
      page,
      pageSize,
      total,
      totalPages: Math.ceil(total / pageSize),
    });
  } catch (err) {
    // Full error stays in the server log only. It is never sent to the client.
    console.error('Products: database error:', err.message);
    return res.status(503).json({
      error: {
        code: 'DATABASE_UNAVAILABLE',
        message: 'Products are temporarily unavailable. Please try again later.',
      },
    });
  } finally {
    if (db) db.close();
  }
});

module.exports = router;