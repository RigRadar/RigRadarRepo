const Ajv = require('ajv');
const schema = require('./criteria.schema.json');
const { CATEGORY_WORDS, normalizeText, readBudgets, readRequestConstraints } = require('./request-constraints');

const validateSchema = new Ajv({ allErrors: true, multipleOfPrecision: 2 }).compile(schema);

const CATEGORY_FIELDS = {
  CPU: ['socket'],
  GPU: ['vramGb'],
  Motherboard: ['socket'],
  RAM: ['capacityGb'],
  PSU: ['wattage'],
};

const MESSAGES = {
  missing_category: 'Which part do you want to upgrade: a CPU, GPU, motherboard, RAM or PSU?',
  ambiguous_category: 'Which part do you mean? For memory, do you mean RAM, graphics memory or storage?',
  unclear_budget: 'What is your firm maximum budget in EUR, and can a product cost exactly that amount?',
  conflicting_requirements: 'Your requirements conflict. Which category, budget or specification should I use?',
  unsupported_category: 'The first version supports CPUs, GPUs, motherboards, RAM and PSUs. Which of these do you need?',
  unsupported_rating: 'Ratings are unavailable in the current catalogue data model. Would you like to sort by price or use a supported specification? Your stated budget is retained.',
  unsupported_performance: 'The catalogue has no benchmark data to verify gaming or editing performance. Which supported specification would you like to use?',
  unsupported_specification: 'That request includes a constraint the first version cannot check. We can check CPU or motherboard socket, GPU VRAM, RAM kit capacity and PSU wattage. Which should I use?',
  unsupported_currency: 'The catalogue uses EUR. What is your maximum budget in EUR?',
};

function isQuotedFromRequest(evidence, request) {
  return typeof evidence === 'string'
    && normalizeText(evidence).length > 0
    && normalizeText(request).includes(normalizeText(evidence));
}

function isGroundedCondition(condition, request) {
  if (!isQuotedFromRequest(condition.evidence, request)) return false;
  if (condition.field === 'socket') {
    const evidence = normalizeText(condition.evidence).replace(/\blga\s+(\d{3,4})\b/g, 'lga$1');
    return condition.operator === 'eq' && typeof condition.value === 'string'
      && new RegExp(`\\b${condition.value.toLowerCase()}\\b`).test(evidence);
  }

  if (typeof condition.value !== 'number') return false;

  // A kit described as 2 x 16 GB has 32 GB total capacity.
  const kit = condition.evidence.match(/(\d+)\s*[x×]\s*(\d+)\s*(?:gb|gigabytes?)\b/i);
  if (condition.field === 'capacityGb' && kit !== null) {
    return Number(kit[1]) * Number(kit[2]) === condition.value;
  }
  const unit = condition.field === 'wattage' ? '(?:w|watts?)' : '(?:gb|gigabytes?)';
  const specification = new RegExp(`([+-]?\\d+)\\s*${unit}\\b`, 'gi');
  const values = Array.from(condition.evidence.matchAll(specification), (match) => Number(match[1]));
  return values.includes(condition.value);
}

function sameCondition(left, right) {
  return left.field === right.field && left.value === right.value && left.operator === right.operator;
}

function hasConflictingConditions(conditions) {
  for (const field of ['socket', 'vramGb', 'capacityGb', 'wattage']) {
    const sameField = conditions.filter((condition) => condition.field === field);
    if (field === 'socket') {
      if (new Set(sameField.map((condition) => condition.value)).size > 1) return true;
      continue;
    }

    let lower = 0;
    let upper = Infinity;
    let lowerInclusive = false;
    let upperInclusive = false;
    for (const condition of sameField) {
      const { operator, value } = condition;
      if (operator === 'eq' || operator === 'gte' || operator === 'gt') {
        const inclusive = operator !== 'gt';
        if (value > lower) {
          lower = value;
          lowerInclusive = inclusive;
        } else if (value === lower) {
          lowerInclusive = lowerInclusive && inclusive;
        }
      }
      if (operator === 'eq' || operator === 'lte' || operator === 'lt') {
        const inclusive = operator !== 'lt';
        if (value < upper) {
          upper = value;
          upperInclusive = inclusive;
        } else if (value === upper) {
          upperInclusive = upperInclusive && inclusive;
        }
      }
    }
    const firstAllowed = lower + (lowerInclusive ? 0 : 1);
    const lastAllowed = upper - (upperInclusive ? 0 : 1);
    if (firstAllowed > lastAllowed) return true;
  }
  return false;
}

