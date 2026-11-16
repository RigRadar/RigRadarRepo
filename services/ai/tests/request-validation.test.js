const { test } = require('node:test');
const assert = require('node:assert/strict');
const { validateCriteria } = require('../src/criteria');
const { recommend, recommendFromCriteria } = require('../src/recommend');
const { createCatalogue } = require('./recommendation-fixture');

function candidate(category = 'GPU', requirements = [], preferences = [], budget = null) {
  return { reason: 'none', criteria: { category, budget, requirements, preferences } };
}

function condition(operator = 'gte', evidence = 'at least 12 GB') {
  return { field: 'vramGb', operator, value: 12, evidence };
}

function budget(amount = 500, inclusive = false, evidence = 'under €500') {
  return { amount, inclusive, evidence, currency: 'EUR' };
}

const invalidCases = [
  ['reversed minimum', 'Find a GPU with at least 12 GB.', candidate('GPU', [condition('lte')])],
  ['reversed maximum', 'Find a GPU with no more than 12 GB.', candidate('GPU', [condition('gte', 'no more than 12 GB')])],
  ['strict boundary made inclusive', 'Find a GPU with more than 12 GB.', candidate('GPU', [condition('gte', 'more than 12 GB')])],
  ['exact value weakened', 'Find a GPU with exactly 12 GB.', candidate('GPU', [condition('gte', 'exactly 12 GB')])],
  ['comparison removed from evidence', 'Find a GPU with at least 12 GB.', candidate('GPU', [condition('eq', '12 GB')])],
  ['dropped budget', 'Find a GPU under €500.', candidate()],
  ['dropped budget without currency', 'Find a GPU under 500.', candidate()],
  ['dropped budget with currency after the amount', 'Find a GPU for 500 euros.', candidate()],
  ['one of two budget amounts omitted', 'Find a GPU under €400 or €500.', candidate('GPU', [], [], budget())],
  ['dropped specification', 'Find a GPU with at least 12 GB.', candidate()],
  ['dropped second specification', 'Find a GPU with at least 12 GB and at most 16 GB.', candidate('GPU', [condition()])],
  ['mandatory condition made optional', 'Find a GPU with at least 12 GB.', candidate('GPU', [], [condition()])],
  ['preference made mandatory', 'Find a GPU. I prefer at least 12 GB.', candidate('GPU', [condition()])],
  ['preference lost', 'Find a GPU. I prefer at least 12 GB.', candidate()],
  ['owned part selected', 'I have an AM5 motherboard and need a CPU.', candidate('Motherboard', [{ field: 'socket', operator: 'eq', value: 'AM5', evidence: 'AM5' }])],
  ['owned part in preceding sentence selected', 'I own a motherboard. Find a CPU.', candidate('Motherboard')],
  ['compatibility context selected', 'Find a CPU for an AM5 motherboard.', candidate('Motherboard', [{ field: 'socket', operator: 'eq', value: 'AM5', evidence: 'AM5' }])],
  ['GB reused as a budget', 'Find a GPU with 32 GB.', candidate('GPU', [], [], budget(32, true, '32 GB'))],
  ['W reused as a budget', 'Find a PSU with 750 W.', candidate('PSU', [], [], budget(750, true, '750 W'))],
  ['negated socket accepted', 'Find a CPU, not AM4.', candidate('CPU', [{ field: 'socket', operator: 'eq', value: 'AM4', evidence: 'AM4' }])],
  ['socket exclusion accepted', 'Find a CPU for anything but AM4.', candidate('CPU', [{ field: 'socket', operator: 'eq', value: 'AM4', evidence: 'AM4' }])],
  ['socket exclusion after its value accepted', 'Find a CPU. AM4 is not allowed.', candidate('CPU', [{ field: 'socket', operator: 'eq', value: 'AM4', evidence: 'AM4' }])],
  ['negated VRAM accepted', 'Find a GPU without 12 GB.', candidate('GPU', [condition('eq', '12 GB')])],
  ['negated category selected', 'Find a CPU, not a GPU.', candidate('GPU')],
  ['category exclusion after its name accepted', 'Find a CPU. A GPU is not wanted.', candidate('GPU')],
  ['fractional specification dropped', 'Find a GPU with 12.5 GB.', candidate()],
  ['part of a range treated as an exact value', 'Find a GPU with between 8 and 12 GB.', candidate('GPU', [condition('eq', '12 GB')])],
  ['absent budget invented from a model number', 'Find a GPU RTX 500.', candidate('GPU', [], [], budget(500, true, '500'))],
];

