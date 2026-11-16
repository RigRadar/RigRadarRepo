const { test } = require('node:test');
const assert = require('node:assert/strict');
const { validateCriteria } = require('../src/criteria');

const REQUEST = 'I need a graphics card with at least 12 GB of VRAM under €500.';

function candidate() {
  return {
    reason: 'none',
    criteria: {
      category: 'GPU',
      budget: { amount: 500, currency: 'EUR', inclusive: false, evidence: 'under €500' },
      requirements: [{ field: 'vramGb', operator: 'gte', value: 12, evidence: 'at least 12 GB of VRAM' }],
      preferences: [],
    },
  };
}

test('returns checked criteria without changing the model object', () => {
  const input = candidate();
  const original = structuredClone(input);
  const result = validateCriteria(input, REQUEST);
  assert.equal(result.status, 'ready');
  assert.equal(result.criteria.sortBy, 'price_asc');
  assert.equal(result.criteria.budget.inclusive, false);
  assert.deepEqual(input, original);
  result.criteria.requirements[0].value = 16;
  assert.deepEqual(input, original);
});

test('keeps a wattage preference separate from mandatory filters', () => {
  const result = validateCriteria({
    reason: 'none',
    criteria: {
      category: 'PSU',
      budget: { amount: 100, currency: 'EUR', inclusive: false, evidence: 'under €100' },
      requirements: [],
      preferences: [{ field: 'wattage', operator: 'gte', value: 750, evidence: 'prefer 750 W or more' }],
    },
  }, "I need a power supply under €100. I'd prefer 750 W or more.");
  assert.equal(result.status, 'ready');
  assert.deepEqual(result.criteria.requirements, []);
  assert.equal(result.criteria.preferences[0].value, 750);
});

test('accepts total RAM capacity from a two-stick kit', () => {
  const input = candidate();
  input.criteria.category = 'RAM';
  input.criteria.budget = null;
  input.criteria.requirements = [{ field: 'capacityGb', operator: 'eq', value: 32, evidence: '2 x 16 GB' }];
  assert.equal(validateCriteria(input, 'I need a 2 x 16 GB RAM kit.').status, 'ready');
  input.criteria.requirements[0].value = 16;
  assert.equal(validateCriteria(input, 'I need a 2 x 16 GB RAM kit.').status, 'error');
});

test('an approximate amount requires a firm budget before searching', () => {
  const input = candidate();
  input.criteria.budget.evidence = 'around €500';
  const result = validateCriteria(input, REQUEST.replace('under €500', 'around €500'));
  assert.equal(result.status, 'clarification_required');
  assert.equal(result.code, 'UNCLEAR_BUDGET');
});

test('an explicit foreign-currency budget asks for EUR without converting the amount', () => {
  const input = candidate();
  input.criteria.budget.evidence = 'under $500';
  const result = validateCriteria(input, REQUEST.replace('under €500', 'under $500'));
  assert.equal(result.status, 'clarification_required');
  assert.equal(result.code, 'UNSUPPORTED_CURRENCY');
  assert.equal(result.criteria.budget, null);
  assert.equal(input.criteria.budget.amount, 500);
});

test('accepts a normalized socket value grounded in the original wording', () => {
  const input = candidate();
  input.criteria.category = 'CPU';
  input.criteria.budget = null;
  input.criteria.requirements = [{ field: 'socket', operator: 'eq', value: 'LGA1700', evidence: 'LGA 1700' }];
  assert.equal(validateCriteria(input, 'Find a processor for LGA 1700.').status, 'ready');
  input.criteria.requirements[0].value = 'LGA170';
  assert.equal(validateCriteria(input, 'Find a processor for LGA 1700.').status, 'error');
});

test('retains known category and budget when ratings need clarification', () => {
  const input = candidate();
  input.reason = 'unsupported_rating';
  input.criteria.category = 'CPU';
  input.criteria.requirements = [];
  const result = validateCriteria(input, 'Find the best-rated CPU under €500.');
  assert.equal(result.status, 'clarification_required');
  assert.equal(result.criteria.budget.amount, 500);
  assert.match(result.message, /ratings.*unavailable/i);
  assert.match(result.message, /price.*specification/i);
});

