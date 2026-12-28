// Serverless Function + Vercel Cron diario:
// Recordatorios automáticos 1 día antes de vencer, el mismo día de vencimiento
// y oferta "Solo por hoy S/4 (antes S/5)" al día siguiente SOLO si no renovó ni publicó otra vacante.
import {
  getAdminActionSecret,
  runRenewalLifecycleSweep
} from './_publications.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Método no permitido. Solo GET o POST.' });
  }

  const cronSecret = String(process.env.CRON_SECRET || '').trim();
  const adminSecret = getAdminActionSecret();
  const authHeader = String(req.headers?.authorization || '').replace(/^Bearer\s+/i, '').trim();
  const headerToken = String(
    req.headers?.['x-cron-secret'] ||
    req.headers?.['x-admin-token'] ||
    req.query?.secret ||
    ''
  ).trim();
  const isVercelCron =
    String(req.headers?.['x-vercel-cron'] || '') === '1' ||
    /vercel-cron/i.test(String(req.headers?.['user-agent'] || ''));

  const validCronBearer = Boolean(cronSecret && authHeader === cronSecret);
  const validAdminToken = Boolean(adminSecret && (authHeader === adminSecret || headerToken === adminSecret));
  const authorized = validCronBearer || validAdminToken || (!cronSecret && isVercelCron);

  if (!authorized) {
    return res.status(403).json({ ok: false, error: 'No autorizado para ejecutar el cron.' });
  }

  const dryRun = String(req.query?.dryRun || '') === '1' || req.body?.dryRun === true;
  const forceJobId = String(req.query?.jobId || req.body?.jobId || '').trim();

  try {
    const result = await runRenewalLifecycleSweep({ dryRun, forceJobId });
    return res.status(200).json(result);
  } catch (err) {
    console.error('Error en lifecycle-cron:', err);
    return res.status(500).json({ ok: false, error: err?.message || 'Error interno en lifecycle-cron.' });
  }
}
