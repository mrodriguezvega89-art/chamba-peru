// Serverless Function para Vercel: Sincronización en Vivo de Vacantes Recientes en Perú
// Consulta MTPE Empleos Perú y Computrabajo Perú con caché CDN de 15 minutos.
import crypto from 'crypto';
import { listActiveDirectPublicationsFromStorage } from './_publications.js';

const DEPARTMENTS_MAP = {
  '01': 'Amazonas', '02': 'Áncash', '03': 'Apurímac', '04': 'Arequipa', '05': 'Ayacucho',
  '06': 'Cajamarca', '07': 'Callao', '08': 'Cusco', '09': 'Huancavelica', '10': 'Huánuco',
  '11': 'Ica', '12': 'Junín', '13': 'La Libertad', '14': 'Lambayeque', '15': 'Lima',
  '16': 'Loreto', '17': 'Madre de Dios', '18': 'Moquegua', '19': 'Pasco', '20': 'Piura',
  '21': 'Puno', '22': 'San Martín', '23': 'Tacna', '24': 'Tumbes', '25': 'Ucayali'
};

const CHROME_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Accept-Language': 'es-PE,es;q=0.9,en;q=0.8'
};

function sha16(str) {
  return crypto.createHash('sha256').update(str, 'utf8').digest('hex').slice(0, 16);
}

function formatMtpeSalary(packages) {
  if (!Array.isArray(packages) || packages.length === 0) return 'S/ A convenir (Según Ley)';
  const pkg = packages[0] || {};
  const pkgType = pkg.type;
  if (pkgType) {
    if (pkgType.includes('-')) {
      const [a, b] = pkgType.split('-');
      return `S/ ${a.trim()} - S/ ${b.trim()}`;
    }
    if (pkgType.includes('<=')) return `S/ ${pkgType.replace('<=', '').trim()} (Básico inicial)`;
    if (pkgType.includes('>=')) return `Desde S/ ${pkgType.replace('>=', '').trim()}`;
    return `S/ ${pkgType}`;
  }
  if (pkg.minimumAmount && pkg.maximumAmount) return `S/ ${pkg.minimumAmount} - S/ ${pkg.maximumAmount}`;
  if (pkg.minimumAmount) return `S/ ${pkg.minimumAmount}`;
  return 'S/ A convenir (Según Ley)';
}

