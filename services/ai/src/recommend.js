const { extractCriteria } = require('./extract');
const { validateCriteria } = require('./criteria');
const { searchCatalogue, dateValue, STALE_AFTER_DAYS } = require('./catalogue');
const { rankCandidates, FIELD_LABELS } = require('./ranking');

function recommendationError(code, message) {
  return { status: 'error', code, criteria: null, recommendations: [], message };
}

function recommendFromCriteria(parsed, originalRequest, options = {}) {
  if (!parsed || !['ready', 'clarification_required', 'unsupported', 'error'].includes(parsed.status)) {
    return recommendationError('INVALID_CRITERIA', 'Pass the checked result from AI-02 and its original request.');
  }
  if (parsed.status !== 'ready') return { ...parsed, recommendations: [] };
  if (!parsed.criteria || parsed.criteria.sortBy !== 'price_asc') {
    return recommendationError('INVALID_CRITERIA', 'The search criteria could not be verified.');
  }

  const { categoryEvidence, sortBy, ...modelCriteria } = parsed.criteria;
  const checked = validateCriteria({ reason: 'none', criteria: modelCriteria }, originalRequest);
  if (checked.status === 'error') {
    return recommendationError('INVALID_CRITERIA', 'The search criteria could not be verified against the original request.');
  }
  if (checked.status !== 'ready') return { ...checked, recommendations: [] };

  const asOfDate = options.asOfDate ?? new Date().toISOString().slice(0, 10);
  if (dateValue(asOfDate) === null) {
    return recommendationError('INVALID_DATE', 'The catalogue check date must be a valid YYYY-MM-DD date.');
  }

  let catalogue;
  try {
    catalogue = searchCatalogue(checked.criteria, { ...options, asOfDate });
  } catch {
    return recommendationError('DATABASE_UNAVAILABLE', 'The product catalogue could not be read. Check its setup and try again.');
  }

  const { recommendations, rejected } = rankCandidates(checked.criteria, catalogue.candidates);
  let code = null;
  let message = null;
  if (recommendations.length === 0) {
    code = 'NO_MATCH';
    if (catalogue.diagnostics.categoryProducts === 0) {
      message = `There are no ${checked.criteria.category} products in this catalogue.`;
    } else if (catalogue.diagnostics.eligibleProducts === 0) {
      code = 'NO_ELIGIBLE_OFFERS';
      message = `There are no eligible ${checked.criteria.category} products with a verified EUR offer checked within ${STALE_AFTER_DAYS} days of ${asOfDate}. Saved prices or product details need review.`;
    } else {
      const limits = [];
      if (rejected.budget > 0) limits.push(`budget (${rejected.budget} products excluded)`);
      for (const [field, count] of Object.entries(rejected.requiredFields)) {
        limits.push(`required ${FIELD_LABELS[field]} (${count} products excluded)`);
      }
      message = `No eligible products meet all your limits: ${limits.join(', ')}. Which limit would you like to change?`;
    }
  }

  const result = {
    status: recommendations.length > 0 ? 'matched' : 'no_match',
    code,
    criteria: checked.criteria,
    recommendations,
    message,
    asOfDate,
    diagnostics: { ...catalogue.diagnostics, rejected },
  };
  if (parsed.extraction) result.extraction = { ...parsed.extraction };
  return result;
}

async function recommend(request, options = {}) {
  const parsed = await extractCriteria(request, options);
  return recommendFromCriteria(parsed, request, options);
}

module.exports = { recommend, recommendFromCriteria };
