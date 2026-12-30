// Rota operacional temporária: só sandbox, com chave de teste configurada no servidor.
// Nunca paga ou simula uma cobrança de produção.
const crypto = require('crypto');
const { validapayConfig } = require('./_validapay');
const { ensureSaleNotified } = require('./_notify');
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({error: 'method'});
  const expected = process.env.WEBMUSE_TEST_SECRET || '';
  const given = String(req.headers['x-test-secret'] || '');
  if (!expected) return res.status(404).json({error: 'disabled'});
  const a = Buffer.from(given), b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a,b)) return res.status(401).json({error: 'unauthorized'});
  const config = validapayConfig();
  if (!config.sandbox) return res.status(409).json({error: 'sandbox_only'});
  const { chargeId, action } = req.body || {};
  if (!/^cha_[\w-]+$/.test(String(chargeId || '')) || !['pay','notify'].includes(action)) return res.status(400).json({error: 'invalid_test'});
  if (!config.clientId || !config.clientSecret) return res.status(503).json({error: 'missing_sandbox_credentials'});
  try {
    if (action === 'notify') {
      const result = await ensureSaleNotified(chargeId, {environment: 'sandbox'});
      return res.status(200).json(result);
    }
    const tokenResponse = await fetch(config.oauthUrl, {
      method: 'POST', headers: {'Content-Type':'application/x-www-form-urlencoded'},
      body: new URLSearchParams({grant_type:'client_credentials',client_id:config.clientId,client_secret:config.clientSecret,scope:'charges/read wallet/write'}),
      signal: AbortSignal.timeout(6000)
    });
    const token = await tokenResponse.json().catch(()=>({}));
    if (!tokenResponse.ok || !token.access_token) return res.status(502).json({error:'sandbox_auth',http:tokenResponse.status});
    const headers = {Authorization:'Bearer '+token.access_token};
    const detailResponse = await fetch(config.apiUrl+'/v1/charges/'+encodeURIComponent(chargeId),{headers,signal:AbortSignal.timeout(6000)});
    const detailPayload = await detailResponse.json().catch(()=>({}));
    const detail = detailPayload.charge || detailPayload.data || detailPayload;
    if (!detailResponse.ok || !String(detail.externalId || '').startsWith('webmuse-')) return res.status(400).json({error:'not_webmuse_test_charge'});
    const response = await fetch(config.apiUrl+'/v1/wallet/pay/'+encodeURIComponent(chargeId), {method:'POST',headers,signal:AbortSignal.timeout(6000)});
    const data = await response.json().catch(()=>({}));
    return res.status(response.status).json({sandbox:true,chargeId,status:data.status || null,ok:response.ok,error:data.error?.code || null});
  } catch { return res.status(502).json({error:'sandbox_test_unavailable'}); }
};
