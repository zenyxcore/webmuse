// Config pública da página: só valores que podem ir pro navegador.
// Pixel ID e Public ID do ValidaPay (tokenização do cartão) vêm das envs
// META_PIXEL_ID e VALIDAPAY_PUBLIC_ID. Nenhum segredo passa por aqui.
module.exports = async (req, res) => {
  if (req.method !== 'GET') return res.status(405).json({ error: 'method' });
  res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=30');
  return res.status(200).json({
    pixelId: process.env.META_PIXEL_ID || null,
    validapayPublicId: process.env.VALIDAPAY_PUBLIC_ID || null,
    checkoutReady: Boolean(process.env.VALIDAPAY_CLIENT_ID && process.env.VALIDAPAY_CLIENT_SECRET)
  });
};
