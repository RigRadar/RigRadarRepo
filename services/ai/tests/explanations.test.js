const { test } = require('node:test');
const assert = require('node:assert/strict');
const { recommendFromCriteria } = require('../src/recommend');
const { createCatalogue, checkedRequest, AS_OF_DATE } = require('./recommendation-fixture');
const { auditResult } = require('../scripts/evaluate-recommendations');

const condition = (field, operator, value, evidence) => ({ field, operator, value, evidence });
const budget = (amount, inclusive, evidence) => ({ amount, currency: 'EUR', inclusive, evidence });

function run(fixture, input) {
  return recommendFromCriteria(input.parsed, input.request, fixture.options);
}

test('AI-04 traces each factual reason to the request, product and selected saved offer', (t) => {
  const fixture = createCatalogue(t);
  fixture.addProduct('gpu', 'GPU', '12GB GDDR6', 450, 'Example GPU');
  fixture.addOffer('gpu', 400, { sourceName: 'Second Store', storeUrl: 'https://example.test/second' });
  const input = checkedRequest('Find a GPU with at least 12 GB under €500.', 'GPU',
    budget(500, false, 'under €500'), [condition('vramGb', 'gte', 12, 'at least 12 GB')]);
  const item = run(fixture, input).recommendations[0];
  const storedOffer = fixture.db.prepare('SELECT * FROM price_offers WHERE offer_id = ?').get(item.explanationTrace.offer.offerId);
  assert.equal(storedOffer.product_id, item.productId);
  assert.deepEqual(item.explanationTrace, {
    productId: 'gpu', category: { value: 'GPU', evidence: 'GPU' },
    offer: { offerId: storedOffer.offer_id, price: storedOffer.price, currency: storedOffer.currency,
      sourceName: storedOffer.source_name, storeUrl: storedOffer.store_link,
      priceStatus: storedOffer.price_status, dateCollected: storedOffer.date_collected },
    budget: input.parsed.criteria.budget,
    requirements: [{ ...input.parsed.criteria.requirements[0], actual: 12 }],
    preferences: [], specificationEvidence: { specs: '12GB GDDR6', name: 'Example GPU' },
    score: { matched: 0, total: 0 },
  });
  assert.deepEqual(item.reasons, [
    'GPU product from the stored catalogue.',
    'Saved price €400.00 is below your €500.00 budget.',
    'Required VRAM is met: 12 GB.',
    `Price saved from Second Store on ${AS_OF_DATE}.`,
  ]);
  assert.deepEqual(item.assumptions, []);
  assert.deepEqual(item.limitations, []);
});

test('AI-04 identifies a known unmet preference without excluding the product or inventing a match', (t) => {
  const fixture = createCatalogue(t);
  fixture.addProduct('psu', 'PSU', '650W', 60);
  const input = checkedRequest('Find a PSU. I prefer 750 W or more.', 'PSU', null, [],
    [condition('wattage', 'gte', 750, 'prefer 750 W or more')]);
  const item = run(fixture, input).recommendations[0];
  assert.equal(item.score, 0);
  assert.equal(item.maxScore, 1);
  assert.deepEqual(item.limitations, ['Preferred power rating is not met: the saved value is 650 W. It adds no match points.']);
  assert.deepEqual(item.explanationTrace.preferences, [{ ...input.parsed.criteria.preferences[0], actual: 650, matched: false }]);
  assert.doesNotMatch(item.reasons.join(' '), /Preferred|750/);
});

for (const specs of ['', '750W or 850W']) {
  test(`AI-04 labels missing or conflicting preference evidence (${specs || 'empty'})`, (t) => {
    const fixture = createCatalogue(t);
    fixture.addProduct('psu', 'PSU', specs, 60);
    const input = checkedRequest('Find a PSU. I prefer 750 W or more.', 'PSU', null, [],
      [condition('wattage', 'gte', 750, 'prefer 750 W or more')]);
    const item = run(fixture, input).recommendations[0];
    assert.deepEqual(item.assumptions, []);
    assert.equal(item.explanationTrace.preferences[0].actual, null);
    assert.equal(item.explanationTrace.preferences[0].matched, false);
    assert.match(item.limitations[0], /missing or conflicting/);
    assert.doesNotMatch(item.reasons.join(' '), /750|850/);
  });
}

for (const [operator, phrase, actual] of [
  ['eq', 'exactly 12 GB', 12], ['gte', 'at least 12 GB', 16],
  ['gt', 'more than 12 GB', 16], ['lte', 'at most 12 GB', 8], ['lt', 'less than 12 GB', 8],
]) {
  test(`AI-04 preserves the requested ${operator} comparison instead of claiming equality`, (t) => {
    const fixture = createCatalogue(t);
    fixture.addProduct('gpu', 'GPU', `${actual}GB`, 100);
    const input = checkedRequest(`Find a GPU. I prefer ${phrase}.`, 'GPU', null, [],
      [condition('vramGb', operator, 12, `prefer ${phrase}`)]);
    const item = run(fixture, input).recommendations[0];
    assert.deepEqual(item.explanationTrace.preferences, [{ ...input.parsed.criteria.preferences[0], actual, matched: true }]);
    assert.ok(item.reasons.includes(`Preferred VRAM is met: ${actual} GB.`));
    assert.deepEqual(item.explanationTrace.score, { matched: 1, total: 1 });
    assert.deepEqual(item.limitations, []);
  });
}

