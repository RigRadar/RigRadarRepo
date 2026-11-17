const FIELD_LABELS = { socket: 'socket', vramGb: 'VRAM', capacityGb: 'RAM kit capacity', wattage: 'power rating' };
const UNITS = { socket: '', vramGb: ' GB', capacityGb: ' GB', wattage: ' W' };

function meetsCondition(actual, condition) {
  if (actual === null || actual === undefined) return false;
  if (condition.field === 'socket') return actual === condition.value;
  if (typeof actual !== 'number' || !Number.isFinite(actual)) return false;
  switch (condition.operator) {
    case 'eq': return actual === condition.value;
    case 'gte': return actual >= condition.value;
    case 'gt': return actual > condition.value;
    case 'lte': return actual <= condition.value;
    case 'lt': return actual < condition.value;
    default: return false;
  }
}

function rankCandidates(criteria, candidates) {
  const preferences = [...new Map(criteria.preferences.map((condition) => [
    `${condition.field}:${condition.operator}:${condition.value}`, condition,
  ])).values()];
  const rejected = { category: 0, budget: 0, requirements: 0, requiredFields: {} };
  const recommendations = [];

  for (const candidate of candidates) {
    if (candidate.category !== criteria.category) {
      rejected.category += 1;
      continue;
    }

    if (criteria.budget !== null) {
      const price = Math.round(candidate.offer.price * 100);
      const maximum = Math.round(criteria.budget.amount * 100);
      if (price > maximum || (price === maximum && !criteria.budget.inclusive)) {
        rejected.budget += 1;
        continue;
      }
    }

    const failed = criteria.requirements.filter((condition) => !meetsCondition(candidate.specifications[condition.field], condition));
    if (failed.length > 0) {
      rejected.requirements += 1;
      for (const field of new Set(failed.map((condition) => condition.field))) {
        rejected.requiredFields[field] = (rejected.requiredFields[field] ?? 0) + 1;
      }
      continue;
    }

    const matchedPreferences = [];
    const unmatchedPreferences = [];
    for (const condition of preferences) {
      const checked = { ...condition, actual: candidate.specifications[condition.field] ?? null };
      if (meetsCondition(checked.actual, condition)) matchedPreferences.push(checked);
      else unmatchedPreferences.push(checked);
    }

    const reasons = [`${candidate.category} product from the stored catalogue.`];
    if (criteria.budget !== null) {
      const comparison = criteria.budget.inclusive ? 'within' : 'below';
      reasons.push(`Saved price €${candidate.offer.price.toFixed(2)} is ${comparison} your €${criteria.budget.amount.toFixed(2)} budget.`);
    }
    for (const condition of criteria.requirements) {
      reasons.push(`Required ${FIELD_LABELS[condition.field]} is met: ${candidate.specifications[condition.field]}${UNITS[condition.field]}.`);
    }
    for (const condition of matchedPreferences) {
      reasons.push(`Preferred ${FIELD_LABELS[condition.field]} is met: ${condition.actual}${UNITS[condition.field]}.`);
    }
    reasons.push(`Price saved from ${candidate.offer.sourceName} on ${candidate.offer.dateCollected}.`);

    recommendations.push({
      ...candidate,
      score: matchedPreferences.length,
      maxScore: preferences.length,
      matchedPreferences,
      unmatchedPreferences,
      reasons,
    });
  }

  recommendations.sort((left, right) => right.score - left.score
    || Math.round(left.offer.price * 100) - Math.round(right.offer.price * 100)
    || left.productId.localeCompare(right.productId, 'en'));
  return { recommendations, rejected };
}

module.exports = { rankCandidates, meetsCondition, FIELD_LABELS };
