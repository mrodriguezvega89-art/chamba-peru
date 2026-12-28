// Serverless Function para Vercel: Tarjeta PNG dinámica para compartir vacantes (Facebook, WhatsApp, OG)
import { resolveAnyJobForCard, renderJobCardPng } from './_jobCard.js';

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return res.status(405).json({ error: 'Método no permitido' });
  }

  const jobId = String(req.query?.id || '').trim();
  const formatRaw = String(req.query?.format || 'square').trim().toLowerCase();
  const format = formatRaw === 'og' ? 'og' : 'square';

  try {
    const job = jobId ? await resolveAnyJobForCard(jobId) : null;
    const pngBuffer = await renderJobCardPng(job, { format });

    res.setHeader('Content-Type', 'image/png');
    res.setHeader(
      'Cache-Control',
      job
        ? 'public, s-maxage=1800, stale-while-revalidate=86400'
        : 'public, s-maxage=300, stale-while-revalidate=600'
    );
    if (req.method === 'HEAD') {
      return res.status(200).end();
    }
    return res.status(200).send(pngBuffer);
  } catch (err) {
    console.error('Error generando job-card PNG:', err);
    return res.status(500).json({ error: err?.message || 'Error al generar tarjeta' });
  }
}