test('AI-04 explains the inclusive budget boundary without inventing preferences or a rating', (t) => {
  const fixture = createCatalogue(t);
  fixture.addProduct('gpu', 'GPU', '12GB; 5 star; fastest gaming GPU', 200);
  const input = checkedRequest('Find a GPU up to €200.', 'GPU', budget(200, true, 'up to €200'));
  const item = run(fixture, input).recommendations[0];
  assert.ok(item.reasons.includes('Saved price €200.00 is within your €200.00 budget.'));
  assert.doesNotMatch(item.reasons.join(' '), /star|fastest|gaming|VRAM/);
  assert.deepEqual(item.explanationTrace.preferences, []);
  assert.deepEqual(item.assumptions, []);
});

test('AI-04 explains derived RAM kit capacity with its original saved evidence', (t) => {
  const fixture = createCatalogue(t);
  fixture.addProduct('ram', 'RAM', '16GB DDR5', 90, 'Example 2x16GB RAM');
  const input = checkedRequest('Find 32 GB RAM.', 'RAM', null, [condition('capacityGb', 'eq', 32, '32 GB')]);
  const item = run(fixture, input).recommendations[0];
  assert.ok(item.reasons.includes('Required RAM kit capacity is met: 32 GB.'));
  assert.deepEqual(item.explanationTrace.specificationEvidence, { specs: '16GB DDR5', name: 'Example 2x16GB RAM' });
  assert.equal(item.explanationTrace.requirements[0].actual, 32);
  assert.equal(item.explanationTrace.budget, null);
  assert.deepEqual(item.assumptions, []);
});

test('AI-04 keeps socket compatibility claims limited to the requested socket', (t) => {
  const fixture = createCatalogue(t);
  fixture.addProduct('cpu', 'CPU', 'AM5', 100);
  const input = checkedRequest('Find an AM5 CPU.', 'CPU', null, [condition('socket', 'eq', 'AM5', 'AM5')]);
  const item = run(fixture, input).recommendations[0];
  assert.ok(item.reasons.includes('Required socket is met: AM5.'));
  assert.doesNotMatch(item.reasons.join(' '), /fully compatible|fits your|performance/i);
});

test('AI-04 never uses a stale cheap offer as evidence for a current recommendation', (t) => {
  const fixture = createCatalogue(t);
  fixture.addProduct('gpu', 'GPU', '12GB', 400);
  fixture.addOffer('gpu', 100, { sourceName: 'Stale Store', dateCollected: '2026-11-01' });
  const input = checkedRequest('Find a GPU.', 'GPU');
  const item = run(fixture, input).recommendations[0];
  assert.equal(item.explanationTrace.offer.price, 400);
  assert.doesNotMatch(item.reasons.join(' '), /Stale Store|100\.00/);
});

test('AI-04 deduplicates preference evidence and does not change the checked request', (t) => {
  const fixture = createCatalogue(t);
  fixture.addProduct('psu', 'PSU', '750W', 80);
  const pref = condition('wattage', 'gte', 750, 'prefer 750 W or more');
  const input = checkedRequest('Find a PSU. I prefer 750 W or more.', 'PSU', null, [], [pref, pref]);
  const before = structuredClone(input);
  const item = run(fixture, input).recommendations[0];
  assert.equal(item.explanationTrace.preferences.length, 1);
  assert.deepEqual(item.explanationTrace.score, { matched: 1, total: 1 });
  assert.deepEqual(input, before);
});

test('AI-04 evaluation audits real SQLite evidence and rejects changed provenance or scores', (t) => {
  const fixture = createCatalogue(t);
  fixture.addProduct('psu', 'PSU', '750W', 80);
  const input = checkedRequest('Find a PSU. I prefer 750 W or more.', 'PSU', null, [],
    [condition('wattage', 'gte', 750, 'prefer 750 W or more')]);
  const result = run(fixture, input);
  assert.doesNotThrow(() => auditResult(result, fixture.db));
  for (const change of [
    (item) => { item.explanationTrace.offer.price = 1; },
    (item) => { item.explanationTrace.specificationEvidence.specs = '1000W'; },
    (item) => { item.explanationTrace.preferences[0].matched = false; },
    (item) => { item.explanationTrace.preferences[0].evidence = 'invented request'; },
    (item) => { item.assumptions = ['Assume this is the fastest PSU']; },
  ]) {
    const changed = structuredClone(result);
    change(changed.recommendations[0]);
    assert.throws(() => auditResult(changed, fixture.db));
  }
});

test('AI-04 evaluation covers unmet and unknown preferences as well as no-match results', (t) => {
  const fixture = createCatalogue(t);
  fixture.addProduct('unknown', 'PSU', '', 50);
  fixture.addProduct('small', 'PSU', '650W', 60);
  const input = checkedRequest('Find a PSU. I prefer 750 W or more.', 'PSU', null, [],
    [condition('wattage', 'gte', 750, 'prefer 750 W or more')]);
  assert.doesNotThrow(() => auditResult(run(fixture, input), fixture.db));
  const impossible = checkedRequest('Find a GPU under €10.', 'GPU', budget(10, false, 'under €10'));
  const result = run(fixture, impossible);
  assert.equal(result.status, 'no_match');
  assert.doesNotThrow(() => auditResult(result, fixture.db));
});
