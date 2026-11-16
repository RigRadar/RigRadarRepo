const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { recommend, recommendFromCriteria } = require('../src/recommend');
const { createCatalogue, checkedRequest, AS_OF_DATE } = require('./recommendation-fixture');

function budget(amount, inclusive, evidence) {
  return { amount, currency: 'EUR', inclusive, evidence };
}

function condition(field, operator, value, evidence) {
  return { field, operator, value, evidence };
}

function gpuRequest() {
  return checkedRequest('Find a GPU with at least 12 GB of VRAM under €500.', 'GPU',
    budget(500, false, 'under €500'), [condition('vramGb', 'gte', 12, 'at least 12 GB of VRAM')]);
}

test('R01 retrieves only AM5 CPUs and orders them by their saved price', (t) => {
  const fixture = createCatalogue(t);
  fixture.addProduct('am5-expensive', 'CPU', 'AM5, 8 cores', 200);
  fixture.addProduct('am5-cheap', 'CPU', 'AM5, 6 cores', 140);
  fixture.addProduct('am4', 'CPU', 'AM4', 90);
  fixture.addProduct('unknown', 'CPU', '', 80);
  fixture.addProduct('board', 'Motherboard', 'AM5', 60);
  const input = checkedRequest('I have an AM5 motherboard and need the cheapest processor.', 'CPU', null,
    [condition('socket', 'eq', 'AM5', 'AM5')]);
  const result = recommendFromCriteria(input.parsed, input.request, fixture.options);
  assert.equal(result.status, 'matched');
  assert.deepEqual(result.recommendations.map((row) => row.productId), ['am5-cheap', 'am5-expensive']);
  assert.equal(result.diagnostics.rejected.requirements, 2);
});

test('R02 excludes the exact strict budget cutoff and an unknown required VRAM value', (t) => {
  const fixture = createCatalogue(t);
  fixture.addProduct('valid', 'GPU', '12GB GDDR6', 499);
  fixture.addProduct('cutoff', 'GPU', '12GB GDDR6', 500);
  fixture.addProduct('unknown', 'GPU', 'RTX 5080', 450);
  fixture.addProduct('small', 'GPU', '8GB GDDR6', 300);
  const input = gpuRequest();
  const result = recommendFromCriteria(input.parsed, input.request, fixture.options);
  assert.deepEqual(result.recommendations.map((row) => row.productId), ['valid']);
  assert.equal(result.diagnostics.rejected.budget, 1);
  assert.equal(result.diagnostics.rejected.requiredFields.vramGb, 2);
});

test('R03 includes the exact inclusive budget cutoff', (t) => {
  const fixture = createCatalogue(t);
  fixture.addProduct('valid', 'Motherboard', 'AM5 (DDR5)', 180);
  fixture.addProduct('over', 'Motherboard', 'AM5 (DDR5)', 181);
  const input = checkedRequest('Find an AM5 motherboard up to €180.', 'Motherboard',
    budget(180, true, 'up to €180'), [condition('socket', 'eq', 'AM5', 'AM5')]);
  assert.deepEqual(recommendFromCriteria(input.parsed, input.request, fixture.options).recommendations.map((row) => row.productId), ['valid']);
});

test('R04 matches total RAM kit capacity and excludes storage mislabelled as RAM', (t) => {
  const fixture = createCatalogue(t);
  fixture.addProduct('kit', 'RAM', '16GB; DDR5', 100, 'Example RAM 2x16GB');
  fixture.addProduct('single', 'RAM', '16GB; DDR5', 60);
  fixture.addProduct('storage', 'RAM', '32GB', 20, 'USB Flash Drive 32GB');
  const input = checkedRequest('Find a 32 GB RAM kit under €120.', 'RAM', budget(120, false, 'under €120'),
    [condition('capacityGb', 'eq', 32, '32 GB')]);
  const result = recommendFromCriteria(input.parsed, input.request, fixture.options);
  assert.deepEqual(result.recommendations.map((row) => row.productId), ['kit']);
  assert.equal(result.recommendations[0].specifications.capacityGb, 32);
  assert.equal(result.diagnostics.excludedProductTypes, 1);
});

