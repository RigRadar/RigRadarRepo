const express = require('express');
const { openDb } = require('../db');

const router = express.Router();

//============================================================================
// Settings
//============================================================================

const MAX_TEXT_LENGTH = 100;
const HISTOGRAM_BINS = 10;
const BRAND_SPECS = { CPU: 'brand', GPU: 'gpu_brand' };

//============================================================================
// Reading filters
// A filter value must be given once and be at most MAX_TEXT_LENGTH long.
// Empty values are ignored. Returns null for a bad value.
//============================================================================

function readText(value) {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.length > MAX_TEXT_LENGTH) return null;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

function escapeLike(text) {
  return text.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

//============================================================================
// Shared queries
// Every statistic counts each product once, at its cheapest listed price,
// using every listing that has a price, whatever its price status.
//============================================================================

function productFilter(filters) {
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
  return { sql: clauses.map((c) => `AND ${c}`).join(' '), params };
}

function cheapestPrices(db, filters) {
  const where = productFilter(filters);
  return db
    .prepare(
      `SELECT p.product_id AS productId, p.name, p.category, MIN(po.price) AS price
         FROM products p
         JOIN price_offers po ON po.product_id = p.product_id
        WHERE po.price IS NOT NULL ${where.sql}
        GROUP BY p.product_id`
    )
    .all(...where.params);
}

function storeGaps(db, filters) {
  const where = productFilter(filters);
  return db
    .prepare(
      `SELECT p.product_id AS productId, p.name, p.category,
              MIN(po.price) AS cheapest, MAX(po.price) AS dearest, AVG(po.price) AS average
         FROM products p
         JOIN price_offers po ON po.product_id = p.product_id
        WHERE po.price IS NOT NULL ${where.sql}
        GROUP BY p.product_id
       HAVING COUNT(*) > 1`
    )
    .all(...where.params);
}

function round(value) {
  return Math.round(value * 100) / 100;
}

function average(values) {
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

function groupAverage(rows, keyOf, valueOf) {
  const groups = new Map();
  rows.forEach((row) => {
    const key = keyOf(row);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(valueOf(row));
  });
  const entries = [...groups].map(([label, values]) => [label, round(average(values))]);
  entries.sort((a, b) => b[1] - a[1]);
  return { labels: entries.map((e) => e[0]), values: entries.map((e) => e[1]) };
}

function niceWidth(rough) {
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].find((s) => s * power >= rough);
  return step * power;
}

//============================================================================
// Histogram bins
// Bins cover up to the 95th percentile so one very expensive product does not
// squash the rest. Anything above goes in a last bin with "to": null.
//============================================================================

function histogramBins(prices) {
  if (prices.length === 0) return [];
  const sorted = [...prices].sort((a, b) => a - b);
  const top = sorted[Math.floor(0.95 * (sorted.length - 1))];
  const width = niceWidth(Math.max(top - sorted[0], 1) / HISTOGRAM_BINS);
  const start = Math.floor(sorted[0] / width) * width;
  const count = Math.max(1, Math.ceil((top - start) / width));
  const end = start + count * width;

  const bins = Array.from({ length: count }, (_, i) => ({
    from: start + i * width,
    to: start + (i + 1) * width,
    count: 0,
  }));
  const overflow = { from: end, to: null, count: 0 };

  sorted.forEach((price) => {
    if (price >= end) overflow.count += 1;
    else bins[Math.floor((price - start) / width)].count += 1;
  });
  return overflow.count > 0 ? [...bins, overflow] : bins;
}

//============================================================================
// The statistics
// Each one lists the filters it accepts and builds { n, summary, data }.
//============================================================================

const STATISTICS = [
  {
    id: 'avg-price-by-category',
    title: 'Average price by category',
    chartType: 'bar',
    filters: ['search'],
    xLabel: 'Category',
    yLabel: 'Average price',
    unit: 'EUR',
    build(db, filters) {
      const rows = cheapestPrices(db, filters);
      return {
        n: rows.length,
        summary: rows.length ? `Average cheapest price of ${rows.length} products in each category.` : null,
        data: groupAverage(rows, (r) => r.category, (r) => r.price),
      };
    },
  },
  {
    id: 'price-distribution',
    title: 'Price distribution',
    chartType: 'histogram',
    filters: ['category', 'search'],
    xLabel: 'Price',
    yLabel: 'Number of products',
    unit: 'EUR',
    build(db, filters) {
      const rows = cheapestPrices(db, filters);
      return {
        n: rows.length,
        summary: rows.length ? `How the cheapest prices of ${rows.length} products are spread.` : null,
        data: { bins: histogramBins(rows.map((r) => r.price)) },
      };
    },
  },
  {
    id: 'brand-comparison',
    title: 'Average price by brand',
    chartType: 'bar',
    filters: ['category', 'search'],
    xLabel: 'Brand',
    yLabel: 'Average price',
    unit: 'EUR',
    build(db, filters) {
      const category = (filters.category || 'CPU').toUpperCase();
      const specName = BRAND_SPECS[category];
      if (!specName) return { error: 'brand-comparison only supports category CPU or GPU.' };

      const where = productFilter({ ...filters, category });
      const rows = db
        .prepare(
          `SELECT s.value_text AS brand, MIN(po.price) AS price
             FROM products p
             JOIN price_offers po ON po.product_id = p.product_id
             JOIN product_specs s ON s.product_id = p.product_id AND s.spec_name = ?
            WHERE po.price IS NOT NULL AND s.value_text IS NOT NULL ${where.sql}
            GROUP BY p.product_id`
        )
        .all(specName, ...where.params);
      return {
        n: rows.length,
        summary: rows.length ? `Average cheapest price of ${rows.length} ${category}s by brand.` : null,
        data: groupAverage(rows, (r) => r.brand, (r) => r.price),
      };
    },
  },
  {
    id: 'store-gap-by-category',
    title: 'Price gap between stores by category',
    chartType: 'bar',
    filters: ['search'],
    xLabel: 'Category',
    yLabel: 'Average gap between cheapest and dearest store',
    unit: '%',
    build(db, filters) {
      const rows = storeGaps(db, filters);
      const gap = (r) => ((r.dearest - r.cheapest) / r.cheapest) * 100;
      return {
        n: rows.length,
        summary: rows.length
          ? `For ${rows.length} products sold in 2 or more stores, the dearest store costs ${round(average(rows.map(gap)))}% more than the cheapest on average.`
          : null,
        data: groupAverage(rows, (r) => r.category, gap),
      };
    },
  },
  {
    id: 'store-gap-scatter',
    title: 'Cheapest vs dearest store price',
    chartType: 'scatter',
    filters: ['category', 'search'],
    xLabel: 'Cheapest store price',
    yLabel: 'Dearest store price',
    unit: 'EUR',
    build(db, filters) {
      const rows = storeGaps(db, filters);
      const overpay = rows.length ? round(average(rows.map((r) => ((r.average - r.cheapest) / r.cheapest) * 100))) : 0;
      return {
        n: rows.length,
        summary: rows.length
          ? `Buying at a random store costs ${overpay}% more than the cheapest store on average (${rows.length} products).`
          : null,
        data: {
          points: rows.map((r) => ({ x: round(r.cheapest), y: round(r.dearest), productId: r.productId, name: r.name })),
        },
      };
    },
  },
];

//============================================================================
// Shared error responses
//============================================================================

function sendError(res, status, code, message) {
  return res.status(status).json({ error: { code, message } });
}

//============================================================================
// GET /api/statistics
// The list of statistics the frontend can show.
//============================================================================

router.get('/statistics', (req, res) => {
  res.status(200).json({
    data: STATISTICS.map(({ id, title, chartType, filters }) => ({ id, title, chartType, filters })),
  });
});

//============================================================================
// GET /api/statistics/:id?category=&search=
// One statistic, ready to draw.
//============================================================================

router.get('/statistics/:id', (req, res) => {
  const statistic = STATISTICS.find((s) => s.id === req.params.id);
  if (!statistic) {
    return sendError(res, 404, 'UNKNOWN_STATISTIC', `No statistic was found with the id "${req.params.id}".`);
  }

  const filters = {};
  for (const name of statistic.filters) {
    const value = readText(req.query[name]);
    if (value === null) {
      return sendError(res, 400, 'INVALID_FILTER', `${name} must be text of up to ${MAX_TEXT_LENGTH} characters, given once.`);
    }
    if (value !== undefined) filters[name] = value;
  }

  let db;
  try {
    db = openDb();
    const result = statistic.build(db, filters);
    if (result.error) return sendError(res, 400, 'INVALID_FILTER', result.error);

    const { id, title, chartType, xLabel, yLabel, unit } = statistic;
    return res.status(200).json({
      data: { id, title, chartType, xLabel, yLabel, unit, ...result },
    });
  } catch (err) {
    console.error('Statistics: database error:', err.message);
    return sendError(res, 503, 'DATABASE_UNAVAILABLE', 'Statistics are temporarily unavailable. Please try again later.');
  } finally {
    if (db) db.close();
  }
});

module.exports = router;