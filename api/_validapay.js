// Endereços e credenciais por ambiente. Nunca caia de sandbox para produção.
function validapayConfig(override) {
  const environment = String(override || process.env.VALIDAPAY_ENV || 'production').trim().toLowerCase();
  if (!['production', 'sandbox'].includes(environment)) throw new Error('invalid VALIDAPAY_ENV');
  const sandbox = environment === 'sandbox';
  const hasDedicated = sandbox && Boolean(process.env.VALIDAPAY_SANDBOX_CLIENT_ID || process.env.VALIDAPAY_SANDBOX_CLIENT_SECRET);
  return {
    environment, sandbox,
    apiUrl: sandbox ? 'https://sandbox.validapay.com.br' : 'https://api.validapay.com.br',
    oauthUrl: sandbox ? 'https://oauth2-sandbox.validapay.com.br/auth/token' : 'https://oauth2.validapay.com.br/auth/token',
    clientId: hasDedicated ? process.env.VALIDAPAY_SANDBOX_CLIENT_ID : process.env.VALIDAPAY_CLIENT_ID,
    clientSecret: hasDedicated ? process.env.VALIDAPAY_SANDBOX_CLIENT_SECRET : process.env.VALIDAPAY_CLIENT_SECRET,
    publicId: sandbox ? (process.env.VALIDAPAY_SANDBOX_PUBLIC_ID || null) : (process.env.VALIDAPAY_PUBLIC_ID || null),
    webhookSecret: sandbox ? (process.env.VALIDAPAY_SANDBOX_WEBHOOK_SECRET || process.env.VALIDAPAY_WEBHOOK_SECRET) : process.env.VALIDAPAY_WEBHOOK_SECRET
  };
}
function validChargeId(id, config) {
  return (config.sandbox ? /^(?:SANDBOX_)?cha_[\w-]+$/ : /^cha_[\w-]+$/).test(String(id || ''));
}
module.exports = { validapayConfig, validChargeId };
