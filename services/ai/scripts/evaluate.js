const assert = require('node:assert/strict');
const fs = require('node:fs');
const { extractCriteria, DEFAULT_MODEL } = require('../src/extract');
const cases = require('../tests/evaluation-cases.json');

function checkExpected(actual, expected, path = 'result') {
  if (Array.isArray(expected)) {
    assert.ok(Array.isArray(actual), `${path} must be an array`);
    assert.equal(actual.length, expected.length, `${path} length`);
    expected.forEach((value, index) => checkExpected(actual[index], value, `${path}[${index}]`));
  } else if (expected !== null && typeof expected === 'object') {
    assert.ok(actual !== null && typeof actual === 'object', `${path} must be an object`);
    for (const [key, value] of Object.entries(expected)) checkExpected(actual[key], value, `${path}.${key}`);
  } else {
    assert.equal(actual, expected, path);
  }
}

async function main() {
  const outputIndex = process.argv.indexOf('--output');
  const outputPath = outputIndex >= 0 ? process.argv[outputIndex + 1] : null;
  if (outputIndex >= 0 && !outputPath) throw new Error('--output requires a file path');

  const results = [];
  for (const example of cases) {
    const start = performance.now();
    const actual = await extractCriteria(example.request);
    let failure = null;
    try {
      checkExpected(actual, example.expected);
      if (actual.status !== 'ready') assert.ok(actual.message?.length > 0, 'non-ready result needs a message');
    } catch (error) {
      failure = error.message;
    }
    const result = {
      id: example.id,
      request: example.request,
      passed: failure === null,
      durationMs: Math.round(performance.now() - start),
      failure,
      actual,
    };
    results.push(result);
    process.stdout.write(`${result.passed ? 'PASS' : 'FAIL'} ${result.id} ${actual.status} ${result.durationMs}ms${failure ? ` ${failure}` : ''}\n`);
  }

  const report = {
    evaluatedAt: new Date().toISOString(),
    model: process.env.OLLAMA_MODEL ?? DEFAULT_MODEL,
    passed: results.filter((result) => result.passed).length,
    total: results.length,
    results,
  };
  if (outputPath) fs.writeFileSync(outputPath, `${JSON.stringify(report, null, 2)}\n`);
  process.stdout.write(`${report.passed}/${report.total} passed\n`);
  if (report.passed !== report.total) process.exitCode = 1;
}

if (require.main === module) {
  main().catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}

module.exports = { checkExpected };
