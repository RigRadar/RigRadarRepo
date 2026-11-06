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

    const { total } = db.prepare('SELECT COUNT(*) AS total FROM products').get();

    // Parameterised query: page values never get concatenated into the SQL.
    // ORDER BY id keeps the order stable between requests.
    const rows = db
      .prepare(
        `SELECT id,
                product_id   AS productId,
                category,
                name,
                architecture,
                specs,
                store_name   AS storeName,
                price,
                avg_rating   AS avgRating,
                image_url    AS imageUrl,
                store_url    AS storeUrl
           FROM products
          ORDER BY id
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