test('R05 ranks a preference ahead of cheaper eligible PSUs without making it mandatory', (t) => {
  const fixture = createCatalogue(t);
  fixture.addProduct('750w', 'PSU', '750W 80+ Gold', 90);
  fixture.addProduct('850w', 'PSU', '850W 80+ Gold', 95);
  fixture.addProduct('650w', 'PSU', '650W', 70);
  fixture.addProduct('unknown', 'PSU', 'ATX', 60);
  fixture.addProduct('over-budget', 'PSU', '1000W', 100);
  const input = checkedRequest("Find a PSU under €100. I'd prefer 750 W or more.", 'PSU',
    budget(100, false, 'under €100'), [], [condition('wattage', 'gte', 750, 'prefer 750 W or more')]);
  const result = recommendFromCriteria(input.parsed, input.request, fixture.options);
  assert.deepEqual(result.recommendations.map((row) => row.productId), ['750w', '850w', 'unknown', '650w']);
  assert.deepEqual(result.recommendations.map((row) => row.score), [1, 1, 0, 0]);
  assert.equal(result.recommendations[0].maxScore, 1);
  assert.equal(result.recommendations[2].unmatchedPreferences[0].actual, null);
  assert.match(result.recommendations[0].reasons.join(' '), /750 W/);
  assert.match(result.recommendations[0].reasons.join(' '), /Fixture Store/);
  assert.equal(result.recommendations[0].offer.dateCollected, AS_OF_DATE);
});

test('numeric ranges apply strict lower and inclusive upper specification limits', (t) => {
  const fixture = createCatalogue(t);
  for (const memory of [8, 12, 16, 24]) fixture.addProduct(`gpu-${memory}`, 'GPU', `${memory} GB`, 100 + memory);
  const input = checkedRequest('Find a GPU with more than 8 GB and at most 16 GB.', 'GPU', null, [
    condition('vramGb', 'gt', 8, 'more than 8 GB'),
    condition('vramGb', 'lte', 16, 'at most 16 GB'),
  ]);
  assert.deepEqual(recommendFromCriteria(input.parsed, input.request, fixture.options).recommendations.map((row) => row.productId), ['gpu-12', 'gpu-16']);
});

test('multiple preference scores sort before price', (t) => {
  const fixture = createCatalogue(t);
  fixture.addProduct('gpu-8', 'GPU', '8 GB', 50);
  fixture.addProduct('gpu-12', 'GPU', '12 GB', 200);
  fixture.addProduct('gpu-16', 'GPU', '16 GB', 100);
  fixture.addProduct('gpu-24', 'GPU', '24 GB', 60);
  const input = checkedRequest('Find a GPU. I prefer at least 12 GB and at most 16 GB.', 'GPU', null, [], [
    condition('vramGb', 'gte', 12, 'prefer at least 12 GB'),
    condition('vramGb', 'lte', 16, 'at most 16 GB'),
  ]);
  const result = recommendFromCriteria(input.parsed, input.request, fixture.options);
  assert.deepEqual(result.recommendations.map((row) => row.productId), ['gpu-16', 'gpu-12', 'gpu-8', 'gpu-24']);
  assert.deepEqual(result.recommendations.map((row) => row.score), [2, 2, 1, 1]);
});

for (const status of ['clarification_required', 'unsupported', 'error']) {
  test(`${status} never opens the database`, () => {
    const parsed = { status, code: 'EXAMPLE', criteria: null, message: 'A follow-up is needed.' };
    const result = recommendFromCriteria(parsed, 'Example', { dbPath: '/does/not/exist' });
    assert.equal(result.status, status);
    assert.deepEqual(result.recommendations, []);
  });
}

