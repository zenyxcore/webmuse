// Notificação de venda confirmada WebMuse: Telegram + Meta CAPI.
// Fonte da verdade é a API ValidaPay: só notifica com status PAID conferido
// no detalhe da cobrança, nunca pelo payload recebido.
const crypto = require('crypto');
const { validapayConfig } = require('./_validapay');
const { sanitizeUtms, metadataUtms } = require('./_utm');

const notified = globalThis.__webmuseNotified || (globalThis.__webmuseNotified = new Set());

async function token(config) {
  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: config.clientId || '',
    client_secret: config.clientSecret || '',
    scope: 'charges/read'
  });
  const r = await fetch(config.oauthUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(4000)
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.access_token) throw new Error('auth');
  return d.access_token;
}

async function chargeDetail(chargeId, config) {
  const t = await token(config);
  const r = await fetch(config.apiUrl + '/v1/charges/' + encodeURIComponent(chargeId), {
    headers: { Authorization: 'Bearer ' + t },
    signal: AbortSignal.timeout(4000)
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('detail ' + r.status);
  return d.charge || d.data || d;
}

// A ValidaPay account can send events from multiple products to this webhook.
function isWebMuseCharge(charge) {
  const externalId = String(charge.externalId || charge.external_id || '').trim();
  const metadata = charge.metadata && typeof charge.metadata === 'object' ? charge.metadata : {};
  const source = String(metadata.source || '').trim().toLowerCase();
  return /^webmuse-\d+-[a-z0-9]+$/.test(externalId) ||
    source === 'webmusebr.vercel.app';
}

function sha256(value) {
  return crypto.createHash('sha256').update(String(value).trim().toLowerCase()).digest('hex');
}

function money(value) {
  const n = Number(value);
  return Number.isFinite(n) ? 'R$ ' + n.toFixed(2).replace('.', ',') : 'valor não informado';
}

async function sendTelegram(charge, utm, sandbox) {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!botToken || !chatId) return false;
  const customer = charge.customer || {};
  const method = String(charge.paymentType || charge.paymentMethod || '').toUpperCase();
  const methodLabel = method.includes('PIX') ? 'Pix' : method.includes('CARD') || method.includes('CREDIT') ? 'Cartão' : 'Pagamento';
  const product = charge.description || charge.productName || charge.price?.name || 'WebMuse';
  const lines = [
    sandbox ? '🧪 TESTE SANDBOX · WEBMUSE' : '✅ VENDA APROVADA · WEBMUSE',
    '',
    '💰 ' + money(charge.amount) + ' no ' + methodLabel,
    '📦 ' + product
  ];
  if (sandbox) lines.push('Teste de pagamento aprovado. Nenhuma venda real.');
  if (utm.utm_content) lines.push('🎯 Criativo: ' + utm.utm_content);
  if (utm.utm_campaign) lines.push('📣 Campanha: ' + utm.utm_campaign);
  if (utm.utm_source || utm.utm_medium) {
    lines.push('🌐 Origem: ' + [utm.utm_source, utm.utm_medium].filter(Boolean).join(' / '));
  }
  if (customer.name) lines.push('👤 ' + customer.name);
  if (customer.email) lines.push('📧 ' + customer.email);
  const r = await fetch('https://api.telegram.org/bot' + botToken + '/sendMessage', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text: lines.join('\n') }),
    signal: AbortSignal.timeout(3500)
  });
  const d = await r.json().catch(() => ({}));
  return Boolean(r.ok && d.ok);
}

async function sendCapi(charge, chargeId, context, utm) {
  const capiToken = process.env.META_CAPI_TOKEN;
  const pixelId = process.env.META_PIXEL_ID;
  if (!capiToken || !pixelId) return false;
  const customer = charge.customer || {};
  const userData = {};
  if (customer.email) userData.em = [sha256(customer.email)];
  const phone = String(customer.phone || '').replace(/\D/g, '');
  if (phone) userData.ph = [sha256(phone.startsWith('55') ? phone : '55' + phone)];
  if (context?.fbp) userData.fbp = context.fbp;
  if (context?.fbc) userData.fbc = context.fbc;
  const r = await fetch('https://graph.facebook.com/v21.0/' + pixelId + '/events?access_token=' + encodeURIComponent(capiToken), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      data: [{
        event_name: 'Purchase',
        event_time: Math.floor(Date.now() / 1000),
        event_id: chargeId,
        action_source: 'website',
        event_source_url: 'https://webmusebr.vercel.app/',
        user_data: userData,
        custom_data: { currency: 'BRL', value: Number(charge.amount) || 0, ...utm }
      }]
    }),
    signal: AbortSignal.timeout(3500)
  });
  return r.ok;
}

// Retorna {paid, notified}. Nunca lança: notificação não pode quebrar checkout.
async function ensureSaleNotified(chargeId, context) {
  try {
    const config = validapayConfig(context?.environment);
    const notificationKey = config.environment + ':' + chargeId;
    if (!config.clientId || !config.clientSecret) {
      return { paid: false, notified: false, error: true };
    }
    if (!chargeId || notified.has(notificationKey)) return { paid: true, notified: false, deduped: true };
    notified.add(notificationKey);
    const charge = await chargeDetail(chargeId, config);
    if (String(charge.status || '').toUpperCase() !== 'PAID') {
      notified.delete(notificationKey);
      return { paid: false, notified: false };
    }
    if (!isWebMuseCharge(charge)) {
      notified.delete(notificationKey);
      console.warn('WebMuse ignored foreign paid charge');
      return { paid: false, notified: false, foreign: true };
    }
    const utm = { ...sanitizeUtms(context || {}), ...metadataUtms(charge) };
    const [telegram, capi] = await Promise.all([
      sendTelegram(charge, utm, config.sandbox).catch(() => false),
      config.sandbox ? Promise.resolve(false) : sendCapi(charge, chargeId, context, utm).catch(() => false)
    ]);
    if (!telegram && (config.sandbox || !process.env.META_CAPI_TOKEN)) notified.delete(config.environment + ':' + chargeId);
    return { paid: true, notified: telegram, capi };
  } catch (e) {
    try { notified.delete(validapayConfig(context?.environment).environment + ':' + chargeId); } catch {}
    console.error('WebMuse sale notify:', e.message);
    return { paid: false, notified: false, error: true };
  }
}

module.exports = { ensureSaleNotified };
