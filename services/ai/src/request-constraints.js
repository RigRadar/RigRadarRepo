const CATEGORY_WORDS = {
  CPU: /\b(cpus?|processors?)\b/i,
  GPU: /\b(gpus?|graphics[ -]?cards?|video[ -]?cards?)\b/i,
  Motherboard: /\b(motherboards?|mainboards?|mobos?|boards?)\b/i,
  RAM: /\b(ram|memory kits?|dimms?|ddr[345])\b/i,
  PSU: /\b(psus?|power suppl(?:y|ies))\b/i,
};

const NUMBER = '[+-]?\\d[\\d,]*(?:\\.\\d+)?';
const COMPARISONS = [
  ['gte', /(?:\b(?:at least|no less than|not less than|not below|greater than or equal to|minimum|min)|>=|≥)\s*$/i,
    /^\s*(?:or more|or above|or higher|and above|minimum)\b/i],
  ['lte', /(?:\b(?:at most|no more than|not more than|not above|less than or equal to|up to|maximum|max)|<=|≤)\s*$/i,
    /^\s*(?:or less|or below|or lower|or cheaper|and below|maximum)\b/i],
  ['gt', /(?:\b(?:more than|greater than|over|above)|>)\s*$/i, /^\s*$/],
  ['lt', /(?:\b(?:less than|under|below)|<)\s*$/i, /^\s*$/],
];