test('R09 no-match identifies a budget limit without relaxing it', (t) => {
  const fixture = createCatalogue(t);
  fixture.addProduct('over-budget', 'GPU', '12GB', 151);
  const input = checkedRequest('Find a graphics card for €150 or less.', 'GPU', budget(150, true, '€150 or less'));
  const result = recommendFromCriteria(input.parsed, input.request, fixture.options);
  assert.equal(result.status, 'no_match');
  assert.equal(result.code, 'NO_MATCH');
  assert.match(result.message, /budget/);
  assert.equal(result.criteria.budget.amount, 150);
});

test('no-match identifies a required specification and returns no substitute products', (t) => {
  const fixture = createCatalogue(t);
  fixture.addProduct('small', 'GPU', '8 GB', 100);
  const input = gpuRequest();
  const result = recommendFromCriteria(input.parsed, input.request, fixture.options);
  assert.equal(result.status, 'no_match');
  assert.match(result.message, /required VRAM/);
  assert.deepEqual(result.recommendations, []);
});

test('deduplicates a product and selects its cheapest eligible store offer', (t) => {
  const fixture = createCatalogue(t);
  fixture.addProduct('gpu', 'GPU', '12GB', 450);
  fixture.addOffer('gpu', 400, { sourceName: 'Other Store' });
  fixture.addOffer('gpu', 100, { sourceName: 'Research Store', priceStatus: 'research_only', dateCollected: null });
  const input = gpuRequest();
  const result = recommendFromCriteria(input.parsed, input.request, fixture.options);
  assert.equal(result.recommendations.length, 1);
  assert.equal(result.recommendations[0].offer.price, 400);
  assert.equal(result.recommendations[0].offer.sourceName, 'Other Store');
});

test('a stale cheap offer cannot bring a product within budget', (t) => {
  const fixture = createCatalogue(t);
  fixture.addProduct('gpu', 'GPU', '12GB', 600);
  fixture.addOffer('gpu', 100, { sourceName: 'Stale Store', dateCollected: '2026-11-05' });
  const input = gpuRequest();
  const result = recommendFromCriteria(input.parsed, input.request, fixture.options);
  assert.equal(result.status, 'no_match');
  assert.equal(result.diagnostics.excludedOffers.stale, 1);
  assert.equal(result.diagnostics.rejected.budget, 1);
});

test('uses the latest checked offer for a store instead of an older cheaper price', (t) => {
  const fixture = createCatalogue(t);
  fixture.addProduct('gpu', 'GPU', '12GB', 200);
  fixture.addOffer('gpu', 450);
  const input = gpuRequest();
  const result = recommendFromCriteria(input.parsed, input.request, fixture.options);
  assert.equal(result.recommendations[0].offer.price, 450);
});

test('an older backfilled price cannot replace a more recently checked offer', (t) => {
  const fixture = createCatalogue(t);
  fixture.addProduct('gpu', 'GPU', '12GB', 450);
  fixture.addOffer('gpu', 200, { dateCollected: '2026-11-15' });
  const input = gpuRequest();
  assert.equal(recommendFromCriteria(input.parsed, input.request, fixture.options).recommendations[0].offer.price, 450);
});

test('duplicate preference conditions score once', (t) => {
  const fixture = createCatalogue(t);
  fixture.addProduct('psu', 'PSU', '750W', 90);
  const preference = condition('wattage', 'gte', 750, 'prefer 750 W or more');
  const input = checkedRequest('Find a PSU. I prefer 750 W or more.', 'PSU', null, [], [preference, preference]);
  const result = recommendFromCriteria(input.parsed, input.request, fixture.options);
  assert.equal(result.recommendations[0].score, 1);
  assert.equal(result.recommendations[0].maxScore, 1);
});

test('the package entry point preserves extraction and exports both recommendation functions', () => {
  const api = require('..');
  assert.equal(typeof api.extractCriteria, 'function');
  assert.equal(api.recommend, recommend);
  assert.equal(api.recommendFromCriteria, recommendFromCriteria);
});

