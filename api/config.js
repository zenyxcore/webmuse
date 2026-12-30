const { validapayConfig } = require('./_validapay');
// Só expõe identificadores públicos e o ambiente, nunca segredos.
module.exports = async (req, res) => {
  if (req.method !== 'GET') return res.status(405).json({ error: 'method' });
  res.setHeader('Cache-Control', 'no-store');
  try {
    const config = validapayConfig();
    return res.status(200).json({
      pixelId: config.sandbox ? null : (process.env.META_PIXEL_ID || null),
      validapayPublicId: config.publicId,
      validapayEnvironment: config.environment,
      checkoutReady: Boolean(config.clientId && config.clientSecret)
    });
  } catch { return res.status(503).json({error: 'config', checkoutReady: false}); }
};