function normalizeText(value) {
  return value.normalize('NFKC').replace(/[’‘]/g, "'").replace(/n't\b/g, ' not')
    .replace(/\s+/g, ' ').trim().toLowerCase();
}

function clauseBefore(text, index) {
  return text.slice(0, index).split(/[!?;]|\.(?!\d)|(?<!anything )\bbut\b/).at(-1);
}

function comparison(prefix, suffix, fallback = 'eq') {
  const tail = suffix.replace(/^\s*(?:of\s+)?(?:vram|ram|memory|capacity|power|wattage)\b\s*/i, '');
  const match = COMPARISONS.find(([, before, after]) => before.test(prefix) || (tail.trim() !== '' && after.test(tail)));
  return match?.[0] ?? fallback;
}

function isNegated(prefix, suffix = '') {
  const wording = prefix.replace(/\b(?:no|not) (?:less|more) than\b|\bnot (?:below|above)\b/g, '');
  return /\b(?:not|no|without|except|exclude|excluding|avoid|anything but)\b[^,;.!?]*$/.test(wording)
    || /^\s*(?:(?:is|are)\s+not\b|not\s+(?:allowed|wanted|acceptable|suitable)\b|excluded\b|unwanted\b)/.test(suffix);
}

function conditionKind(prefix, suffix) {
  const cues = [...prefix.matchAll(/\b(prefer|preferably|preferred|ideally|if possible|must|require|required|need|mandatory)\b/g)];
  const last = cues.at(-1)?.[1];
  if (['prefer', 'preferably', 'preferred', 'ideally', 'if possible'].includes(last)
    || /^\s*(?:preferred|if possible)\b/.test(suffix)) return 'preferences';
  return 'requirements';
}

function ownedContext(prefix) {
  const cues = [...prefix.matchAll(/\b(have|own|owned|existing|current|my|need|want|find|buy|recommend|suggest|get|looking for|upgrade)\b/g)];
  const last = cues.at(-1);
  const forIndex = prefix.lastIndexOf(' for ');
  return ['have', 'own', 'owned', 'existing', 'current', 'my'].includes(last?.[1])
    || (forIndex >= 0 && forIndex > (last?.index ?? 0) + (last?.[0].length ?? 0));
}

function purchaseCategories(text) {
  const mentions = [];
  for (const [category, pattern] of Object.entries(CATEGORY_WORDS)) {
    for (const match of text.matchAll(new RegExp(pattern.source, 'gi'))) {
      if (/^ddr/.test(match[0])) continue;
      const prefix = clauseBefore(text, match.index);
      const suffix = text.slice(match.index + match[0].length);
      if (!ownedContext(prefix) && !isNegated(prefix, suffix)) mentions.push(category);
    }
  }
  return [...new Set(mentions)];
}

function amountValue(raw) {
  if (/^[+-]?\d+,\d{1,2}$/.test(raw)) return Number(raw.replace(',', '.'));
  return Number(raw.replace(/,/g, ''));
}

function readBudgets(text) {
  const budgets = [];
  const money = new RegExp(`(€|£|\\$|\\b(?:eur|euros?|usd|dollars?|gbp|pounds?))\\s*(${NUMBER})(?!\\d|[.,]\\d)|(?<![\\w.,])(${NUMBER})\\s*(eur|euros?|usd|dollars?|gbp|pounds?)\\b`, 'gi');
  const withoutCurrency = new RegExp(`\\b(under|below|less than|up to|at most|no more than|not more than|maximum(?: budget)?|max(?: budget)?|budget(?: of| is)?|spend(?: up to)?|for)\\s+(${NUMBER})(?!\\d|[.,]\\d)`, 'gi');
  for (const pattern of [money, withoutCurrency]) {
    for (const match of text.matchAll(pattern)) {
      const end = match.index + match[0].length;
      if (/^\s*(?:gb|gigabytes?|w|watts?)\b/.test(text.slice(end))) continue;
      if (budgets.some((value) => match.index < value.end && end > value.start)) continue;
      const explicitCurrency = pattern === money;
      const raw = explicitCurrency ? (match[2] ?? match[3]) : match[2];
      const currencyText = explicitCurrency ? (match[1] ?? match[4]) : 'EUR';
      let currency = 'EUR';
      if (/£|gbp|pound/i.test(currencyText)) currency = 'GBP';
      else if (/\$|usd|dollar/i.test(currencyText)) currency = 'USD';
      const prefix = text.slice(0, match.index) + (explicitCurrency ? '' : match[1]);
      const operator = comparison(prefix, text.slice(end), 'lte');
      budgets.push({
        amount: amountValue(raw),
        currency,
        inclusive: operator === 'lte',
        approximate: /\b(?:around|about|roughly|approximately)\s*$/.test(prefix),
        upperLimit: !isNegated(prefix) && (operator === 'lt' || operator === 'lte'),
        start: match.index,
        end,
      });
    }
  }
  return budgets;
}

function readRequestConstraints(request, category) {
  // Check the full request so a shortened model quote cannot hide a limit or preference.
  const text = normalizeText(request);
  const conditions = [];
  let unsupported = /\bddr[345]\b/.test(text);
  const numeric = /(?<![\w.+-])([+-]?\d+(?:[.,]\d+)?)\s*(gb|gigabytes?|w|watts?)\b/g;
  const sockets = /\b(?:AM[1-5]|LGA\s*\d{3,4}|TR4|sTRX4|sTR5)\b/gi;
  const pattern = ['CPU', 'Motherboard'].includes(category) ? sockets : numeric;
  for (const match of text.matchAll(pattern)) {
    let start = match.index;
    const end = match.index + match[0].length;
    let field = 'socket';
    let value = match[0].replace(/\s/g, '').toUpperCase();
    if (value === 'STRX4') value = 'sTRX4';
    if (value === 'STR5') value = 'sTR5';
    if (pattern === numeric) {
      const prefix = clauseBefore(text, start);
      if (/\b(?:i|we)\s+(?:already\s+)?(?:have|own)\b/.test(prefix) && ownedContext(prefix)) continue;
      field = category === 'RAM' ? 'capacityGb' : 'vramGb';
      const label = text.slice(end).match(/^\s*(?:of\s+)?(vram|ram)\b/)?.[1];
      if (label === 'ram') field = 'capacityGb';
      if (label === 'vram') field = 'vramGb';
      if (/^w/.test(match[2])) field = 'wattage';
      const expectedField = { GPU: 'vramGb', RAM: 'capacityGb', PSU: 'wattage' }[category];
      if (field !== expectedField && ownedContext(prefix)) continue;
      value = amountValue(match[1]);
      const kit = text.slice(0, start).match(/(\d+)\s*[x×]\s*$/);
      if (category === 'RAM' && kit) {
        value *= Number(kit[1]);
        start -= kit[0].length;
      }
      unsupported ||= field !== expectedField;
      unsupported ||= !Number.isSafeInteger(value) || value <= 0 || /\bbetween\s+\d+\s+and\s*$/.test(text.slice(0, start));
    }
    const prefix = clauseBefore(text, start);
    const suffix = text.slice(end);
    const negated = isNegated(prefix, suffix);
    unsupported ||= negated;
    conditions.push({
      field,
      value,
      operator: negated ? null : comparison(prefix, suffix),
      kind: conditionKind(prefix, suffix),
    });
  }
  return { categories: purchaseCategories(text), budgets: readBudgets(text), conditions, unsupported };
}

module.exports = { CATEGORY_WORDS, normalizeText, readBudgets, readRequestConstraints };
