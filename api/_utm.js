// UTM de origem (criativo/campanha): só as 5 chaves padrão, texto curto e limpo.
const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];

function cleanUtmValue(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  return String(value).replace(/[\u0000-\u001f\u007f<>]/g, ' ').trim().slice(0, 200);
}

function sanitizeUtms(input) {
  const source = input && typeof input === 'object' ? input : {};
  const nested = source.utm && typeof source.utm === 'object' ? source.utm : {};
  const utm = {};
  for (const key of UTM_KEYS) {
    const value = cleanUtmValue(source[key] ?? nested[key]);
    if (value) utm[key] = value;
  }
  return utm;
}

// Metadados gravados na cobrança são a fonte principal (webhook não tem o
// navegador da compradora); o contexto do checkout/status é só reserva.
function metadataUtms(charge) {
  if (!charge || typeof charge !== 'object') return {};
  return sanitizeUtms(charge.metadata || charge.meta || {});
}

module.exports = { UTM_KEYS, sanitizeUtms, metadataUtms };
