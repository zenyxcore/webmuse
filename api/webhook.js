const { validapayConfig } = require('./_validapay');
// Webhook ValidaPay WebMuse: cadastrar https://webmusebr.vercel.app/api/webhook
// no painel Integração > Webhooks, evento payment.success.
// O secret da criação vai na env VALIDAPAY_WEBHOOK_SECRET (Production).
// Sem secret, o evento só notifica após conferir PAID na API ValidaPay.
const crypto = require('crypto');
const { ensureSaleNotified } = require('./_notify');

function validSignature(raw, header, secret) {
  const parts = Object.fromEntries(String(header || '').split(',').map(p => {
    const i = p.indexOf('=');
    return i > 0 ? [p.slice(0, i).trim(), p.slice(i + 1).trim()] : [p, ''];
  }));
  if (!parts.t || !parts.v1) return false;
  const ts = Number(parts.t);
  const tsMs = ts > 1e12 ? ts : ts * 1000;
  if (!Number.isFinite(tsMs) || Math.abs(Date.now() - tsMs) > 5 * 60 * 1000) return false;
  const expected = crypto.createHmac('sha256', secret).update(parts.t + '.' + raw).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(parts.v1);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8');
  let config;
  try { config = validapayConfig(); } catch { return res.status(503).json({error: 'config'}); }
  const secret = config.webhookSecret;
  if (secret && !validSignature(raw, req.headers['x-webhook-signature'], secret)) {
    return res.status(401).json({ error: 'signature' });
  }
  let payload = {};
  try { payload = JSON.parse(raw || '{}'); } catch { return res.status(400).json({ error: 'json' }); }
  const event = payload.event || payload.type || req.headers['x-webhook-event'] || '';
  const data = payload.data || payload.charge || payload;
  const chargeId = data.chargeId || data.id || payload.chargeId || null;
  if (event === 'payment.success' && chargeId) {
    await ensureSaleNotified(String(chargeId));
  }
  return res.status(200).json({ ok: true });
};

module.exports.config = { api: { bodyParser: false } };
