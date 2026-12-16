// Serverless Function para Vercel: Medición anónima de clics en el botón de postulación (sin datos personales)
import { getUpstashConfig, getSupabaseConfig } from './_publications.js';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept, Authorization, x-admin-token');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') return res.status(200).end();

  const kv = getUpstashConfig();
  const sb = getSupabaseConfig();

  if (req.method === 'GET') {
    const adminToken = process.env.ADMIN_STATS_TOKEN || '';
    const authHeader = String(req.headers?.['x-admin-token'] || req.headers?.authorization || '').replace(/^Bearer\s+/i, '').trim();
    if (!adminToken || authHeader !== adminToken) {
      return res.status(403).json({
        ok: false,
        error: 'Acceso restringido a empresa o administración. Configura ADMIN_STATS_TOKEN.'
      });
    }

    const jobId = String(req.query?.jobId || '').trim();
    if (!jobId) return res.status(400).json({ ok: false, error: 'Se requiere jobId.' });

    if (sb) {
      try {
        const r = await fetch(`${sb.url}/rest/v1/direct_publications?id=eq.${encodeURIComponent(jobId)}&select=id,clicks_to_apply`, {
          headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}` }
        });
        if (r.ok) {
          const rows = await r.json();
          if (Array.isArray(rows) && rows[0]) {
            return res.status(200).json({ ok: true, jobId, clicksToApply: Number(rows[0].clicks_to_apply || 0), storage: 'supabase' });
          }
        }
      } catch { /* fallback below */ }
    }

    if (kv) {
      try {
        const r = await fetch(`${kv.url}/get/${encodeURIComponent(`vakania_job_clicks:${jobId}`)}`, {
          headers: { Authorization: `Bearer ${kv.token}` }
        });
        if (r.ok) {
          const data = await r.json();
          return res.status(200).json({ ok: true, jobId, clicksToApply: Number(data?.result || 0), storage: 'upstash' });
        }
      } catch { /* fallback below */ }
    }

    return res.status(200).json({
      ok: true,
      jobId,
      clicksToApply: null,
      persisted: false,
      message: 'Sin base de datos configurada para lectura histórica de clics.'
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método no permitido.' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const jobId = String(body.jobId || '').trim().slice(0, 80);
    const sourceType = body.sourceType === 'direct' ? 'direct' : 'api';
    const plan = body.plan ? String(body.plan).trim().slice(0, 32) : null;
    const timestamp = new Date().toISOString();

    if (!jobId) {
      return res.status(400).json({ ok: false, error: 'Se requiere jobId válido.' });
    }

    // No almacenar IP ni datos personales del postulante: únicamente evento anónimo
    const eventPayload = { jobId, date: timestamp, sourceType, plan };
    let persisted = false;
    let storage = 'none';

    if (kv) {
      try {
        const incrRes = await fetch(`${kv.url}/incr/${encodeURIComponent(`vakania_job_clicks:${jobId}`)}`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${kv.token}` }
        });
        if (incrRes.ok) {
          persisted = true;
          storage = 'upstash';
        }
      } catch { /* noop */ }
    }

    if (sb) {
      try {
        const rpcRes = await fetch(`${sb.url}/rest/v1/rpc/increment_job_clicks`, {
          method: 'POST',
          headers: {
            apikey: sb.key,
            Authorization: `Bearer ${sb.key}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ target_job_id: jobId, click_source_type: sourceType, click_plan: plan })
        });
        if (rpcRes.ok) {
          persisted = true;
          storage = 'supabase';
        }
      } catch { /* noop */ }
    }

    return res.status(200).json({
      ok: true,
      persisted,
      storage,
      event: eventPayload
    });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err?.message || 'Payload inválido.' });
  }
}
