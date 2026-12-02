const express = require('express');
const { openDb } = require('../db');

const router = express.Router();

//============================================================================
// Settings
//============================================================================

const MAX_REQUEST_LENGTH = 2000;
const MAX_BUDGET = 100000;
const FALLBACK_LIMIT = 5;
const DEFAULT_TIMEOUT_MS = 20000;

const CATEGORY_WORDS = {
  CPU: /\b(cpu|processor)s?\b/i,
  GPU: /\b(gpu|graphics card|video card)s?\b/i,
  Motherboard: /\b(motherboard|mobo)s?\b/i,
  RAM: /\b(ram|memory)\b/i,
  PSU: /\b(psu|power supply|power supplies)\b/i,
  SSD: /\b(ssd|solid state drive)s?\b/i,
  Case: /\b(case|tower)s?\b/i,
  'CPU Cooler': /\b(cpu cooler|cooler)s?\b/i,
  'Case Fan': /\b(case fan|fan)s?\b/i,
  'Wi-Fi Card': /\b(wi-?fi card|wireless card)s?\b/i,
};
const CATEGORIES = Object.keys(CATEGORY_WORDS);

const BUDGET_PATTERN = /(?:€|eur\s*|euro\s*)(\d+(?:\.\d{1,2})?)|(\d+(?:\.\d{1,2})?)\s*(?:€|eur\b|euros?\b)/i;

const AI_FAILURES = ['MODEL_UNAVAILABLE', 'MODEL_TIMEOUT', 'INVALID_MODEL_OUTPUT', 'INVALID_CRITERIA', 'DATABASE_UNAVAILABLE'];

//============================================================================
// Loading the AI service
// Loaded only when needed. If it cannot load, the fallback is used instead.
//============================================================================

function loadAi() {
  try {
    return require('../../../ai');
  } catch {
    return null;
  }
}

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('TIMEOUT')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

//============================================================================
// Checking the request body
// { request: text, category?: one of CATEGORIES, budget?: EUR amount }
//============================================================================

function checkBody(body) {
  const { request, category, budget } = body || {};
  if (typeof request !== 'string' || request.trim() === '' || request.length > MAX_REQUEST_LENGTH) {
    return { error: ['INVALID_REQUEST', `request must be text of 1 to ${MAX_REQUEST_LENGTH} characters.`] };
  }
  if (category !== undefined && !CATEGORIES.includes(category)) {
    return { error: ['INVALID_CATEGORY', `category must be one of: ${CATEGORIES.join(', ')}.`] };
  }
  if (budget !== undefined && (typeof budget !== 'number' || !Number.isFinite(budget) || budget <= 0 || budget > MAX_BUDGET)) {
    return { error: ['INVALID_BUDGET', `budget must be a number above 0 and up to ${MAX_BUDGET}.`] };
  }
  return { request: request.trim(), category, budget };
}

//============================================================================
// AI result
// Flattens each AI recommendation into the same shape as the fallback.
//============================================================================

function fromAi(result) {
  return {
    source: 'ai',
    status: result.status,
    message: result.message ?? null,
    criteria: result.criteria ?? null,
    recommendations: (result.recommendations || []).map((r) => ({
      productId: r.productId,
      name: r.name,
      category: r.category,
      price: r.offer.price,
      currency: r.offer.currency,
      storeName: r.offer.sourceName,
      storeUrl: r.offer.storeUrl,
      priceStatus: r.offer.priceStatus,
      dateCollected: r.offer.dateCollected,
      score: r.score,
      maxScore: r.maxScore,
      reasons: r.reasons,
      assumptions: r.assumptions ?? [],
      limitations: r.limitations ?? [],
      explanationTrace: r.explanationTrace ?? null,
    })),
  };
}

//============================================================================
// Rule-based fallback
// Finds the category and budget by keywords (or uses the ones given), then
// returns the cheapest products in the catalogue. Uses every saved price, so
// results are labelled with their price status and date.
//============================================================================

function readCategory(text) {
  const found = CATEGORIES.filter((c) => CATEGORY_WORDS[c].test(text));
  const specific = found.filter((c) => !found.some((other) => other !== c && other.includes(c)));
  return specific.length === 1 ? specific[0] : specific.length === 0 ? null : 'AMBIGUOUS';
}

function readBudget(text) {
  const match = text.match(BUDGET_PATTERN);
  if (!match) return null;
  const amount = Number(match[1] ?? match[2]);
  return amount > 0 && amount <= MAX_BUDGET ? amount : null;
}

