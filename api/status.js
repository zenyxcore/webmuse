const { validapayConfig, validChargeId } = require('./_validapay');
const { ensureSaleNotified } = require('./_notify');
const { sanitizeUtms } = require('./_utm');

module.exports = async (req, res) => {
  if (req.method !== 'GET') return res.status(405).json({error: 'method'});
  res.setHeader('Cache-Control', 'no-store');
  const id = String((req.query && req.query.id) || '');
  try {
    const config = validapayConfig();
    if (!validChargeId(id, config)) return res.status(400).json({ error: 'id' });
    if (!config.clientId || !config.clientSecret) return res.status(503).json({ error: 'config' });
    const body = new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: config.clientId || '',
      client_secret: config.clientSecret || '',
      scope: 'charges/read'
    });
    const tr = await fetch(config.oauthUrl, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body, signal: AbortSignal.timeout(6000)
    });
    const td = await tr.json().catch(() => ({}));
    if (!td.access_token) return res.status(502).json({ error: 'auth' });
    const r = await fetch(config.apiUrl + '/v1/charges/' + encodeURIComponent(id) + '/status', {
      headers: { Authorization: 'Bearer ' + td.access_token }, signal: AbortSignal.timeout(6000)
    });
    const d = await r.json().catch(() => ({}));
    const status = d.status || null;
    let notified = false;
    if (r.ok && String(status || '').toUpperCase() === 'PAID') {
      const result = await ensureSaleNotified(id, {
        fbp: req.query?.fbp || null,
        fbc: req.query?.fbc || null,
        utm: sanitizeUtms(req.query || {})
      });
      notified = result.notified;
    }
    return res.status(r.ok ? 200 : r.status).json({ status, notified });
  } catch (e) {
    return res.status(502).json({ error: 'servidor' });
  }
};
