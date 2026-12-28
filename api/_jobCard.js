// Generador compartido de tarjetas PNG para vacantes (Facebook Feed 1080x1080 y Open Graph 1200x630)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import satori from 'satori';
import { Resvg, initWasm } from '@resvg/resvg-wasm';
import { loadPublicationByRefOrId, maskDirectContactInfo } from './_publications.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);

let wasmReadyPromise = null;
let cachedFonts = null;

function resolveAssetPath(relativeFromRoot, moduleSpecifier = '') {
  if (moduleSpecifier) {
    try {
      const resolved = require.resolve(moduleSpecifier);
      if (fs.existsSync(resolved)) return resolved;
    } catch {
      // Continuar con rutas alternativas
    }
  }
  const candidates = [
    path.resolve(ROOT_DIR, relativeFromRoot),
    path.resolve(process.cwd(), relativeFromRoot)
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return candidates[0];
}

async function ensureRendererReady() {
  if (!wasmReadyPromise) {
    const wasmPath = resolveAssetPath(
      'node_modules/@resvg/resvg-wasm/index_bg.wasm',
      '@resvg/resvg-wasm/index_bg.wasm'
    );
    const wasmBuffer = fs.readFileSync(wasmPath);
    wasmReadyPromise = initWasm(wasmBuffer);
  }
  await wasmReadyPromise;

  if (!cachedFonts) {
    const fontFiles = {
      400: resolveAssetPath(
        'node_modules/@fontsource/inter/files/inter-latin-400-normal.woff',
        '@fontsource/inter/files/inter-latin-400-normal.woff'
      ),
      600: resolveAssetPath(
        'node_modules/@fontsource/inter/files/inter-latin-600-normal.woff',
        '@fontsource/inter/files/inter-latin-600-normal.woff'
      ),
      700: resolveAssetPath(
        'node_modules/@fontsource/inter/files/inter-latin-700-normal.woff',
        '@fontsource/inter/files/inter-latin-700-normal.woff'
      ),
      800: resolveAssetPath(
        'node_modules/@fontsource/inter/files/inter-latin-800-normal.woff',
        '@fontsource/inter/files/inter-latin-800-normal.woff'
      )
    };
    cachedFonts = [
      { name: 'Inter', data: fs.readFileSync(fontFiles[400]), weight: 400, style: 'normal' },
      { name: 'Inter', data: fs.readFileSync(fontFiles[600]), weight: 600, style: 'normal' },
      { name: 'Inter', data: fs.readFileSync(fontFiles[700]), weight: 700, style: 'normal' },
      { name: 'Inter', data: fs.readFileSync(fontFiles[800]), weight: 800, style: 'normal' }
    ];
  }
  return cachedFonts;
}

function el(type, style, ...children) {
  const flatChildren = children.flat().filter((c) => c !== null && c !== undefined && c !== false);
  return {
    type,
    props: {
      style,
      children: flatChildren.length === 1 ? flatChildren[0] : flatChildren
    }
  };
}

function svgCheckBadge(size = 20, bg = '#0d9488', stroke = '#ffffff') {
  return {
    type: 'svg',
    props: {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      style: { flexShrink: 0, marginTop: '3px' },
      children: [
        { type: 'circle', props: { cx: 12, cy: 12, r: 10, fill: bg } },
        { type: 'path', props: { d: 'M8 12.2L10.8 15L16.4 9.2', stroke, strokeWidth: 2.5, strokeLinecap: 'round', strokeLinejoin: 'round' } }
      ]
    }
  };
}

function svgArrowRight(size = 24, color = '#062825') {
  return {
    type: 'svg',
    props: {
      width: size,
      height: size,
      viewBox: '0 0 24 24',
      fill: 'none',
      style: { flexShrink: 0 },
      children: [
        { type: 'path', props: { d: 'M5 12h14M13 6l6 6-6 6', stroke: color, strokeWidth: 2.6, strokeLinecap: 'round', strokeLinejoin: 'round' } }
      ]
    }
  };
}

function formatClosingLabel(rawIso) {
  const months = {
    '01': 'ene', '02': 'feb', '03': 'mar', '04': 'abr',
    '05': 'may', '06': 'jun', '07': 'jul', '08': 'ago',
    '09': 'sep', '10': 'oct', '11': 'nov', '12': 'dic'
  };
  const s = String(rawIso || '').slice(0, 10);
  const parts = s.split('-');
  if (parts.length === 3 && parts[1] in months) {
    return `Cierre: ${Number(parts[2])} ${months[parts[1]]} ${parts[0]}`;
  }
  return 'Convocatoria abierta';
}

function extractBullets(rawText, { isDirect = false, maxItems = 3, maxChars = 95 } = {}) {
  const out = [];
  const source = isDirect ? maskDirectContactInfo(rawText || '').text : String(rawText || '');
  for (const rawLine of source.split(/\r?\n/)) {
    let cleaned = rawLine.trim().replace(/^[•*\-✓✔]+\s*/, '').trim();
    if (!cleaned) continue;
    if (/^(requisitos?|funciones?|beneficios?)\s*:?$/i.test(cleaned)) continue;
    if (cleaned.length > maxChars) {
      cleaned = `${cleaned.slice(0, maxChars - 3).trimEnd()}...`;
    }
    out.push(cleaned);
    if (out.length >= maxItems) break;
  }
  return out;
}

function getInitials(company) {
  const stop = new Set(['SAC', 'S.A.C.', 'EIRL', 'E.I.R.L.', 'SRL', 'SA', 'SAA', 'DE', 'LA', 'EL', 'Y', 'PERU', 'PERÚ']);
  const words = String(company || 'VK')
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !stop.has(w));
  if (words.length >= 2) return `${words[0][0]}${words[1][0]}`;
  if (words.length === 1) return words[0].slice(0, 2);
  return 'VK';
}

