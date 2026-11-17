const express = require('express');
const { openDb } = require('../db');

const router = express.Router();

//============================================================================
// Settings
//============================================================================

const DEFAULT_PAGE = 1;
const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;
const MAX_TEXT_LENGTH = 100;
const PRICE_STATUSES = ['live', 'old', 'research_only', 'missing'];
const PRODUCT_ID_PATTERN = /^[A-Za-z0-9_-]{1,50}$/;

const SORT_ORDERS = {
  price_asc: 'po.price IS NULL, po.price ASC, po.offer_id',
  price_desc: 'po.price IS NULL, po.price DESC, po.offer_id',
  name: 'p.name COLLATE NOCASE, po.offer_id',
};
const DEFAULT_SORT_ORDER = 'po.offer_id';

//============================================================================
// Data model (written by services/data/import_catalogue.py)
//   products      one row per item: product_id, category, name, architecture,
//                 specs, image_url
//   price_offers  one row per store listing: offer_id, product_id, source_name,
//                 store_link, price, currency, price_status, date_collected
// A listing is one price_offers row joined to its product.
// Empty image links are returned as null so the frontend can show a placeholder.
//============================================================================

const LISTING_COLUMNS = `
  po.offer_id              AS id,
  p.product_id             AS productId,
  p.category,
  p.name,
  p.architecture,
  p.specs,
  po.source_name           AS storeName,
  po.price,
  po.currency,
  po.price_status          AS priceStatus,
  po.date_collected        AS dateCollected,
  NULL                     AS avgRating,
  NULLIF(p.image_url, '')  AS imageUrl,
  po.store_link            AS storeUrl`;

//============================================================================
// Reading query values
// Each value must appear at most once. A repeated value (an array) is rejected.
//============================================================================

const INVALID = Symbol('invalid');

function readSingle(value) {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') return INVALID;
  return value;
}

function parseWholeNumber(value, fallback) {
  const raw = readSingle(value);
  if (raw === undefined) return fallback;
  if (raw === INVALID || !/^\d+$/.test(raw)) return null;
  return Number(raw);
}

function parseText(value) {
  const raw = readSingle(value);
  if (raw === undefined) return undefined;
  if (raw === INVALID) return INVALID;
  const trimmed = raw.trim();
  if (trimmed === '') return undefined;
  if (trimmed.length > MAX_TEXT_LENGTH) return INVALID;
  return trimmed;
}

function parsePrice(value) {
  const raw = readSingle(value);
  if (raw === undefined) return undefined;
  if (raw === INVALID) return INVALID;
  const trimmed = raw.trim();
  if (trimmed === '') return undefined;
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return INVALID;
  return Number(trimmed);
}

function parseChoice(value, allowed) {
  const raw = parseText(value);
  if (raw === undefined || raw === INVALID) return raw;
  return allowed.includes(raw) ? raw : INVALID;
}

//============================================================================
// Filters for GET /api/products
// Returns { filters } or { error } with a message naming the bad value.
//============================================================================

function parseFilters(query) {
  const filters = {
    category: parseText(query.category),
    search: parseText(query.search),
    store: parseText(query.store),
    minPrice: parsePrice(query.minPrice),
    maxPrice: parsePrice(query.maxPrice),
    priceStatus: parseChoice(query.priceStatus, PRICE_STATUSES),
    sort: parseChoice(query.sort, Object.keys(SORT_ORDERS)),
  };

  const textRule = `must be text of up to ${MAX_TEXT_LENGTH} characters, given once`;
  const priceRule = 'must be a number of 0 or more with up to 2 decimal places';
  const messages = {
    category: `category ${textRule}.`,
    search: `search ${textRule}.`,
    store: `store ${textRule}.`,
    minPrice: `minPrice ${priceRule}.`,
    maxPrice: `maxPrice ${priceRule}.`,
    priceStatus: `priceStatus must be one of: ${PRICE_STATUSES.join(', ')}.`,
    sort: `sort must be one of: ${Object.keys(SORT_ORDERS).join(', ')}.`,
  };

  const badKey = Object.keys(filters).find((key) => filters[key] === INVALID);
  if (badKey) return { error: messages[badKey] };

  if (filters.minPrice !== undefined && filters.maxPrice !== undefined && filters.minPrice > filters.maxPrice) {
    return { error: 'minPrice cannot be greater than maxPrice.' };
  }

  return { filters };
}

