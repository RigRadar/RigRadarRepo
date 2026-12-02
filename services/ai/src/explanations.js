// AI-04: only these normalized specifications can support an explanation.
// Price and source facts come from the selected saved offer, never the model.
const SPECIFICATION_FIELDS = Object.freeze({
  socket: { label: 'socket', unit: '' },
  vramGb: { label: 'VRAM', unit: ' GB' },
  capacityGb: { label: 'RAM kit capacity', unit: ' GB' },
  wattage: { label: 'power rating', unit: ' W' },
});

function conditionTrace(condition, candidate) {
  return {
    field: condition.field,
    operator: condition.operator,
    value: condition.value,
    evidence: condition.evidence,
    actual: candidate.specifications[condition.field] ?? null,
  };
}

function specificationText(condition) {
  const { label, unit } = SPECIFICATION_FIELDS[condition.field];
  return `${label} is met: ${condition.actual}${unit}.`;
}

function explainRecommendation(criteria, candidate, matchedPreferences, unmatchedPreferences) {
  const offer = candidate.offer;
  const reasons = [`${candidate.category} product from the stored catalogue.`];
  if (criteria.budget !== null) {
    const comparison = criteria.budget.inclusive ? 'within' : 'below';
    reasons.push(`Saved price €${offer.price.toFixed(2)} is ${comparison} your €${criteria.budget.amount.toFixed(2)} budget.`);
  }
  const requirements = criteria.requirements.map((condition) => conditionTrace(condition, candidate));
  for (const condition of requirements) reasons.push(`Required ${specificationText(condition)}`);
  for (const condition of matchedPreferences) reasons.push(`Preferred ${specificationText(condition)}`);
  reasons.push(`Price saved from ${offer.sourceName} on ${offer.dateCollected}.`);

  const limitations = unmatchedPreferences.map((condition) => {
    const { label, unit } = SPECIFICATION_FIELDS[condition.field];
    if (condition.actual === null) {
      return `Preferred ${label} could not be checked because the saved value is missing or conflicting. It adds no match points.`;
    }
    return `Preferred ${label} is not met: the saved value is ${condition.actual}${unit}. It adds no match points.`;
  });

  return {
    reasons,
    // Unknown facts are not guessed. Keep assumptions explicit in the contract;
    // this deterministic explanation makes none, so the list is empty.
    assumptions: [],
    limitations,
    explanationTrace: {
      productId: candidate.productId,
      category: { value: candidate.category, evidence: criteria.categoryEvidence },
      offer: {
        offerId: offer.offerId,
        price: offer.price,
        currency: offer.currency,
        sourceName: offer.sourceName,
        storeUrl: offer.storeUrl,
        priceStatus: offer.priceStatus,
        dateCollected: offer.dateCollected,
      },
      budget: criteria.budget === null ? null : { ...criteria.budget },
      requirements,
      preferences: [
        ...matchedPreferences.map((condition) => ({ ...conditionTrace(condition, candidate), matched: true })),
        ...unmatchedPreferences.map((condition) => ({ ...conditionTrace(condition, candidate), matched: false })),
      ],
      specificationEvidence: {
        specs: candidate.specificationEvidence.specs,
        name: candidate.specificationEvidence.name,
      },
      score: { matched: matchedPreferences.length, total: matchedPreferences.length + unmatchedPreferences.length },
    },
  };
}

module.exports = { explainRecommendation, SPECIFICATION_FIELDS };
