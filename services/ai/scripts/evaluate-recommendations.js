const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { recommend, recommendFromCriteria } = require('../src/recommend');
const { DEFAULT_MODEL } = require('../src/extract');
const { dateValue } = require('../src/catalogue');
const { checkExpected } = require('./evaluate');
const cases = require('../tests/evaluation-cases.json');

function verifyCondition(actual, condition) {
  assert.notEqual(actual, null, `${condition.field} must be known`);
  switch (condition.operator) {
    case 'eq': assert.equal(actual, condition.value); break;
    case 'gte': assert.ok(actual >= condition.value); break;
    case 'gt': assert.ok(actual > condition.value); break;
    case 'lte': assert.ok(actual <= condition.value); break;
    case 'lt': assert.ok(actual < condition.value); break;
    default: assert.fail('Unknown condition operator');
  }
}

function verifyStoredSpecification(product, field, value) {
  if (value === null || value === undefined) return;
  const text = `${product.specs ?? ''}\n${product.name}`.normalize('NFKC');
  if (field === 'socket') {
    assert.ok(text.replace(/\s/g, '').toLowerCase().includes(value.toLowerCase()));
    return;
  }
  const source = field === 'vramGb' ? (product.specs ?? '') : text;
  const unit = field === 'wattage' ? '(?:W|watts?)' : 'GB';
  const values = Array.from(source.matchAll(new RegExp(`\\b(\\d+)\\s*${unit}\\b`, 'gi')), (match) => Number(match[1]));
  if (field === 'capacityGb') {
    for (const match of source.matchAll(/\b(\d+)\s*[x×]\s*(\d+)\s*GB\b/gi)) {
      values.push(Number(match[1]) * Number(match[2]));
    }
  }
  assert.ok(values.includes(value), `${field}=${value} needs stored evidence`);
}

function auditResult(result, db) {
  if (result.status !== 'matched') {
    assert.deepEqual(result.recommendations, []);
    assert.ok(result.message?.length > 0);
    return;
  }

  assert.ok(result.recommendations.length > 0);
  const seen = new Set();
  let previous = null;
  for (const recommendation of result.recommendations) {
    assert.ok(!seen.has(recommendation.productId), 'A product must occur once');
    seen.add(recommendation.productId);
    const product = db.prepare('SELECT * FROM products WHERE product_id = ?').get(recommendation.productId);
    const offer = db.prepare('SELECT * FROM price_offers WHERE offer_id = ?').get(recommendation.offer.offerId);
    assert.ok(product && offer, 'The product and offer must exist in SQLite');
    assert.equal(product.category, result.criteria.category);
    assert.equal(product.name, recommendation.name);
    assert.equal(offer.product_id, recommendation.productId);
    assert.equal(offer.price, recommendation.offer.price);
    assert.equal(offer.source_name, recommendation.offer.sourceName);
    assert.equal(offer.store_link, recommendation.offer.storeUrl);
    assert.equal(offer.date_collected, recommendation.offer.dateCollected);
    assert.equal(offer.currency, 'EUR');
    assert.equal(offer.price_status, 'live');
    const age = (Date.parse(result.asOfDate) - Date.parse(offer.date_collected)) / 86400000;
    assert.ok(age >= 0 && age <= 7, 'A returned offer must be within the freshness window');

    if (result.criteria.budget !== null) {
      const price = Math.round(offer.price * 100);
      const maximum = Math.round(result.criteria.budget.amount * 100);
      assert.ok(result.criteria.budget.inclusive ? price <= maximum : price < maximum);
    }
    for (const [field, value] of Object.entries(recommendation.specifications)) {
      verifyStoredSpecification(product, field, value);
    }
    for (const condition of result.criteria.requirements) {
      verifyCondition(recommendation.specifications[condition.field], condition);
    }
    assert.equal(recommendation.score, recommendation.matchedPreferences.length);
    assert.equal(recommendation.maxScore,
      recommendation.matchedPreferences.length + recommendation.unmatchedPreferences.length);
    const trace = recommendation.explanationTrace;
    assert.ok(trace, 'Every recommendation needs an explanation trace');
    assert.equal(trace.productId, product.product_id);
    assert.deepEqual(trace.category, { value: product.category, evidence: result.criteria.categoryEvidence });
    assert.deepEqual(trace.offer, recommendation.offer);
    assert.deepEqual(trace.budget, result.criteria.budget);
    assert.deepEqual(trace.specificationEvidence, {
      specs: (product.specs ?? '').normalize('NFKC'), name: product.name.normalize('NFKC'),
    });
    assert.deepEqual(trace.requirements, result.criteria.requirements.map((condition) => ({
      ...condition, actual: recommendation.specifications[condition.field] ?? null,
    })));
    const uniquePreferences = [...new Map(result.criteria.preferences.map((condition) => [
      `${condition.field}:${condition.operator}:${condition.value}`, condition,
    ])).values()];
    assert.equal(trace.preferences.length, uniquePreferences.length);
    for (const condition of uniquePreferences) {
      const evidence = trace.preferences.find((entry) => entry.field === condition.field
        && entry.operator === condition.operator && entry.value === condition.value);
      assert.ok(evidence, 'Each requested preference needs evidence');
      assert.equal(evidence.evidence, condition.evidence);
      assert.equal(evidence.actual, recommendation.specifications[condition.field] ?? null);
      let matches = true;
      try { verifyCondition(evidence.actual, condition); } catch { matches = false; }
      assert.equal(evidence.matched, matches);
    }
    assert.deepEqual(trace.score, { matched: recommendation.score, total: recommendation.maxScore });
    assert.equal(trace.preferences.filter((entry) => entry.matched).length, recommendation.score);
    assert.deepEqual(recommendation.assumptions, [], 'Unknown facts must never be assumed');
    assert.equal(recommendation.limitations.length, recommendation.unmatchedPreferences.length);
    for (const condition of recommendation.matchedPreferences) {
      verifyCondition(recommendation.specifications[condition.field], condition);
    }
    assert.ok(recommendation.reasons.some((reason) => reason.includes(offer.source_name)));
    assert.ok(recommendation.reasons.some((reason) => reason.includes(offer.date_collected)));
    if (previous !== null) {
      assert.ok(previous.score >= recommendation.score);
      if (previous.score === recommendation.score) assert.ok(previous.offer.price <= recommendation.offer.price);
    }
    previous = recommendation;
  }
}

