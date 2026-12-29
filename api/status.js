const { ensureSaleNotified } = require('./_notify');
const { sanitizeUtms } = require('./_utm');

module.exports = async (req, res) => {
  const id = String((req.query && req.query.id) || '');
  if (!/^cha_[\w-]+$/.test(id)) return res.status(400).json({ error: 'id' });
  if (!process.env.VALIDAPAY_CLIENT_ID || !process.env.VALIDAPAY_CLIENT_SECRET) return res.status(503).json({ error: 'config' });
  try {
    const body = new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: process.env.VALIDAPAY_CLIENT_ID || '',
      client_secret: process.env.VALIDAPAY_CLIENT_SECRET || '',
      scope: 'charges/read'
    });
    const tr = await fetch('https://oauth2.validapay.com.br/auth/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body
    });
    const td = await tr.json().catch(() => ({}));
    if (!td.access_token) return res.status(502).json({ error: 'auth' });
    const r = await fetch('https://api.validapay.com.br/v1/charges/' + encodeURIComponent(id) + '/status', {
      headers: { Authorization: 'Bearer ' + td.access_token }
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
