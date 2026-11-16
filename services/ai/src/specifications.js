function uniqueValue(values) {
  if (values.some((value) => typeof value === 'number' && (!Number.isSafeInteger(value) || value <= 0))) return null;
  const unique = [...new Set(values)];
  return unique.length === 1 ? unique[0] : null;
}

function capacities(text) {
  return Array.from(text.matchAll(/(?<![\w.+-])(\d+)\s*GB\b/gi), (match) => Number(match[1]));
}

function extractSpecifications(product) {
  const specs = typeof product.specs === 'string' ? product.specs.normalize('NFKC') : '';
  const name = typeof product.name === 'string' ? product.name.normalize('NFKC') : '';
  const text = `${specs}\n${name}`;
  const evidence = { specs, name };

  if (product.category === 'RAM' && /\b(?:USB|flash drive|micro\s*SD(?:XC|HC)?|SDXC|SDHC)\b/i.test(text)) {
    return { values: { capacityGb: null }, evidence, excludedReason: 'Storage media is labelled as RAM.' };
  }

  if (product.category === 'CPU' || product.category === 'Motherboard') {
    const sockets = Array.from(text.matchAll(/\b(?:AM[1-5]|LGA\s*\d{3,4}|TR4|sTRX4|sTR5)\b/gi), (match) => {
      const socket = match[0].replace(/\s/g, '').toUpperCase();
      if (socket === 'STRX4') return 'sTRX4';
      if (socket === 'STR5') return 'sTR5';
      return socket;
    });
    return { values: { socket: uniqueValue(sockets) }, evidence, excludedReason: null };
  }

  if (product.category === 'GPU') {
    return { values: { vramGb: uniqueValue(capacities(specs)) }, evidence, excludedReason: null };
  }

  if (product.category === 'PSU') {
    const watts = Array.from(text.matchAll(/(?<![\w.+-])(\d+)\s*(?:W|watts?)\b/gi), (match) => Number(match[1]));
    return { values: { wattage: uniqueValue(watts) }, evidence, excludedReason: null };
  }

  if (product.category === 'RAM') {
    const kits = Array.from(text.matchAll(/(?<![\w.+-])(\d+)\s*[x×]\s*(\d+)\s*GB\b/gi), (match) => ({
      total: Number(match[1]) * Number(match[2]),
      stick: Number(match[2]),
    }));
    const listed = capacities(text);
    let capacityGb = uniqueValue(listed);
    if (kits.length > 0) {
      capacityGb = uniqueValue(kits.map((kit) => kit.total));
      const allowed = new Set(kits.flatMap((kit) => [kit.total, kit.stick]));
      if (listed.some((value) => !allowed.has(value))) capacityGb = null;
    }
    return { values: { capacityGb }, evidence, excludedReason: null };
  }

  return { values: {}, evidence, excludedReason: 'Unsupported catalogue category.' };
}

module.exports = { extractSpecifications };