test('expired offers still marked live produce an availability no-match', (t) => {
  const fixture = createCatalogue(t);
  fixture.addProduct('gpu', 'GPU', '12GB', 100);
  fixture.db.prepare("UPDATE price_offers SET date_collected = '2026-11-05'").run();
  const input = gpuRequest();
  const result = recommendFromCriteria(input.parsed, input.request, fixture.options);
  assert.equal(result.status, 'no_match');
  assert.equal(result.code, 'NO_ELIGIBLE_OFFERS');
  assert.match(result.message, /verified EUR offer checked within 7 days/);
  assert.equal(result.diagnostics.excludedOffers.stale, 1);
});

test('returns stable product-id order when score and price are equal', (t) => {
  const fixture = createCatalogue(t);
  fixture.addProduct('b', 'GPU', '12GB', 400);
  fixture.addProduct('a', 'GPU', '12GB', 400);
  const input = gpuRequest();
  assert.deepEqual(recommendFromCriteria(input.parsed, input.request, fixture.options).recommendations.map((row) => row.productId), ['a', 'b']);
});

test('an empty category returns an explicit no-match result', (t) => {
  const fixture = createCatalogue(t);
  const input = gpuRequest();
  const result = recommendFromCriteria(input.parsed, input.request, fixture.options);
  assert.equal(result.status, 'no_match');
  assert.match(result.message, /no GPU products/i);
});

test('a missing database returns an error without raw paths or SQL details', () => {
  const input = gpuRequest();
  const result = recommendFromCriteria(input.parsed, input.request, { dbPath: '/private/missing/secret.db' });
  assert.equal(result.code, 'DATABASE_UNAVAILABLE');
  assert.doesNotMatch(JSON.stringify(result), /private|secret|sqlite|SELECT/i);
});

test('an incompatible database schema returns an error without raw database details', (t) => {
  const fixture = createCatalogue(t);
  fixture.db.exec('DROP TABLE price_offers');
  const input = gpuRequest();
  const result = recommendFromCriteria(input.parsed, input.request, fixture.options);
  assert.equal(result.code, 'DATABASE_UNAVAILABLE');
  assert.doesNotMatch(JSON.stringify(result), /price_offers|SELECT|sqlite/i);
});

test('invalid criteria are rejected before catalogue access', () => {
  const input = gpuRequest();
  input.parsed.criteria.requirements[0].value = 16;
  const result = recommendFromCriteria(input.parsed, input.request, { dbPath: '/does/not/exist' });
  assert.equal(result.code, 'INVALID_CRITERIA');
  assert.equal(result.criteria, null);
});

test('invalid date configuration returns an explicit error', () => {
  const input = gpuRequest();
  const result = recommendFromCriteria(input.parsed, input.request, { asOfDate: '2026-02-30' });
  assert.equal(result.code, 'INVALID_DATE');
});

test('normal entry point connects extraction, SQLite search, filtering and ranking', async (t) => {
  const fixture = createCatalogue(t);
  fixture.addProduct('gpu', 'GPU', '12GB', 499);
  const input = gpuRequest();
  const { categoryEvidence, sortBy, ...criteria } = input.parsed.criteria;
  const result = await recommend(input.request, {
    ...fixture.options,
    fetchImpl: async () => new Response(JSON.stringify({
      done: true,
      message: { content: JSON.stringify({ reason: 'none', criteria }) },
    })),
  });
  assert.equal(result.status, 'matched');
  assert.equal(result.recommendations[0].productId, 'gpu');
  assert.equal(result.extraction.provider, 'ollama');
});

test('database bytes and checked input stay unchanged after recommendation', (t) => {
  const fixture = createCatalogue(t);
  fixture.addProduct('gpu', 'GPU', '12GB', 400);
  const input = gpuRequest();
  const original = structuredClone(input.parsed);
  const hash = () => crypto.createHash('sha256').update(fs.readFileSync(fixture.dbPath)).digest('hex');
  const before = hash();
  const result = recommendFromCriteria(input.parsed, input.request, fixture.options);
  assert.equal(result.status, 'matched');
  assert.equal(hash(), before);
  assert.deepEqual(input.parsed, original);
});