function invalidModelOutput() {
  return {
    status: 'error',
    code: 'INVALID_MODEL_OUTPUT',
    criteria: null,
    message: 'The model returned criteria that could not be verified. Please rephrase your request or try again.',
  };
}

function validateCriteria(candidate, request) {
  if (!validateSchema(candidate) || typeof request !== 'string') return invalidModelOutput();

  const criteria = structuredClone(candidate.criteria);
  let reason = candidate.reason;
  if (criteria.budget !== null && isQuotedFromRequest(criteria.budget.evidence, request)
    && /[$£]|\b(usd|gbp|dollars?|pounds?)\b/i.test(criteria.budget.evidence)) {
    criteria.budget = null;
    reason = 'unsupported_currency';
  }
  const conditions = [...criteria.requirements, ...criteria.preferences];
  const requestConstraints = readRequestConstraints(request, criteria.category);
  const categoryEvidence = CATEGORY_WORDS[criteria.category]?.exec(request)?.[0] ?? null;
  if (criteria.category === null) {
    if (reason === 'none' || conditions.length > 0) {
      return invalidModelOutput();
    }
  } else if (categoryEvidence === null && !['missing_category', 'ambiguous_category'].includes(reason)) {
    return invalidModelOutput();
  }

  if (conditions.some((condition) => !CATEGORY_FIELDS[criteria.category]?.includes(condition.field)
    || !isGroundedCondition(condition, request))) {
    return invalidModelOutput();
  }

  for (const kind of ['requirements', 'preferences']) {
    const expectedConditions = requestConstraints.conditions.filter((value) => value.kind === kind);
    if (criteria[kind].some((condition) => !expectedConditions.some((expected) => sameCondition(condition, expected)))) {
      return invalidModelOutput();
    }
  }

  if (criteria.budget !== null) {
    const { amount, evidence, inclusive } = criteria.budget;
    if (!Number.isSafeInteger(Math.round(amount * 100))
      || !isQuotedFromRequest(evidence, request)
      || !readBudgets(normalizeText(evidence)).some((value) => value.amount === amount && value.currency === 'EUR')
      || !requestConstraints.budgets.some((value) => value.amount === amount && value.currency === 'EUR'
        && (value.approximate || value.inclusive === inclusive))) {
      return invalidModelOutput();
    }
  }

  if (requestConstraints.budgets.some((value) => value.currency !== 'EUR')) {
    criteria.budget = null;
    reason = 'unsupported_currency';
  } else if (requestConstraints.budgets.some((value) => value.approximate || !value.upperLimit)) {
    reason = 'unclear_budget';
  }
  if (hasConflictingConditions(criteria.requirements) || hasConflictingConditions(criteria.preferences)) {
    reason = 'conflicting_requirements';
  }

  if (reason === 'none') {
    if (requestConstraints.categories.length !== 1 || requestConstraints.categories[0] !== criteria.category) {
      return invalidModelOutput();
    }
    if (requestConstraints.unsupported) {
      reason = 'unsupported_specification';
    } else if ((requestConstraints.budgets.length > 0 && criteria.budget === null)
      || requestConstraints.budgets.some((value) => value.amount !== criteria.budget?.amount || value.inclusive !== criteria.budget?.inclusive)
      || requestConstraints.conditions.some((expected) => !criteria[expected.kind].some((condition) => sameCondition(condition, expected)))) {
      return invalidModelOutput();
    }
  }

  let status = 'clarification_required';
  if (reason === 'none') status = 'ready';
  if (reason === 'unsupported_category') status = 'unsupported';

  const checkedCriteria = { ...criteria, categoryEvidence, sortBy: 'price_asc' };
  if (reason === 'missing_category' || reason === 'ambiguous_category') {
    checkedCriteria.category = null;
    checkedCriteria.categoryEvidence = null;
    checkedCriteria.requirements = [];
    checkedCriteria.preferences = [];
  }

  return {
    status,
    code: reason === 'none' ? null : reason.toUpperCase(),
    criteria: checkedCriteria,
    message: MESSAGES[reason] ?? null,
  };
}

module.exports = { schema, validateCriteria, invalidModelOutput };