async function main() {
  const outputIndex = process.argv.indexOf('--output');
  const outputPath = outputIndex >= 0 ? process.argv[outputIndex + 1] : null;
  if (outputIndex >= 0 && !outputPath) throw new Error('--output requires a file path');
  const dbPath = path.resolve(process.env.RIGRADAR_DB_PATH ?? path.resolve(__dirname, '../../data/rigradar.db'));
  const sha256 = () => crypto.createHash('sha256').update(fs.readFileSync(dbPath)).digest('hex');
  const beforeHash = sha256();
  const today = new Date().toISOString().slice(0, 10);
  const db = new DatabaseSync(dbPath, { readOnly: true });
  const dates = db.prepare("SELECT DISTINCT date_collected FROM price_offers WHERE price_status = 'live' AND currency = 'EUR'")
    .all().map((row) => row.date_collected).filter((date) => dateValue(date) !== null && date <= today).sort();
  const snapshotDate = dates.at(-1) ?? today;
  const results = [];

  try {
    for (const example of cases) {
      const started = performance.now();
      const snapshot = await recommend(example.request, { dbPath, asOfDate: snapshotDate });
      let current = null;
      let failure = null;
      try {
        const { status, ...expected } = example.expected;
        if (status === 'ready') {
          assert.ok(['matched', 'no_match'].includes(snapshot.status));
          checkExpected(snapshot, expected);
          current = recommendFromCriteria({ status: 'ready', criteria: snapshot.criteria, extraction: snapshot.extraction },
            example.request, { dbPath, asOfDate: today });
        } else {
          checkExpected(snapshot, example.expected);
          current = recommendFromCriteria(snapshot, example.request, { dbPath, asOfDate: today });
        }
        auditResult(snapshot, db);
        auditResult(current, db);
      } catch (error) {
        failure = error.message;
      }
      const result = {
        id: example.id, request: example.request, passed: failure === null,
        durationMs: Math.round(performance.now() - started), failure, snapshot, current,
      };
      results.push(result);
      process.stdout.write(`${result.passed ? 'PASS' : 'FAIL'} ${example.id} snapshot=${snapshot.status} current=${current?.status ?? 'not-run'}${failure ? ` ${failure}` : ''}\n`);
    }
  } finally {
    db.close();
  }

  assert.equal(sha256(), beforeHash, 'Evaluation must preserve database bytes');
  const report = {
    evaluatedAt: new Date().toISOString(),
    model: process.env.OLLAMA_MODEL ?? DEFAULT_MODEL,
    nodeVersion: process.version,
    catalogueSha256: beforeHash,
    snapshotDate,
    snapshotIsHistorical: snapshotDate !== today,
    currentDate: today,
    passed: results.filter((result) => result.passed).length,
    total: results.length,
    results,
  };
  if (outputPath) fs.writeFileSync(outputPath, `${JSON.stringify(report, null, 2)}\n`);
  process.stdout.write(`${report.passed}/${report.total} passed; snapshot ${snapshotDate}; current ${today}\n`);
  if (report.passed !== report.total) process.exitCode = 1;
}

if (require.main === module) {
  main().catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}

module.exports = { auditResult };