function parseRelativeTimeIso(rawTime) {
  const now = new Date();
  const txt = (rawTime || '').toLowerCase().replace(/\s+/g, ' ').trim();
  let diffMs = 0;

  const mMin = txt.match(/hace\s+(\d+)\s+min/);
  const mHr = txt.match(/hace\s+(\d+)\s+hor/);
  const mDay = txt.match(/hace\s+(\d+)\s+d[ií]a/);

  if (mMin) diffMs = parseInt(mMin[1], 10) * 60 * 1000;
  else if (mHr) diffMs = parseInt(mHr[1], 10) * 3600 * 1000;
  else if (txt.includes('ayer')) diffMs = 86400 * 1000;
  else if (mDay) diffMs = parseInt(mDay[1], 10) * 86400 * 1000;
  else if (txt.includes('unos min') || txt.includes('un momento') || txt === 'hoy') diffMs = 60 * 1000;
  else diffMs = 7 * 86400 * 1000;

  return new Date(now.getTime() - diffMs).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

const HTML_ENTITIES = {
  amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ',
  aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', uuml: 'ü',
  Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', Ntilde: 'Ñ', Uuml: 'Ü',
  iexcl: '¡', iquest: '¿', ndash: '–', mdash: '—'
};

function stripTags(html) {
  return (html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&([a-zA-Z]+);/g, (full, name) => HTML_ENTITIES[name] || full)
    .replace(/\s+/g, ' ')
    .trim();
}

function inferSector(title, company) {
  const t = `${title} ${company}`.toLowerCase();
  if (/(ingenier|cadista|topograf|civil|residente|ssoma|obra)/.test(t)) return 'Ingeniería y Construcción';
  if (/(minero|mina|geolog|energ)/.test(t)) return 'Minería y Energía';
  if (/(banca|contab|contador|finanz|caja|cajero|tesorer|auditor)/.test(t)) return 'Banca y Finanzas';
  if (/(desarrollador|sistemas|soporte ti|programador|software|analista de datos|redes)/.test(t)) return 'Tecnología y Telco';
  if (/(venta|asesor comercial|promotor|tienda|retail|mercaderista|vendedor)/.test(t)) return 'Retail y Tiendas';
  if (/(médic|enfermer|farmac|salud|clínic)/.test(t)) return 'Salud y Medicina';
  if (/(almac|logíst|logistic|chofer|repartidor|conductor|distribu)/.test(t)) return 'Salud y Logística';
  if (/(agro|riego|fundo)/.test(t)) return 'Agroindustria';
  return 'Empresas Privadas Perú';
}

async function fetchMtpeLive() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7500);
  try {
    const resp = await fetch('https://mtpe-candidatos.empleosperu.gob.pe/api/jobs?limit=50&offset=0', {
      headers: {
        ...CHROME_HEADERS,
        Accept: 'application/json, text/plain, */*',
        Referer: 'https://mtpe-candidatos.empleosperu.gob.pe/search-jobs'
      },
      signal: controller.signal
    });
    clearTimeout(timer);
    if (!resp.ok) return { jobs: [], error: `HTTP ${resp.status}` };
    const payload = await resp.json();
    const items = payload.data || [];
    const todayStr = new Date().toISOString().slice(0, 10);

    const jobs = items
      .filter((it) => it && it.id && it.positionTitle)
      .map((item) => {
        const depCode = item.location?.DEPARTMENT;
        const depName = DEPARTMENTS_MAP[depCode] || 'Perú';
        const mode = item.extended?.workMode;
        const modeStr = mode === '1' ? 'Remoto' : mode === '2' ? 'Presencial' : 'Híbrido / Presencial';
        const contract = item.contractType?.name || 'Tiempo Completo';
        const edu = item.educationDegree?.name;
        let desc = `Convocatoria laboral formal registrada ante el Ministerio de Trabajo (MTPE). Modalidad: ${modeStr}. Contrato: ${contract}.`;
        if (edu) desc += ` Grado requerido: ${edu}.`;
        if (item.companyDescription) desc += ` Sobre la empresa: ${item.companyDescription}.`;

        return {
          id: sha16(`mtpe_${item.id}`),
          title: item.positionTitle.trim(),
          company: (item.companyName || 'Empresa Registrada en MTPE').trim(),
          location: `${depName} (${modeStr})`,
          salary: formatMtpeSalary(item.offeredRemunerationPackages),
          contract_type: contract,
          sector: 'Empleo Formal MTPE',
          description: desc,
          apply_url: `https://mtpe-candidatos.empleosperu.gob.pe/search-jobs/description?jobId=${item.id}`,
          source: 'MTPE Empleos Perú',
          published_at: item.datePosted || todayStr,
          expires_at: item.expiration || '',
          is_active: true,
          is_directory: false,
          tags: ['MTPE', 'Empleos Perú', 'Formal', 'Sector Privado', depName, modeStr]
        };
      });
    return { jobs, error: null };
  } catch (err) {
    clearTimeout(timer);
    return { jobs: [], error: err.message || 'timeout' };
  }
}

