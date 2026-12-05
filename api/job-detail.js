// Serverless Function para Vercel: Carga bajo demanda de detalles completos de una vacante
// Solo consulta dominios oficiales permitidos y cachea en Edge 1 hora.
const ALLOWED_HOSTS = new Set([
  'pe.computrabajo.com',
  'mtpe-candidatos.empleosperu.gob.pe',
  'aenza.hiringroom.com'
]);

const CHROME_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Accept-Language': 'es-PE,es;q=0.9,en;q=0.8'
};

const HTML_ENTITIES = {
  amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ',
  aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', uuml: 'ü',
  Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', Ntilde: 'Ñ', Uuml: 'Ü',
  iexcl: '¡', iquest: '¿', ndash: '–', mdash: '—', bull: '•'
};

function decodeCleanHtml(raw) {
  return (raw || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|li|div|h\d)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&([a-zA-Z]+);/g, (full, name) => HTML_ENTITIES[name] || full)
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const rawUrl = typeof req.query?.url === 'string' ? req.query.url.trim() : '';
  if (!rawUrl) return res.status(400).json({ error: 'Falta parámetro url.' });

  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return res.status(400).json({ error: 'URL inválida.' });
  }

  if (parsed.protocol !== 'https:' || !ALLOWED_HOSTS.has(parsed.hostname)) {
    return res.status(400).json({ error: 'Dominio no habilitado para extracción de detalle.' });
  }

  res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=7200');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    if (parsed.hostname === 'mtpe-candidatos.empleosperu.gob.pe') {
      const jobId = parsed.searchParams.get('jobId');
      if (!jobId) {
        clearTimeout(timer);
        return res.status(400).json({ error: 'Falta jobId MTPE.' });
      }
      const apiResp = await fetch(`https://mtpe-candidatos.empleosperu.gob.pe/api/jobs/${encodeURIComponent(jobId)}`, {
        headers: { ...CHROME_HEADERS, Accept: 'application/json', Referer: 'https://mtpe-candidatos.empleosperu.gob.pe/' },
        signal: controller.signal
      });
      clearTimeout(timer);
      if (!apiResp.ok) return res.status(apiResp.status).json({ error: 'No disponible en MTPE.' });
      const data = await apiResp.json();
      const desc = (data.jobDescription || '').trim();
      const extra = [];
      if (data.openPositionCount) extra.push(`Vacantes disponibles: ${data.openPositionCount}`);
      if (data.hoursPerWeek?.name) extra.push(`Jornada: ${data.hoursPerWeek.name}`);
      if (data.educationDegree?.name) extra.push(`Grado requerido: ${data.educationDegree.name}`);
      if (data.extended?.yearsOfExperience) extra.push(`Experiencia mínima: ${data.extended.yearsOfExperience} año(s)`);

      return res.status(200).json({
        description: desc || data.companyDescription || '',
        highlights: extra,
        expires_at: data.expiration || ''
      });
    }

    if (parsed.hostname === 'pe.computrabajo.com') {
      const htmlResp = await fetch(parsed.toString(), {
        headers: { ...CHROME_HEADERS, Accept: 'text/html,application/xhtml+xml', Referer: 'https://pe.computrabajo.com/' },
        signal: controller.signal
      });
      clearTimeout(timer);
      if (!htmlResp.ok) return res.status(htmlResp.status).json({ error: 'No disponible en Computrabajo.' });
      const html = await htmlResp.text();

      const ldMatches = [...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)];
      for (const m of ldMatches) {
        if (!m[1].includes('JobPosting')) continue;
        try {
          const json = JSON.parse(m[1]);
          const nodes = Array.isArray(json['@graph']) ? json['@graph'] : [json];
          const jp = nodes.find((n) => n && n['@type'] === 'JobPosting');
          if (jp) {
            const cleanDesc = decodeCleanHtml(jp.description || '');
            const validThrough = typeof jp.validThrough === 'string' ? jp.validThrough.slice(0, 10) : '';
            return res.status(200).json({
              description: cleanDesc,
              highlights: [],
              expires_at: /^\d{4}-\d{2}-\d{2}$/.test(validThrough) ? validThrough : ''
            });
          }
        } catch {
          // Seguir buscando otro bloque JSON-LD
        }
      }
      return res.status(200).json({ description: '', highlights: [], expires_at: '' });
    }

    if (parsed.hostname === 'aenza.hiringroom.com') {
      const htmlResp = await fetch(parsed.toString(), { headers: CHROME_HEADERS, signal: controller.signal });
      clearTimeout(timer);
      if (!htmlResp.ok) return res.status(htmlResp.status).json({ error: 'No disponible en Aenza.' });
      const html = await htmlResp.text();
      const bodyMatch = html.match(/<div[^>]*class="[^"]*vacancy-description[^"]*"[^>]*>([\s\S]*?)<\/div>/i)
        || html.match(/<meta[^>]*name="description"[^>]*content="([^"]+)"/i);
      const cleanDesc = bodyMatch ? decodeCleanHtml(bodyMatch[1]) : '';
      return res.status(200).json({ description: cleanDesc, highlights: [], expires_at: '' });
    }

    clearTimeout(timer);
    return res.status(200).json({ description: '', highlights: [], expires_at: '' });
  } catch (err) {
    clearTimeout(timer);
    return res.status(504).json({ error: err.message || 'Tiempo de espera agotado' });
  }
}
