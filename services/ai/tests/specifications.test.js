const { test } = require('node:test');
const assert = require('node:assert/strict');
const { extractSpecifications } = require('../src/specifications');

for (const [category, specs, name, field, expected] of [
  ['CPU', 'AM5, 8-Core / 16-Thread', 'Example CPU', 'socket', 'AM5'],
  ['CPU', 'Socket AM4; 6 cores', 'Example CPU', 'socket', 'AM4'],
  ['CPU', 'LGA 1700, 14-Core', 'Example CPU', 'socket', 'LGA1700'],
  ['CPU', 'sTR5; 16 cores', 'Example CPU', 'socket', 'sTR5'],
  ['CPU', '1700', 'Example CPU', 'socket', null],
  ['CPU', 'AM4 or AM5', 'Example CPU', 'socket', null],
  ['Motherboard', 'AM5 (DDR5), ATX', 'Example board', 'socket', 'AM5'],
  ['Motherboard', 'LGA1851, 128 GB DIMM', 'Example board', 'socket', 'LGA1851'],
  ['GPU', '12GB GDDR6X', 'RTX 4070', 'vramGb', 12],
  ['GPU', '96 GB; GDDR7', 'Example GPU', 'vramGb', 96],
  ['GPU', 'GeForce RTX 5080', 'Example GPU', 'vramGb', null],
  ['GPU', '8 GB or 16 GB', 'Example GPU', 'vramGb', null],
  ['GPU', '1.5GB GDDR3', 'Example GPU', 'vramGb', null],
  ['GPU', '0GB', 'Example GPU', 'vramGb', null],
  ['PSU', '750W 80+ Gold', 'Example PSU', 'wattage', 750],
  ['PSU', '850 Watt; ATX', 'Example PSU', 'wattage', 850],
  ['PSU', '750; ATX', 'Example 750W PSU', 'wattage', 750],
  ['PSU', '750; ATX', 'Example PSU', 'wattage', null],
  ['PSU', '750 W', 'Example 850W PSU', 'wattage', null],
  ['PSU', '750.5W', 'Example PSU', 'wattage', null],
  ['RAM', '32GB (2x16GB) 6000MHz', 'Example RAM', 'capacityGb', 32],
  ['RAM', '16GB; DDR5', 'Example 2x16GB RAM', 'capacityGb', 32],
  ['RAM', '32 GB; DDR5; DIMM', 'Example RAM', 'capacityGb', 32],
  ['RAM', '16 GB; DDR4', 'Example 32 GB RAM', 'capacityGb', null],
  ['RAM', 'DDR5 6000MHz', 'Example RAM', 'capacityGb', null],
  ['RAM', '-16GB DDR5', 'Example RAM', 'capacityGb', null],
  ['RAM', '0x16GB', 'Example RAM', 'capacityGb', null],
  ['RAM', '16GB (1x16GB)', 'Example 2x8GB RAM', 'capacityGb', 16],
]) {
  test(`extracts ${category} ${field} from ${specs} / ${name}`, () => {
    const result = extractSpecifications({ category, specs, name });
    assert.equal(result.values[field], expected);
    assert.equal(result.excludedReason, null);
    assert.equal(result.evidence.specs, specs);
    assert.equal(result.evidence.name, name);
  });
}

for (const name of ['USB Flash Drive 32GB', 'Verbatim Micro SDXC Card 32GB', 'Verbatim SDHC 16 GB']) {
  test(`excludes misclassified storage: ${name}`, () => {
    const result = extractSpecifications({ category: 'RAM', specs: '32 GB', name });
    assert.equal(result.values.capacityGb, null);
    assert.ok(result.excludedReason);
  });
}
