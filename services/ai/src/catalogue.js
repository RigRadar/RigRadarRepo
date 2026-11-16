const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { extractSpecifications } = require('./specifications');

// Same freshness window as services/data/import_catalogue.py.
const STALE_AFTER_DAYS = 7;

function dateValue(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = Date.parse(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(parsed) || new Date(parsed).toISOString().slice(0, 10) !== value) return null;
  return parsed;
}

function offerProblem(offer, asOfDate) {
  if (offer.priceStatus !== 'live') return 'status';
  if (offer.currency !== 'EUR') return 'currency';
  const cents = Math.round(offer.price * 100);
  if (typeof offer.price !== 'number' || !Number.isFinite(offer.price) || offer.price <= 0
    || !Number.isSafeInteger(cents) || Math.abs(offer.price * 100 - cents) > 0.000001) return 'price';
  const checked = dateValue(offer.dateCollected);
  const today = dateValue(asOfDate);
  if (checked === null || today === null || checked > today) return 'date';
  if ((today - checked) / 86400000 > STALE_AFTER_DAYS) return 'stale';
  if (typeof offer.sourceName !== 'string' || !offer.sourceName.trim()
    || typeof offer.storeUrl !== 'string' || !URL.canParse(offer.storeUrl)
    || !['http:', 'https:'].includes(new URL(offer.storeUrl).protocol)) return 'source';
  return null;
}

function searchCatalogue(criteria, options = {}) {
  const asOfDate = options.asOfDate ?? new Date().toISOString().slice(0, 10);
  if (dateValue(asOfDate) === null) throw new TypeError('Invalid catalogue date');
  const dbPath = options.dbPath ?? process.env.RIGRADAR_DB_PATH
    ?? path.resolve(__dirname, '../../data/rigradar.db');
  const db = new DatabaseSync(dbPath, { readOnly: true });
  let rows;
  try {
    rows = db.prepare(`
      WITH latest_offers AS (
        SELECT *, ROW_NUMBER() OVER (
          PARTITION BY product_id, source_name, store_link
          ORDER BY date_collected DESC, offer_id DESC
        ) AS position
        FROM price_offers
      )
      SELECT p.product_id AS productId, p.name, p.category, p.specs,
             po.offer_id AS offerId, po.source_name AS sourceName,
             po.store_link AS storeUrl, po.price, po.currency,
             po.price_status AS priceStatus, po.date_collected AS dateCollected
      FROM products p
      LEFT JOIN latest_offers po ON po.product_id = p.product_id AND po.position = 1
      WHERE p.category = ?
      ORDER BY p.product_id, po.offer_id
    `).all(criteria.category);
  } finally {
    db.close();
  }

  const products = new Map();
  const excludedProductTypes = new Set();
  const diagnostics = {
    categoryProducts: new Set(rows.map((row) => row.productId)).size,
    eligibleProducts: 0,
    excludedOffers: { status: 0, currency: 0, price: 0, date: 0, stale: 0, source: 0 },
    excludedProductTypes: 0,
  };

  for (const row of rows) {
    const offer = {
      offerId: row.offerId, sourceName: row.sourceName, storeUrl: row.storeUrl,
      price: row.price, currency: row.currency, priceStatus: row.priceStatus,
      dateCollected: row.dateCollected,
    };
    const problem = offerProblem(offer, asOfDate);
    if (problem !== null) {
      diagnostics.excludedOffers[problem] += 1;
      continue;
    }

    const specification = extractSpecifications(row);
    if (specification.excludedReason !== null) {
      excludedProductTypes.add(row.productId);
      continue;
    }

    const previous = products.get(row.productId);
    if (previous && (previous.offer.price < offer.price
      || (previous.offer.price === offer.price && previous.offer.offerId < offer.offerId))) continue;

    products.set(row.productId, {
      productId: row.productId, name: row.name, category: row.category,
      specifications: specification.values, specificationEvidence: specification.evidence, offer,
    });
  }

  diagnostics.eligibleProducts = products.size;
  diagnostics.excludedProductTypes = excludedProductTypes.size;
  return { candidates: [...products.values()], diagnostics, asOfDate };
}

module.exports = { searchCatalogue, offerProblem, STALE_AFTER_DAYS, dateValue };