async function fetchComputrabajoLive(customSlug = null) {
  const url = customSlug
    ? `https://pe.computrabajo.com/trabajo-de-${encodeURIComponent(customSlug)}?by=publicationtime`
    : 'https://pe.computrabajo.com/empleos-en-lima?by=publicationtime';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const resp = await fetch(url, {
      headers: {
        ...CHROME_HEADERS,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        Referer: 'https://pe.computrabajo.com/'
      },
      signal: controller.signal
    });
    clearTimeout(timer);
    if (!resp.ok) return { jobs: [], error: `HTTP ${resp.status}` };
    const html = await resp.text();
    const articles = html.match(/<article[^>]*class="[^"]*box_offer[^"]*"[\s\S]*?<\/article>/gi) || [];

    const jobs = [];
    for (const art of articles.slice(0, 20)) {
      const idMatch = art.match(/data-id="([^"]+)"/i);
      const linkMatch = art.match(/<a[^>]*class="[^"]*js-o-link[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
      if (!linkMatch) continue;

      const href = linkMatch[1].split('#')[0].trim();
      const title = stripTags(linkMatch[2]);
      if (!title || !href) continue;

      const offerId = idMatch ? idMatch[1] : href;
      const compLinkMatch = art.match(/<a[^>]*class="[^"]*t_ellipsis[^"]*"[^>]*>([\s\S]*?)<\/a>/i);
      const company = compLinkMatch ? stripTags(compLinkMatch[1]) : 'Empresa Confidencial (Perú)';

      const locMatch = art.match(/<p[^>]*class="fs16 fc_base mt5"[^>]*>([\s\S]*?)<\/p>/i);
      let location = 'Lima, Perú';
      let salary = 'A convenir / Según evaluación';
      let workMode = 'Planilla / Tiempo Completo';

      if (locMatch) {
        const block = locMatch[1];
        const firstSpan = block.match(/<span[^>]*class="mr10"[^>]*>([\s\S]*?)<\/span>/i);
        if (firstSpan) {
          const parsedLoc = stripTags(firstSpan[1]);
          if (parsedLoc) location = parsedLoc;
        }
        const extraSpans = [...block.matchAll(/<span[^>]*class="dIB[^"]*"[^>]*>([\s\S]*?)<\/span>/gi)];
        for (const m of extraSpans) {
          const val = stripTags(m[1]);
          if (!val) continue;
          if (/s\/|\$|mensual/i.test(val)) salary = val;
          else workMode = val;
        }
      }

      const timeMatch = art.match(/<p[^>]*class="fs13 fc_aux[^"]*"[^>]*>([\s\S]*?)<\/p>/i);
      const relTime = timeMatch ? stripTags(timeMatch[1]) : 'Hoy';
      const pubIso = parseRelativeTimeIso(relTime);
      const sector = inferSector(title, company);

      jobs.push({
        id: sha16(`ct_${offerId}`),
        title,
        company,
        location,
        salary,
        contract_type: workMode,
        sector,
        description: `Vacante reciente en Computrabajo Perú (${relTime}). Empresa: ${company}. Ubicación: ${location}.${salary !== 'A convenir / Según evaluación' ? ` Remuneración: ${salary}.` : ''}`,
        apply_url: href.startsWith('http') ? href : `https://pe.computrabajo.com${href}`,
        source: 'Computrabajo Perú',
        published_at: pubIso,
        published_relative: relTime,
        expires_at: '',
        is_active: true,
        is_directory: false,
        tags: ['Computrabajo', 'Sector Privado', sector, 'Perú']
      });
    }
    return { jobs, error: null };
  } catch (err) {
    clearTimeout(timer);
    return { jobs: [], error: err.message || 'timeout' };
  }
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const mode = typeof req.query?.mode === 'string' ? req.query.mode.trim().toLowerCase() : '';
  if (mode === 'direct') {
    res.setHeader('Cache-Control', 'no-store');
    const directJobs = await listActiveDirectPublicationsFromStorage().catch(() => []);
    return res.status(200).json({
      updated_at: new Date().toISOString(),
      total: directJobs.length,
      mode: 'direct',
      jobs: directJobs
    });
  }

  // Caché CDN en Vercel de 15 min (o sin caché si pasa q)
  const rawQ = typeof req.query?.q === 'string' ? req.query.q.trim() : '';
  const slug = rawQ
    ? rawQ
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
    : null;

  if (!slug) {
    res.setHeader('Cache-Control', 'public, s-maxage=900, stale-while-revalidate=1800');
  } else {
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
  }

  const [directJobs, ctRes, mtpeRes] = await Promise.all([
    listActiveDirectPublicationsFromStorage().catch(() => []),
    fetchComputrabajoLive(slug || null),
    fetchMtpeLive()
  ]);

  const seen = new Set();
  const merged = [];
  for (const job of [...directJobs, ...ctRes.jobs, ...mtpeRes.jobs]) {
    if (!seen.has(job.id)) {
      seen.add(job.id);
      merged.push(job);
    }
  }

  merged.sort((a, b) => (b.published_at || '').localeCompare(a.published_at || ''));

  return res.status(200).json({
    updated_at: new Date().toISOString(),
    total: merged.length,
    sources_status: {
      computrabajo: { count: ctRes.jobs.length, error: ctRes.error },
      mtpe: { count: mtpeRes.jobs.length, error: mtpeRes.error }
    },
    jobs: merged
  });
}
