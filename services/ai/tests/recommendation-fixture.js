const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { validateCriteria } = require('../src/criteria');

const AS_OF_DATE = '2026-11-16';

function createCatalogue(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'rigradar-ai03-'));
  const dbPath = path.join(directory, 'catalogue.db');
  const db = new DatabaseSync(dbPath);
  db.exec(fs.readFileSync(path.resolve(__dirname, '../../data/schema.sql'), 'utf8'));
  t.after(() => {
    db.close();
    fs.rmSync(directory, { recursive: true, force: true });
  });

  function addProduct(productId, category, specs, price, name = `${category} ${productId}`) {
    db.prepare('INSERT INTO products (product_id, category, name, specs) VALUES (?, ?, ?, ?)')
      .run(productId, category, name, specs);
    addOffer(productId, price);
  }

  function addOffer(productId, price, options = {}) {
    const sourceName = options.sourceName ?? 'Fixture Store';
    db.prepare(`INSERT INTO price_offers
      (product_id, source_name, store_link, price, currency, price_status, date_collected)
      VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .run(productId, sourceName, options.storeUrl ?? `https://example.test/${productId}`,
        price, options.currency ?? 'EUR', options.priceStatus ?? 'live',
        options.dateCollected === undefined ? AS_OF_DATE : options.dateCollected);
  }

  return { db, dbPath, addProduct, addOffer, options: { dbPath, asOfDate: AS_OF_DATE } };
}

function checkedRequest(request, category, budget = null, requirements = [], preferences = []) {
  const parsed = validateCriteria({ reason: 'none', criteria: { category, budget, requirements, preferences } }, request);
  if (parsed.status !== 'ready') throw new Error(`Invalid test criteria for: ${request}`);
  return { request, parsed };
}

module.exports = { createCatalogue, checkedRequest, AS_OF_DATE };
