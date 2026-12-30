// Rota operacional temporária: só sandbox, com chave de teste configurada no servidor.
// Nunca paga ou simula uma cobrança de produção.
const crypto = require('crypto');
const { validapayConfig, validChargeId } = require('./_validapay');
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
  const { chargeId, action, emv } = req.body || {};
  if ((!['find'].includes(action) && !validChargeId(chargeId, config)) || !['pay','notify','find'].includes(action) || (action === 'find' && (typeof emv !== 'string' || emv.length < 30 || emv.length > 1000))) return res.status(400).json({error: 'invalid_test'});
  if (!config.clientId || !config.clientSecret) return res.status(503).json({error: 'missing_sandbox_credentials'});
  try {
    if (action === 'notify') {
      const result = await ensureSaleNotified(chargeId, {environment: 'sandbox'});
      return res.status(200).json(result);
    }
    const tokenResponse = await fetch(config.oauthUrl, {
      method: 'POST', headers: {'Content-Type':'application/x-www-form-urlencoded'},
      body: new URLSearchParams({grant_type:'client_credentials',client_id:config.clientId,client_secret:config.clientSecret,scope:action === 'find' ? 'charges/read' : 'charges/read wallet/write'}),
      signal: AbortSignal.timeout(6000)
    });
    const token = await tokenResponse.json().catch(()=>({}));
    if (!tokenResponse.ok || !token.access_token) return res.status(502).json({error:'sandbox_auth',http:tokenResponse.status});
    const headers = {Authorization:'Bearer '+token.access_token};
    if (action === 'find') {
      const response = await fetch(config.apiUrl + '/v1/charges?search=' + encodeURIComponent('Teste WebMuse Sandbox') + '&limit=15', {headers,signal:AbortSignal.timeout(6000)});
      const data = await response.json().catch(()=>({}));
      if (!response.ok) return res.status(response.status).json({error:'sandbox_lookup',http:response.status});
      const rows = Array.isArray(data) ? data : data.data || data.charges || data.items || [];
      const matches = [];
      for (const row of rows.slice(0,15)) {
        const rowId = row.chargeId || row.id;
        if (!validChargeId(rowId, config)) continue;
        const dr = await fetch(config.apiUrl+'/v1/charges/'+encodeURIComponent(rowId), {headers,signal:AbortSignal.timeout(4000)});
        const dp = await dr.json().catch(()=>({}));const detail = dp.charge || dp.data || dp;
        if (dr.ok && detail.pix?.emv === emv && String(detail.externalId || '').startsWith('webmuse-') && detail.customer?.email === 'webmuse-sandbox@example.com') matches.push({chargeId:rowId,status:detail.status,createdAt:detail.createdAt || row.createdAt});
      }
      if (matches.length) return res.status(200).json({sandbox:true,matches});
      return res.status(404).json({error:'sandbox_test_charge_not_found'});
    }
    const detailResponse = await fetch(config.apiUrl+'/v1/charges/'+encodeURIComponent(chargeId),{headers,signal:AbortSignal.timeout(6000)});
    const detailPayload = await detailResponse.json().catch(()=>({}));
    const detail = detailPayload.charge || detailPayload.data || detailPayload;
    if (!detailResponse.ok || !String(detail.externalId || '').startsWith('webmuse-')) return res.status(400).json({error:'not_webmuse_test_charge'});
    const response = await fetch(config.apiUrl+'/v1/wallet/pay/'+encodeURIComponent(chargeId), {method:'POST',headers,signal:AbortSignal.timeout(15000)});
    const data = await response.json().catch(()=>({}));
    return res.status(response.status).json({sandbox:true,chargeId,status:data.status || null,ok:response.ok,error:data.error?.code || null});
  } catch { return res.status(502).json({error:'sandbox_test_unavailable'}); }
};
