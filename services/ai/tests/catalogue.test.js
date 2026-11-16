const { test } = require('node:test');
const assert = require('node:assert/strict');
const { searchCatalogue } = require('../src/catalogue');
const { createCatalogue, AS_OF_DATE } = require('./recommendation-fixture');

test('accepts the seventh day and rejects offers older than seven days', (t) => {
  const fixture = createCatalogue(t);
  fixture.addProduct('boundary', 'GPU', '12GB', 400);
  fixture.addOffer('boundary', 400, { dateCollected: '2026-11-09' });
  fixture.db.prepare("DELETE FROM price_offers WHERE date_collected = ?").run(AS_OF_DATE);
  fixture.addProduct('expired', 'GPU', '12GB', 300);
  fixture.addOffer('expired', 300, { dateCollected: '2026-11-08' });
  fixture.db.prepare("DELETE FROM price_offers WHERE product_id = 'expired' AND date_collected = ?").run(AS_OF_DATE);
  const result = searchCatalogue({ category: 'GPU' }, fixture.options);
  assert.deepEqual(result.candidates.map((row) => row.productId), ['boundary']);
  assert.equal(result.diagnostics.excludedOffers.stale, 1);
});

for (const [name, price, options, rejection] of [
  ['old label', 100, { priceStatus: 'old' }, 'status'],
  ['research-only', 100, { priceStatus: 'research_only', dateCollected: null }, 'status'],
  ['missing price', null, { priceStatus: 'missing', dateCollected: null }, 'status'],
  ['foreign currency', 100, { currency: 'USD' }, 'currency'],
  ['negative price', -1, {}, 'price'],
  ['zero price', 0, {}, 'price'],
  ['fractional cent', 100.001, {}, 'price'],
  ['invalid date', 100, { dateCollected: '2026-02-30' }, 'date'],
  ['future date', 100, { dateCollected: '2026-11-17' }, 'date'],
  ['unusable store link', 100, { storeUrl: 'javascript:alert(1)' }, 'source'],
  ['missing source name', 100, { sourceName: '' }, 'source'],
]) {
  test(`excludes ${name} from price filtering and ordering`, (t) => {
    const fixture = createCatalogue(t);
    fixture.db.prepare("INSERT INTO products (product_id, category, name, specs) VALUES ('gpu', 'GPU', 'Example GPU', '12GB')").run();
    fixture.addOffer('gpu', price, options);
    const result = searchCatalogue({ category: 'GPU' }, fixture.options);
    assert.deepEqual(result.candidates, []);
    assert.equal(result.diagnostics.excludedOffers[rejection], 1);
  });
}

test('does not fall back to an earlier offer after the latest checked offer became missing', (t) => {
  const fixture = createCatalogue(t);
  fixture.addProduct('gpu', 'GPU', '12GB', 100);
  fixture.addOffer('gpu', null, { priceStatus: 'missing' });
  assert.deepEqual(searchCatalogue({ category: 'GPU' }, fixture.options).candidates, []);
});

test('an injected category is a bound value and cannot broaden the search', (t) => {
  const fixture = createCatalogue(t);
  fixture.addProduct('gpu', 'GPU', '12GB', 100);
  const result = searchCatalogue({ category: "GPU' OR 1=1 --" }, fixture.options);
  assert.deepEqual(result.candidates, []);
  assert.equal(fixture.db.prepare('SELECT count(*) AS count FROM products').get().count, 1);
});