for (const [name, request, output] of invalidCases) {
  test(`validation blocks ${name}`, () => {
    const result = validateCriteria(output, request);
    assert.notEqual(result.status, 'ready');
  });

  test(`normal recommendation entry point blocks ${name}`, async (t) => {
    const fixture = createCatalogue(t);
    fixture.addProduct('cheap-small-gpu', 'GPU', '8 GB', 50);
    fixture.addProduct('expensive-gpu', 'GPU', '24 GB', 600);
    fixture.addProduct('am4-cpu', 'CPU', 'AM4', 80);
    fixture.addProduct('owned-board', 'Motherboard', 'AM5', 70);
    fixture.addProduct('small-psu', 'PSU', '450 W', 40);
    const result = await recommend(request, {
      ...fixture.options,
      fetchImpl: async () => new Response(JSON.stringify({ done: true, message: { content: JSON.stringify(output) } })),
    });
    assert.notEqual(result.status, 'matched');
    assert.notEqual(result.status, 'no_match');
    assert.deepEqual(result.recommendations, []);
  });
}

test('criteria handoff revalidates comparison meaning before reading the catalogue', () => {
  const output = candidate('GPU', [condition('lte')]);
  const result = recommendFromCriteria({ status: 'ready', criteria: { ...output.criteria, sortBy: 'price_asc' } },
    'Find a GPU with at least 12 GB.', { dbPath: '/missing/catalogue.db' });
  assert.equal(result.code, 'INVALID_CRITERIA');
});

for (const [wording, operator] of [
  ['at least 12 GB', 'gte'], ['no less than 12 GB', 'gte'], ['not less than 12 GB', 'gte'],
  ['more than 12 GB', 'gt'], ['above 12 GB', 'gt'], ['over 12 GB', 'gt'],
  ['at most 12 GB', 'lte'], ['no more than 12 GB', 'lte'], ['not more than 12 GB', 'lte'],
  ['up to 12 GB', 'lte'], ['below 12 GB', 'lt'], ['less than 12 GB', 'lt'],
  ['12 GB or more', 'gte'], ['12 GB or less', 'lte'], ['exactly 12 GB', 'eq'],
  ['>=12 GB', 'gte'], ['<=12 GB', 'lte'], ['>12 GB', 'gt'], ['<12 GB', 'lt'],
  ['greater than or equal to 12 GB', 'gte'], ['less than or equal to 12 GB', 'lte'],
]) {
  test(`preserves a supported comparison in ${wording}`, () => {
    const output = candidate('GPU', [condition(operator, wording)]);
    assert.equal(validateCriteria(output, `Find a GPU with ${wording}.`).status, 'ready');
  });
}

for (const [request, output] of [
  ['Find a GPU for €500 or less.', candidate('GPU', [], [], budget(500, true, '€500 or less'))],
  ['Find a GPU for under 500 EUR.', candidate('GPU', [], [], budget(500, false, 'under 500 EUR'))],
  ['Find a GPU under 500.', candidate('GPU', [], [], budget(500, false, 'under 500'))],
  ['Find a GPU for 500.', candidate('GPU', [], [], budget(500, true, 'for 500'))],
  ['Find a GPU up to EUR 500.', candidate('GPU', [], [], budget(500, true, 'up to EUR 500'))],
  ['Find a GPU under €1,500.', candidate('GPU', [], [], budget(1500, false, 'under €1,500'))],
  ['Find a GPU under €399,99.', candidate('GPU', [], [], budget(399.99, false, 'under €399,99'))],
  ['Find a CPU for my LGA 1700 motherboard.', candidate('CPU', [{ field: 'socket', operator: 'eq', value: 'LGA1700', evidence: 'LGA 1700' }])],
  ['I own an AM5 motherboard. Find a CPU.', candidate('CPU', [{ field: 'socket', operator: 'eq', value: 'AM5', evidence: 'AM5' }])],
  ['I own an AM5 motherboard and am looking for a CPU.', candidate('CPU', [{ field: 'socket', operator: 'eq', value: 'AM5', evidence: 'AM5' }])],
  ['Find a CPU for an AM5 motherboard.', candidate('CPU', [{ field: 'socket', operator: 'eq', value: 'AM5', evidence: 'AM5' }])],
  ['I am looking for an AM5 motherboard.', candidate('Motherboard', [{ field: 'socket', operator: 'eq', value: 'AM5', evidence: 'AM5' }])],
  ['Find a CPU, not a GPU.', candidate('CPU')],
  ['Find a CPU. A GPU is not wanted.', candidate('CPU')],
  ['Find a RAM kit of 2 x 16 GB.', candidate('RAM', [{ field: 'capacityGb', operator: 'eq', value: 32, evidence: '2 x 16 GB' }])],
  ['Find a PSU. I prefer 750 W or more.', candidate('PSU', [], [{ field: 'wattage', operator: 'gte', value: 750, evidence: '750 W or more' }])],
  ['Find a GPU. I prefer at least 12 GB, but it must have at most 16 GB.', candidate('GPU', [{ field: 'vramGb', operator: 'lte', value: 16, evidence: 'at most 16 GB' }], [condition()])],
  ['I have 32 GB RAM and need a GPU with at least 12 GB of VRAM.', candidate('GPU', [condition()])],
  ['Find a GPU with at least 12 GB of VRAM for a PC with 32 GB RAM.', candidate('GPU', [condition()])],
]) {
  test(`preserves valid request ${request}`, () => {
    assert.equal(validateCriteria(output, request).status, 'ready');
  });
}