function escapeLike(text) {
  return text.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function buildWhere(filters) {
  const clauses = [];
  const params = [];

  if (filters.category !== undefined) {
    clauses.push('p.category = ? COLLATE NOCASE');
    params.push(filters.category);
  }
  if (filters.search !== undefined) {
    clauses.push("p.name LIKE ? ESCAPE '\\'");
    params.push(`%${escapeLike(filters.search)}%`);
  }
  if (filters.store !== undefined) {
    clauses.push('po.source_name = ? COLLATE NOCASE');
    params.push(filters.store);
  }
  if (filters.minPrice !== undefined) {
    clauses.push('po.price >= ?');
    params.push(filters.minPrice);
  }
  if (filters.maxPrice !== undefined) {
    clauses.push('po.price <= ?');
    params.push(filters.maxPrice);
  }
  if (filters.priceStatus !== undefined) {
    clauses.push('po.price_status = ?');
    params.push(filters.priceStatus);
  }

  return {
    sql: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '',
    params,
  };
}

//============================================================================
// Shared error responses
// The real error stays in the server log and is never sent to the client.
//============================================================================

function badRequest(res, code, message) {
  return res.status(400).json({ error: { code, message } });
}

function databaseUnavailable(res, err) {
  console.error('Products: database error:', err.message);
  return res.status(503).json({
    error: {
      code: 'DATABASE_UNAVAILABLE',
      message: 'Products are temporarily unavailable. Please try again later.',
    },
  });
}

//============================================================================
// GET /api/products
// One page of listings (one entry per product per store), with optional filters:
//   category, search, store, minPrice, maxPrice, priceStatus, sort
//============================================================================

router.get('/products', (req, res) => {
  const page = parseWholeNumber(req.query.page, DEFAULT_PAGE);
  const pageSize = parseWholeNumber(req.query.pageSize, DEFAULT_PAGE_SIZE);

  if (page === null || page < 1 || pageSize === null || pageSize < 1 || pageSize > MAX_PAGE_SIZE) {
    return badRequest(
      res,
      'INVALID_PAGINATION',
      `page must be a whole number of 1 or more, and pageSize a whole number from 1 to ${MAX_PAGE_SIZE}.`
    );
  }

  const parsed = parseFilters(req.query);
  if (parsed.error) return badRequest(res, 'INVALID_FILTER', parsed.error);

  const { filters } = parsed;
  const where = buildWhere(filters);
  const orderBy = filters.sort ? SORT_ORDERS[filters.sort] : DEFAULT_SORT_ORDER;
  const offset = (page - 1) * pageSize;

  let db;
  try {
    db = openDb();

    const { total } = db
      .prepare(
        `SELECT COUNT(*) AS total
           FROM price_offers po
           JOIN products p ON p.product_id = po.product_id
           ${where.sql}`
      )
      .get(...where.params);

    const rows = db
      .prepare(
        `SELECT ${LISTING_COLUMNS}
           FROM price_offers po
           JOIN products p ON p.product_id = po.product_id
           ${where.sql}
          ORDER BY ${orderBy}
          LIMIT ? OFFSET ?`
      )
      .all(...where.params, pageSize, offset);

    return res.status(200).json({
      data: rows,
      page,
      pageSize,
      total,
      totalPages: Math.ceil(total / pageSize),
    });
  } catch (err) {
    return databaseUnavailable(res, err);
  } finally {
    if (db) db.close();
  }
});

//============================================================================
// GET /api/products/:productId
// One product with its details and every store offer, cheapest first.
// cheapestLivePrice only counts live prices; old, research-only and missing
// prices are returned labelled but never used as the current price.
//============================================================================

router.get('/products/:productId', (req, res) => {
  const { productId } = req.params;

  if (!PRODUCT_ID_PATTERN.test(productId)) {
    return badRequest(
      res,
      'INVALID_PRODUCT_ID',
      'productId must be 1 to 50 letters, numbers, underscores or hyphens.'
    );
  }

  let db;
  try {
    db = openDb();

    const product = db
      .prepare(
        `SELECT product_id              AS productId,
                category,
                name,
                architecture,
                specs,
                NULLIF(image_url, '')   AS imageUrl
           FROM products
          WHERE product_id = ?`
      )
      .get(productId);

    if (!product) {
      return res.status(404).json({
        error: {
          code: 'PRODUCT_NOT_FOUND',
          message: `No product was found with the id "${productId}".`,
        },
      });
    }

    const offers = db
      .prepare(
        `SELECT offer_id        AS id,
                source_name     AS storeName,
                store_link      AS storeUrl,
                price,
                currency,
                price_status    AS priceStatus,
                date_collected  AS dateCollected
           FROM price_offers
          WHERE product_id = ?
          ORDER BY price IS NULL, price ASC, offer_id`
      )
      .all(productId);

    const livePrices = offers
      .filter((offer) => offer.priceStatus === 'live' && offer.price !== null)
      .map((offer) => offer.price);

    return res.status(200).json({
      data: {
        ...product,
        cheapestLivePrice: livePrices.length ? Math.min(...livePrices) : null,
        offers,
      },
    });
  } catch (err) {
    return databaseUnavailable(res, err);
  } finally {
    if (db) db.close();
  }
});

module.exports = router;