function fallback(checked, criteria, fallbackReason) {
  const category = checked.category ?? criteria?.category ?? readCategory(checked.request);
  const budget = checked.budget ?? criteria?.budget?.amount ?? readBudget(checked.request);
  const base = { source: 'fallback', fallbackReason, criteria: { category, budget }, recommendations: [] };

  if (category === null || category === 'AMBIGUOUS') {
    return {
      ...base,
      criteria: { category: null, budget },
      status: 'clarification_required',
      message: `Which part are you looking for? For example: ${CATEGORIES.slice(0, 5).join(', ')}.`,
    };
  }

  let db;
  try {
    db = openDb();
    const rows = db
      .prepare(
        `SELECT p.product_id AS productId, p.name, p.category, po.price, po.currency,
                po.source_name AS storeName, po.store_link AS storeUrl,
                po.price_status AS priceStatus, po.date_collected AS dateCollected
           FROM products p
           JOIN price_offers po ON po.product_id = p.product_id
          WHERE p.category = ? AND po.price IS NOT NULL
            AND po.price = (SELECT MIN(price) FROM price_offers WHERE product_id = p.product_id AND price IS NOT NULL)
            ${budget !== null ? 'AND po.price <= ?' : ''}
          GROUP BY p.product_id
          ORDER BY po.price, p.product_id
          LIMIT ?`
      )
      .all(...[category, ...(budget !== null ? [budget] : []), FALLBACK_LIMIT]);

    const recommendations = rows.map((r) => ({
      ...r,
      score: null,
      maxScore: null,
      assumptions: [],
      limitations: ['This price search checks category and budget only. Other requested specifications have not been checked.'],
      explanationTrace: null,
      reasons: [
        `${category} product from the stored catalogue.`,
        ...(budget !== null ? [`Saved price €${r.price.toFixed(2)} is within your €${budget.toFixed(2)} budget.`] : []),
        `Price saved from ${r.storeName}${r.dateCollected ? ` on ${r.dateCollected}` : ''} (${r.priceStatus}). Check the retailer for the current price.`,
      ],
    }));

    return {
      ...base,
      status: recommendations.length ? 'matched' : 'no_match',
      message: recommendations.length
        ? 'These are the cheapest matching products using the latest saved prices, which may be out of date.'
        : `No ${category} products${budget !== null ? ` at or under €${budget.toFixed(2)}` : ''} were found in the catalogue.`,
      recommendations,
    };
  } finally {
    if (db) db.close();
  }
}

//============================================================================
// POST /api/recommend
// Tries the AI service first. Falls back to the rule-based search when the AI
// is unavailable, too slow, fails, or finds no recently checked prices.
//============================================================================

router.post('/recommend', async (req, res) => {
  const checked = checkBody(req.body);
  if (checked.error) {
    const [code, message] = checked.error;
    return res.status(400).json({ error: { code, message } });
  }

  const timeoutMs = Number(process.env.RECOMMEND_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS;
  let aiResult = null;
  let fallbackReason = null;

  const ai = loadAi();
  if (!ai) {
    fallbackReason = 'AI_UNAVAILABLE';
  } else {
    try {
      aiResult = await withTimeout(ai.recommend(checked.request, { timeoutMs }), timeoutMs);
    } catch (err) {
      fallbackReason = err.message === 'TIMEOUT' ? 'AI_TIMEOUT' : 'AI_ERROR';
    }
  }

  if (aiResult) {
    if (aiResult.status === 'error' && AI_FAILURES.includes(aiResult.code)) fallbackReason = 'AI_ERROR';
    else if (aiResult.code === 'NO_ELIGIBLE_OFFERS') fallbackReason = 'NO_RECENT_PRICES';
    else if (aiResult.status === 'error') {
      return res.status(400).json({ error: { code: aiResult.code, message: aiResult.message } });
    } else return res.status(200).json({ data: fromAi(aiResult) });
  }

  try {
    return res.status(200).json({ data: fallback(checked, aiResult?.criteria, fallbackReason) });
  } catch (err) {
    console.error('Recommend: database error:', err.message);
    return res.status(503).json({
      error: { code: 'DATABASE_UNAVAILABLE', message: 'Recommendations are temporarily unavailable. Please try again later.' },
    });
  }
});

module.exports = router;
