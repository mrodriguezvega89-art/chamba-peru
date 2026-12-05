// Serverless Function para Vercel: Contador global REAL de visitas y clics en vacantes
// Soporta Upstash Redis / Vercel KV si están configurados, o almacenamiento atómico compartido vía Abacus como respaldo activo inmediato.

const CRAWLER_UA_PATTERN = /bot\b|crawl|spider|slurp|googlebot|bingbot|yandex|baiduspider|facebookexternalhit|whatsapp|telegrambot|discordbot|lighthouse|pagespeed|headlesschrome/i;

function getUpstashConfig() {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '';
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '';
  if (!url || !token) return null;
  return { url: url.replace(/\/+$/, ''), token };
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 2500) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function upstashGetAll(cfg) {
  const r = await fetchWithTimeout(`${cfg.url}/mget/chambaperu_visits/chambaperu_clicks`, {
    headers: { Authorization: `Bearer ${cfg.token}` }
  });
  if (!r.ok) throw new Error(`Upstash status ${r.status}`);
  const data = await r.json();
  const [v, c] = data?.result || [0, 0];
  return {
    visits: Number(v || 0),
    clicks: Number(c || 0),
    storage: 'upstash-redis'
  };
}

async function upstashIncrement(cfg, key) {
  await fetchWithTimeout(`${cfg.url}/incr/${key}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.token}` }
  });
  return upstashGetAll(cfg);
}

const ABACUS_BASE = 'https://abacus.jasoncameron.dev';
const ABACUS_NS = process.env.METRICS_NAMESPACE || 'chamba-peru-one-real-v1';

async function abacusReadKey(key) {
  const r = await fetchWithTimeout(`${ABACUS_BASE}/get/${encodeURIComponent(ABACUS_NS)}/${key}`);
  if (r.status === 404) return 0;
  if (!r.ok) throw new Error(`Abacus get status ${r.status}`);
  const data = await r.json();
  return Number(data?.value ?? 0);
}

async function abacusHitKey(key) {
  const r = await fetchWithTimeout(`${ABACUS_BASE}/hit/${encodeURIComponent(ABACUS_NS)}/${key}`);
  if (!r.ok) throw new Error(`Abacus hit status ${r.status}`);
  const data = await r.json();
  return Number(data?.value ?? 0);
}

async function abacusGetAll() {
  const [visits, clicks] = await Promise.all([
    abacusReadKey('visits'),
    abacusReadKey('clicks')
  ]);
  return { visits, clicks, storage: 'abacus-global' };
}

async function abacusIncrement(key) {
  const otherKey = key === 'visits' ? 'clicks' : 'visits';
  const [newVal, otherVal] = await Promise.all([
    abacusHitKey(key),
    abacusReadKey(otherKey)
  ]);
  return {
    visits: key === 'visits' ? newVal : otherVal,
    clicks: key === 'clicks' ? newVal : otherVal,
    storage: 'abacus-global'
  };
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Método no permitido.' });
  }

  const upstashCfg = getUpstashConfig();

  try {
    if (req.method === 'GET') {
      const stats = upstashCfg ? await upstashGetAll(upstashCfg) : await abacusGetAll();
      return res.status(200).json({ ok: true, ...stats });
    }

    const ua = String(req.headers?.['user-agent'] || '');
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const type = body?.type === 'click' ? 'click' : body?.type === 'visit' ? 'visit' : '';
    if (!type) {
      return res.status(400).json({ error: 'Tipo de métrica inválido (use visit o click).' });
    }

    // Evitar que rastreadores de buscadores o vistas previas inflen el contador real
    if (CRAWLER_UA_PATTERN.test(ua)) {
      const stats = upstashCfg ? await upstashGetAll(upstashCfg) : await abacusGetAll();
      return res.status(200).json({ ok: true, ignoredBot: true, ...stats });
    }

    const redisKey = type === 'visit' ? 'chambaperu_visits' : 'chambaperu_clicks';
    const abacusKey = type === 'visit' ? 'visits' : 'clicks';

    const stats = upstashCfg
      ? await upstashIncrement(upstashCfg, redisKey)
      : await abacusIncrement(abacusKey);

    return res.status(200).json({ ok: true, ...stats });
  } catch (err) {
    return res.status(503).json({
      ok: false,
      error: err?.message || 'Servicio de métricas temporalmente no disponible'
    });
  }
}