test('a wattage preference changes order while leaving a cheaper eligible PSU available', async (t) => {
  const fixture = createCatalogue(t);
  fixture.addProduct('preferred', 'PSU', '750 W', 90);
  fixture.addProduct('cheaper', 'PSU', '650 W', 60);
  fixture.addProduct('cutoff', 'PSU', '850 W', 100);
  const output = candidate('PSU', [], [{ field: 'wattage', operator: 'gte', value: 750, evidence: '750 W or more' }],
    budget(100, false, 'under €100'));
  const result = await recommend('Find a PSU under €100. I prefer 750 W or more.', {
    ...fixture.options,
    fetchImpl: async () => new Response(JSON.stringify({ done: true, message: { content: JSON.stringify(output) } })),
  });
  assert.equal(result.status, 'matched');
  assert.deepEqual(result.recommendations.map((row) => row.productId), ['preferred', 'cheaper']);
});

for (const [request, code] of [
  ['Find a GPU under $500.', 'UNSUPPORTED_CURRENCY'],
  ['Find a GPU under £500.', 'UNSUPPORTED_CURRENCY'],
  ['Find a GPU around €500.', 'UNCLEAR_BUDGET'],
  ['Find a GPU, not under €500.', 'UNCLEAR_BUDGET'],
  ['Find a GPU without 12 GB.', 'UNSUPPORTED_SPECIFICATION'],
  ['Find 32 GB RAM, and it must be DDR5.', 'UNSUPPORTED_SPECIFICATION'],
]) {
  test(`an omitted unsupported or unclear limit prevents search for ${request}`, () => {
    const category = request.includes('RAM') ? 'RAM' : 'GPU';
    const result = validateCriteria(candidate(category), request);
    assert.equal(result.status, 'clarification_required');
    assert.equal(result.code, code);
  });
}

test('a system-RAM value cannot be used as an invented VRAM requirement', () => {
  const output = candidate('GPU', [{ field: 'vramGb', operator: 'eq', value: 32, evidence: '32 GB' }]);
  const result = validateCriteria(output, 'Find a GPU for my PC with 32 GB RAM.');
  assert.equal(result.status, 'error');
});

test('correct criteria exclude the 8 GB GPU, an unknown VRAM value and the exact budget cutoff', async (t) => {
  const fixture = createCatalogue(t);
  fixture.addProduct('too-small', 'GPU', '8 GB', 50);
  fixture.addProduct('unknown', 'GPU', '', 60);
  fixture.addProduct('valid', 'GPU', '12 GB', 499);
  fixture.addProduct('cutoff', 'GPU', '12 GB', 500);
  const output = candidate('GPU', [condition()], [], budget());
  const result = await recommend('Find a GPU with at least 12 GB under €500.', {
    ...fixture.options,
    fetchImpl: async () => new Response(JSON.stringify({ done: true, message: { content: JSON.stringify(output) } })),
  });
  assert.equal(result.status, 'matched');
  assert.deepEqual(result.recommendations.map((row) => row.productId), ['valid']);
});
