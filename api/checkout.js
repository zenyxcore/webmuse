// Checkout WebMuse via ValidaPay (mesmo esquema do PLENA 2027).
// Preços fechados no servidor: o navegador não escolhe valor.
// Envs necessárias (Vercel projeto webmuse, Production):
// VALIDAPAY_CLIENT_ID, VALIDAPAY_CLIENT_SECRET e, pro cartão,
// VALIDAPAY_PUBLIC_ID. Sem env, responde 503 claro e nada é cobrado.
const { ensureSaleNotified } = require('./_notify');
const { sanitizeUtms } = require('./_utm');
const { validapayConfig } = require('./_validapay');
const PLANS = { premium: 4790, basico: 2790 };
const PLAN_NAMES = { premium: 'WebMuse Premium', basico: 'WebMuse Básico' };
const BUMPS = { nichos: 1990, cliente: 1490 };
const BUMP_NAMES = { nichos: 'Pacote 10 Nichos Prontos', cliente: 'Kit Cliente Fechado' };

async function token(scope, config) {
  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: config.clientId || '',
    client_secret: config.clientSecret || '',
    scope
  });
  const response = await fetch(config.oauthUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(6000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.access_token) throw new Error('auth ' + response.status);
  return data.access_token;
}

async function provider(path, accessToken, body, config) {
  const response = await fetch(config.apiUrl + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: 'Bearer ' + accessToken,
      ...(body ? { 'Content-Type': 'application/json' } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(10000)
  });
  return { ok: response.ok, status: response.status, data: await response.json().catch(() => ({})) };
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });

  let config;
  try { config = validapayConfig(); } catch { return res.status(503).json({error: 'config', message: 'Ambiente de pagamento inválido.'}); }
  if (!config.clientId || !config.clientSecret) {
    return res.status(503).json({
      error: 'config',
      message: 'O checkout está em configuração e nenhuma cobrança foi feita. Volte em instantes para concluir sua compra.'
    });
  }

  const body = req.body || {};
  const plan = body.plan ?? body.plano;
  const bumps = body.bumps ?? body.complementos ?? [];
  const name = body.name ?? body.nome;
  const { email, cardToken, deviceId, installments } = body;
  const documentNumber = String(body.documentNumber ?? body.cpf ?? '').replace(/\D/g, '');
  const phone = String(body.phone ?? body.whatsapp ?? '').replace(/\D/g, '');
  const method = body.method ?? (body.metodo === 'cartao' ? 'creditcard' : body.metodo) ?? 'pix';
  const utm = sanitizeUtms(body);

  if (!Object.hasOwn(PLANS, plan) || !Array.isArray(bumps) || typeof name !== 'string' ||
      !name.trim() || typeof email !== 'string' || !email.trim() ||
      !/^\d{11}(\d{3})?$/.test(documentNumber) || !['pix', 'creditcard'].includes(method)) {
    return res.status(400).json({ error: 'dados', message: 'Confira os dados do pedido e tente de novo.' });
  }
  if (method === 'creditcard' && (!cardToken || !deviceId || !config.publicId)) {
    return res.status(400).json({ error: 'cartao', message: 'O cartão está indisponível neste checkout. Você pode continuar com Pix.' });
  }
  const chosen = [...new Set(bumps.filter(bump => Object.hasOwn(BUMPS, bump)))];
  const subtotal = PLANS[plan] + chosen.reduce((sum, bump) => sum + BUMPS[bump], 0);
  const amount = subtotal / 100;

  try {
    const payload = {
      paymentMethod: method,
      externalId: 'webmuse-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8),
      amount,
      description: PLAN_NAMES[plan] + (chosen.length ? ' + ' + chosen.map(b => BUMP_NAMES[b]).join(' + ') : ''),
      statementDescriptor: 'WEBMUSE',
      customer: {
        name: name.trim(), email: email.trim(), documentNumber,
        ...(phone ? { phone: '55' + (phone.length > 11 ? phone.replace(/^55/, '') : phone) } : {})
      },
      metadata: { plan, bumps: chosen.join(','), source: 'webmusebr.vercel.app', ...utm }
    };
    if (method === 'creditcard') {
      payload.cardToken = cardToken;
      payload.deviceId = deviceId;
      payload.installments = Math.min(12, Math.max(1, Math.trunc(Number(installments) || 1)));
      payload.freeInstallments = 12;
      payload.passFeesToCustomer = false;
    }

    if (method === 'pix') payload.expirationMinutes = 15;
    const accessToken = await token('charges/write charges/read', config);
    const response = await provider('/v1/charges', accessToken, payload, config);
    const payment = response.data;
    if (!response.ok || payment.success === false) {
      return res.status(response.ok ? 502 : response.status).json({
        error: 'pagamento',
        message: response.status === 402
          ? 'O cartão foi recusado e nada foi cobrado. Você pode tentar outro cartão ou usar Pix.'
          : 'O pagamento não pôde ser iniciado agora e nada foi cobrado.'
      });
    }

    const chargeId = payment.chargeId || payment.id || null;
    if (!chargeId) return res.status(502).json({ error: 'pagamento', message: 'Não recebemos a confirmação do pedido.' });

    const finalStatus = payment.status || (method === 'creditcard' && payment.success === true ? 'PAID' : 'PENDING');
    if (String(finalStatus).toUpperCase() === 'PAID') {
      await ensureSaleNotified(chargeId, { fbp: body.fbp || null, fbc: body.fbc || null, utm });
    }
    return res.status(200).json({
      chargeId,
      environment: config.environment,
      status: finalStatus,
      amount,
      pix: payment.pix ? { emv: payment.pix.emv || null, qrCode: payment.pix.qrCode || null, expiresAt: payment.pix.expiresAt || payment.expiresAt || null } : null,
      utm
    });
  } catch {
    return res.status(502).json({ error: 'servidor', message: 'A confirmação do pagamento está indisponível no momento e nada foi cobrado.' });
  }
};