export async function resolveAnyJobForCard(jobId) {
  const cleanId = String(jobId || '').trim();
  if (!cleanId) return null;

  const loaded = await loadPublicationByRefOrId({ jobId: cleanId, referenceCode: cleanId }).catch(() => null);
  if (loaded?.record) return loaded.record;

  const jsonCandidates = [
    'backend/data/featured_jobs.json',
    'web/public/data/jobs.json',
    'web/dist/data/jobs.json'
  ];
  for (const rel of jsonCandidates) {
    try {
      const full = resolveAssetPath(rel);
      if (!fs.existsSync(full)) continue;
      const parsed = JSON.parse(fs.readFileSync(full, 'utf8'));
      const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.jobs) ? parsed.jobs : []);
      const found = list.find((j) => j && String(j.id) === cleanId);
      if (found) return found;
    } catch {
      // Continuar con siguiente origen
    }
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const resp = await fetch('https://vakania.com/data/jobs.json', { signal: controller.signal });
    clearTimeout(timer);
    if (resp.ok) {
      const parsed = await resp.json();
      const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.jobs) ? parsed.jobs : []);
      const found = list.find((j) => j && String(j.id) === cleanId);
      if (found) return found;
    }
  } catch {
    // Fallback opcional
  }

  return null;
}

export function buildCardMarkup(job, { format = 'square' } = {}) {
  const isOg = format === 'og';
  const width = isOg ? 1200 : 1080;
  const height = isOg ? 630 : 1080;

  if (!job) {
    return el(
      'div',
      {
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        alignItems: 'center',
        width: `${width}px`,
        height: `${height}px`,
        background: 'linear-gradient(135deg, #0b1f3b 0%, #102a4c 60%, #0e3a52 100%)',
        color: '#ffffff',
        fontFamily: 'Inter',
        padding: '60px'
      },
      el(
        'div',
        { display: 'flex', alignItems: 'center', gap: '20px', marginBottom: '26px' },
        {
          type: 'svg',
          props: {
            width: 84,
            height: 84,
            viewBox: '0 0 200 200',
            fill: 'none',
            children: [
              { type: 'rect', props: { x: 4, y: 4, width: 192, height: 192, rx: 48, fill: '#102A4C', stroke: '#2D4F7C', strokeWidth: 6 } },
              { type: 'path', props: { d: 'M52 76L89 142L152 60', stroke: '#14A58B', strokeWidth: 26, strokeLinecap: 'round', strokeLinejoin: 'round' } }
            ]
          }
        },
        el(
          'div',
          { display: 'flex', flexDirection: 'column' },
          el('div', { display: 'flex', fontSize: '58px', fontWeight: 800, letterSpacing: '-1.5px' }, 'Vakania'),
          el('div', { display: 'flex', fontSize: '24px', fontWeight: 600, color: '#9ec5e6' }, 'Bolsa de Empleos en Perú')
        )
      ),
      el(
        'div',
        { display: 'flex', fontSize: '40px', fontWeight: 800, textAlign: 'center', color: '#3fe0c5' },
        'Encuentra un empleo en Perú que sí te conviene'
      ),
      el(
        'div',
        { display: 'flex', marginTop: '20px', fontSize: '24px', color: '#dbe8f6' },
        'Vacantes reales en los 25 departamentos · vakania.com'
      )
    );
  }

  const isDirect = !job.sourceType || job.sourceType === 'direct';
  const planId = String(job.plan || '').toLowerCase();
  const company = String(job.companyName || job.company || 'Empresa en Perú').trim();
  const title = String(job.title || 'Vacante laboral').trim();
  const location = String(job.location || 'Perú').trim();
  const modality = String(job.modality || job.contract_type || 'Tiempo Completo').trim();
  const closingText = formatClosingLabel(job.closingDate || job.expiresAt || job.expires_at);
  const salaryRaw = String(job.salary || '').trim();
  const hasRealSalary = /S\/\s*\d|S\/\.\s*\d|\d+\s*(soles|PEN)/i.test(salaryRaw);
  const salaryText = hasRealSalary ? salaryRaw : 'Sueldo a convenir';

  const statusBadge = (planId === 'featured' || job.isFeatured)
    ? { label: 'VACANTE DESTACADA', bg: 'rgba(245, 158, 11, 0.2)', border: '#f59e0b', color: '#fde68a' }
    : planId === 'priority'
      ? { label: 'VACANTE PRIORITARIA', bg: 'rgba(20, 165, 139, 0.22)', border: '#14a58b', color: '#6ee7d4' }
      : job.isVerified
        ? { label: 'VACANTE VERIFICADA', bg: 'rgba(20, 165, 139, 0.18)', border: '#14a58b', color: '#6ee7d4' }
        : { label: 'NUEVA CONVOCATORIA', bg: 'rgba(148, 163, 184, 0.2)', border: '#64748b', color: '#e2e8f0' };

  const sourceLine = isDirect
    ? 'Publicación directa · Empleos en Perú'
    : `Fuente: ${job.sourceName || job.source || 'Portal oficial'}`;

  const descSource = job.responsibilities || (typeof job.description === 'string' ? job.description.split(/Requisitos\s*:/i)[0] : '');
  const reqSource = job.requirements || (typeof job.description === 'string' && /Requisitos\s*:/i.test(job.description) ? job.description.split(/Requisitos\s*:/i)[1] : '');

  const maxCharsLine = isOg ? 84 : 122;
  const descBullets = extractBullets(descSource, { isDirect, maxItems: isOg ? 2 : 3, maxChars: maxCharsLine });
  const reqBullets = extractBullets(reqSource, { isDirect, maxItems: isOg ? 2 : 4, maxChars: maxCharsLine });

  const titleLength = title.length;
  const titleFontSize = isOg
    ? (titleLength > 55 ? 30 : titleLength > 36 ? 35 : 40)
    : (titleLength > 62 ? 34 : titleLength > 40 ? 40 : 46);

  const directUrl = `vakania.com/?id=${job.id}`;
  const headerPadX = isOg ? 36 : 36;
  const outerPadX = isOg ? 32 : 32;
  const cardWidth = width - outerPadX * 2;

  return el(
    'div',
    {
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'space-between',
      width: `${width}px`,
      height: `${height}px`,
      backgroundColor: '#f1f5f9',
      fontFamily: 'Inter'
    },
    // Franja superior de marca (Yoga flex stretch sin desborde)
    el(
      'div',
      {
        display: 'flex',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: '#0e2444',
        borderBottom: '5px solid #0d9488',
        padding: `${isOg ? 16 : 24}px ${headerPadX}px`
      },
      el(
        'div',
        { display: 'flex', alignItems: 'center', gap: '16px' },
        {
          type: 'svg',
          props: {
            width: isOg ? 50 : 60,
            height: isOg ? 50 : 60,
            viewBox: '0 0 200 200',
            fill: 'none',
            children: [
              { type: 'rect', props: { x: 4, y: 4, width: 192, height: 192, rx: 46, fill: '#102A4C', stroke: '#35598A', strokeWidth: 6 } },
              { type: 'path', props: { d: 'M52 76L89 142L152 60', stroke: '#14A58B', strokeWidth: 26, strokeLinecap: 'round', strokeLinejoin: 'round' } }
            ]
          }
        },
        el(
          'div',
          { display: 'flex', flexDirection: 'column' },
          el(
            'div',
            { display: 'flex', alignItems: 'center', gap: '10px' },
            el('div', { display: 'flex', color: '#ffffff', fontSize: isOg ? '30px' : '36px', fontWeight: 800, letterSpacing: '-0.8px' }, 'Vakania'),
            el(
              'div',
              {
                display: 'flex',
                backgroundColor: '#3b1e2a',
                border: '2px solid #8a4352',
                color: '#f6b5bc',
                fontSize: '12px',
                fontWeight: 800,
                padding: '3px 10px',
                borderRadius: '999px'
              },
              'PERÚ'
            )
          ),
          el('div', { display: 'flex', color: '#b7cbe2', fontSize: isOg ? '14px' : '16px', fontWeight: 600 }, 'Bolsa de Empleos en Perú')
        )
      ),
      el(
        'div',
        { display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '6px' },
        el(
          'div',
          {
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            backgroundColor: statusBadge.bg,
            border: `2px solid ${statusBadge.border}`,
            color: statusBadge.color,
            fontSize: isOg ? '13px' : '15px',
            fontWeight: 800,
            padding: '6px 15px',
            borderRadius: '999px'
          },
          svgCheckBadge(isOg ? 16 : 18, '#14a58b', '#0b1f3b'),
          el('span', { display: 'flex' }, statusBadge.label)
        ),
        el('div', { display: 'flex', color: '#9fb6d2', fontSize: isOg ? '13px' : '14px', fontWeight: 600 }, sourceLine)
      )
    ),

    // Tarjeta blanca central sin ancho fijo que sume padding
    el(
      'div',
      {
        display: 'flex',
        flex: 1,
        justifyContent: 'center',
        alignItems: 'stretch',
        padding: `${isOg ? 14 : 24}px ${outerPadX}px`
      },
      el(
        'div',
        {
          display: 'flex',
          flexDirection: 'column',
          flex: 1,
          backgroundColor: '#ffffff',
          border: '2px solid #dce4ef',
          borderRadius: '22px',
          padding: isOg ? '20px 26px' : '28px 32px',
          justifyContent: 'flex-start'
        },
        // Empresa
        el(
          'div',
          { display: 'flex', alignItems: 'center', gap: '14px', marginBottom: isOg ? '8px' : '14px' },
          el(
            'div',
            {
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: isOg ? '44px' : '54px',
              height: isOg ? '44px' : '54px',
              borderRadius: '13px',
              backgroundColor: '#0f284a',
              color: '#ffffff',
              fontSize: isOg ? '18px' : '22px',
              fontWeight: 800,
              flexShrink: 0
            },
            getInitials(company)
          ),
          el(
            'div',
            { display: 'flex', flexDirection: 'column', flex: 1 },
            el('div', { display: 'flex', color: '#0f172a', fontSize: isOg ? '19px' : '23px', fontWeight: 800 }, company),
            el(
              'div',
              { display: 'flex', color: '#0b6b5c', fontSize: isOg ? '13px' : '15px', fontWeight: 700 },
              isDirect ? 'Postulación directa con CV en Vakania' : `Convocatoria vigente · ${job.category || 'Empleos Perú'}`
            )
          )
        ),

        // Título grande
        el(
          'div',
          {
            display: 'flex',
            color: '#0e2444',
            fontSize: `${titleFontSize}px`,
            fontWeight: 800,
            lineHeight: 1.12,
            letterSpacing: '-0.8px',
            marginBottom: isOg ? '10px' : '16px'
          },
          title.length > 96 ? `${title.slice(0, 93).trimEnd()}...` : title
        ),

        // Chips de ubicación, modalidad, sueldo y cierre
        el(
          'div',
          {
            display: 'flex',
            flexWrap: 'wrap',
            gap: '8px',
            marginBottom: isOg ? '10px' : '18px',
            paddingBottom: isOg ? '10px' : '16px',
            borderBottom: '2px solid #e7edf5'
          },
          el(
            'div',
            {
              display: 'flex',
              alignItems: 'center',
              backgroundColor: '#f1f5f9',
              border: '1.5px solid #cbd5e1',
              color: '#1e293b',
              fontSize: isOg ? '14px' : '17px',
              fontWeight: 700,
              padding: '5px 13px',
              borderRadius: '999px'
            },
            location
          ),
          el(
            'div',
            {
              display: 'flex',
              alignItems: 'center',
              backgroundColor: '#f1f5f9',
              border: '1.5px solid #cbd5e1',
              color: '#1e293b',
              fontSize: isOg ? '14px' : '17px',
              fontWeight: 700,
              padding: '5px 13px',
              borderRadius: '999px'
            },
            modality
          ),
          el(
            'div',
            {
              display: 'flex',
              alignItems: 'center',
              backgroundColor: hasRealSalary ? '#ecfdf5' : '#f1f5f9',
              border: `1.5px solid ${hasRealSalary ? '#6ee7b7' : '#cbd5e1'}`,
              color: hasRealSalary ? '#047857' : '#334155',
              fontSize: isOg ? '14px' : '17px',
              fontWeight: 800,
              padding: '5px 13px',
              borderRadius: '999px'
            },
            salaryText
          ),
          el(
            'div',
            {
              display: 'flex',
              alignItems: 'center',
              backgroundColor: '#ecfdf5',
              border: '1.5px solid #99f6e4',
              color: '#0b6b5c',
              fontSize: isOg ? '14px' : '17px',
              fontWeight: 700,
              padding: '5px 13px',
              borderRadius: '999px'
            },
            closingText
          )
        ),

        // Secciones de Funciones y Requisitos
        descBullets.length > 0 && el(
          'div',
          { display: 'flex', flexDirection: 'column', gap: isOg ? '4px' : '7px', marginBottom: reqBullets.length > 0 ? (isOg ? '8px' : '16px') : '0' },
          el('div', { display: 'flex', color: '#0b6b5c', fontSize: isOg ? '13px' : '16px', fontWeight: 800 }, 'FUNCIONES PRINCIPALES'),
          ...descBullets.map((item) => el(
            'div',
            { display: 'flex', flexDirection: 'row', alignItems: 'flex-start', gap: '10px', color: '#334155', fontSize: isOg ? '15px' : '19px', fontWeight: 600, lineHeight: 1.32 },
            el('span', { display: 'flex', color: '#0d9488', fontWeight: 800, flexShrink: 0 }, '•'),
            el('span', { display: 'flex', flex: 1 }, item)
          ))
        ),

        reqBullets.length > 0 && el(
          'div',
          { display: 'flex', flexDirection: 'column', gap: isOg ? '4px' : '7px' },
          el('div', { display: 'flex', color: '#0b6b5c', fontSize: isOg ? '13px' : '16px', fontWeight: 800 }, 'REQUISITOS CLAVE'),
          ...reqBullets.map((item) => el(
            'div',
            { display: 'flex', flexDirection: 'row', alignItems: 'flex-start', gap: '10px', color: '#334155', fontSize: isOg ? '15px' : '19px', fontWeight: 600, lineHeight: 1.32 },
            svgCheckBadge(isOg ? 16 : 20, '#0f284a', '#ffffff'),
            el('span', { display: 'flex', flex: 1 }, item)
          ))
        )
      )
    ),

    // Franja inferior CTA
    el(
      'div',
      {
        display: 'flex',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: '#0e2444',
        padding: `${isOg ? 14 : 20}px ${headerPadX}px`
      },
      el(
        'div',
        { display: 'flex', flexDirection: 'column', gap: '4px' },
        el('div', { display: 'flex', color: '#6ee7d4', fontSize: isOg ? '12px' : '14px', fontWeight: 800 }, 'POSTULA GRATIS EN 1 CLIC AQUÍ:'),
        el(
          'div',
          {
            display: 'flex',
            backgroundColor: '#16355f',
            border: '2px solid #2e5990',
            color: '#ffffff',
            fontSize: isOg ? '16px' : '21px',
            fontWeight: 700,
            padding: isOg ? '6px 14px' : '8px 16px',
            borderRadius: '10px'
          },
          directUrl
        )
      ),
      el(
        'div',
        {
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          backgroundColor: '#10b981',
          color: '#062825',
          fontSize: isOg ? '18px' : '23px',
          fontWeight: 800,
          padding: isOg ? '11px 22px' : '15px 28px',
          borderRadius: '14px',
          flexShrink: 0
        },
        el('span', { display: 'flex' }, 'Postular ahora'),
        svgArrowRight(isOg ? 20 : 24, '#062825')
      )
    )
  );
}

export async function renderJobCardPng(job, { format = 'square' } = {}) {
  const fonts = await ensureRendererReady();
  const isOg = format === 'og';
  const width = isOg ? 1200 : 1080;
  const height = isOg ? 630 : 1080;
  const tree = buildCardMarkup(job, { format });
  const svg = await satori(tree, { width, height, fonts });
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: width }
  });
  return Buffer.from(resvg.render().asPng());
}