for (const [name, change] of [
  ['unknown category', (value) => { value.criteria.category = 'SSD'; }],
  ['number represented as a string', (value) => { value.criteria.budget.amount = '500'; }],
  ['negative budget', (value) => { value.criteria.budget.amount = -500; }],
  ['zero budget', (value) => { value.criteria.budget.amount = 0; }],
  ['non-finite budget', (value) => { value.criteria.budget.amount = Infinity; }],
  ['unsafe budget', (value) => { value.criteria.budget.amount = 1e20; }],
  ['sub-cent budget', (value) => { value.criteria.budget.amount = 500.001; }],
  ['unsupported currency', (value) => { value.criteria.budget.currency = 'USD'; }],
  ['unknown preference field', (value) => { value.criteria.preferences = [{ field: 'brand', operator: 'eq', value: 'Nvidia', evidence: 'graphics card' }]; }],
  ['specification from the wrong category', (value) => { value.criteria.requirements[0].field = 'wattage'; }],
  ['unknown operator', (value) => { value.criteria.requirements[0].operator = 'approximately'; }],
  ['negative specification', (value) => { value.criteria.requirements[0].value = -12; }],
  ['fractional specification', (value) => { value.criteria.requirements[0].value = 12.5; }],
  ['non-finite specification', (value) => { value.criteria.requirements[0].value = NaN; }],
  ['additional model fields', (value) => { value.products = [{ price: 100 }]; }],
  ['additional nested fields', (value) => { value.criteria.sql = 'SELECT * FROM products'; }],
  ['missing required fields', (value) => { delete value.criteria.preferences; }],
  ['invented evidence', (value) => { value.criteria.requirements[0].evidence = 'at least 16 GB'; }],
  ['invented value', (value) => { value.criteria.requirements[0].value = 16; }],
  ['invented budget', (value) => { value.criteria.budget.amount = 400; }],
  ['category absent from the request', (value) => { value.criteria.category = 'CPU'; }],
  ['inclusive under-budget', (value) => { value.criteria.budget.inclusive = true; }],
]) {
  test(`rejects ${name}`, () => {
    const input = candidate();
    change(input);
    const result = validateCriteria(input, REQUEST);
    assert.equal(result.status, 'error');
    assert.equal(result.code, 'INVALID_MODEL_OUTPUT');
    assert.equal(result.criteria, null);
  });
}

test('rejects an exclusive up-to budget and accepts its inclusive equivalent', () => {
  const input = candidate();
  input.criteria.budget.evidence = 'up to €500';
  const request = REQUEST.replace('under €500', 'up to €500');
  assert.equal(validateCriteria(input, request).status, 'error');
  input.criteria.budget.inclusive = true;
  assert.equal(validateCriteria(input, request).status, 'ready');
});

test('asks for clarification when mandatory numerical constraints conflict', () => {
  const input = candidate();
  input.criteria.budget = null;
  input.criteria.requirements.push({ field: 'vramGb', operator: 'lt', value: 8, evidence: 'less than 8 GB' });
  const result = validateCriteria(input, `${REQUEST} It must also have less than 8 GB.`);
  assert.equal(result.status, 'clarification_required');
  assert.equal(result.code, 'CONFLICTING_REQUIREMENTS');
});

test('detects strict bounds with no possible value, including equal cutoffs', () => {
  const input = candidate();
  input.criteria.requirements.push({ field: 'vramGb', operator: 'lt', value: 12, evidence: 'less than 12 GB' });
  const result = validateCriteria(input, `${REQUEST} It must have less than 12 GB.`);
  assert.equal(result.status, 'clarification_required');
});

test('accepts compatible repeated constraints', () => {
  const input = candidate();
  input.criteria.requirements.push({ field: 'vramGb', operator: 'lte', value: 16, evidence: 'at most 16 GB' });
  assert.equal(validateCriteria(input, `${REQUEST} At most 16 GB.`).status, 'ready');
});

test('detects a gap with no possible integer specification', () => {
  const input = candidate();
  input.criteria.requirements = [
    { field: 'vramGb', operator: 'gt', value: 12, evidence: 'more than 12 GB' },
    { field: 'vramGb', operator: 'lt', value: 13, evidence: 'less than 13 GB' },
  ];
  const result = validateCriteria(input, `${REQUEST} More than 12 GB and less than 13 GB.`);
  assert.equal(result.code, 'CONFLICTING_REQUIREMENTS');
});

test('a budget number cannot be reused as an invented specification', () => {
  const input = candidate();
  input.criteria.requirements[0] = { field: 'vramGb', operator: 'eq', value: 500, evidence: REQUEST };
  assert.equal(validateCriteria(input, REQUEST).status, 'error');
});

test('a stated preference cannot become a mandatory requirement', () => {
  const input = candidate();
  input.criteria.requirements[0].evidence = 'prefer at least 12 GB of VRAM';
  assert.equal(validateCriteria(input, REQUEST.replace('at least', 'prefer at least')).status, 'error');
});

test('recognizes a plural category name', () => {
  const input = candidate();
  assert.equal(validateCriteria(input, REQUEST.replace('a graphics card', 'graphics cards')).status, 'ready');
});

test('a ready result must contain a supported category', () => {
  const input = candidate();
  input.criteria.category = null;
  input.criteria.requirements = [];
  assert.equal(validateCriteria(input, REQUEST).status, 'error');
});

test('a category reported as ambiguous is cleared before asking the user', () => {
  const input = candidate();
  input.reason = 'ambiguous_category';
  input.criteria.category = 'RAM';
  input.criteria.budget = null;
  input.criteria.requirements = [];
  const result = validateCriteria(input, 'I need more memory.');
  assert.equal(result.status, 'clarification_required');
  assert.equal(result.criteria.category, null);
  assert.equal(result.criteria.categoryEvidence, null);
});

test('unsupported or unclear requests cannot contain unvalidated conditions', () => {
  const input = candidate();
  input.reason = 'unsupported_category';
  input.criteria.category = null;
  assert.equal(validateCriteria(input, REQUEST).status, 'error');
});
