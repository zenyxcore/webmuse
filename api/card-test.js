const crypto = require('crypto');
// Gate: header x-test-secret igual à env WEBMUSE_TEST_SECRET (defina na Vercel antes de testar).
const SANDBOX = 'https://sandbox.validapay.com.br';
const CARDS = { approved: '4111111111111111', declined: '4000000000000002' };

async function postJson(url, body, headers) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(headers || {}) }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, d };
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const expected = process.env.WEBMUSE_TEST_SECRET || '';
  const given = String(req.headers['x-test-secret'] || '');
  if (!expected) return res.status(503).json({ error: 'config', message: 'Defina WEBMUSE_TEST_SECRET para usar o teste sandbox.' });
  const a = Buffer.from(given), b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return res.status(401).json({ error: 'unauthorized' });
  const kind = (req.body || {}).card;
  if (!CARDS[kind]) return res.status(400).json({ error: 'card' });
  const publicId = process.env.VALIDAPAY_SANDBOX_PUBLIC_ID;
  const clientId = process.env.VALIDAPAY_SANDBOX_CLIENT_ID;
  const clientSecret = process.env.VALIDAPAY_SANDBOX_CLIENT_SECRET;
  if (!publicId || !clientId || !clientSecret) return res.status(503).json({ error: 'missing_envs', hasPublicId: !!publicId, hasClientId: !!clientId, hasClientSecret: !!clientSecret });
  const customer = kind === 'approved' ? { name: 'Teste WebMuse', email: 'teste@webmusebr.vercel.app', document: '11144477735' } : { name: 'Teste WebMuse Recusa', email: 'teste.recusa@webmusebr.vercel.app', document: '52998224725' };
  try {
    // collectDevice do SDK @validapay/tokenize (environment sandbox), sem montar fingerprint no servidor
    const session = await postJson(SANDBOX + '/v1/payment-sessions', { publicId });
    if (!session.ok) return res.status(502).json({ step: 'collectDevice', http: session.status, error: session.d.message || session.d.error || null, code: session.d.code || null });
    const deviceId = session.d.fingerprint && session.d.fingerprint.dfpId ? session.d.fingerprint.dfpId : null;
    // tokenize do SDK
    const tok = await postJson(SANDBOX + '/v1/payment-sessions/payment-methods', {
      publicId,
      cardHolderName: 'TESTE WEBMUSE',
      number: CARDS[kind],
      cvv: '123',
      expiration: '12/2030',
      customer
    });
    if (!tok.ok) return res.status(502).json({ step: 'tokenize', http: tok.status, error: tok.d.message || tok.d.error || null, code: tok.d.code || null, hasDeviceId: !!deviceId });
    const cardToken = tok.d.cardToken || tok.d.token || null;
    if (!cardToken) return res.status(502).json({ step: 'tokenize', error: 'sem cardToken', keys: Object.keys(tok.d) });
    // OAuth sandbox
    const tr = await fetch('https://oauth2-sandbox.validapay.com.br/auth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'client_credentials', client_id: clientId, client_secret: clientSecret, scope: 'checkouts/write charges/read' })
    });
    const td = await tr.json().catch(() => ({}));
    if (!tr.ok || !td.access_token) return res.status(502).json({ step: 'oauth', http: tr.status, error: td.error || td.message || null });
    const auth = { Authorization: 'Bearer ' + td.access_token };
    const charge = await postJson(SANDBOX + '/v1/charges', {
      paymentMethod: 'creditcard',
      externalId: 'webmuse-sandbox-card-' + kind + '-' + Date.now() + '-' + Math.random().toString(36).slice(2,10),
      amount: 1.00,
      description: 'TESTE SANDBOX CARTAO WEBMUSE',
      statementDescriptor: 'WEBMUSE',
      installments: 1,
      cardToken,
      deviceId,
      customer: { name: customer.name, email: customer.email, documentNumber: customer.document },
      metadata: { source: 'sandbox-card-test', card: kind }
    }, auth);
    const chargeId = charge.d.chargeId || charge.d.id || null;
    let finalStatus = charge.d.status || null;
    if (chargeId) {
      for (let i = 0; i < 5; i++) {
        const sr = await fetch(SANDBOX + '/v1/charges/' + encodeURIComponent(chargeId) + '/status', { headers: auth });
        const sd = await sr.json().catch(() => ({}));
        if (sd.status) finalStatus = sd.status;
        if (['PAID', 'FAILED', 'CANCELED', 'REFUSED', 'DECLINED'].includes(String(finalStatus).toUpperCase())) break;
        await new Promise(r => setTimeout(r, 1500));
      }
    }
    let telegram = false;
    if (kind === 'approved' && String(finalStatus).toUpperCase() === 'PAID') {
      const token = process.env.TELEGRAM_BOT_TOKEN;
      const chatId = process.env.TELEGRAM_CHAT_ID;
      if (token && chatId) {
        const text = '✅ VENDA APROVADA\n\n💰 R$ 1,00 no cartão\n📦 WEBMUSE TESTE SANDBOX CARTÃO\n👤 Teste WebMuse\n📧 teste@webmusebr.vercel.app\n\nTeste sandbox, nenhuma venda real.';
        const sr = await fetch('https://api.telegram.org/bot' + token + '/sendMessage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: chatId, text }) });
        const sd = await sr.json().catch(() => ({}));
        telegram = !!(sr.ok && sd.ok);
      }
    }
    return res.status(200).json({
      ok: true, card: kind, hasDeviceId: !!deviceId, tokenized: true,
      chargeHttp: charge.status, chargeId, chargeStatus: charge.d.status || null,
      finalStatus, error: charge.d.message || charge.d.error || null, code: charge.d.code || null,
      telegram
    });
  } catch (e) {
    return res.status(502).json({ error: 'servidor', detail: String(e && e.message || e).slice(0, 200) });
  }
};
