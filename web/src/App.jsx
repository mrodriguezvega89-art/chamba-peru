import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Search,
  MapPin,
  ExternalLink,
  RefreshCw,
  X,
  Share2,
  Send,
  Check,
  Mail,
  Copy,
  Loader2,
  Upload,
  CheckCircle2,
  AlertCircle,
  ChevronDown
} from 'lucide-react';
import { maskDirectContactInfo, maskDirectContactText } from './utils/contactMasker';
import {
  collectClientDeviceMeta,
  getLocalFreeClaim,
  markLocalFreeClaim
} from './utils/deviceFingerprint';

// Normalización sin tildes para búsquedas y mapeo de URLs SEO
const normalize = (str) => {
  if (!str) return '';
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

const SYNONYM_MAP = {
  autocad: ['autocad', 'cadista', 'autodesk autocad'],
  cad: ['cad', 'cadista', 'autocad'],
  civil3d: ['civil 3d', 'civil3d', 'autocad civil 3d'],
  'civil 3d': ['civil 3d', 'civil3d', 'autocad civil 3d'],
  revit: ['revit', 'autodesk revit'],
  bim: ['bim', 'revit', 'navisworks', 'modelador bim'],
  s10: ['s10', 's10 presupuestos', 'costos y presupuestos'],
  primavera: ['primavera', 'primavera p6'],
  p6: ['primavera', 'primavera p6'],
  sap2000: ['sap2000', 'etabs'],
  etabs: ['etabs', 'sap2000'],
  arcgis: ['arcgis', 'qgis'],
  qgis: ['qgis', 'arcgis'],
  watercad: ['watercad', 'epanet'],
  powerbi: ['power bi', 'powerbi'],
  'power bi': ['power bi', 'powerbi'],
  sap: ['sap', 'sap erp', 'sap r3', 'sap s4hana', 'sap fi', 'sap mm', 'sap pm', 'sap pp'],
  solidworks: ['solidworks'],
  concar: ['concar', 'siscont'],
  agricola: ['agricola', 'agronomo', 'agronomia', 'agroindustrial'],
  agronomo: ['agronomo', 'agricola', 'agronomia'],
  mecanico: ['mecanico', 'mecanica'],
  electricista: ['electricista', 'electrotecnia'],
  topografo: ['topografo', 'topografia'],
  sedapal: ['sedapal'],
  sunat: ['sunat'],
  reniec: ['reniec'],
  onpe: ['onpe'],
  essalud: ['essalud'],
  petroperu: ['petroperu', 'petroleos del peru'],
  sutran: ['sutran'],
  contraloria: ['contraloria'],
  servir: ['servir', 'talento peru'],
  atu: ['atu'],
  sunarp: ['sunarp'],
  sunafil: ['sunafil'],
  sunedu: ['sunedu'],
  osiptel: ['osiptel'],
  inei: ['inei'],
  corpac: ['corpac'],
  mml: ['mml', 'municipalidad de lima', 'munlima', 'metropolitana de lima'],
  municipalidad: ['municipalidad', 'municipio'],
  midis: ['midis'],
  mincul: ['mincul', 'ministerio de cultura'],
  mininter: ['mininter', 'ministerio del interior'],
  mindef: ['mindef', 'ministerio de defensa'],
  minsa: ['minsa', 'ministerio de salud'],
  produce: ['produce', 'ministerio de la produccion'],
  mtpe: ['mtpe', 'ministerio de trabajo'],
  minjus: ['minjus', 'minjusdh', 'ministerio de justicia'],
  minam: ['minam', 'ministerio del ambiente']
};

const SOFTWARE_LIST = [
  { id: 'ALL', label: 'Todos los programas' },
  { id: 'AutoCAD', label: 'AutoCAD' },
  { id: 'Civil 3D', label: 'Civil 3D' },
  { id: 'Revit', label: 'Revit / BIM' },
  { id: 'S10', label: 'S10 Presupuestos' },
  { id: 'Power BI', label: 'Power BI / Excel' },
  { id: 'SAP', label: 'SAP ERP' },
  { id: 'Primavera P6', label: 'Primavera P6' },
  { id: 'ArcGIS', label: 'ArcGIS / QGIS' },
  { id: 'Python / SQL', label: 'Python / SQL' },
  { id: 'SolidWorks', label: 'SolidWorks' },
  { id: 'CONCAR', label: 'CONCAR / Contable' }
];

const SECTOR_LIST = [
  { id: 'ALL', label: 'Todos los sectores' },
  { id: 'Sector Público', label: 'Sector Público (Estado)' },
  { id: 'Empresas Privadas Perú', label: 'Empresas Privadas Perú' },
  { id: 'Ingeniería y Construcción', label: 'Ingeniería y Construcción' },
  { id: 'Logística y Transporte', label: 'Logística y Transporte' },
  { id: 'Retail y Tiendas', label: 'Retail y Ventas' },
  { id: 'Banca y Finanzas', label: 'Banca y Contabilidad' },
  { id: 'Tecnología y Telco', label: 'Tecnología y Remoto' },
  { id: 'Empleo Formal MTPE', label: 'Empleos Perú (MTPE)' },
  { id: 'Salud y Medicina', label: 'Salud y Farmacia' },
  { id: 'Minería y Energía', label: 'Minería y Energía' },
  { id: 'Legal y Sector Público', label: 'Abogados (CAL / Legal)' },
  { id: 'Restaurantes', label: 'Gastronomía y Cocina' },
  { id: 'Agroindustria', label: 'Agroindustria' }
];

const SECTOR_ALIAS_MAP = {
  publico: { sector: 'Sector Público', includePublic: true, quick: 'public' },
  'sector publico': { sector: 'Sector Público', includePublic: true, quick: 'public' },
  estado: { sector: 'Sector Público', includePublic: true, quick: 'public' },
  privado: { sector: 'Empresas Privadas Perú', quick: 'private' },
  'empresas privadas': { sector: 'Empresas Privadas Perú', quick: 'private' },
  construccion: { sector: 'Ingeniería y Construcción' },
  ingenieria: { sector: 'Ingeniería y Construcción' },
  logistica: { sector: 'Logística y Transporte' },
  transporte: { sector: 'Logística y Transporte' },
  retail: { sector: 'Retail y Tiendas' },
  ventas: { sector: 'Retail y Tiendas' },
  consumo: { sector: 'Retail y Tiendas' },
  banca: { sector: 'Banca y Finanzas' },
  finanzas: { sector: 'Banca y Finanzas' },
  contabilidad: { sector: 'Banca y Finanzas' },
  tech: { sector: 'Tecnología y Telco' },
  tecnologia: { sector: 'Tecnología y Telco' },
  telco: { sector: 'Tecnología y Telco' },
  mtpe: { sector: 'Empleo Formal MTPE' },
  salud: { sector: 'Salud y Medicina' },
  medicina: { sector: 'Salud y Medicina' },
  mineria: { sector: 'Minería y Energía' },
  energia: { sector: 'Minería y Energía' },
  legal: { sector: 'Legal y Sector Público', includePublic: true },
  abogados: { sector: 'Legal y Sector Público', includePublic: true },
  gastronomia: { sector: 'Restaurantes' },
  restaurantes: { sector: 'Restaurantes' },
  cocina: { sector: 'Restaurantes' },
  agro: { sector: 'Agroindustria' },
  agroindustria: { sector: 'Agroindustria' },
  remoto: { location: 'Remoto', quick: 'remote' },
  educacion: { q: 'educacion' }
};

const DEPARTMENTS_PERU = [
  'Lima', 'Arequipa', 'La Libertad', 'Cusco', 'Piura', 'Junín',
  'Lambayeque', 'Áncash', 'Ica', 'Puno', 'Cajamarca', 'Loreto',
  'San Martín', 'Huánuco', 'Ayacucho', 'Ucayali', 'Tacna',
  'Moquegua', 'Apurímac', 'Amazonas', 'Huancavelica', 'Madre de Dios',
  'Pasco', 'Tumbes', 'Callao'
];

const FACEBOOK_PAGE_URL = 'https://www.facebook.com/vakania';
const WHATSAPP_CHANNEL_URL = 'https://whatsapp.com/channel/0029VbF8WNL0AgWFGvTEj82f';

const buildFacebookShareUrl = (targetUrl, quote = '') => {
  const params = new URLSearchParams({ u: targetUrl || 'https://vakania.com/' });
  if (quote) params.set('quote', quote);
  return `https://www.facebook.com/sharer/sharer.php?${params.toString()}`;
};

const buildWhatsAppShareUrl = (targetUrl, job) => {
  const text = job
    ? `📢 *${job.title}*\n🏢 ${job.company} · 📍 ${job.location || 'Perú'}\n✅ Postula gratis directo aquí:\n👉 ${targetUrl}`
    : `📢 Encuentra vacantes verificadas en todo el Perú en Vakania:\n👉 ${targetUrl}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
};

const FacebookIcon = ({ className = 'w-4 h-4' }) => (
  <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="currentColor">
    <path d="M13.5 21v-8.2h2.75l.41-3.2H13.5V7.56c0-.93.26-1.56 1.59-1.56h1.7V3.14c-.3-.04-1.31-.14-2.49-.14-2.46 0-4.15 1.5-4.15 4.26v2.34H7.36v3.2h2.79V21h3.35Z" />
  </svg>
);

const WhatsAppIcon = ({ className = 'w-4 h-4' }) => (
  <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="currentColor">
    <path d="M12.04 2a9.93 9.93 0 0 0-8.46 15.17L2.5 21.5l4.46-1.06A9.94 9.94 0 1 0 12.04 2Zm5.8 14.07c-.24.69-1.42 1.32-1.97 1.4-.52.08-1.17.11-1.9-.12a17.2 17.2 0 0 1-1.72-.63c-3.03-1.31-5-4.38-5.15-4.58-.15-.21-1.23-1.64-1.23-3.13 0-1.49.78-2.22 1.06-2.52.27-.3.6-.38.8-.38h.58c.19 0 .44-.07.69.53.26.62.88 2.15.96 2.31.08.16.13.35.02.56-.11.21-.16.34-.32.52-.16.18-.34.4-.49.54-.16.16-.33.33-.14.65.19.32.85 1.4 1.83 2.27 1.26 1.12 2.32 1.47 2.65 1.63.33.16.52.14.71-.08.19-.22.81-.95 1.03-1.27.22-.33.43-.27.73-.16.3.11 1.9.9 2.23 1.06.33.16.55.24.63.38.08.14.08.81-.16 1.5Z" />
  </svg>
);

const PUBLISH_PLANS = [
  {
    id: 'free',
    name: 'Primera publicación gratis',
    price: 'S/0',
    duration: '7 días',
    summary: 'Publicación regular',
    buttonLabel: 'Elegir gratis',
    featured: false,
    slots: 1,
    highlights: [
      '7 días en listado normal',
      '1 vez por RUC o dominio',
      'Sin prioridad ni Destacada'
    ],
    benefits: [
      'Visible 7 días calendario en el listado regular de tu categoría y departamento.',
      'Disponible 1 sola vez por empresa (validamos RUC o correo corporativo).',
      'Incluye revisión editorial en menos de 24 h y enlace directo para postular.',
      'No incluye posición prioritaria ni etiqueta Destacada.'
    ],
    howItWorks: 'Envía tu aviso ahora y pasará a revisión editorial gratuita sin generar cobro.'
  },
  {
    id: 'basic',
    name: 'Básica',
    price: 'S/5',
    duration: '15 días',
    summary: 'Publicación regular',
    buttonLabel: 'Elegir Básica',
    featured: false,
    slots: 1,
    highlights: [
      '15 días en listado normal',
      'Enlace directo de postulación',
      'Para vacantes adicionales'
    ],
    benefits: [
      'Activa durante 15 días en el listado normal de tu categoría y ciudad.',
      'Revisión editorial en menos de 24 h (ideal tras usar la vacante gratis).',
      'Enlace directo a tu web oficial o correo para recibir CVs sin comisiones.',
      'No incluye prioridad ni etiqueta Destacada.'
    ],
    howItWorks: 'Al enviar recibirás tu código VK-... y QR Yape por S/5 para activar el aviso.'
  },
  {
    id: 'priority',
    name: 'Prioritaria',
    price: 'S/10',
    duration: '30 días',
    summary: 'Prioridad por 48 horas',
    buttonLabel: 'Elegir Prioritaria',
    featured: false,
    slots: 1,
    highlights: [
      '48 h arriba en cat./ciudad',
      '30 días totales de vigencia',
      'Etiqueta visual "Prioritaria"'
    ],
    benefits: [
      'Posición prioritaria por 48 horas dentro de su categoría y departamento.',
      'Permanece visible 30 días en total (al vencer las 48 h pasa al listado normal).',
      'Muestra la etiqueta "Prioritaria" para captar postulantes más rápido.',
      'Incluye revisión editorial < 24 h y enlace directo oficial.'
    ],
    howItWorks: 'La prioridad aplica en tu categoría y ciudad elegidas durante las primeras 48 horas.'
  },
  {
    id: 'recruiter',
    name: 'Pack reclutador',
    price: 'S/12',
    duration: '3 vacantes',
    summary: '15 días por vacante · S/4 c/u',
    buttonLabel: 'Elegir Pack',
    featured: false,
    slots: 3,
    highlights: [
      '3 vacantes independientes (S/4 c/u)',
      '15 días c/u en listado normal',
      'Ahorras S/3 vs 3 Básicas'
    ],
    benefits: [
      'Incluye 3 publicaciones completas (cada una dura 15 días en listado normal).',
      'Pagas S/12 una sola vez (S/4 por vacante · ahorras 20 % frente a 3 Básicas de S/5).',
      'Puedes publicar distintos cargos en diferentes ciudades o sectores.',
      'Revisión editorial < 24 h y enlace oficial en cada una de las 3 vacantes.'
    ],
    howItWorks: 'Llena aquí tu 1.ª vacante para generar tu código VK-...; luego registra tus otras 2 vacantes desde esa misma pantalla sin volver a pagar.'
  },
  {
    id: 'featured',
    name: 'Destacada',
    price: 'S/20',
    duration: '30 días',
    summary: 'Prioridad por 7 días · Reporte de clics',
    buttonLabel: 'Elegir Destacada',
    featured: true,
    slots: 1,
    highlights: [
      '7 días arriba en cat./ciudad',
      'Etiqueta "Destacada"',
      'Medición de clics al postular'
    ],
    benefits: [
      'Máxima prioridad por 7 días dentro de tu categoría y departamento.',
      'Permanece activa 30 días en total (al cumplir 7 días pasa al listado normal).',
      'Etiqueta visual "Destacada" y medición real de clics en "Postular".',
      'Revisión editorial < 24 h y enlace directo de postulación.'
    ],
    howItWorks: 'Ideal para cierres urgentes: obtienes 7 días destacados y métricas de clics.'
  }
];

const PUBLISH_FIELD_LIMITS = {
  companyName: 120,
  title: 120,
  companyEmail: 120,
  communicationEmail: 120,
  contactName: 80,
  contactPhone: 30,
  salary: 80,
  applicationUrl: 300,
  description: 2500,
  requirements: 1500
};

const PLAN_DURATION_DAYS = {
  free: 7,
  basic: 15,
  priority: 30,
  featured: 30,
  recruiter: 15
};

function getDefaultClosingDate(planId = 'free') {
  const days = PLAN_DURATION_DAYS[planId] || 15;
  const target = new Date(Date.now() + days * 86400000);
  const year = target.getFullYear();
  const month = String(target.getMonth() + 1).padStart(2, '0');
  const day = String(target.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function normalizeOptionalChannel(rawUrlOrEmail) {
  const s = String(rawUrlOrEmail || '').trim();
  if (!s) return '';
  if (/^www\.[^\s/$.?#].[^\s]*$/i.test(s)) return `https://${s}`;
  return s;
}

function createEmptyPubForm(planId = 'free') {
  return {
    companyName: '',
    ruc: '',
    companyEmail: '',
    communicationEmail: '',
    contactName: '',
    contactPhone: '',
    title: '',
    location: 'Lima',
    category: 'Empresas Privadas Perú',
    modality: 'Tiempo Completo',
    salary: '',
    tools: '',
    applicationUrl: '',
    description: '',
    requirements: '',
    closingDate: getDefaultClosingDate(planId)
  };
}

function getSalaryBadge(salary) {
  const text = String(salary || '').trim();
  const hasAmount = /S\/\s*\d|S\/\.\s*\d|\d[\d,.\s]*(?:soles|PEN)|\$\s*\d|\d[\d,.\s]*USD|USD\s*\d/i.test(text);

  return {
    label: hasAmount ? text : 'Sueldo a convenir',
    variant: hasAmount ? 'salary-confirmed' : 'salary-undisclosed'
  };
}

function getJobOriginMeta(job, nowMs = Date.now()) {
  if (!job) {
    return {
      sourceType: 'api',
      sourceLabel: '',
      plan: 'api',
      isPriorityActive: false,
      isFeaturedActive: false,
      isVerified: false,
      badgeVariant: null
    };
  }

  const rawSourceType = job.sourceType || job.source_type;
  const rawSource = String(job.sourceName || job.source_name || job.source || '').trim();
  const isDirect =
    rawSourceType === 'direct' ||
    Boolean(job.is_direct_apply) ||
    /publicad[oa].*vakania|directa.*vakania/i.test(rawSource);
  const sourceType = isDirect ? 'direct' : 'api';
  const plan = String(job.plan || (job.isFeatured || job.is_featured ? 'featured' : isDirect ? 'free' : 'api')).toLowerCase();

  const rawPriorityUntil = job.priorityUntil || job.priority_until || null;
  let hasActivePriorityWindow = false;
  if (rawPriorityUntil) {
    const ts = Date.parse(String(rawPriorityUntil));
    if (!Number.isNaN(ts)) {
      hasActivePriorityWindow = ts > nowMs;
    }
  } else if (isDirect && (job.isFeatured || job.is_featured)) {
    hasActivePriorityWindow = true;
  }

  const isFeaturedActive = isDirect && plan === 'featured' && hasActivePriorityWindow;
  const isPriorityActive = isDirect && plan === 'priority' && hasActivePriorityWindow;

  // Un pago nunca otorga Verificada automáticamente
  const isVerified = isDirect
    ? Boolean(job.isVerified ?? job.is_verified ?? false)
    : Boolean(job.isVerified ?? job.is_verified ?? (rawSource && (job.apply_url || job.applicationUrl)));

  const sourceLabel = isDirect
    ? (rawSource && /vakania/i.test(rawSource) ? rawSource : 'Publicada directamente en Vakania')
    : (rawSource ? `Fuente: ${rawSource}` : 'Fuente externa');

  const badgeVariant = isFeaturedActive
    ? 'featured'
    : isPriorityActive
      ? 'priority'
      : null;

  return {
    sourceType,
    sourceLabel,
    plan,
    isPriorityActive,
    isFeaturedActive,
    isVerified,
    badgeVariant
  };
}

const PENDING_PAYMENT_STORAGE_KEY = 'vakania_pending_payment_v1';

const parseInitialUrlState = () => {
  const defaults = {
    q: '',
    sector: 'ALL',
    location: 'ALL',
    includePublic: false,
    quickFilter: 'all',
    id: null,
    pendingPayment: null,
    continueDraft: null,
    renewDraft: null
  };
  try {
    if (typeof window === 'undefined') return defaults;
    const params = new URLSearchParams(window.location.search);
    const pathname = window.location.pathname || '/';
    const pathMatch = pathname.match(/^\/vacante\/([^/?#]+)/i);
    const pathId = pathMatch ? decodeURIComponent(pathMatch[1]).trim() : null;
    const urlId = params.get('id')?.trim() || pathId || null;
    const urlQ = params.get('q')?.trim() || '';
    const urlSector = params.get('sector')?.trim() || '';
    const urlDep = params.get('departamento')?.trim() || '';
    const urlPago = params.get('pago')?.trim() || '';
    const pendingPayment = urlPago
      ? {
          referenceCode: urlPago,
          amountPen: Number(params.get('monto') || 0),
          planId: params.get('plan')?.trim() || 'basic',
          companyName: params.get('empresa')?.trim() || '',
          title: params.get('cargo')?.trim() || '',
          companyEmail: params.get('correo')?.trim() || '',
          communicationEmail: params.get('comm')?.trim() || ''
        }
      : null;

    const renewDraft = !urlPago && params.get('renovar') === '1' && params.get('jobId')?.trim()
      ? {
          jobId: params.get('jobId').trim(),
          planId: ['basic', 'priority', 'featured', 'recruiter'].includes(params.get('plan')?.trim() || '')
            ? params.get('plan').trim()
            : 'basic',
          offerToken: params.get('oferta')?.trim() || params.get('promo')?.trim() || ''
        }
      : null;

    const urlContinue = !urlPago && !renewDraft && params.get('continuar') === '1';
    const requestedContinuePlan = params.get('plan')?.trim() || 'basic';
    const validContinuePlan = ['free', 'basic', 'priority', 'featured', 'recruiter'].includes(requestedContinuePlan)
      ? requestedContinuePlan
      : 'basic';
    const continueDraft = urlContinue
      ? {
          planId: validContinuePlan,
          companyName: params.get('empresa')?.trim() || '',
          title: params.get('cargo')?.trim() || '',
          companyEmail: params.get('correo')?.trim() || '',
          communicationEmail: params.get('comunicacion')?.trim() || '',
          location: params.get('ubicacion')?.trim() || 'Lima',
          category: params.get('sector')?.trim() || 'Empresas Privadas Perú',
          modality: params.get('modalidad')?.trim() || 'Tiempo Completo',
          salary: params.get('sueldo')?.trim() || '',
          applicationUrl: params.get('web')?.trim() || '',
          closingDate: params.get('cierre')?.trim() || '',
          description: params.get('desc')?.trim() || '',
          requirements: params.get('req')?.trim() || ''
        }
      : null;

    let sector = 'ALL';
    let location = urlDep || 'ALL';
    let q = urlQ;
    let includePublic = false;
    let quickFilter = 'all';

    if (urlSector) {
      const normSec = normalize(urlSector);
      const alias = SECTOR_ALIAS_MAP[normSec];
      if (alias) {
        if (alias.sector) sector = alias.sector;
        if (alias.location && location === 'ALL') location = alias.location;
        if (alias.q && !q) q = alias.q;
        if (alias.includePublic) includePublic = true;
        if (alias.quick) quickFilter = alias.quick;
      } else {
        const found = SECTOR_LIST.find((s) => {
          if (s.id === 'ALL') return false;
          const idNorm = normalize(s.id);
          const labelNorm = normalize(s.label);
          return idNorm === normSec || idNorm.includes(normSec) || labelNorm.includes(normSec);
        });
        if (found) {
          sector = found.id;
          if (found.id === 'Sector Público' || found.id === 'Legal y Sector Público') {
            includePublic = true;
            quickFilter = 'public';
          }
        }
      }
    }

    if (normalize(location) === 'remoto' && quickFilter === 'all') {
      quickFilter = 'remote';
    }

    return { q, sector, location, includePublic, quickFilter, id: urlId, pendingPayment, continueDraft, renewDraft };
  } catch {
    return defaults;
  }
};

const SPANISH_MONTHS = {
  ene: 1, enero: 1, feb: 2, febrero: 2, mar: 3, marzo: 3,
  abr: 4, abril: 4, may: 5, mayo: 5, jun: 6, junio: 6,
  jul: 7, julio: 7, ago: 8, agosto: 8, sep: 9, sept: 9,
  septiembre: 9, set: 9, setiembre: 9, oct: 10, octubre: 10,
  nov: 11, noviembre: 11, dic: 12, diciembre: 12
};

const parseSpanishDateToIso = (raw) => {
  if (!raw || typeof raw !== 'string') return '';
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

  const dmy = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/);
  if (dmy) {
    const d = parseInt(dmy[1], 10);
    const m = parseInt(dmy[2], 10);
    let y = parseInt(dmy[3], 10);
    if (y < 100) y += 2000;
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  const textDate = normalize(s).match(/(\d{1,2})\s+(?:de\s+)?([a-z]+)\s+(?:de\s+|del\s+)?(\d{4})/);
  if (textDate) {
    const d = parseInt(textDate[1], 10);
    const mon = SPANISH_MONTHS[textDate[2]];
    const y = parseInt(textDate[3], 10);
    if (mon && d >= 1 && d <= 31) {
      return `${y}-${String(mon).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }
  return '';
};

const isJobExpired = (job, todayStr, nowMs = Date.now()) => {
  if (!job || job.is_active === false) return true;
  if (job.status && job.status !== 'active') return true;
  const rawExp = job.expiresAt || job.expires_at;
  if (rawExp) {
    const expStr = String(rawExp).trim();
    if (expStr.includes('T')) {
      const ts = Date.parse(expStr);
      if (!Number.isNaN(ts) && ts < nowMs) return true;
    }
    const iso = parseSpanishDateToIso(expStr);
    if (iso && iso < todayStr) return true;
  }
  return false;
};

const isJobWithinDays = (publishedAt, maxDays) => {
  if (!publishedAt) return maxDays === null;
  if (maxDays === null) return true;
  try {
    const now = new Date();
    const todayStr = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    const pubDate = String(publishedAt).slice(0, 10);
    if (maxDays === 0) return pubDate === todayStr;
    const target = new Date(pubDate + 'T12:00:00Z');
    const todayMid = new Date(todayStr + 'T12:00:00Z');
    const diffDays = Math.round((todayMid.getTime() - target.getTime()) / 86400000);
    return diffDays <= maxDays;
  } catch {
    return true;
  }
};

const tokenMatchesText = (textNorm, token) => {
  if (!token || !textNorm) return 0;
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (new RegExp(`\\b${escaped}\\b`).test(textNorm)) return 2;
  if (textNorm.includes(token)) return 1;

  const syns = SYNONYM_MAP[token];
  if (syns && syns.some((syn) => textNorm.includes(syn))) return 1;

  if (token.length > 5) {
    const stem = token.replace(/(es|os|as|ero|era|ores|ora|ico|ica|al|ia|ado|ada)$/, '');
    if (stem.length >= 4 && textNorm.includes(stem)) return 1;
  }
  return 0;
};

const isPublicSectorJob = (job) => (
  job.sector === 'Sector Público' ||
  (job.source && (
    job.source.includes('Convocatorias') ||
    job.source.includes('SERVIR') ||
    job.source.includes('MTC') ||
    job.source.includes('MVCS') ||
    job.source.includes('PNSU') ||
    job.source.includes('Gobierno') ||
    job.source.includes('Portal Oficial')
  )) ||
  (job.tags || []).includes('Sector Público')
);

const mergeJobsLists = (baseJobs, incomingJobs) => {
  const byId = new Map();
  for (const job of baseJobs) {
    if (job && job.id) byId.set(job.id, job);
  }
  for (const job of incomingJobs) {
    if (job && job.id) {
      const existing = byId.get(job.id);
      if (!existing || ((job.published_at || '') >= (existing.published_at || ''))) {
        byId.set(job.id, job);
      }
    }
  }
  return Array.from(byId.values());
};

const getCompanyInitials = (company = '') => {
  const words = String(company)
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0 && !['de', 'del', 'la', 'los', 'las', 'el', 'y', 'sac', 'sa', 'srl', 'eirl', 'peru'].includes(w.toLowerCase()));
  if (words.length >= 2) return `${words[0][0]}${words[1][0]}`.toUpperCase();
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return 'VK';
};

const HERO_BACKGROUNDS = [
  {
    src: '/vakania-hero-professional.png',
    pos: 'right 24%',
    alt: 'Profesional peruana revisando oportunidades laborales en Lima'
  },
  {
    src: '/hero/hero-02.jpg',
    pos: 'right 26%',
    alt: 'Ejecutivo financiero trabajando desde oficina moderna en Lima'
  },
  {
    src: '/hero/hero-03.jpg',
    pos: 'right 18%',
    alt: 'Ingeniero civil peruano revisando planos en obra de Lima'
  },
  {
    src: '/hero/hero-04.jpg',
    pos: 'right 18%',
    alt: 'Supervisora logística coordinando operaciones con tablet'
  },
  {
    src: '/hero/hero-05.jpg',
    pos: 'right 20%',
    alt: 'Ingeniera de minería y energía en centro de control andino'
  },
  {
    src: '/hero/hero-06.jpg',
    pos: 'right 22%',
    alt: 'Ingeniero industrial calibrando sistemas en planta moderna'
  },
  {
    src: '/hero/hero-07.jpg',
    pos: 'right 34%',
    alt: 'Equipo corporativo colaborando en torre empresarial de Lima'
  },
  {
    src: '/hero/hero-08.jpg',
    pos: 'right 18%',
    alt: 'Especialista de salud gestionando información clínica digital'
  },
  {
    src: '/hero/hero-09.jpg',
    pos: 'right 20%',
    alt: 'Especialista en tecnología analizando proyectos digitales en Lima'
  },
  {
    src: '/hero/hero-10.jpg',
    pos: 'right 22%',
    alt: 'Arquitecto revisando modelado CAD 3D en estudio de Miraflores'
  }
];

export default function App() {
  const [initialUrlState] = useState(() => parseInitialUrlState());

  const [jobs, setJobs] = useState([]);
  const [metadata, setMetadata] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isRefreshingLive, setIsRefreshingLive] = useState(false);
  const [liveLastUpdated, setLiveLastUpdated] = useState(null);

  // Filtros sincronizados con la URL sin redirecciones en el arranque
  const [searchTerm, setSearchTerm] = useState(initialUrlState.q);
  const [selectedSector, setSelectedSector] = useState(initialUrlState.sector);
  const [selectedSoftware, setSelectedSoftware] = useState('ALL');
  const [selectedLocation, setSelectedLocation] = useState(initialUrlState.location);
  const [selectedModalities, setSelectedModalities] = useState([]);
  const [dateFilter, setDateFilter] = useState('all'); // 'today' | 'week' | 'all'
  const [quickFilter, setQuickFilter] = useState(initialUrlState.quickFilter); // 'all' | 'private' | 'public' | 'remote' | 'salary'
  const [onlyWithSalary, setOnlyWithSalary] = useState(false);
  const [includePublicSector, setIncludePublicSector] = useState(initialUrlState.includePublic);
  const [onlySaved, setOnlySaved] = useState(false);

  const [highlightedJobId, setHighlightedJobId] = useState(initialUrlState.id);
  const [selectedJob, setSelectedJob] = useState(null);
  const [showMobileDetail, setShowMobileDetail] = useState(Boolean(initialUrlState.id));
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const [scrolledPastHero, setScrolledPastHero] = useState(false);
  const [heroSlideIdx, setHeroSlideIdx] = useState(0);
  const [loadedHeroSlides, setLoadedHeroSlides] = useState(() => new Set([0]));

  // Rotación automática y precarga progresiva de los 10 fondos del Hero
  useEffect(() => {
    const nextIdx = (heroSlideIdx + 1) % HERO_BACKGROUNDS.length;
    let cancelled = false;

    const preloadTimer = window.setTimeout(() => {
      if (cancelled) return;
      const img = new window.Image();
      img.onload = () => {
        if (!cancelled) {
          setLoadedHeroSlides((prev) => {
            if (prev.has(nextIdx)) return prev;
            const updated = new Set(prev);
            updated.add(nextIdx);
            return updated;
          });
        }
      };
      img.src = HERO_BACKGROUNDS[nextIdx].src;
    }, 900);

    const rotateTimer = window.setTimeout(() => {
      if (cancelled) return;
      setLoadedHeroSlides((prev) => {
        if (prev.has(nextIdx)) return prev;
        const updated = new Set(prev);
        updated.add(nextIdx);
        return updated;
      });
      setHeroSlideIdx(nextIdx);
    }, 5500);

    return () => {
      cancelled = true;
      window.clearTimeout(preloadTimer);
      window.clearTimeout(rotateTimer);
    };
  }, [heroSlideIdx]);

  const [savedPendingPayment, setSavedPendingPayment] = useState(() => {
    if (initialUrlState.pendingPayment) {
      const p = initialUrlState.pendingPayment;
      const planMeta = PUBLISH_PLANS.find((item) => item.id === p.planId) || PUBLISH_PLANS[1];
      return {
        referenceCode: p.referenceCode,
        status: 'pending_payment',
        proofSubmitted: false,
        amountPen: p.amountPen || parseInt(planMeta.price.replace(/\D/g, ''), 10) || 5,
        plan: { id: planMeta.id, label: planMeta.name, slots: planMeta.slots || 1 },
        companyName: p.companyName,
        companyEmail: p.companyEmail,
        communicationEmail: p.communicationEmail || '',
        title: p.title,
        packSlotsTotal: planMeta.slots || 1,
        packSubmittedTitles: p.title ? [p.title] : [],
        paymentInstructions: {
          gatewayConfigured: false,
          holderName: 'Michel E. Rodriguez V.',
          qrImageUrl: '/yape-qr.jpg',
          contactEmail: 'contacto@vakania.com',
          instructionsText: `Escanea el QR de Yape (titular Michel E. Rodriguez V.) e indica el código ${p.referenceCode} al enviar la constancia.`
        }
      };
    }
    try {
      const raw = localStorage.getItem(PENDING_PAYMENT_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed?.referenceCode) return null;
      if (parsed.savedAt && Date.now() - parsed.savedAt > 48 * 3600 * 1000) {
        localStorage.removeItem(PENDING_PAYMENT_STORAGE_KEY);
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  });

  const [showPublishModal, setShowPublishModal] = useState(
    Boolean(initialUrlState.pendingPayment || initialUrlState.continueDraft || initialUrlState.renewDraft)
  );
  const [legalModal, setLegalModal] = useState(null); // 'privacy' | 'terms' | null
  const [freeClaimedOnDevice, setFreeClaimedOnDevice] = useState(() => Boolean(getLocalFreeClaim()));
  const [showContactModal, setShowContactModal] = useState(false);
  const [toastMsg, setToastMsg] = useState('');
  const toastTimerRef = useRef(null);

  const detailPanelRef = useRef(null);
  const headerRef = useRef(null);
  const resultsTopRef = useRef(null);
  const [headerHeight, setHeaderHeight] = useState(74);
  const deepLinkHandledRef = useRef(false);
  const manualSelectedRef = useRef(false);
  const hasNavigatedStateRef = useRef(false);
  const [jobDetailLoading, setJobDetailLoading] = useState(false);

  // Aplicación directa con CV (vacantes destacadas directas)
  const [applyForm, setApplyForm] = useState({ name: '', phone: '', email: '', message: '', file: null, alertsOptIn: true });
  const [isApplying, setIsApplying] = useState(false);
  const [applySuccess, setApplySuccess] = useState(false);
  const [applyError, setApplyError] = useState('');
  const [applyResultMeta, setApplyResultMeta] = useState(null);

  const [appliedJobs, setAppliedJobs] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('chamba_applied_jobs') || '{}');
    } catch {
      return {};
    }
  });

  // Formulario de Contacto y Publicación
  const ADMIN_EMAIL = 'contacto@vakania.com';
  const [copiedMail, setCopiedMail] = useState(false);
  const [contactSubmitting, setContactSubmitting] = useState(false);
  const [contactSuccess, setContactSuccess] = useState(false);
  const [contactError, setContactError] = useState('');
  const [contactForm, setContactForm] = useState({
    name: '',
    email: '',
    phone: '',
    topic: 'Consulta comercial / Soporte',
    message: ''
  });

  const [planType, setPlanType] = useState(
    () => initialUrlState.pendingPayment?.planId || initialUrlState.renewDraft?.planId || initialUrlState.continueDraft?.planId || 'free'
  );
  const [renewalOfferMeta, setRenewalOfferMeta] = useState(() => ({
    jobId: initialUrlState.renewDraft?.jobId || '',
    offerToken: initialUrlState.renewDraft?.offerToken || '',
    promoActive: false,
    promoExpired: false,
    promoPricePen: null,
    promoMessage: '',
    loading: Boolean(initialUrlState.renewDraft?.jobId)
  }));
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(Boolean(initialUrlState.pendingPayment));
  const [pubResult, setPubResult] = useState(() => (initialUrlState.pendingPayment ? {
    referenceCode: initialUrlState.pendingPayment.referenceCode,
    status: 'pending_payment',
    amountPen: initialUrlState.pendingPayment.amountPen || 5,
    plan: (() => {
      const m = PUBLISH_PLANS.find((item) => item.id === initialUrlState.pendingPayment.planId) || PUBLISH_PLANS[1];
      return { id: m.id, label: m.name, slots: m.slots || 1 };
    })(),
    paymentInstructions: {
      gatewayConfigured: false,
      holderName: 'Michel E. Rodriguez V.',
      qrImageUrl: '/yape-qr.jpg',
      contactEmail: ADMIN_EMAIL,
      instructionsText: `Escanea el QR de Yape (titular Michel E. Rodriguez V.) e indica el código ${initialUrlState.pendingPayment.referenceCode} al enviar la constancia.`
    }
  } : null));
  const [copiedRef, setCopiedRef] = useState(false);
  const [proofForm, setProofForm] = useState({ operationNumber: '', notes: '', file: null });
  const [proofSending, setProofSending] = useState(false);
  const [proofSuccess, setProofSuccess] = useState(Boolean(!initialUrlState.pendingPayment && savedPendingPayment?.proofSubmitted));
  const [proofError, setProofError] = useState('');
  const [packComposerSlot, setPackComposerSlot] = useState(null);
  const [packSlotSending, setPackSlotSending] = useState(false);
  const [packSlotError, setPackSlotError] = useState('');
  const [packSlotForm, setPackSlotForm] = useState(() => createEmptyPubForm('recruiter'));
  const [submitError, setSubmitError] = useState('');
  const [submitErrorSuggestedPlan, setSubmitErrorSuggestedPlan] = useState('');
  const [truncatedFieldNotice, setTruncatedFieldNotice] = useState('');
  const [redactedContactField, setRedactedContactField] = useState('');
  const [showExtraPubFields, setShowExtraPubFields] = useState(() =>
    Boolean(
      initialUrlState.continueDraft &&
      (initialUrlState.continueDraft.communicationEmail || initialUrlState.continueDraft.salary || initialUrlState.continueDraft.applicationUrl)
    )
  );
  const [closingDateEdited, setClosingDateEdited] = useState(Boolean(initialUrlState.continueDraft?.closingDate));
  const [pubForm, setPubForm] = useState(() => {
    if (initialUrlState.continueDraft) {
      const c = initialUrlState.continueDraft;
      return {
        ...createEmptyPubForm(c.planId),
        companyName: c.companyName || '',
        companyEmail: c.companyEmail || '',
        communicationEmail: c.communicationEmail || '',
        title: c.title || '',
        location: c.location || 'Lima',
        category: c.category || 'Empresas Privadas Perú',
        modality: c.modality || 'Tiempo Completo',
        salary: c.salary || '',
        applicationUrl: c.applicationUrl || '',
        description: maskDirectContactText(c.description || ''),
        requirements: maskDirectContactText(c.requirements || ''),
        closingDate: c.closingDate || getDefaultClosingDate(c.planId)
      };
    }
    return {
      ...createEmptyPubForm(initialUrlState.pendingPayment?.planId || 'free'),
      companyName: initialUrlState.pendingPayment?.companyName || '',
      companyEmail: initialUrlState.pendingPayment?.companyEmail || '',
      communicationEmail: initialUrlState.pendingPayment?.communicationEmail || '',
      title: initialUrlState.pendingPayment?.title || ''
    };
  });

  const [visibleCount, setVisibleCount] = useState(30);
  const [savedJobs, setSavedJobs] = useState(() => {
    try {
      const stored = localStorage.getItem('chamba_peru_saved_jobs');
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });

  const showToast = (msg) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToastMsg(msg);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(''), 3200);
  };

  const applyLimitedFieldUpdate = (setter, field, rawValue, noticeSetter = null) => {
    const limit = PUBLISH_FIELD_LIMITS[field];
    let nextValue = limit ? String(rawValue || '').slice(0, limit) : rawValue;
    if (field === 'description' || field === 'requirements') {
      const masked = maskDirectContactInfo(nextValue);
      if (masked.redacted) {
        nextValue = masked.text;
        setRedactedContactField(field);
        showToast('Los correos y teléfonos en descripción/requisitos se ocultan con asteriscos (***); las postulaciones llegan por la web.');
      } else if (redactedContactField === field && !nextValue.includes('****')) {
        setRedactedContactField('');
      }
    }
    setter((prev) => ({ ...prev, [field]: nextValue }));
    if (noticeSetter && (field === 'description' || field === 'requirements') && limit && nextValue.length < limit) {
      noticeSetter((prev) => (prev === field ? '' : prev));
    }
  };

  const updatePubField = (field, rawValue) => {
    applyLimitedFieldUpdate(setPubForm, field, rawValue, setTruncatedFieldNotice);
  };

  const handleTextareaPaste = (field, e) => {
    const limit = PUBLISH_FIELD_LIMITS[field];
    if (!limit) return;
    const pasted = e.clipboardData?.getData('text') || '';
    if (!pasted) return;
    const target = e.currentTarget;
    const currentValue = String(pubForm[field] || '');
    const selStart = target.selectionStart ?? currentValue.length;
    const selEnd = target.selectionEnd ?? selStart;
    const resultingLen = currentValue.length - (selEnd - selStart) + pasted.length;
    if (resultingLen > limit) {
      const fieldLabel = field === 'description' ? 'descripción' : 'requisitos';
      setTruncatedFieldNotice(field);
      showToast(`Se ajustó el texto de ${fieldLabel} al máximo de ${limit.toLocaleString('es-PE')} caracteres.`);
    }
  };

  const getClientMeta = () => collectClientDeviceMeta();

  const copyAdminEmail = async () => {
    try {
      await navigator.clipboard.writeText(ADMIN_EMAIL);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = ADMIN_EMAIL;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch { /* noop */ }
      document.body.removeChild(ta);
    }
    setCopiedMail(true);
    setTimeout(() => setCopiedMail(false), 2500);
  };

  const openContactModal = (defaultTopic = 'Consulta comercial / Soporte') => {
    setContactSuccess(false);
    setContactError('');
    setContactForm((prev) => ({ ...prev, topic: defaultTopic }));
    setShowContactModal(true);
  };

  const renderLegalConsentNotice = (actionText = 'Al enviar tu correo', extraClass = '') => (
    <p className={`text-[11px] leading-snug text-[#60708c] ${extraClass}`}>
      {actionText}, aceptas los{' '}
      <button
        type="button"
        onClick={() => setLegalModal('terms')}
        className="font-semibold text-[#0b6b5c] underline hover:text-[#08574b] focus:outline-none focus:ring-2 focus:ring-[#0b6b5c]/40 rounded"
      >
        Términos y Condiciones
      </button>{' '}
      y la{' '}
      <button
        type="button"
        onClick={() => setLegalModal('privacy')}
        className="font-semibold text-[#0b6b5c] underline hover:text-[#08574b] focus:outline-none focus:ring-2 focus:ring-[#0b6b5c]/40 rounded"
      >
        Política de Privacidad
      </button>
      , y autorizas a Vakania a contactarte por correo conforme a la Ley N.º 29733.
    </p>
  );

  const savePendingPaymentState = (resultData, formDataSnapshot) => {
    if (!resultData || resultData.status !== 'pending_payment') return;
    const slotsTotal = resultData.plan?.slots || (resultData.plan?.id === 'recruiter' ? 3 : 1);
    const submittedTitles = formDataSnapshot.packSubmittedTitles || (formDataSnapshot.title ? [formDataSnapshot.title] : []);
    const record = {
      jobId: resultData.publication?.id || resultData.jobId || '',
      referenceCode: resultData.packReferenceCode || resultData.referenceCode,
      status: 'pending_payment',
      proofSubmitted: Boolean(formDataSnapshot.proofSubmitted),
      amountPen: resultData.amountPen,
      plan: resultData.plan,
      paymentInstructions: resultData.paymentInstructions,
      companyName: formDataSnapshot.companyName,
      companyEmail: formDataSnapshot.companyEmail,
      communicationEmail: formDataSnapshot.communicationEmail || '',
      title: formDataSnapshot.title,
      packSlotsTotal: slotsTotal,
      packSubmittedTitles: submittedTitles,
      savedAt: Date.now()
    };
    setSavedPendingPayment(record);
    try {
      localStorage.setItem(PENDING_PAYMENT_STORAGE_KEY, JSON.stringify(record));
    } catch { /* noop */ }
  };

  const stripPagoParamsFromUrl = () => {
    try {
      const p = new URLSearchParams(window.location.search);
      const modalParams = [
        'pago', 'monto', 'plan', 'empresa', 'cargo', 'correo', 'comm',
        'continuar', 'comunicacion', 'ubicacion', 'sector', 'modalidad',
        'sueldo', 'web', 'cierre', 'desc', 'req',
        'renovar', 'jobId', 'oferta', 'promo'
      ];
      if (!modalParams.some((k) => p.has(k))) return;
      modalParams.forEach((k) => p.delete(k));
      const nextQs = p.toString();
      const nextUrl = nextQs ? `${window.location.pathname}?${nextQs}` : window.location.pathname;
      window.history.replaceState({}, '', nextUrl);
    } catch { /* noop */ }
  };

  const clearPendingPaymentState = () => {
    setSavedPendingPayment(null);
    try {
      localStorage.removeItem(PENDING_PAYMENT_STORAGE_KEY);
    } catch { /* noop */ }
    stripPagoParamsFromUrl();
  };

  const restorePendingPaymentIntoModal = (pendingRecord) => {
    if (!pendingRecord) return false;
    setPubForm((prev) => ({
      ...prev,
      companyName: pendingRecord.companyName || prev.companyName,
      companyEmail: pendingRecord.companyEmail || prev.companyEmail,
      communicationEmail: pendingRecord.communicationEmail || prev.communicationEmail,
      title: pendingRecord.title || prev.title
    }));
    if (pendingRecord.plan?.id) setPlanType(pendingRecord.plan.id);
    setPubResult(pendingRecord);
    setSubmitSuccess(true);
    setSubmitError('');
    setProofError('');
    setProofSuccess(Boolean(pendingRecord.proofSubmitted));
    setPackComposerSlot(null);
    setPackSlotError('');
    return true;
  };

  const openPublishWithPlan = (selectedPlan = 'free') => {
    if (savedPendingPayment) {
      restorePendingPaymentIntoModal(savedPendingPayment);
      setShowPublishModal(true);
      showToast(`Retomaste tu solicitud pendiente (${savedPendingPayment.referenceCode}).`);
      return;
    }
    const localFreeUsed = Boolean(getLocalFreeClaim());
    if (localFreeUsed !== freeClaimedOnDevice) setFreeClaimedOnDevice(localFreeUsed);
    const effectivePlan = selectedPlan === 'free' && localFreeUsed ? 'basic' : selectedPlan;
    setPlanType(effectivePlan);
    setPubResult(null);
    setSubmitSuccess(false);
    setSubmitError('');
    setSubmitErrorSuggestedPlan('');
    setTruncatedFieldNotice('');
    setShowExtraPubFields(false);
    setClosingDateEdited(false);
    setPackComposerSlot(null);
    setPackSlotError('');
    setPubForm((prev) => ({
      ...prev,
      closingDate: getDefaultClosingDate(effectivePlan)
    }));
    setProofForm({ operationNumber: '', notes: '', file: null });
    setProofSuccess(false);
    setProofError('');
    setCopiedRef(false);
    setShowPublishModal(true);
    if (selectedPlan === 'free' && localFreeUsed) {
      showToast('Este dispositivo ya usó su publicación gratuita. Seleccionamos Plan Básica (S/5).');
    }
    setRenewalOfferMeta({
      jobId: '',
      offerToken: '',
      promoActive: false,
      promoExpired: false,
      promoPricePen: null,
      promoMessage: '',
      loading: false
    });
  };

  // Cargar datos prellenados y validar oferta S/4 cuando se abre desde correo automático de renovación
  useEffect(() => {
    const rd = initialUrlState.renewDraft;
    if (!rd?.jobId) return;
    let cancelled = false;

    const loadRenewalDraft = async () => {
      try {
        const qs = new URLSearchParams({ renewId: rd.jobId });
        if (rd.offerToken) qs.set('oferta', rd.offerToken);
        const res = await fetch(`/api/publish-job?${qs.toString()}`, { cache: 'no-store' });
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;

        if (!res.ok || !data?.draft) {
          setRenewalOfferMeta((prev) => ({
            ...prev,
            loading: false,
            promoMessage: data?.error || 'No se pudo cargar automáticamente el borrador previo; puedes completarlo aquí.'
          }));
          return;
        }

        const d = data.draft;
        setPubForm((prev) => ({
          ...prev,
          companyName: d.companyName || prev.companyName,
          ruc: d.ruc || prev.ruc,
          companyEmail: d.companyEmail || prev.companyEmail,
          communicationEmail: (d.communicationEmail && d.communicationEmail !== d.companyEmail) ? d.communicationEmail : prev.communicationEmail,
          contactName: d.contactName || prev.contactName,
          contactPhone: d.contactPhone || prev.contactPhone,
          title: d.title || prev.title,
          location: d.location || prev.location,
          category: d.category || prev.category,
          modality: d.modality || prev.modality,
          salary: d.salary || prev.salary,
          applicationUrl: d.applicationUrl || prev.applicationUrl,
          description: maskDirectContactText(d.description || prev.description),
          requirements: maskDirectContactText(d.requirements || prev.requirements),
          closingDate: getDefaultClosingDate(rd.planId || 'basic')
        }));

        if (d.salary || d.applicationUrl || d.ruc || d.contactPhone) {
          setShowExtraPubFields(true);
        }

        setRenewalOfferMeta({
          jobId: rd.jobId,
          offerToken: rd.offerToken,
          promoActive: Boolean(data.promoActive),
          promoExpired: Boolean(data.promoExpired),
          promoPricePen: data.promoPricePen || null,
          promoMessage: data.promoMessage || '',
          loading: false
        });

        if (data.promoActive && data.promoPricePen === 4) {
          showToast('Oferta solo por hoy activa: renueva por S/4 (antes S/5).');
        } else if (data.promoExpired) {
          showToast('La oferta de S/4 expiró; puedes renovar hoy desde S/5.');
        } else {
          showToast('Datos de tu vacante cargados listos para renovar.');
        }
      } catch {
        if (!cancelled) {
          setRenewalOfferMeta((prev) => ({ ...prev, loading: false }));
        }
      }
    };

    loadRenewalDraft();
    return () => {
      cancelled = true;
    };
  }, [initialUrlState]);

  // Analítica silenciosa de visitas y clics (/api/metrics)
  useEffect(() => {
    const trackVisit = async () => {
      try {
        try { localStorage.removeItem('chamba_metrics_v2'); } catch { /* noop */ }
        let alreadyCounted = false;
        try {
          alreadyCounted = sessionStorage.getItem('chamba_session_visit_v1') === '1';
        } catch { /* noop */ }
        if (alreadyCounted) return;
        const res = await fetch('/api/metrics', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'visit' })
        });
        if (res.ok) {
          try { sessionStorage.setItem('chamba_session_visit_v1', '1'); } catch { /* noop */ }
        }
      } catch {
        // Silencioso en caso de bloqueo
      }
    };
    trackVisit();
  }, []);

  const trackJobClick = async (jobId = '') => {
    const key = String(jobId || '').trim();
    if (key) {
      try {
        const stored = JSON.parse(sessionStorage.getItem('chamba_session_clicks_v1') || '[]');
        if (Array.isArray(stored) && stored.includes(key)) return;
        const next = [...(Array.isArray(stored) ? stored : []), key].slice(-200);
        sessionStorage.setItem('chamba_session_clicks_v1', JSON.stringify(next));
      } catch { /* noop */ }
    }

    try {
      await fetch('/api/metrics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'click' }),
        keepalive: true
      });
    } catch { /* noop */ }
  };

  // Medición de clics para vacantes destacadas (antes de abrir el enlace externo, sin datos personales)
  const trackApplyClick = (job, origin = getJobOriginMeta(job)) => {
    if (!job?.id) return;
    const isFeaturedPlan = origin?.plan === 'featured' || Boolean(job.isFeatured || job.is_featured);
    if (isFeaturedPlan) {
      const payload = JSON.stringify({
        jobId: String(job.id),
        date: new Date().toISOString(),
        sourceType: origin.sourceType,
        plan: origin.plan
      });
      let sentViaBeacon = false;
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
          const blob = new Blob([payload], { type: 'application/json' });
          sentViaBeacon = navigator.sendBeacon('/api/job-clicks', blob);
        }
      } catch { /* noop */ }
      if (!sentViaBeacon) {
        try {
          fetch('/api/job-clicks', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: payload,
            keepalive: true
          }).catch(() => {});
        } catch { /* noop */ }
      }
    }
    trackJobClick(job.id);
  };

  // Cargar vacantes directas activas en tiempo real (sin esperar rebuild estático)
  const refreshDirectJobs = async () => {
    try {
      const res = await fetch('/api/live-jobs?mode=direct', { cache: 'no-store' });
      if (!res.ok) return;
      const directData = await res.json();
      if (Array.isArray(directData?.jobs) && directData.jobs.length > 0) {
        setJobs((prev) => mergeJobsLists(prev, directData.jobs));
      }
    } catch { /* noop */ }
  };

  // Actualizar vacantes en vivo (/api/live-jobs)
  const refreshLiveJobs = async (queryText = '') => {
    setIsRefreshingLive(true);
    try {
      const qParam = queryText && queryText.trim().length >= 3 ? `?q=${encodeURIComponent(queryText.trim())}` : '';
      const res = await fetch(`/api/live-jobs${qParam}`, { cache: 'no-store' });
      if (!res.ok) return;
      const liveData = await res.json();
      if (Array.isArray(liveData?.jobs) && liveData.jobs.length > 0) {
        setJobs((prev) => mergeJobsLists(prev, liveData.jobs));
        setLiveLastUpdated(liveData.updated_at || new Date().toISOString());
      }
    } catch (err) {
      console.warn('Actualización en vivo omitida:', err);
    } finally {
      setIsRefreshingLive(false);
    }
  };

  const enrichJobDetail = async (job) => {
    if (!job) return;
    const url = job.apply_url || '';
    const canEnrich =
      url.includes('pe.computrabajo.com/') ||
      url.includes('mtpe-candidatos.empleosperu.gob.pe/') ||
      url.includes('aenza.hiringroom.com/');
    const needsEnrich =
      !job.description ||
      job.description.length < 320 ||
      job.description.startsWith('Vacante verificada') ||
      job.description.startsWith('Vacante reciente') ||
      job.description.startsWith('Convocatoria laboral formal') ||
      job.description.startsWith('Vacante activa oficial');

    if (canEnrich && needsEnrich && !job._detailLoaded) {
      setJobDetailLoading(true);
      try {
        const res = await fetch(`/api/job-detail?url=${encodeURIComponent(url)}`);
        if (res.ok) {
          const detail = await res.json();
          const enriched = {
            ...job,
            _detailLoaded: true,
            description: detail.description && detail.description.length > (job.description || '').length
              ? detail.description
              : job.description,
            highlights: Array.isArray(detail.highlights) && detail.highlights.length > 0
              ? detail.highlights
              : job.highlights,
            expires_at: detail.expires_at || job.expires_at
          };
          setSelectedJob((curr) => (curr && curr.id === job.id ? enriched : curr));
          setJobs((prev) => prev.map((item) => (item.id === job.id ? enriched : item)));
        }
      } catch (err) {
        console.warn('Detalle extendido no disponible:', err);
      } finally {
        setJobDetailLoading(false);
      }
    }
  };

  const handleOpenJob = async (job) => {
    manualSelectedRef.current = true;
    setSelectedJob(job);
    if (job?.id) setHighlightedJobId(job.id);
    setShowMobileDetail(true);
    setApplySuccess(false);
    setApplyError('');
    setApplyResultMeta(null);
    setApplyForm({ name: '', phone: '', email: '', message: '', file: null, alertsOptIn: true });
    if (detailPanelRef.current) {
      detailPanelRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
    trackJobClick(job?.id || job?.title);
    await enrichJobDetail(job);
  };

  const scrollToResults = () => {
    if (!resultsTopRef.current) return;
    const headerH = headerRef.current ? headerRef.current.getBoundingClientRect().height : 74;
    const targetTop = resultsTopRef.current.getBoundingClientRect().top + window.scrollY - headerH - 12;
    window.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
  };

  // Carga inicial desde jobs.json
  useEffect(() => {
    const cacheBucket = Math.floor(Date.now() / 60000);
    fetch(`/data/jobs.json?v=${cacheBucket}`, { cache: 'no-store' })
      .then((res) => {
        if (!res.ok) throw new Error('No se pudo cargar la lista de empleos');
        return res.json();
      })
      .then((data) => {
        setJobs((prev) => mergeJobsLists(data.jobs || [], prev));
        setMetadata(data.metadata || null);
        setLoading(false);
        refreshDirectJobs();
        refreshLiveJobs();
      })
      .catch((err) => {
        console.error(err);
        setError('Error al sincronizar las ofertas de empleo. Intenta de nuevo.');
        setLoading(false);
      });
  }, []);

  // Medir altura real del encabezado y mostrar buscador compacto al bajar del Hero
  useEffect(() => {
    const el = headerRef.current;
    const measure = () => {
      if (!el) return;
      const h = Math.ceil(el.getBoundingClientRect().height);
      if (h > 0) setHeaderHeight(h);
    };
    measure();

    const onScroll = () => {
      setScrolledPastHero(window.scrollY > 175);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });

    let ro;
    if (el && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(measure);
      ro.observe(el);
    } else {
      window.addEventListener('resize', measure);
    }
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (ro) ro.disconnect();
      else window.removeEventListener('resize', measure);
    };
  }, [scrolledPastHero, showMobileMenu]);

  // Sincronización de URL y <link rel="canonical"> sin redirecciones JS al inicio
  useEffect(() => {
    try {
      const base = initialUrlState;
      const updateCanonical = (href) => {
        const canonEl = document.querySelector('link[rel="canonical"]');
        if (canonEl && canonEl.getAttribute('href') !== href) {
          canonEl.setAttribute('href', href);
        }
      };

      if (!hasNavigatedStateRef.current) {
        const matchesInitial =
          searchTerm === base.q &&
          selectedSector === base.sector &&
          selectedLocation === base.location &&
          highlightedJobId === base.id;
        if (matchesInitial) {
          const currentSearch = window.location.search || '';
          const initialCanonical = currentSearch && !searchTerm && !base.pendingPayment && !base.continueDraft && !base.renewDraft
            ? `https://vakania.com/${currentSearch}`
            : 'https://vakania.com/';
          updateCanonical(initialCanonical);
          return;
        }
        hasNavigatedStateRef.current = true;
      }

      const params = new URLSearchParams();
      if (searchTerm) params.set('q', searchTerm);
      if (selectedSector && selectedSector !== 'ALL') params.set('sector', selectedSector);
      if (selectedLocation && selectedLocation !== 'ALL') params.set('departamento', selectedLocation);
      if (highlightedJobId) params.set('id', highlightedJobId);

      const qs = params.toString();
      const basePath = /^\/vacante\//i.test(window.location.pathname) ? '/' : window.location.pathname;
      const targetPathAndSearch = qs ? `${basePath}?${qs}` : basePath;
      const currentPathAndSearch = `${window.location.pathname}${window.location.search}`;
      if (targetPathAndSearch !== currentPathAndSearch) {
        window.history.replaceState({}, '', targetPathAndSearch);
      }

      let canonicalHref = 'https://vakania.com/';
      if (highlightedJobId) {
        canonicalHref = `https://vakania.com/?id=${encodeURIComponent(highlightedJobId)}`;
      } else if (!searchTerm && (selectedSector !== 'ALL' || selectedLocation !== 'ALL')) {
        const canonParams = new URLSearchParams();
        if (selectedSector !== 'ALL') canonParams.set('sector', selectedSector);
        if (selectedLocation !== 'ALL') canonParams.set('departamento', selectedLocation);
        canonicalHref = `https://vakania.com/?${canonParams.toString()}`;
      }
      updateCanonical(canonicalHref);
    } catch {
      // Ignorar si no hay window.history
    }
  }, [searchTerm, selectedSector, selectedLocation, highlightedJobId]);

  // JSON-LD dinámico JobPosting para Google for Jobs (?id=)
  useEffect(() => {
    const removeDynamicSchema = () => {
      const existing = document.getElementById('dynamic-jobposting-jsonld');
      if (existing) existing.remove();
    };

    if (jobs.length === 0) return;

    if (highlightedJobId) {
      const targetJob = jobs.find((j) => j.id === highlightedJobId);
      if (targetJob) {
        document.title = `${targetJob.title} en ${targetJob.company} | Vakania`;

        const toIsoDatePosted = (raw) => {
          const s = String(raw || '').trim();
          if (/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?$/.test(s)) return s;
          const parsed = new Date(s);
          if (!isNaN(parsed.getTime())) return parsed.toISOString();
          return new Date().toISOString().slice(0, 10);
        };

        const toIsoValidThrough = (rawExp, postedIso) => {
          const s = String(rawExp || '').trim();
          if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${s}T23:59:59-05:00`;
          if (/^\d{4}-\d{2}-\d{2}T/.test(s)) return s;
          const base = new Date(postedIso.slice(0, 10) + 'T12:00:00Z');
          const d = isNaN(base.getTime()) ? new Date() : base;
          d.setUTCDate(d.getUTCDate() + 30);
          return `${d.toISOString().slice(0, 10)}T23:59:59-05:00`;
        };

        const buildPostalAddress = (rawLoc) => {
          const loc = String(rawLoc || '').trim();
          const norm = normalize(loc);
          const deptPostalMap = [
            ['callao', 'Callao', 'Callao', '07001'],
            ['arequipa', 'Arequipa', 'Arequipa', '04001'],
            ['trujillo', 'Trujillo', 'La Libertad', '13001'],
            ['libertad', 'Trujillo', 'La Libertad', '13001'],
            ['cusco', 'Cusco', 'Cusco', '08001'],
            ['piura', 'Piura', 'Piura', '20001'],
            ['huancayo', 'Huancayo', 'Junín', '12001'],
            ['junin', 'Huancayo', 'Junín', '12001'],
            ['chiclayo', 'Chiclayo', 'Lambayeque', '14001'],
            ['lambayeque', 'Chiclayo', 'Lambayeque', '14001'],
            ['ancash', 'Huaraz', 'Áncash', '02001'],
            ['ica', 'Ica', 'Ica', '11001'],
            ['cajamarca', 'Cajamarca', 'Cajamarca', '06001'],
            ['puno', 'Puno', 'Puno', '21001'],
            ['iquitos', 'Iquitos', 'Loreto', '16001'],
            ['loreto', 'Iquitos', 'Loreto', '16001'],
            ['tarapoto', 'Tarapoto', 'San Martín', '22001'],
            ['martin', 'Moyobamba', 'San Martín', '22001'],
            ['huanuco', 'Huánuco', 'Huánuco', '10001'],
            ['ayacucho', 'Ayacucho', 'Ayacucho', '05001'],
            ['pucallpa', 'Pucallpa', 'Ucayali', '25001'],
            ['ucayali', 'Pucallpa', 'Ucayali', '25001'],
            ['tacna', 'Tacna', 'Tacna', '23001'],
            ['moquegua', 'Moquegua', 'Moquegua', '18001'],
            ['apurimac', 'Abancay', 'Apurímac', '03001'],
            ['amazonas', 'Chachapoyas', 'Amazonas', '01001'],
            ['huancavelica', 'Huancavelica', 'Huancavelica', '09001'],
            ['madre de dios', 'Puerto Maldonado', 'Madre de Dios', '17001'],
            ['pasco', 'Cerro de Pasco', 'Pasco', '19001'],
            ['tumbes', 'Tumbes', 'Tumbes', '24001'],
            ['lima', 'Lima', 'Lima', '15001']
          ];
          let locality = loc || 'Lima';
          let region = 'Lima';
          let postalCode = '15001';
          for (const [kw, city, reg, zip] of deptPostalMap) {
            if (norm.includes(kw)) {
              locality = city;
              region = reg;
              postalCode = zip;
              break;
            }
          }
          return {
            '@type': 'PostalAddress',
            streetAddress: loc && !/^remoto$/i.test(loc) ? loc : `${locality}, Perú`,
            addressLocality: locality,
            addressRegion: region,
            postalCode,
            addressCountry: 'PE'
          };
        };

        let scriptTag = document.getElementById('dynamic-jobposting-jsonld');
        if (!scriptTag) {
          scriptTag = document.createElement('script');
          scriptTag.id = 'dynamic-jobposting-jsonld';
          scriptTag.type = 'application/ld+json';
          document.head.appendChild(scriptTag);
        }

        const isoPosted = toIsoDatePosted(targetJob.published_at);
        const isoValidThrough = toIsoValidThrough(targetJob.expires_at, isoPosted);
        const rawDesc = String(targetJob.description || '').trim();
        const fullDesc = rawDesc.length >= 40
          ? rawDesc
          : `${targetJob.title} en ${targetJob.company}. Ubicación: ${targetJob.location || 'Perú'}. Modalidad: ${targetJob.contract_type || 'Tiempo Completo'}. Postulación verificada en Vakania.`;
        const isRemote = /remoto|remote|teletrabajo/i.test(`${targetJob.title} ${targetJob.location || ''} ${targetJob.contract_type || ''}`);
        const contractNorm = normalize(targetJob.contract_type || '');
        const empType = contractNorm.includes('practic') ? 'INTERN' : contractNorm.includes('medio') || contractNorm.includes('part') ? 'PART_TIME' : 'FULL_TIME';
        const orgSameAs = typeof targetJob.apply_url === 'string' && /^https?:\/\//i.test(targetJob.apply_url)
          ? targetJob.apply_url
          : 'https://vakania.com/';

        const jobPosting = {
          '@context': 'https://schema.org/',
          '@type': 'JobPosting',
          title: targetJob.title,
          description: fullDesc,
          identifier: { '@type': 'PropertyValue', name: targetJob.company, value: targetJob.id },
          datePosted: isoPosted,
          validThrough: isoValidThrough,
          hiringOrganization: { '@type': 'Organization', name: targetJob.company, sameAs: orgSameAs },
          jobLocation: { '@type': 'Place', address: buildPostalAddress(targetJob.location) },
          employmentType: empType,
          directApply: Boolean(targetJob.is_direct_apply)
        };

        if (isRemote) {
          jobPosting.jobLocationType = 'TELECOMMUTE';
          jobPosting.applicantLocationRequirements = { '@type': 'Country', name: 'PE' };
        }

        if (targetJob.salary) {
          const salStr = String(targetJob.salary);
          const matches = salStr.match(/\d[\d,]*(?:\.\d+)?/g) || [];
          const nums = matches
            .map((m) => parseFloat(m.replace(/,/g, '')))
            .filter((n) => !isNaN(n) && n >= 300 && n <= 200000);
          if (nums.length > 0) {
            jobPosting.baseSalary = {
              '@type': 'MonetaryAmount',
              currency: salStr.includes('$') || /usd/i.test(salStr) ? 'USD' : 'PEN',
              value: nums.length >= 2
                ? { '@type': 'QuantitativeValue', minValue: Math.min(nums[0], nums[1]), maxValue: Math.max(nums[0], nums[1]), unitText: 'MONTH' }
                : { '@type': 'QuantitativeValue', value: nums[0], unitText: 'MONTH' }
            };
          }
        }

        scriptTag.text = JSON.stringify(jobPosting);
        return;
      }
    }

    removeDynamicSchema();
    document.title = 'Vakania | Bolsa de Empleos y Búsqueda de Trabajo en Perú';
  }, [highlightedJobId, jobs]);

  const toggleSaveJob = (id) => {
    setSavedJobs((prev) => {
      const wasSaved = prev.includes(id);
      const next = wasSaved ? prev.filter((item) => item !== id) : [...prev, id];
      try {
        localStorage.setItem('chamba_peru_saved_jobs', JSON.stringify(next));
      } catch (e) {
        console.error(e);
      }
      showToast(wasSaved ? 'Vacante eliminada de tus guardados.' : 'Vacante guardada para revisarla después.');
      return next;
    });
  };

  const getJobShareUrl = (job) => `${window.location.origin}/vacante/${encodeURIComponent(job.id)}`;

  const handleCopyLink = (job) => {
    const shareableUrl = getJobShareUrl(job);
    navigator.clipboard.writeText(shareableUrl).then(() => {
      showToast('Enlace directo copiado al portapapeles.');
    }).catch(() => {
      showToast(`Enlace directo: ${shareableUrl}`);
    });
  };

  // Reiniciar paginación al cambiar filtros
  useEffect(() => {
    setVisibleCount(30);
  }, [searchTerm, selectedSector, selectedSoftware, selectedLocation, selectedModalities, dateFilter, quickFilter, onlyWithSalary, includePublicSector, onlySaved]);

  // Motor de filtros + conteos reales por faceta
  const { activeCatalogCount, facetCounts, filteredJobs, hiddenPublicMatchesCount } = useMemo(() => {
    const queryNorm = normalize(searchTerm);
    const rawTokens = queryNorm.split(' ').filter(Boolean);
    const nowMs = Date.now();
    const todayStr = new Date().toISOString().split('T')[0];

    const isExplicitPublicSearch = rawTokens.some((token) =>
      ['sunat', 'sedapal', 'essalud', 'reniec', 'onpe', 'petroperu', 'sutran', 'contraloria',
        'midis', 'minsa', 'mtc', 'muni', 'municipalidad', 'banco de la nacion', 'atu', 'sunarp',
        'sunafil', 'sunedu', 'osiptel', 'inei', 'corpac', 'mincul', 'mininter', 'mindef',
        'produce', 'mvcs', 'mtpe', 'minjus', 'minam', 'servir', 'cas', 'gobierno', 'estado'].some((k) => token.includes(k) || k.includes(token))
    );

    const activeJobs = jobs.filter((job) => !isJobExpired(job, todayStr, nowMs));

    const counts = {
      Lima: 0,
      Remoto: 0,
      Arequipa: 0,
      Cusco: 0,
      fullTime: 0,
      intern: 0
    };
    for (const job of activeJobs) {
      const loc = normalize(job.location || '');
      const mode = normalize(`${job.contract_type || ''} ${job.title || ''}`);
      if (loc.includes('lima')) counts.Lima += 1;
      if (loc.includes('remoto') || loc.includes('remote') || mode.includes('remoto')) counts.Remoto += 1;
      if (loc.includes('arequipa')) counts.Arequipa += 1;
      if (loc.includes('cusco')) counts.Cusco += 1;
      if (mode.includes('completo') || mode.includes('full')) counts.fullTime += 1;
      if (mode.includes('practic') || mode.includes('intern') || mode.includes('trainee')) counts.intern += 1;
    }

    const scoredVisible = [];
    let hiddenPubCount = 0;

    for (const job of activeJobs) {
      if (onlySaved && !savedJobs.includes(job.id)) continue;

      const isPub = isPublicSectorJob(job);

      // Píldoras rápidas (vakania-redesign)
      if (quickFilter === 'private' && isPub) continue;
      if (quickFilter === 'public' && !isPub) continue;
      if (quickFilter === 'remote') {
        const locMod = normalize(`${job.location || ''} ${job.contract_type || ''} ${job.title || ''}`);
        if (!locMod.includes('remoto') && !locMod.includes('remote')) continue;
      }

      const titleNorm = normalize(job.title || '');
      const descAndMetaNorm = normalize(`
        ${job.description || ''}
        ${job.code || ''}
        ${job.company || ''}
        ${job.sector || ''}
        ${job.location || ''}
        ${job.salary || ''}
        ${job.contract_type || ''}
        ${job.source || ''}
        ${(job.tags || []).join(' ')}
        ${(job.tools || []).join(' ')}
      `);
      const fullJobText = `${titleNorm} ${descAndMetaNorm}`;

      let titleScore = 0;
      let descScore = 0;

      if (rawTokens.length > 0) {
        const phraseSynList = SYNONYM_MAP[queryNorm] || [];
        const phraseInTitle = titleNorm.includes(queryNorm) || phraseSynList.some((s) => titleNorm.includes(s));
        const titleTokenScores = rawTokens.map((t) => tokenMatchesText(titleNorm, t));
        const allTokensInTitle = titleTokenScores.every((s) => s > 0);

        if (phraseInTitle) {
          titleScore = 3;
        } else if (allTokensInTitle) {
          titleScore = titleTokenScores.every((s) => s === 2) ? 2 : 1;
        } else {
          const fullTokenScores = rawTokens.map((t) => tokenMatchesText(fullJobText, t));
          if (!fullTokenScores.every((s) => s > 0)) continue;
          const phraseInDesc = descAndMetaNorm.includes(queryNorm) || phraseSynList.some((s) => descAndMetaNorm.includes(s));
          descScore = phraseInDesc ? 3 : fullTokenScores.every((s) => s === 2) ? 2 : 1;
        }
      }

      if (selectedSoftware !== 'ALL') {
        const swNorm = normalize(selectedSoftware);
        const matchesSw = fullJobText.includes(swNorm) ||
          (job.tools || []).some((t) => normalize(t).includes(swNorm)) ||
          (job.tags || []).some((t) => normalize(t).includes(swNorm));
        if (!matchesSw) continue;
      }

      if (selectedSector !== 'ALL') {
        const sectorNorm = normalize(job.sector || '');
        const targetSectorNorm = normalize(selectedSector);
        const sourceNorm = normalize(job.source || '');
        const tagsNorm = normalize((job.tags || []).join(' '));
        if (!sectorNorm.includes(targetSectorNorm) && !tagsNorm.includes(targetSectorNorm) && !sourceNorm.includes(targetSectorNorm)) {
          continue;
        }
      }

      if (selectedLocation !== 'ALL') {
        const locNorm = normalize(job.location || '');
        const targetLoc = normalize(selectedLocation);
        if (targetLoc === 'lima') {
          if (!locNorm.includes('lima')) continue;
        } else if (targetLoc === 'remoto') {
          if (!locNorm.includes('remoto') && !locNorm.includes('remote')) continue;
        } else if (targetLoc === 'provincias') {
          if (locNorm.includes('lima') || locNorm.includes('remoto')) continue;
        } else if (!locNorm.includes(targetLoc)) {
          continue;
        }
      }

      if (selectedModalities.length > 0) {
        const modText = normalize(`${job.contract_type || ''} ${job.title || ''} ${job.location || ''}`);
        const matchesAnyMod = selectedModalities.some((m) => {
          if (m === 'Tiempo completo') return modText.includes('completo') || modText.includes('full');
          if (m === 'Remoto') return modText.includes('remoto') || modText.includes('remote');
          if (m === 'Prácticas') return modText.includes('practic') || modText.includes('trainee') || modText.includes('intern');
          return true;
        });
        if (!matchesAnyMod) continue;
      }

      if (dateFilter === 'today' && !isJobWithinDays(job.published_at, 0)) continue;
      if (dateFilter === 'week' && !isJobWithinDays(job.published_at, 7)) continue;

      const effectiveOnlySalary = onlyWithSalary || quickFilter === 'salary';
      if (effectiveOnlySalary && getSalaryBadge(job.salary).variant !== 'salary-confirmed') {
        continue;
      }

      // Mostrar sector público si está activo o seleccionado explícitamente
      if (!includePublicSector && quickFilter !== 'public' && !isExplicitPublicSearch && selectedSector === 'ALL' && isPub) {
        hiddenPubCount += 1;
        continue;
      }

      const origin = getJobOriginMeta(job, nowMs);
      const isPurePublicSearch =
        quickFilter === 'public' ||
        isExplicitPublicSearch ||
        selectedSector === 'Sector Público' ||
        selectedSector === 'Legal y Sector Público';

      // Prioridad solo dentro de la misma categoría/ubicación y sin inyectar vacantes privadas en convocatorias públicas
      let baseTier = origin.sourceType === 'direct' ? 1 : 0;
      if (origin.sourceType === 'direct' && !(isPurePublicSearch && !isPub)) {
        if (origin.isFeaturedActive) baseTier = 3;
        else if (origin.isPriorityActive) baseTier = 2;
      }

      scoredVisible.push({ job, titleScore, descScore, baseTier });
    }

    const hasSearchQuery = rawTokens.length > 0;
    const compareWithTier = (tierKey) => (a, b) => {
      if (hasSearchQuery) {
        const aInTitle = a.titleScore > 0 ? 1 : 0;
        const bInTitle = b.titleScore > 0 ? 1 : 0;
        if (aInTitle !== bInTitle) return bInTitle - aInTitle;
        if (a.titleScore !== b.titleScore) return b.titleScore - a.titleScore;
        if (a.descScore !== b.descScore) return b.descScore - a.descScore;
      }
      if (a[tierKey] !== b[tierKey]) return b[tierKey] - a[tierKey];
      const aDate = String(a.job.publishedAt || a.job.published_at || '');
      const bDate = String(b.job.publishedAt || b.job.published_at || '');
      return bDate.localeCompare(aDate);
    };

    scoredVisible.sort(compareWithTier('baseTier'));

    // Límite razonable de vacantes prioritarias/destacadas visibles en la cabecera de cada listado
    const MAX_FEATURED_VISIBLE = 2;
    const MAX_PROMOTED_VISIBLE = 3;
    let keptFeatured = 0;
    let keptPromoted = 0;
    const cappedVisible = scoredVisible.map((entry) => {
      let effectiveTier = entry.baseTier;
      if (entry.baseTier === 3) {
        if (keptFeatured < MAX_FEATURED_VISIBLE && keptPromoted < MAX_PROMOTED_VISIBLE) {
          keptFeatured += 1;
          keptPromoted += 1;
        } else {
          effectiveTier = 1;
        }
      } else if (entry.baseTier === 2) {
        if (keptPromoted < MAX_PROMOTED_VISIBLE) {
          keptPromoted += 1;
        } else {
          effectiveTier = 1;
        }
      }
      return { ...entry, effectiveTier };
    });

    cappedVisible.sort(compareWithTier('effectiveTier'));

    return {
      activeCatalogCount: activeJobs.length,
      facetCounts: counts,
      filteredJobs: cappedVisible.map((entry) => entry.job),
      hiddenPublicMatchesCount: hiddenPubCount
    };
  }, [
    jobs,
    searchTerm,
    selectedSector,
    selectedSoftware,
    selectedLocation,
    selectedModalities,
    dateFilter,
    quickFilter,
    onlyWithSalary,
    includePublicSector,
    onlySaved,
    savedJobs
  ]);

  const displayedJobs = useMemo(() => filteredJobs.slice(0, visibleCount), [filteredJobs, visibleCount]);

  // Auto-selección en panel derecho sin generar redirecciones
  useEffect(() => {
    if (loading) return;
    if (highlightedJobId && !deepLinkHandledRef.current && jobs.length > 0) {
      const deepJob = jobs.find((j) => j.id === highlightedJobId);
      if (deepJob) {
        deepLinkHandledRef.current = true;
        setSelectedJob(deepJob);
        enrichJobDetail(deepJob);
        return;
      }
    }

    if (displayedJobs.length === 0) {
      if (selectedJob) setSelectedJob(null);
      setShowMobileDetail(false);
      return;
    }

    const stillVisible = selectedJob && displayedJobs.some((j) => j.id === selectedJob.id);
    const needsDefaultSync = !manualSelectedRef.current && !deepLinkHandledRef.current && selectedJob?.id !== displayedJobs[0]?.id;
    if (!stillVisible || needsDefaultSync) {
      const first = displayedJobs[0];
      setSelectedJob(first);
      enrichJobDetail(first);
    }
  }, [loading, highlightedJobId, displayedJobs, jobs]);

  const formatDate = (isoString, relHint = '') => {
    if (relHint && isoString && isoString.includes('T')) {
      const diffMin = Math.max(1, Math.round((Date.now() - new Date(isoString).getTime()) / 60000));
      if (diffMin < 60) return `Publicado hace ${diffMin} min`;
      if (diffMin < 1440) return `Publicado hace ${Math.floor(diffMin / 60)} h`;
    }
    if (!isoString) return 'Publicado recientemente';
    try {
      if (isoString.includes('T')) {
        const d = new Date(isoString);
        const diffMin = Math.max(1, Math.round((Date.now() - d.getTime()) / 60000));
        if (diffMin < 60) return `Publicado hace ${diffMin} min`;
        if (diffMin < 1440) return `Publicado hace ${Math.floor(diffMin / 60)} h`;
        return `Publicado el ${d.toLocaleDateString('es-PE', { day: 'numeric', month: 'short' })}`;
      }
      const m = isoString.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (m) {
        const y = parseInt(m[1], 10);
        const mo = parseInt(m[2], 10) - 1;
        const da = parseInt(m[3], 10);
        const now = new Date();
        if (y === now.getFullYear() && mo === now.getMonth() && da === now.getDate()) return 'Publicado hoy';
        const localDate = new Date(y, mo, da);
        return `Publicado el ${localDate.toLocaleDateString('es-PE', { day: 'numeric', month: 'short' })}`;
      }
      return isoString;
    } catch {
      return isoString;
    }
  };

  const applyQuickFilter = (nextQuick) => {
    setQuickFilter(nextQuick);
    if (nextQuick === 'all') {
      setSelectedSector('ALL');
      setSelectedLocation('ALL');
      setOnlyWithSalary(false);
      setIncludePublicSector(false);
    } else if (nextQuick === 'public') {
      setIncludePublicSector(true);
      setSelectedSector('ALL');
      setOnlyWithSalary(false);
    } else if (nextQuick === 'private') {
      setIncludePublicSector(false);
      if (selectedSector === 'Sector Público') setSelectedSector('ALL');
      setOnlyWithSalary(false);
    } else if (nextQuick === 'remote') {
      setOnlyWithSalary(false);
    } else if (nextQuick === 'salary') {
      setOnlyWithSalary(true);
    }
  };

  const clearAllFilters = () => {
    setSearchTerm('');
    setSelectedSector('ALL');
    setSelectedSoftware('ALL');
    setSelectedLocation('ALL');
    setSelectedModalities([]);
    setDateFilter('all');
    setQuickFilter('all');
    setOnlyWithSalary(false);
    setIncludePublicSector(false);
    setOnlySaved(false);
    showToast('Filtros reiniciados.');
  };

  const toggleModality = (mod) => {
    setSelectedModalities((prev) =>
      prev.includes(mod) ? prev.filter((item) => item !== mod) : [...prev, mod]
    );
  };

  const toggleLocationCheckbox = (loc) => {
    setSelectedLocation((prev) => (normalize(prev) === normalize(loc) ? 'ALL' : loc));
  };

  const handleHeroSearchSubmit = (e) => {
    e.preventDefault();
    refreshLiveJobs(searchTerm);
    scrollToResults();
  };

  // Renderizado del detalle de vacante (Desktop sticky + Hoja inferior móvil)
  const renderJobDetail = () => {
    if (!selectedJob) return null;
    const origin = getJobOriginMeta(selectedJob);
    const salaryBadge = getSalaryBadge(selectedJob.salary);
    const isDirect = origin.sourceType === 'direct' || Boolean(selectedJob.employer_email);
    const hasAppliedSelected = isDirect && Boolean(appliedJobs[selectedJob.id]);
    const rawApplyUrl = selectedJob.applicationUrl || selectedJob.apply_url || '';
    const hasExternalApplyUrl = /^https?:\/\//i.test(rawApplyUrl);
    const targetEmail = selectedJob.employer_email || selectedJob.companyEmail || (rawApplyUrl.startsWith('mailto:') ? rawApplyUrl.replace('mailto:', '').split('?')[0] : '');
    const isSavedSelected = savedJobs.includes(selectedJob.id);

    const detectedSoftware = [];
    const softwareNames = ['AutoCAD', 'Civil 3D', 'Revit', 'BIM', 'S10', 'Primavera P6', 'SAP2000', 'ETABS', 'ArcGIS', 'QGIS', 'WaterCAD', 'Power BI', 'SAP', 'Python', 'SQL', 'SolidWorks', 'CONCAR'];
    const fullText = `${selectedJob.title} ${selectedJob.description} ${selectedJob.requirements || ''} ${selectedJob.responsibilities || ''} ${(selectedJob.tags || []).join(' ')} ${(selectedJob.tools || []).join(' ')}`.toLowerCase();
    for (const sw of softwareNames) {
      if (fullText.includes(sw.toLowerCase()) && !detectedSoftware.includes(sw)) {
        detectedSoftware.push(sw);
      }
    }

    let reqList = [];
    if (selectedJob.requirements) {
      reqList = selectedJob.requirements
        .split('\n')
        .map((r) => r.replace(/^[•\-*]\s*/, '').trim())
        .filter((r) => r.length > 0);
    } else if (selectedJob.description && selectedJob.description.includes('Requisitos:')) {
      const parts = selectedJob.description.split('Requisitos:');
      reqList = parts[1]
        .split('\n')
        .map((r) => r.replace(/^[•\-*]\s*/, '').trim())
        .filter((r) => r.length > 0);
    }

    const handleApplySubmit = async (e) => {
      e.preventDefault();
      if (!applyForm.name.trim() || !applyForm.phone.trim() || !applyForm.email.trim() || !applyForm.file) {
        setApplyError('Por favor completa todos los campos obligatorios (*) y adjunta tu CV.');
        return;
      }
      if (applyForm.file.size > 3 * 1024 * 1024) {
        setApplyError('El archivo del CV supera el límite de 3 MB.');
        return;
      }

      setIsApplying(true);
      setApplyError('');

      const toBase64 = (file) => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onload = () => {
          const res = reader.result;
          resolve(typeof res === 'string' && res.includes(',') ? res.split(',')[1] : res);
        };
        reader.onerror = (err) => reject(err);
      });

      const recordSubmission = () => {
        const newRecord = {
          date: new Date().toLocaleDateString('es-PE'),
          time: new Date().toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' }),
          name: applyForm.name.trim(),
          phone: applyForm.phone.trim(),
          email: applyForm.email.trim(),
          fileName: applyForm.file?.name
        };
        const updated = { ...appliedJobs, [selectedJob.id]: newRecord };
        setAppliedJobs(updated);
        try { localStorage.setItem('chamba_applied_jobs', JSON.stringify(updated)); } catch { /* noop */ }
      };

      try {
        const base64File = await toBase64(applyForm.file);
        const applicantCleanEmail = applyForm.email.trim();
        const apiRes = await fetch('/api/send-cv', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            name: applyForm.name.trim(),
            phone: applyForm.phone.trim(),
            email: applicantCleanEmail,
            message: applyForm.message.trim(),
            jobId: selectedJob.id,
            jobTitle: selectedJob.title,
            company: selectedJob.company,
            sector: selectedJob.sector || selectedJob.category || '',
            location: selectedJob.location || '',
            modality: selectedJob.contract_type || selectedJob.modality || '',
            alertsOptIn: Boolean(applyForm.alertsOptIn),
            legalConsentAccepted: true,
            clientMeta: getClientMeta(),
            targetEmail: targetEmail || ADMIN_EMAIL,
            fileName: applyForm.file?.name,
            fileBase64: base64File
          })
        });
        if (apiRes.ok) {
          const data = await apiRes.json().catch(() => ({}));
          recordSubmission();
          setApplyResultMeta({
            email: applicantCleanEmail,
            confirmationSent: Boolean(data?.confirmationSent),
            candidateSaved: Boolean(data?.candidateSaved)
          });
          setApplySuccess(true);
          setIsApplying(false);
          return;
        }
      } catch (serverErr) {
        console.warn('API /api/send-cv no disponible, usando respaldo:', serverErr);
      }

      const formData = new FormData();
      formData.append('Nombre del Postulante', applyForm.name.trim());
      formData.append('Telefono o WhatsApp', applyForm.phone.trim());
      formData.append('Correo Electronico', applyForm.email.trim());
      formData.append('Puesto al que postula', selectedJob.title);
      formData.append('Empresa Destino', selectedJob.company);
      formData.append('Curriculum Vitae', applyForm.file);
      formData.append('_subject', `[Vakania] Postulación con CV: ${selectedJob.title} - ${applyForm.name.trim()}`);
      formData.append('_replyto', applyForm.email.trim());

      try {
        const res = await fetch(`https://formsubmit.co/ajax/${ADMIN_EMAIL}`, {
          method: 'POST',
          headers: { Accept: 'application/json' },
          body: formData
        });
        if (res.ok) {
          recordSubmission();
          setApplySuccess(true);
        } else {
          throw new Error('Error de red');
        }
      } catch {
        setApplyError(`Hubo una demora de red. Intenta nuevamente en unos segundos o escribe a ${ADMIN_EMAIL}.`);
      } finally {
        setIsApplying(false);
      }
    };

    const sublineItems = [
      `${selectedJob.location || 'Perú'}`,
      selectedJob.contract_type || selectedJob.modality || 'Tiempo completo',
      selectedJob.sector || selectedJob.category || null,
      salaryBadge.label,
      selectedJob.expires_at ? `Cierre: ${selectedJob.expires_at}` : null
    ].filter(Boolean);

    return (
      <div className="detail-content">
        <div className="detail-company justify-between">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="company-logo">{getCompanyInitials(selectedJob.company)}</span>
            <span className={`truncate font-bold ${origin.isFeaturedActive ? 'text-[#92400e]' : origin.sourceType === 'direct' ? 'text-[#0b4f44]' : 'text-[#354766]'}`}>
              {selectedJob.company}
            </span>
            {origin.badgeVariant === 'featured' && (
              <span className="tag featured">★ Destacada</span>
            )}
            {origin.badgeVariant === 'priority' && (
              <span className="tag priority">⚡ Prioritaria</span>
            )}
            {origin.sourceType === 'direct' && (
              <span className="tag direct-vakania">Directa en Vakania</span>
            )}
            {origin.isVerified && (
              <span className="tag verified">✓ Verificada</span>
            )}
            {origin.sourceType !== 'direct' && (
              <span className="tag">{origin.sourceLabel}</span>
            )}
          </div>
          {showMobileDetail && (
            <button
              type="button"
              onClick={() => setShowMobileDetail(false)}
              className="sm:hidden p-2 rounded-full bg-slate-100 text-slate-600 hover:text-slate-900 min-w-[44px] min-h-[44px] flex items-center justify-center"
              aria-label="Cerrar detalle"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <h2>{selectedJob.title}</h2>

        <div className="detail-subline">
          {sublineItems.map((item) => (
            <span key={item}>{item}</span>
          ))}
        </div>

        <div className="apply-row">
          {hasExternalApplyUrl ? (
            <a
              href={rawApplyUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => trackApplyClick(selectedJob, origin)}
              className="vk-button"
            >
              <span>Postular en web oficial</span>
              <ExternalLink className="w-4 h-4" />
            </a>
          ) : (
            <button
              type="button"
              onClick={() => {
                trackApplyClick(selectedJob, origin);
                document.getElementById('inline-cv-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              className="vk-button"
            >
              <span>{hasAppliedSelected ? 'CV Enviado — Ver estado' : 'Postular con CV ahora →'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => toggleSaveJob(selectedJob.id)}
            className={`round-button ${isSavedSelected ? 'is-saved' : ''}`}
            aria-label={isSavedSelected ? 'Quitar de guardados' : 'Guardar vacante'}
            title={isSavedSelected ? 'Quitar de guardados' : 'Guardar vacante'}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24">
              <path d="M6.75 3.75h10.5a1.5 1.5 0 0 1 1.5 1.5v15l-6.75-3.9-6.75 3.9v-15a1.5 1.5 0 0 1 1.5-1.5Z" />
            </svg>
          </button>

          <button
            type="button"
            onClick={() => handleCopyLink(selectedJob)}
            className="round-button"
            aria-label="Copiar enlace directo"
            title="Copiar enlace directo"
          >
            <Copy className="w-4 h-4" />
          </button>
        </div>

        <div className="detail-share-bar" aria-label="Compartir o seguir vacante en redes">
          <span className="detail-share-label">¿Útil para alguien?</span>
          <div className="detail-share-actions">
            <a
              href={buildWhatsAppShareUrl(getJobShareUrl(selectedJob), selectedJob)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => showToast('Abriendo WhatsApp para compartir esta vacante.')}
              className="detail-share-wa"
              aria-label="Compartir esta vacante por WhatsApp"
              title="Enviar esta vacante por WhatsApp o Canal"
            >
              <WhatsAppIcon className="w-3.5 h-3.5" />
              <span>Compartir en WhatsApp</span>
            </a>
            <a
              href={buildFacebookShareUrl(
                getJobShareUrl(selectedJob),
                `${selectedJob.title} en ${selectedJob.company} — Postula en Vakania`
              )}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => showToast('Abriendo Facebook para compartir esta vacante.')}
              className="detail-share-fb"
              aria-label="Compartir esta vacante en Facebook"
              title="Publicar o enviar esta vacante por Facebook"
            >
              <FacebookIcon className="w-3.5 h-3.5" />
              <span>Facebook</span>
            </a>
            <a
              href={WHATSAPP_CHANNEL_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="detail-share-page"
              aria-label="Seguir Canal de WhatsApp de Vakania"
              title="Recibe alertas diarias en nuestro Canal de WhatsApp"
            >
              <WhatsAppIcon className="w-3.5 h-3.5 text-[#16a34a]" />
              <span>Canal</span>
            </a>
          </div>
        </div>

        <h4>Sobre esta oportunidad</h4>
        <p className="detail-desc-text">
          {(() => {
            const rawDescText = selectedJob.responsibilities || selectedJob.description?.split('Requisitos:')[0] || selectedJob.description || '';
            return origin.sourceType === 'direct' ? maskDirectContactText(rawDescText) : rawDescText;
          })()}
        </p>

        {jobDetailLoading && (
          <div className="flex items-center gap-2 text-xs text-[#0b6b5c] font-semibold mb-3">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>Ampliando descripción desde la fuente oficial...</span>
          </div>
        )}

        {reqList.length > 0 && (
          <>
            <h4>Lo que necesitas</h4>
            <ul className="detail-list">
              {reqList.map((req, idx) => (
                <li key={idx}>{origin.sourceType === 'direct' ? maskDirectContactText(req) : req}</li>
              ))}
            </ul>
          </>
        )}

        {detectedSoftware.length > 0 && (
          <>
            <h4>Herramientas y conocimientos</h4>
            <div className="flex flex-wrap gap-1.5">
              {detectedSoftware.map((sw) => (
                <button
                  key={sw}
                  type="button"
                  onClick={() => {
                    setSearchTerm(sw);
                    setShowMobileDetail(false);
                  }}
                  className="fact hover:bg-[#e8f6f2] hover:text-[#0b6b5c] transition-colors"
                >
                  {sw}
                </button>
              ))}
            </div>
          </>
        )}

        {isDirect && Boolean(targetEmail) && (
          <div id="inline-cv-form" className="mt-6 p-4 rounded-xl border border-[#dce4ef] bg-[#f8fafd] space-y-3">
            {hasAppliedSelected && !applySuccess ? (
              <div className="text-center py-2 space-y-2">
                <CheckCircle2 className="w-7 h-7 text-[#0b6b5c] mx-auto" />
                <p className="text-sm font-bold text-[#12213f] mb-0">¡Ya enviaste tu CV a esta vacante!</p>
                <p className="text-xs text-[#60708c]">
                  Enviado el {appliedJobs[selectedJob.id]?.date} ({appliedJobs[selectedJob.id]?.fileName || 'CV.pdf'}).
                </p>
              </div>
            ) : applySuccess ? (
              <div className="text-center py-2 space-y-2">
                <CheckCircle2 className="w-8 h-8 text-[#0b6b5c] mx-auto" />
                <p className="text-sm font-bold text-[#12213f] mb-0">¡Postulación enviada con éxito!</p>
                <p className="text-xs text-[#60708c]">
                  Tu CV fue remitido directamente a <strong>{selectedJob.company}</strong>.
                  {applyResultMeta?.confirmationSent && applyResultMeta?.email
                    ? <> Enviamos una confirmación de entrega a <strong>{applyResultMeta.email}</strong>.</>
                    : null}
                  {applyResultMeta?.candidateSaved
                    ? ' Guardamos tu preferencia para avisarte cuando haya vacantes recientes afines.'
                    : null}
                </p>
              </div>
            ) : (
              <form onSubmit={handleApplySubmit} className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-sm text-[#12213f]">Postular directamente con tu CV</strong>
                  <span className="text-[11px] text-[#0b6b5c] font-semibold">
                    Canal directo Vakania
                  </span>
                </div>
                {applyError && (
                  <p className="text-xs text-[#c83d3d] font-semibold flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{applyError}</span>
                  </p>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    placeholder="Nombres completos *"
                    value={applyForm.name}
                    onChange={(e) => setApplyForm({ ...applyForm, name: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-[#dce4ef] bg-white"
                  />
                  <input
                    type="tel"
                    required
                    placeholder="Teléfono / WhatsApp *"
                    value={applyForm.phone}
                    onChange={(e) => setApplyForm({ ...applyForm, phone: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-[#dce4ef] bg-white"
                  />
                </div>
                <input
                  type="email"
                  required
                  placeholder="Tu correo electrónico *"
                  value={applyForm.email}
                  onChange={(e) => setApplyForm({ ...applyForm, email: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-[#dce4ef] bg-white"
                />
                <div className="relative border border-dashed border-[#b6c5da] rounded-lg p-2.5 text-center bg-white">
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx"
                    required
                    onChange={(e) => {
                      if (e.target.files?.[0]) {
                        setApplyForm({ ...applyForm, file: e.target.files[0] });
                        setApplyError('');
                      }
                    }}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  />
                  <div className="flex items-center justify-center gap-2 text-xs font-semibold text-[#354766] pointer-events-none">
                    <Upload className="w-4 h-4 text-[#0b6b5c]" />
                    <span>{applyForm.file ? applyForm.file.name : 'Adjuntar CV (.pdf, .docx, máx. 3 MB) *'}</span>
                  </div>
                </div>
                <label className="flex items-start gap-2 text-[11px] text-[#354766] cursor-pointer select-none pt-0.5 leading-snug">
                  <input
                    type="checkbox"
                    checked={Boolean(applyForm.alertsOptIn)}
                    onChange={(e) => setApplyForm({ ...applyForm, alertsOptIn: e.target.checked })}
                    className="mt-0.5 rounded border-[#b6c5da] text-[#0b6b5c] focus:ring-[#0b6b5c]"
                  />
                  <span>
                    Avísame por correo cuando salgan vacantes recientes afines ({selectedJob.sector || 'mismo sector'} · {selectedJob.location || 'Perú'}). Nunca guardamos tu archivo CV.
                  </span>
                </label>
                {renderLegalConsentNotice('Al enviar tu postulación y correo', 'pt-0.5')}
                <button
                  type="submit"
                  disabled={isApplying}
                  className="vk-button vk-button-primary w-full text-xs"
                >
                  {isApplying ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  <span>{isApplying ? 'Enviando CV...' : 'Enviar postulación con CV'}</span>
                </button>
              </form>
            )}
          </div>
        )}

        <div className="source-note">
          <svg aria-hidden="true" viewBox="0 0 24 24">
            <path d="M12 3 19 6v5c0 4.45-2.95 8.37-7 9.7C7.95 19.37 5 15.45 5 11V6l7-3Z" />
            <path d="m9 12 2 2 4-4" />
          </svg>
          <span>
            <strong>{origin.sourceLabel}.</strong>{' '}
            {origin.sourceType === 'direct'
              ? <>Publicada directamente en Vakania. La postulación se gestiona directo con <strong>{selectedJob.company}</strong>.</>
              : <>Conserva título, sueldo y fuente originales de la oferta externa. La postulación se realiza en la web oficial de <strong>{selectedJob.company}</strong>.</>}
          </span>
        </div>
      </div>
    );
  };

  const roundedActiveCount = activeCatalogCount >= 100
    ? `${Math.floor(activeCatalogCount / 100) * 100}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
    : '1,900';

  const formattedUpdatedText = useMemo(() => {
    const raw = liveLastUpdated || metadata?.last_updated;
    if (!raw) return 'Actualizado hoy';
    try {
      const d = new Date(raw);
      return `Actualizado hoy a las ${d.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}`;
    } catch {
      return 'Actualizado hoy';
    }
  }, [liveLastUpdated, metadata]);

  return (
    <div
      className="vk-app"
      style={{ '--sticky-top': `${headerHeight + 16}px` }}
    >
      <a className="skip-link" href="#ofertas">Ir a las ofertas</a>

      {/* 1. Encabezado pegajoso claro estilo vakania-redesign */}
      <header ref={headerRef} className={`site-header ${scrolledPastHero ? 'is-scrolled' : ''}`}>
        <div className="nav-wrap">
          <a
            className="brand"
            href="#inicio"
            aria-label="Vakania, inicio"
            onClick={(e) => {
              e.preventDefault();
              clearAllFilters();
              setHighlightedJobId(null);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          >
            <span className="brand-mark">
              <img src="/brand-icon.svg" alt="Vakania - Bolsa de Empleos en Perú" />
            </span>
            <span>
              <span className="brand-title-row">
                <strong>Vakania</strong>
                <span className="pe-pill">PERÚ</span>
              </span>
              <small>Bolsa de Empleos en Perú</small>
            </span>
          </a>

          <nav className="desktop-nav" aria-label="Navegación principal">
            <a
              href="#ofertas"
              onClick={(e) => {
                e.preventDefault();
                scrollToResults();
              }}
            >
              Buscar empleo
            </a>
            <a href="#como-funciona">Cómo funciona</a>
            <a href="#empresa">Para empresas</a>
          </nav>

          <div className="nav-actions">
            <div className="social-header-group" aria-label="Canales oficiales de Vakania">
              <a
                href={WHATSAPP_CHANNEL_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="wa-header-link"
                aria-label="Canal de WhatsApp de Vakania"
                title="Canal de WhatsApp · Recibe vacantes diarias"
              >
                <WhatsAppIcon className="w-4 h-4" />
                <span className="social-header-label">WhatsApp</span>
              </a>
              <a
                href={FACEBOOK_PAGE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="fb-header-link"
                aria-label="Síguenos en Facebook (/vakania)"
                title="Síguenos en Facebook · facebook.com/vakania"
              >
                <FacebookIcon className="w-4 h-4" />
                <span className="social-header-label">Facebook</span>
              </a>
            </div>

            <button
              className={`saved-button ${onlySaved ? 'is-active' : ''}`}
              type="button"
              onClick={() => {
                setOnlySaved((prev) => {
                  const next = !prev;
                  showToast(next ? 'Mostrando solo tus vacantes guardadas.' : 'Mostrando todo el catálogo.');
                  return next;
                });
                scrollToResults();
              }}
              aria-label="Ver empleos guardados"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24">
                <path d="M6.75 3.75h10.5a1.5 1.5 0 0 1 1.5 1.5v15l-6.75-3.9-6.75 3.9v-15a1.5 1.5 0 0 1 1.5-1.5Z" />
              </svg>
              <span>Guardados</span>
              <b>{savedJobs.length}</b>
            </button>

            <button
              className="vk-button vk-button-primary vk-button-small"
              type="button"
              onClick={() => openPublishWithPlan('free')}
            >
              <span className="cta-label-desktop">Publicar vacante</span>
              <span className="cta-label-mobile">Publicar</span>
            </button>

            <button
              className="mobile-menu"
              type="button"
              aria-label="Abrir menú"
              aria-expanded={showMobileMenu}
              onClick={() => setShowMobileMenu((prev) => !prev)}
            >
              <span></span><span></span><span></span>
            </button>
          </div>
        </div>

        {/* Barra de búsqueda compacta fija únicamente cuando el usuario se desplaza debajo del Hero */}
        {scrolledPastHero && (
          <div className="sticky-search-bar">
            <form className="sticky-search-form" onSubmit={handleHeroSearchSubmit}>
              <div className="sticky-search-input-wrap">
                <Search />
                <input
                  type="search"
                  aria-label="Buscar puesto o empresa"
                  placeholder="Puesto, empresa o software (ej. analista, AutoCAD)..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
                {searchTerm && (
                  <button type="button" onClick={() => setSearchTerm('')} aria-label="Limpiar búsqueda" className="text-slate-400 hover:text-slate-700">
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <div className="sticky-search-input-wrap sticky-search-loc">
                <MapPin />
                <select
                  aria-label="Ubicación"
                  value={selectedLocation}
                  onChange={(e) => setSelectedLocation(e.target.value)}
                >
                  <option value="ALL">Todo Perú</option>
                  <option value="Remoto">Remoto</option>
                  {DEPARTMENTS_PERU.map((dep) => (
                    <option key={dep} value={dep}>{dep}</option>
                  ))}
                </select>
              </div>
              <button className="vk-button vk-button-primary vk-button-small" type="submit">
                Buscar
              </button>
            </form>
          </div>
        )}

        {showMobileMenu && (
          <div className="mobile-nav">
            <a href="#ofertas" onClick={(e) => { e.preventDefault(); setShowMobileMenu(false); scrollToResults(); }}>
              Buscar empleo
            </a>
            <a href="#como-funciona" onClick={() => setShowMobileMenu(false)}>
              Cómo funciona
            </a>
            <a href="#empresa" onClick={() => setShowMobileMenu(false)}>
              Para empresas
            </a>
            <button
              type="button"
              onClick={() => {
                setShowMobileMenu(false);
                setOnlySaved((prev) => !prev);
                scrollToResults();
              }}
            >
              Guardados ({savedJobs.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setShowMobileMenu(false);
                openContactModal('Consulta comercial / Soporte');
              }}
            >
              Ayuda y contacto
            </button>
            <a
              href={WHATSAPP_CHANNEL_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="mobile-wa-link"
              onClick={() => setShowMobileMenu(false)}
            >
              <WhatsAppIcon className="w-4 h-4" />
              <span>Canal de WhatsApp (Alertas diarias)</span>
            </a>
            <a
              href={FACEBOOK_PAGE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="mobile-fb-link"
              onClick={() => setShowMobileMenu(false)}
            >
              <FacebookIcon className="w-4 h-4" />
              <span>Síguenos en Facebook (/vakania)</span>
            </a>
          </div>
        )}
      </header>

      <main id="inicio">
        {/* 2. Hero Editorial de Alta Confianza */}
        <section className="vk-hero">
          <div
            className="hero-photos-track"
            role="img"
            aria-label={HERO_BACKGROUNDS[heroSlideIdx]?.alt || 'Profesionales revisando oportunidades laborales en Perú'}
          >
            {HERO_BACKGROUNDS.map((slide, idx) => (
              <div
                key={slide.src}
                className={`hero-photo-slide${idx === heroSlideIdx ? ' is-active' : ''}`}
                data-slide-idx={idx}
                style={{
                  '--hero-pos': slide.pos || 'right 24%',
                  backgroundImage: loadedHeroSlides.has(idx) ? `url('${slide.src}')` : undefined,
                  zIndex: idx === heroSlideIdx ? 2 : 1
                }}
              />
            ))}
          </div>
          <div className="vk-container hero-grid">
            <div className="hero-copy">
              <span className="eyebrow eyebrow-light">
                <span className="pe-flag" aria-hidden="true"></span>
                Bolsa de empleos en Perú · Vacantes verificadas
              </span>
              <h1>Encuentra un empleo en <em>Perú</em> que sí te conviene.</h1>
              <p>Tu bolsa de búsqueda de empleos en los 25 departamentos del Perú. Explora oportunidades reales y postula directo en la web oficial de cada empresa.</p>
            </div>

            <form className="search-card" id="job-search" onSubmit={handleHeroSearchSubmit}>
              <div className="search-field search-keyword">
                <label htmlFor="keyword">¿Qué empleo buscas?</label>
                <div className="input-icon">
                  <svg aria-hidden="true" viewBox="0 0 24 24">
                    <circle cx="11" cy="11" r="6.5" />
                    <path d="m16 16 4.25 4.25" />
                  </svg>
                  <input
                    id="keyword"
                    type="search"
                    placeholder="Ej. asistente, ventas, ingeniero…"
                    autoComplete="off"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                </div>
              </div>

              <div className="search-field search-location">
                <label htmlFor="location">¿Dónde?</label>
                <div className="input-icon">
                  <svg aria-hidden="true" viewBox="0 0 24 24">
                    <path d="M12 21s6-5.67 6-12a6 6 0 1 0-12 0c0 6.33 6 12 6 12Z" />
                    <circle cx="12" cy="9" r="2" />
                  </svg>
                  <select
                    id="location"
                    value={selectedLocation}
                    onChange={(e) => setSelectedLocation(e.target.value)}
                  >
                    <option value="ALL">Todo Perú</option>
                    <option value="Remoto">Remoto</option>
                    {DEPARTMENTS_PERU.map((dep) => (
                      <option key={dep} value={dep}>{dep}</option>
                    ))}
                  </select>
                </div>
              </div>

              <button className="vk-button vk-button-primary search-submit" type="submit">
                Buscar empleos <span>→</span>
              </button>
            </form>

            <div className="hero-meta">
              <span>✓ Fuentes revisadas</span>
              <span>✓ Postulación gratuita</span>
              <span>✓ Actualizado cada día</span>
            </div>
          </div>
        </section>

        {/* 3. Barra de Búsquedas Rápidas */}
        <section className="quick-filters" aria-label="Búsquedas rápidas">
          <div className="vk-container">
            <span className="quick-label">Explora por tipo</span>
            <div className="filter-pills-wrap">
              <div className="filter-pills-scroller">
                <div className="filter-pills" role="list">
                  {[
                    { id: 'all', label: 'Todas las vacantes' },
                    { id: 'private', label: 'Sector privado' },
                    { id: 'public', label: 'Sector público' },
                    { id: 'remote', label: 'Remoto' },
                    { id: 'salary', label: 'Con sueldo publicado' }
                  ].map((pill) => (
                    <button
                      key={pill.id}
                      type="button"
                      aria-pressed={quickFilter === pill.id}
                      className={`filter-pill ${quickFilter === pill.id ? 'active' : ''}`}
                      onClick={() => applyQuickFilter(pill.id)}
                    >
                      {pill.label}
                    </button>
                  ))}
                </div>
              </div>
              <span className="filter-scroll-hint" aria-hidden="true">→</span>
            </div>
          </div>
        </section>

        {/* 4. Barra de Confianza (Proof Bar sin saturación) */}
        <section className="proof-bar">
          <div className="vk-container proof-grid">
            <div><span className="proof-number">+{roundedActiveCount}</span><span>vacantes activas</span></div>
            <div><span className="proof-number">25</span><span>departamentos del Perú</span></div>
            <div><span className="proof-number">100%</span><span>postulación en sitio oficial</span></div>
            <p className="proof-status">
              <span className="status-dot"></span>
              <span>{formattedUpdatedText}</span>
              <button
                type="button"
                onClick={() => refreshLiveJobs(searchTerm)}
                disabled={isRefreshingLive}
                className="inline-flex items-center gap-1 text-[#0b6b5c] font-bold hover:underline ml-1 disabled:opacity-60"
                title="Sincronizar vacantes recién publicadas"
              >
                <RefreshCw className={`w-3 h-3 ${isRefreshingLive ? 'animate-spin' : ''}`} />
                <span>{isRefreshingLive ? 'Actualizando…' : 'Actualizar'}</span>
              </button>
              <a
                href={WHATSAPP_CHANNEL_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="proof-wa-link"
                aria-label="Canal de WhatsApp de Vakania"
                title="Únete al Canal de WhatsApp para recibir nuevas vacantes"
              >
                <WhatsAppIcon className="w-3.5 h-3.5" />
                <span>Canal WhatsApp</span>
              </a>
              <a
                href={FACEBOOK_PAGE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="proof-fb-link"
                aria-label="Página oficial de Vakania en Facebook"
                title="Síguenos en Facebook (/vakania)"
              >
                <FacebookIcon className="w-3.5 h-3.5" />
                <span>/vakania</span>
              </a>
            </p>
          </div>
        </section>

        {/* 5. Sección Principal de Empleos (3 Columnas en Desktop, Hoja Inferior en Móvil) */}
        <section ref={resultsTopRef} className="jobs-section vk-container" id="ofertas">
          <div className="section-heading">
            <div>
              <span className="eyebrow">Búsqueda de empleos en Perú</span>
              <h2>Empleos recientes en Perú</h2>
              <p id="results-description">
                {loading
                  ? 'Cargando oportunidades verificadas en Perú...'
                  : onlySaved
                    ? `Mostrando ${filteredJobs.length} vacante(s) guardada(s).`
                    : filteredJobs.length === activeCatalogCount
                      ? `Mostrando ${filteredJobs.length.toLocaleString('es-PE')} vacantes verificadas disponibles en Perú.`
                      : `${filteredJobs.length.toLocaleString('es-PE')} oportunidad${filteredJobs.length === 1 ? '' : 'es'} encontrada${filteredJobs.length === 1 ? '' : 's'}.`}
              </p>
            </div>
            <button
              className="vk-button vk-button-secondary filters-mobile"
              type="button"
              onClick={() => setShowMobileFilters((prev) => !prev)}
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" className="w-4 h-4 fill-none stroke-current stroke-2">
                <path d="M4 7h16M7 12h10m-7 5h4" />
              </svg>
              <span>Filtros</span>
            </button>
          </div>

          {!loading && !includePublicSector && quickFilter !== 'public' && hiddenPublicMatchesCount > 0 && searchTerm.trim() && (
            <div className="mb-5 p-3 rounded-xl bg-[#fff6e6] border border-[#f2d69f] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#6f4306]">
              <span>
                También encontramos <strong>{hiddenPublicMatchesCount}</strong> convocatorias del Estado para <strong>"{searchTerm}"</strong>.
              </span>
              <button
                type="button"
                onClick={() => applyQuickFilter('public')}
                className="px-3 py-1.5 rounded-lg bg-[#a86509] text-white font-bold w-fit"
              >
                Ver sector público
              </button>
            </div>
          )}

          {(() => {
            const activeChips = [];
            if (searchTerm.trim()) activeChips.push({ key: 'q', label: `Búsqueda: "${searchTerm.trim()}"`, clear: () => setSearchTerm('') });
            if (selectedLocation !== 'ALL') activeChips.push({ key: 'loc', label: `Ubicación: ${selectedLocation}`, clear: () => setSelectedLocation('ALL') });
            if (selectedSector !== 'ALL') activeChips.push({ key: 'sec', label: `Sector: ${selectedSector}`, clear: () => setSelectedSector('ALL') });
            if (selectedSoftware !== 'ALL') activeChips.push({ key: 'sw', label: `Herramienta: ${selectedSoftware}`, clear: () => setSelectedSoftware('ALL') });
            for (const mod of selectedModalities) activeChips.push({ key: `mod-${mod}`, label: mod, clear: () => toggleModality(mod) });
            if (quickFilter === 'private') activeChips.push({ key: 'qf-priv', label: 'Sector privado', clear: () => applyQuickFilter('all') });
            if (quickFilter === 'public') activeChips.push({ key: 'qf-pub', label: 'Sector público', clear: () => applyQuickFilter('all') });
            if (quickFilter === 'remote') activeChips.push({ key: 'qf-rem', label: 'Remoto', clear: () => applyQuickFilter('all') });
            if (dateFilter !== 'all') activeChips.push({ key: 'date', label: dateFilter === 'today' ? 'Publicadas hoy' : 'Últimos 7 días', clear: () => setDateFilter('all') });
            if (onlyWithSalary) activeChips.push({ key: 'sal', label: 'Con sueldo publicado', clear: () => { setOnlyWithSalary(false); if (quickFilter === 'salary') setQuickFilter('all'); } });
            if (onlySaved) activeChips.push({ key: 'saved', label: 'Solo guardados', clear: () => setOnlySaved(false) });
            if (activeChips.length === 0) return null;
            return (
              <div className="active-filters-strip" aria-label="Filtros aplicados">
                {activeChips.map((chip) => (
                  <button
                    key={chip.key}
                    type="button"
                    className="active-filter-chip"
                    onClick={chip.clear}
                    aria-label={`Quitar filtro ${chip.label}`}
                  >
                    <span>{chip.label}</span>
                    <X className="w-3 h-3" />
                  </button>
                ))}
                {activeChips.length > 1 && (
                  <button type="button" className="active-filters-clear" onClick={clearAllFilters}>
                    Limpiar todo
                  </button>
                )}
              </div>
            );
          })()}

          <div className="job-layout">
            {/* Columna 1: Filtros Laterales */}
            <aside className={`filters-panel ${showMobileFilters ? 'open' : ''}`} id="filters-panel">
              <div className="filters-title">
                <strong>Filtrar resultados</strong>
                <button type="button" onClick={clearAllFilters}>Limpiar</button>
              </div>

              <fieldset>
                <legend>Ubicación</legend>
                {[
                  { label: 'Lima', count: facetCounts.Lima },
                  { label: 'Remoto', count: facetCounts.Remoto },
                  { label: 'Arequipa', count: facetCounts.Arequipa },
                  { label: 'Cusco', count: facetCounts.Cusco }
                ].map((loc) => (
                  <label key={loc.label} className="check-row">
                    <input
                      type="checkbox"
                      checked={normalize(selectedLocation) === normalize(loc.label)}
                      onChange={() => toggleLocationCheckbox(loc.label)}
                    />
                    <span>{loc.label}</span>
                    <small>{loc.count}</small>
                  </label>
                ))}
              </fieldset>

              <fieldset>
                <legend>Modalidad</legend>
                {[
                  { label: 'Tiempo completo', count: facetCounts.fullTime },
                  { label: 'Remoto', count: facetCounts.Remoto },
                  { label: 'Prácticas', count: facetCounts.intern }
                ].map((mod) => (
                  <label key={mod.label} className="check-row">
                    <input
                      type="checkbox"
                      checked={selectedModalities.includes(mod.label)}
                      onChange={() => toggleModality(mod.label)}
                    />
                    <span>{mod.label}</span>
                    <small>{mod.count}</small>
                  </label>
                ))}
              </fieldset>

              <fieldset>
                <legend>Fecha de publicación</legend>
                {[
                  { id: 'today', label: 'Publicadas hoy' },
                  { id: 'week', label: 'Últimos 7 días' },
                  { id: 'all', label: 'Sin límite' }
                ].map((opt) => (
                  <label key={opt.id} className="radio-row">
                    <input
                      type="radio"
                      name="dateFilter"
                      value={opt.id}
                      checked={dateFilter === opt.id}
                      onChange={() => setDateFilter(opt.id)}
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </fieldset>

              <fieldset>
                <legend>Sector y especialidad</legend>
                <select
                  aria-label="Filtrar por sector"
                  className="filter-select mb-2"
                  value={selectedSector}
                  onChange={(e) => {
                    const nextSec = e.target.value;
                    setSelectedSector(nextSec);
                    if (nextSec === 'Sector Público' || nextSec === 'Legal y Sector Público') {
                      setIncludePublicSector(true);
                    }
                  }}
                >
                  {SECTOR_LIST.map((sec) => (
                    <option key={sec.id} value={sec.id}>{sec.label}</option>
                  ))}
                </select>
                <select
                  aria-label="Filtrar por herramienta o software"
                  className="filter-select"
                  value={selectedSoftware}
                  onChange={(e) => setSelectedSoftware(e.target.value)}
                >
                  {SOFTWARE_LIST.map((sw) => (
                    <option key={sw.id} value={sw.id}>{sw.label}</option>
                  ))}
                </select>
              </fieldset>
            </aside>

            {/* Columna 2: Lista de Vacantes */}
            <div className="jobs-list" id="jobs-list" aria-live="polite">
              {loading && (
                <>
                  {[0, 1, 2, 3].map((idx) => (
                    <div key={idx} className="job-skeleton" aria-hidden="true">
                      <div className="sk-row sk-badge" />
                      <div className="sk-row sk-title" />
                      <div className="sk-row sk-title-short" />
                      <div className="sk-row sk-company" />
                      <div className="sk-pills">
                        <span className="sk-pill" />
                        <span className="sk-pill" />
                        <span className="sk-pill" />
                      </div>
                    </div>
                  ))}
                </>
              )}

              {error && (
                <div className="empty-state">
                  <strong>No pudimos cargar las vacantes</strong>
                  <p className="mb-3">{error}</p>
                  <button
                    type="button"
                    className="vk-button vk-button-primary vk-button-small"
                    onClick={() => window.location.reload()}
                  >
                    Reintentar
                  </button>
                </div>
              )}

              {!loading && !error && filteredJobs.length === 0 && (
                <div className="empty-state">
                  <strong>No encontramos una vacante con esos filtros.</strong>
                  <span>Prueba otra ciudad, quita filtros o amplía tu búsqueda.</span>
                  <div className="mt-4">
                    <button
                      type="button"
                      onClick={clearAllFilters}
                      className="vk-button vk-button-secondary vk-button-small"
                    >
                      Ver todas las vacantes ({activeCatalogCount})
                    </button>
                  </div>
                </div>
              )}

              {!loading && !error && displayedJobs.map((job) => {
                const isSaved = savedJobs.includes(job.id);
                const isSelected = selectedJob?.id === job.id;
                const origin = getJobOriginMeta(job);
                const salaryBadge = getSalaryBadge(job.salary);
                const factLocation = job.location || 'Perú';
                const factModality = job.contract_type || job.modality || 'Tiempo completo';

                const cardTierClass = origin.isFeaturedActive
                  ? 'is-featured'
                  : origin.isPriorityActive
                    ? 'is-priority'
                    : origin.sourceType === 'direct'
                      ? 'is-direct'
                      : '';
                const companyTierClass = origin.sourceType === 'direct'
                  ? `is-direct-company ${origin.isFeaturedActive ? 'is-featured-company' : ''}`.trim()
                  : '';

                return (
                  <article
                    key={job.id}
                    id={`job-${job.id}`}
                    className={`job-card ${cardTierClass} ${isSelected ? 'selected' : ''}`.replace(/\s+/g, ' ').trim()}
                  >
                    <a
                      className="job-card-link"
                      href={`/vacante/${encodeURIComponent(job.id)}`}
                      aria-current={isSelected ? 'true' : undefined}
                      aria-label={`Ver vacante ${job.title} en ${job.company}`}
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                        e.preventDefault();
                        handleOpenJob(job);
                      }}
                    >
                      <div className="job-card-top">
                        {origin.badgeVariant === 'featured' && (
                          <span className="tag featured">★ Destacada</span>
                        )}
                        {origin.badgeVariant === 'priority' && (
                          <span className="tag priority">⚡ Prioritaria</span>
                        )}
                        {origin.sourceType === 'direct' && (
                          <span className="tag direct-vakania">Directa en Vakania</span>
                        )}
                        {origin.isVerified && (
                          <span className="tag verified">✓ Verificada</span>
                        )}
                        {origin.sourceType !== 'direct' && !origin.badgeVariant && !origin.isVerified && (
                          <span className="tag">Vacante</span>
                        )}
                      </div>

                      <h3 className="job-title" title={job.title}>
                        {job.title}
                      </h3>

                      <p className={`job-company ${companyTierClass}`.trim()}>
                        <i className="company-dot" aria-hidden="true"></i>
                        <span className="truncate">{job.company}</span>
                      </p>

                      <div className="job-facts">
                        <span className={`fact ${salaryBadge.variant}`}>{salaryBadge.label}</span>
                        <span className="fact">{factLocation}</span>
                        <span className="fact">{factModality}</span>
                      </div>

                      <div className="job-card-footer">
                        <p className="job-time">{formatDate(job.published_at, job.published_relative)}</p>
                        {origin.sourceLabel && (
                          <span className="job-source-meta">{origin.sourceLabel}</span>
                        )}
                      </div>
                    </a>

                    <button
                      className={`save-job-button ${isSaved ? 'is-saved' : ''}`}
                      type="button"
                      onClick={() => toggleSaveJob(job.id)}
                      aria-label={isSaved ? `Quitar ${job.title} de guardados` : `Guardar vacante ${job.title}`}
                      aria-pressed={isSaved}
                    >
                      <svg aria-hidden="true" viewBox="0 0 24 24">
                        <path d="M6.75 3.75h10.5a1.5 1.5 0 0 1 1.5 1.5v15l-6.75-3.9-6.75 3.9v-15a1.5 1.5 0 0 1 1.5-1.5Z" />
                      </svg>
                    </button>
                  </article>
                );
              })}

              {!loading && !error && filteredJobs.length > visibleCount && (
                <div className="pt-2 text-center">
                  <button
                    type="button"
                    onClick={() => setVisibleCount((prev) => prev + 30)}
                    className="vk-button vk-button-secondary w-full"
                  >
                    Mostrar más ofertas ({displayedJobs.length} de {filteredJobs.length})
                  </button>
                </div>
              )}
            </div>

            {/* Columna 3: Detalle Sticky Desktop / Hoja Inferior Móvil */}
            {showMobileDetail && selectedJob && (
              <div
                className="mobile-detail-backdrop"
                onClick={() => setShowMobileDetail(false)}
                aria-hidden="true"
              />
            )}

            {selectedJob && (
              <aside
                ref={detailPanelRef}
                className={`job-detail ${showMobileDetail ? 'mobile-visible' : ''}`}
                id="job-detail"
                aria-live="polite"
              >
                {renderJobDetail()}
              </aside>
            )}
          </div>
        </section>

        {/* 6. Cómo Funciona */}
        <section className="how-it-works" id="como-funciona">
          <div className="vk-container two-column">
            <div>
              <span className="eyebrow">Hecho para buscar con confianza</span>
              <h2>Tu siguiente paso, sin vueltas.</h2>
              <p>
                Vakania no solicita tu CV ni datos personales para navegar. Te mostramos la oportunidad y te llevamos al canal oficial del empleador.
              </p>
              <button
                type="button"
                className="text-link bg-transparent border-0 p-0"
                onClick={() => openPublishWithPlan('free')}
              >
                ¿Tienes una empresa? Empieza gratis con tu primera vacante <span>→</span>
              </button>
            </div>
            <ol className="steps">
              <li>
                <span>01</span>
                <div>
                  <strong>Encuentra</strong>
                  <p>Busca por puesto, ciudad, sueldo o modalidad.</p>
                </div>
              </li>
              <li>
                <span>02</span>
                <div>
                  <strong>Verifica</strong>
                  <p>Revisa empresa, requisitos y fecha de cierre.</p>
                </div>
              </li>
              <li>
                <span>03</span>
                <div>
                  <strong>Postula</strong>
                  <p>Continúa directamente en el canal oficial.</p>
                </div>
              </li>
            </ol>
          </div>
        </section>

        {/* 7. Sección Para Empresas */}
        <section className="employers" id="empresa">
          <div className="vk-container employer-card">
            <div className="employer-copy">
              <span className="eyebrow eyebrow-light">PARA EMPRESAS Y RECLUTADORES</span>
              <h2>Publica una vacante desde S/5</h2>
              <p>Empieza gratis con tu primera vacante. Si necesitas más visibilidad, elige una publicación prioritaria o destacada.</p>
              <ul>
                <li>Revisión editorial en menos de 24 horas.</li>
                <li>Enlace directo a tu canal oficial de postulación.</li>
                <li>Visibilidad por ciudad y especialidad.</li>
                <li>Estadísticas de clics para vacantes destacadas.</li>
              </ul>
            </div>
            <div className="employer-offer">
              <span>Planes económicos</span>
              <strong>Desde S/5</strong>
              <p>o empieza gratis con 7 días en el listado normal</p>
              <button
                className="vk-button vk-button-primary"
                type="button"
                onClick={() => openPublishWithPlan('free')}
              >
                Publicar vacante <span>→</span>
              </button>
              <small>Primera publicación gratis · Sin comisión por postulante</small>
            </div>
          </div>
        </section>

        {/* Directorio por Departamento (Accesibilidad y SEO regional) */}
        <section className="dept-directory vk-container">
          <p className="text-xs font-bold text-[#60708c] mb-2.5">Explorar empleos por departamento en Perú:</p>
          <div className="flex flex-wrap gap-1.5">
            {DEPARTMENTS_PERU.map((dep) => (
              <button
                key={dep}
                type="button"
                onClick={() => {
                  setSelectedLocation(dep);
                  scrollToResults();
                }}
                className={`px-2.5 py-1 text-xs rounded-lg font-semibold border transition-colors ${
                  normalize(selectedLocation) === normalize(dep)
                    ? 'bg-[#0b6b5c] text-white border-[#0b6b5c]'
                    : 'bg-white text-[#53627e] border-[#dce4ef] hover:border-[#0b6b5c] hover:text-[#0b6b5c]'
                }`}
              >
                {dep}
              </button>
            ))}
          </div>
        </section>
      </main>

      {/* 8. Footer Editorial Oscuro */}
      <footer className="site-footer">
        <div className="vk-container footer-grid">
          <div>
            <a
              className="brand footer-brand"
              href="#inicio"
              onClick={(e) => {
                e.preventDefault();
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            >
              <span className="brand-mark">
                <img src="/brand-icon-white.svg" alt="Vakania - Bolsa de Empleos en Perú" />
              </span>
              <span>
                <span className="brand-title-row">
                  <strong>Vakania</strong>
                  <span className="pe-pill">PERÚ</span>
                </span>
                <small>Bolsa de Empleos en Perú</small>
              </span>
            </a>
            <p>Bolsa de búsqueda de empleos y convocatorias laborales reales en los 25 departamentos del Perú.</p>
            <div className="footer-social-actions">
              <a
                href={WHATSAPP_CHANNEL_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="footer-wa-btn"
                aria-label="Únete al Canal de WhatsApp de Vakania"
              >
                <WhatsAppIcon className="w-4 h-4" />
                <span>Canal de WhatsApp</span>
              </a>
              <a
                href={FACEBOOK_PAGE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="footer-fb-btn"
                aria-label="Síguenos en Facebook (facebook.com/vakania)"
              >
                <FacebookIcon className="w-4 h-4" />
                <span>Facebook · /vakania</span>
              </a>
              <a
                href={buildFacebookShareUrl('https://vakania.com/', 'Vakania · Bolsa de empleos en Perú con vacantes verificadas en los 25 departamentos')}
                target="_blank"
                rel="noopener noreferrer"
                className="footer-fb-share"
                aria-label="Compartir Vakania en Facebook"
                title="Recomienda Vakania en tu Facebook"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Compartir web</span>
              </a>
            </div>
          </div>
          <div>
            <strong>Personas</strong>
            <a href="#ofertas" onClick={(e) => { e.preventDefault(); scrollToResults(); }}>Buscar empleo</a>
            <a href="#como-funciona">Cómo funciona</a>
            <button type="button" onClick={() => openContactModal('Ayuda y seguridad')}>Ayuda y seguridad</button>
          </div>
          <div>
            <strong>Empresas</strong>
            <button type="button" onClick={() => openPublishWithPlan('free')}>Primera publicación gratis</button>
            <button type="button" onClick={() => openPublishWithPlan('basic')}>Planes desde S/5</button>
            <button type="button" onClick={() => openContactModal('Contacto comercial / Empresas')}>Contacto comercial</button>
          </div>
        </div>
        <div className="vk-container footer-bottom">
          <span>© 2026 Vakania. Hecho en Perú.</span>
          <span>
            <button type="button" onClick={() => setLegalModal('privacy')}>Política de Privacidad</button>
            <button type="button" onClick={() => setLegalModal('terms')}>Términos y Condiciones</button>
          </span>
        </div>
      </footer>

      {/* 9. Modal de Planes y Publicación para Empresas */}
      {showPublishModal && (() => {
        const selectedPlanObj = PUBLISH_PLANS.find((p) => p.id === planType) || PUBLISH_PLANS[0];

        const closePubModalPreservingDraft = () => {
          stripPagoParamsFromUrl();
          setShowPublishModal(false);
        };

        const resetPubModal = ({ discardDraft = false } = {}) => {
          const isUnfinishedPack =
            (pubResult?.plan?.id === 'recruiter' || (savedPendingPayment?.packSlotsTotal || 1) > 1) &&
            (savedPendingPayment?.packSubmittedTitles?.length || 1) < (savedPendingPayment?.packSlotsTotal || 3);
          if (discardDraft || (pubResult?.status !== 'pending_payment') || (proofSuccess && !isUnfinishedPack)) {
            clearPendingPaymentState();
          }
          setShowPublishModal(false);
          setSubmitSuccess(false);
          setPubResult(null);
          setSubmitError('');
          setSubmitErrorSuggestedPlan('');
          setTruncatedFieldNotice('');
          setRedactedContactField('');
          setShowExtraPubFields(false);
          setClosingDateEdited(false);
          setPackComposerSlot(null);
          setPackSlotError('');
          setPackSlotForm(createEmptyPubForm('recruiter'));
          setProofForm({ operationNumber: '', notes: '', file: null });
          setProofSuccess(false);
          setProofError('');
          setCopiedRef(false);
          setRenewalOfferMeta({
            jobId: '',
            offerToken: '',
            promoActive: false,
            promoExpired: false,
            promoPricePen: null,
            promoMessage: '',
            loading: false
          });
          setPubForm(createEmptyPubForm('free'));
        };

        const handleStartAnotherPublication = () => {
          clearPendingPaymentState();
          setSubmitSuccess(false);
          setPubResult(null);
          setSubmitError('');
          setSubmitErrorSuggestedPlan('');
          setTruncatedFieldNotice('');
          setRedactedContactField('');
          setShowExtraPubFields(false);
          setClosingDateEdited(false);
          setPackComposerSlot(null);
          setPackSlotError('');
          setPackSlotForm(createEmptyPubForm('recruiter'));
          setProofForm({ operationNumber: '', notes: '', file: null });
          setProofSuccess(false);
          setProofError('');
          setCopiedRef(false);
          setPlanType('free');
          setRenewalOfferMeta({
            jobId: '',
            offerToken: '',
            promoActive: false,
            promoExpired: false,
            promoPricePen: null,
            promoMessage: '',
            loading: false
          });
          setPubForm(createEmptyPubForm('free'));
        };

        const selectPlanType = (nextPlan) => {
          setPlanType(nextPlan);
          setSubmitError('');
          setSubmitErrorSuggestedPlan('');
          if (!closingDateEdited) {
            setPubForm((prev) => ({ ...prev, closingDate: getDefaultClosingDate(nextPlan) }));
          }
        };

        const copyReferenceCode = async (codeText) => {
          if (!codeText) return;
          try {
            await navigator.clipboard.writeText(codeText);
          } catch {
            const ta = document.createElement('textarea');
            ta.value = codeText;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            try { document.execCommand('copy'); } catch { /* noop */ }
            document.body.removeChild(ta);
          }
          setCopiedRef(true);
          window.setTimeout(() => setCopiedRef(false), 2500);
        };

        const handleProofSubmit = async (e) => {
          e.preventDefault();
          const opNum = proofForm.operationNumber.trim();
          if (!opNum && !proofForm.file) {
            setProofError('Adjunta tu captura de Yape o escribe el número de operación.');
            return;
          }
          if (proofForm.file && proofForm.file.size > 3 * 1024 * 1024) {
            setProofError('La imagen o PDF supera el límite de 3 MB.');
            return;
          }

          setProofSending(true);
          setProofError('');

          const toBase64 = (file) => new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.readAsDataURL(file);
            reader.onload = () => {
              const r = reader.result;
              resolve(typeof r === 'string' && r.includes(',') ? r.split(',')[1] : r);
            };
            reader.onerror = (err) => reject(err);
          });

          try {
            const fileBase64 = proofForm.file ? await toBase64(proofForm.file) : '';
            const res = await fetch('/api/payment-proof', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
              body: JSON.stringify({
                referenceCode: pubResult?.referenceCode || '',
                companyName: pubForm.companyName.trim(),
                companyEmail: pubForm.companyEmail.trim(),
                communicationEmail: pubForm.communicationEmail.trim(),
                title: pubForm.title.trim(),
                planId: pubResult?.plan?.id || planType,
                planLabel: pubResult?.plan?.label || selectedPlanObj.name,
                amountPen: pubResult?.amountPen || 0,
                startDate: new Date().toISOString().slice(0, 10),
                endDate: pubForm.closingDate.trim() || getDefaultClosingDate(pubResult?.plan?.id || planType),
                applicationChannel: pubForm.applicationUrl.trim() || pubForm.companyEmail.trim(),
                jobId: pubResult?.publication?.id || pubResult?.jobId || savedPendingPayment?.jobId || '',
                operationNumber: opNum,
                notes: proofForm.notes.trim(),
                fileName: proofForm.file?.name || '',
                fileBase64,
                clientMeta: getClientMeta()
              })
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data?.success) {
              setProofSuccess(true);
              const isUnfinishedPack =
                (pubResult?.plan?.id === 'recruiter' || (savedPendingPayment?.packSlotsTotal || 1) > 1) &&
                (savedPendingPayment?.packSubmittedTitles?.length || 1) < (savedPendingPayment?.packSlotsTotal || 3);
              if (isUnfinishedPack && savedPendingPayment) {
                savePendingPaymentState(
                  {
                    ...pubResult,
                    packReferenceCode: savedPendingPayment.referenceCode,
                    plan: pubResult?.plan || savedPendingPayment.plan
                  },
                  {
                    companyName: pubForm.companyName.trim(),
                    companyEmail: pubForm.companyEmail.trim(),
                    communicationEmail: pubForm.communicationEmail.trim(),
                    title: savedPendingPayment.title || pubForm.title.trim(),
                    packSubmittedTitles: savedPendingPayment.packSubmittedTitles,
                    proofSubmitted: true
                  }
                );
              } else {
                clearPendingPaymentState();
              }
            } else {
              setProofError(data?.error || 'No pudimos enviar la constancia en este intento.');
            }
          } catch {
            setProofError(`Hubo un problema de red. También puedes enviarla directo a ${pubResult?.paymentInstructions?.contactEmail || ADMIN_EMAIL}.`);
          } finally {
            setProofSending(false);
          }
        };

        const handleDirectSubmit = async (e) => {
          e.preventDefault();
          const trimmedTitle = pubForm.title.trim();
          const trimmedCompany = pubForm.companyName.trim();
          const trimmedEmail = pubForm.companyEmail.trim().toLowerCase();
          const trimmedCommEmail = pubForm.communicationEmail.trim().toLowerCase();
          const trimmedDesc = maskDirectContactText(pubForm.description.trim());
          const trimmedReq = maskDirectContactText(pubForm.requirements.trim());

          if (
            !trimmedTitle ||
            !trimmedCompany ||
            !trimmedEmail ||
            !pubForm.location.trim() ||
            !pubForm.modality.trim() ||
            !trimmedDesc ||
            !trimmedReq
          ) {
            setSubmitErrorSuggestedPlan('');
            setSubmitError('Completa los 5 campos obligatorios (*): cargo, empresa, correo de postulación, descripción y requisitos.');
            return;
          }

          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
            setSubmitErrorSuggestedPlan('');
            setSubmitError('Ingresa un correo válido para recibir los CVs de los postulantes.');
            return;
          }

          if (trimmedCommEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedCommEmail)) {
            setShowExtraPubFields(true);
            setSubmitErrorSuggestedPlan('');
            setSubmitError('El correo opcional de comunicaciones no tiene formato válido (o déjalo vacío).');
            return;
          }

          const rawRucDigits = pubForm.ruc.replace(/\D/g, '');
          if (pubForm.ruc.trim() && !/^(10|15|16|17|20)\d{9}$/.test(rawRucDigits)) {
            setShowExtraPubFields(true);
            setSubmitErrorSuggestedPlan('');
            setSubmitError('El RUC debe tener 11 dígitos válidos en Perú (ej. 20XXXXXXXXX o 10XXXXXXXXX), o déjalo vacío.');
            return;
          }

          const normalizedAppChannel = normalizeOptionalChannel(pubForm.applicationUrl);
          if (
            normalizedAppChannel &&
            !/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(normalizedAppChannel) &&
            !/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+/i.test(normalizedAppChannel) &&
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedAppChannel)
          ) {
            setShowExtraPubFields(true);
            setSubmitErrorSuggestedPlan('');
            setSubmitError('El canal de postulación debe ser un enlace https:// o un correo válido (o déjalo vacío para usar tu correo principal).');
            return;
          }

          if (trimmedDesc.length > PUBLISH_FIELD_LIMITS.description) {
            setSubmitErrorSuggestedPlan('');
            setSubmitError(`La descripción del puesto no debe superar los ${PUBLISH_FIELD_LIMITS.description.toLocaleString('es-PE')} caracteres.`);
            return;
          }
          if (trimmedReq.length > PUBLISH_FIELD_LIMITS.requirements) {
            setSubmitErrorSuggestedPlan('');
            setSubmitError(`Los requisitos del puesto no deben superar los ${PUBLISH_FIELD_LIMITS.requirements.toLocaleString('es-PE')} caracteres.`);
            return;
          }

          const effectiveClosingDate = pubForm.closingDate.trim() || getDefaultClosingDate(planType);
          const effectiveContactName = pubForm.contactName.trim() || trimmedCompany;
          const effectiveAppChannel = normalizedAppChannel || `mailto:${trimmedEmail}`;

          setIsSubmitting(true);
          setSubmitError('');
          setSubmitErrorSuggestedPlan('');

          const apiBody = {
            companyName: trimmedCompany,
            ruc: rawRucDigits,
            companyEmail: trimmedEmail,
            communicationEmail: trimmedCommEmail || trimmedEmail,
            contactName: effectiveContactName,
            contactPhone: pubForm.contactPhone.trim(),
            title: trimmedTitle,
            location: pubForm.location,
            category: pubForm.category,
            modality: pubForm.modality,
            salary: pubForm.salary.trim(),
            tools: pubForm.tools.trim(),
            applicationUrl: effectiveAppChannel,
            description: trimmedDesc,
            requirements: trimmedReq,
            closingDate: effectiveClosingDate,
            plan: planType,
            renewFromJobId: renewalOfferMeta.jobId || undefined,
            renewalOfferToken: renewalOfferMeta.offerToken || undefined,
            legalConsentAccepted: true,
            clientMeta: getClientMeta()
          };

          try {
            const apiRes = await fetch('/api/publish-job', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
              body: JSON.stringify(apiBody)
            });

            const contentType = apiRes.headers.get('content-type') || '';
            const apiData = contentType.includes('application/json') ? await apiRes.json() : null;

            if (apiRes.ok && apiData?.success) {
              if (planType === 'free') {
                markLocalFreeClaim({
                  referenceCode: apiData.referenceCode,
                  companyName: pubForm.companyName.trim()
                });
                setFreeClaimedOnDevice(true);
              }
              stripPagoParamsFromUrl();
              setPubResult(apiData);
              savePendingPaymentState(apiData, {
                companyName: pubForm.companyName.trim(),
                companyEmail: pubForm.companyEmail.trim(),
                communicationEmail: (pubForm.communicationEmail || pubForm.companyEmail).trim(),
                title: pubForm.title.trim(),
                packSubmittedTitles: [pubForm.title.trim()],
                proofSubmitted: false
              });
              setSubmitSuccess(true);
              setIsSubmitting(false);
              return;
            }

            if (apiRes.status === 400 || apiRes.status === 409) {
              if (apiRes.status === 409 && planType === 'free') {
                markLocalFreeClaim({ referenceCode: 'LOCKED' });
                setFreeClaimedOnDevice(true);
              }
              setSubmitErrorSuggestedPlan(apiData?.suggestedPlan || '');
              setSubmitError(apiData?.error || 'Revisa los datos ingresados antes de continuar.');
              setIsSubmitting(false);
              return;
            }
          } catch (apiErr) {
            console.warn('API /api/publish-job no disponible, usando respaldo:', apiErr);
          }

          const fallbackPayload = {
            _subject: `[Nueva Vacante Vakania] ${pubForm.title} - ${pubForm.companyName}`,
            _replyto: pubForm.companyEmail.trim() || ADMIN_EMAIL,
            _template: 'table',
            Plan: `${selectedPlanObj.name} (${selectedPlanObj.price})`,
            Empresa: `${pubForm.companyName.trim()}${pubForm.ruc.trim() ? ` (RUC: ${pubForm.ruc.trim()})` : ''}`,
            Contacto: `${pubForm.contactName.trim()} · ${pubForm.companyEmail.trim()} · ${pubForm.contactPhone.trim() || '-'}`,
            Puesto: pubForm.title.trim(),
            'Ubicación / Categoría': `${pubForm.location} · ${pubForm.category} · ${pubForm.modality}`,
            Sueldo: pubForm.salary.trim() || 'Sueldo a convenir',
            'Canal oficial': pubForm.applicationUrl.trim(),
            'Fecha de cierre': pubForm.closingDate.trim(),
            Descripción: pubForm.description.trim(),
            Requisitos: pubForm.requirements.trim()
          };

          try {
            const res = await fetch(`https://formsubmit.co/ajax/${ADMIN_EMAIL}`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
              body: JSON.stringify(fallbackPayload)
            });
            if (res.ok) {
              const isFree = planType === 'free';
              const fallbackResult = {
                referenceCode: `VK-${Date.now().toString(36).toUpperCase().slice(-6)}`,
                status: isFree ? 'pending_review' : 'pending_payment',
                amountPen: isFree ? 0 : parseInt(selectedPlanObj.price.replace(/\D/g, ''), 10) || 0,
                plan: { id: selectedPlanObj.id, label: selectedPlanObj.name },
                paymentInstructions: {
                  gatewayConfigured: false,
                  holderName: 'Michel E. Rodriguez V.',
                  qrImageUrl: '/yape-qr.jpg',
                  contactEmail: ADMIN_EMAIL,
                  instructionsText: `Escanea el QR de Yape (titular Michel E. Rodriguez V.) e indica el código de referencia al enviar la constancia al correo ${ADMIN_EMAIL}.`
                }
              };
              setPubResult(fallbackResult);
              savePendingPaymentState(fallbackResult, {
                companyName: pubForm.companyName.trim(),
                companyEmail: pubForm.companyEmail.trim(),
                title: pubForm.title.trim()
              });
              setSubmitSuccess(true);
            } else {
              throw new Error('Error en respuesta');
            }
          } catch {
            setSubmitError(`Hubo un inconveniente de red. Escríbenos a ${ADMIN_EMAIL} para gestionar tu publicación.`);
          } finally {
            setIsSubmitting(false);
          }
        };

        const updatePackSlotField = (field, rawValue) => {
          applyLimitedFieldUpdate(setPackSlotForm, field, rawValue);
        };

        const handlePackSlotSubmit = async (e) => {
          e.preventDefault();
          const slotNum = packComposerSlot || 2;
          const packRef = savedPendingPayment?.referenceCode || pubResult?.packReferenceCode || pubResult?.referenceCode || '';
          const trimmedTitle = packSlotForm.title.trim();
          const trimmedDesc = maskDirectContactText(packSlotForm.description.trim());
          const trimmedReq = maskDirectContactText(packSlotForm.requirements.trim());
          const trimmedEmail = (pubForm.companyEmail || savedPendingPayment?.companyEmail || '').trim().toLowerCase();
          const trimmedCompany = (pubForm.companyName || savedPendingPayment?.companyName || '').trim();

          if (!trimmedTitle || !trimmedDesc || !trimmedReq) {
            setPackSlotError(`Completa cargo, descripción y requisitos para registrar tu vacante ${slotNum} de 3.`);
            return;
          }

          const normalizedChannel = normalizeOptionalChannel(packSlotForm.applicationUrl);
          if (
            normalizedChannel &&
            !/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(normalizedChannel) &&
            !/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+/i.test(normalizedChannel) &&
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedChannel)
          ) {
            setPackSlotError('El enlace propio debe iniciar con https:// o ser un correo válido.');
            return;
          }

          setPackSlotSending(true);
          setPackSlotError('');

          try {
            const apiRes = await fetch('/api/publish-job', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
              body: JSON.stringify({
                companyName: trimmedCompany,
                ruc: pubForm.ruc.replace(/\D/g, ''),
                companyEmail: trimmedEmail,
                communicationEmail: (pubForm.communicationEmail || trimmedEmail).trim().toLowerCase(),
                contactName: pubForm.contactName.trim() || trimmedCompany,
                contactPhone: pubForm.contactPhone.trim(),
                title: trimmedTitle,
                location: packSlotForm.location,
                category: packSlotForm.category,
                modality: packSlotForm.modality,
                salary: packSlotForm.salary.trim(),
                applicationUrl: normalizedChannel || `mailto:${trimmedEmail}`,
                description: trimmedDesc,
                requirements: trimmedReq,
                closingDate: packSlotForm.closingDate.trim() || getDefaultClosingDate('recruiter'),
                plan: 'recruiter',
                packReferenceCode: packRef,
                packSlot: slotNum,
                legalConsentAccepted: true,
                clientMeta: getClientMeta()
              })
            });
            const data = await apiRes.json().catch(() => ({}));
            if (apiRes.ok && data?.success) {
              const currentTitles = savedPendingPayment?.packSubmittedTitles || [pubForm.title.trim()].filter(Boolean);
              const nextTitles = [...currentTitles, trimmedTitle];
              setPackComposerSlot(null);
              setPackSlotForm(createEmptyPubForm('recruiter'));
              showToast(`¡Vacante ${nextTitles.length} de 3 registrada en tu Pack ${packRef}!`);

              const alreadyPaidProof = proofSuccess || savedPendingPayment?.proofSubmitted;
              if (alreadyPaidProof && nextTitles.length >= 3) {
                clearPendingPaymentState();
              } else {
                savePendingPaymentState(
                  {
                    ...(pubResult || {}),
                    status: 'pending_payment',
                    packReferenceCode: packRef,
                    referenceCode: packRef,
                    amountPen: pubResult?.amountPen || 12,
                    plan: pubResult?.plan || { id: 'recruiter', label: 'Pack reclutador', slots: 3 }
                  },
                  {
                    companyName: trimmedCompany,
                    companyEmail: trimmedEmail,
                    communicationEmail: (pubForm.communicationEmail || trimmedEmail).trim(),
                    title: currentTitles[0] || trimmedTitle,
                    packSubmittedTitles: nextTitles,
                    proofSubmitted: alreadyPaidProof
                  }
                );
              }
            } else {
              setPackSlotError(data?.error || 'No pudimos registrar esta vacante adicional. Intenta nuevamente.');
            }
          } catch {
            setPackSlotError(`Problema de red al registrar vacante ${slotNum}/3. Escríbenos a ${ADMIN_EMAIL} indicando ${packRef}.`);
          } finally {
            setPackSlotSending(false);
          }
        };

        const renderGeoSectorModalitySelects = (values, onFieldChange, idPrefix) => (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor={`${idPrefix}-location`} className="block text-[11px] font-bold text-[#334155] mb-1">
                Ubicación (departamento)
              </label>
              <select
                id={`${idPrefix}-location`}
                aria-label="Ciudad o departamento"
                value={values.location}
                onChange={(e) => onFieldChange('location', e.target.value)}
                className="w-full px-3 py-2.5 text-xs rounded-xl border border-[#dce4ef] bg-white"
              >
                <option value="Lima">Lima</option>
                <option value="Remoto">Remoto - Perú</option>
                {DEPARTMENTS_PERU.filter((d) => d !== 'Lima').map((dep) => (
                  <option key={dep} value={dep}>{dep}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={`${idPrefix}-category`} className="block text-[11px] font-bold text-[#334155] mb-1">
                Sector o especialidad
              </label>
              <select
                id={`${idPrefix}-category`}
                aria-label="Categoría o sector"
                value={values.category}
                onChange={(e) => onFieldChange('category', e.target.value)}
                className="w-full px-3 py-2.5 text-xs rounded-xl border border-[#dce4ef] bg-white"
              >
                {SECTOR_LIST.filter((s) => s.id !== 'ALL').map((s) => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={`${idPrefix}-modality`} className="block text-[11px] font-bold text-[#334155] mb-1">
                Modalidad
              </label>
              <select
                id={`${idPrefix}-modality`}
                aria-label="Modalidad"
                value={values.modality}
                onChange={(e) => onFieldChange('modality', e.target.value)}
                className="w-full px-3 py-2.5 text-xs rounded-xl border border-[#dce4ef] bg-white"
              >
                <option value="Tiempo Completo">Tiempo Completo</option>
                <option value="Híbrido">Híbrido</option>
                <option value="Remoto">Remoto</option>
                <option value="Medio Tiempo">Medio Tiempo</option>
                <option value="Prácticas / Trainee">Prácticas / Trainee</option>
              </select>
            </div>
          </div>
        );

        const renderLimitedTextareaFields = (values, onFieldChange, onPasteFn, noticeField, idPrefix) => (
          <>
            {[
              {
                id: `${idPrefix}-description`,
                field: 'description',
                rows: 3,
                label: 'Descripción del puesto',
                visibleLabel: 'Descripción y funciones del puesto *',
                placeholder: 'Describe responsabilidades, horario y condiciones (sin correos ni teléfonos)...',
                hint: 'Funciones y condiciones · sin correos ni teléfonos'
              },
              {
                id: `${idPrefix}-requirements`,
                field: 'requirements',
                rows: 2,
                label: 'Requisitos del puesto',
                visibleLabel: 'Requisitos mínimos *',
                placeholder: 'Indica estudios, experiencia o herramientas (sin correos ni teléfonos)...',
                hint: 'Formación y herramientas · sin correos ni teléfonos'
              }
            ].map(({ id, field, rows, label, visibleLabel, placeholder, hint }) => {
              const maxLen = PUBLISH_FIELD_LIMITS[field];
              const currentVal = values[field] || '';
              const currentLen = currentVal.length;
              const isAtLimit = currentLen >= maxLen;
              const isNearLimit = currentLen >= Math.floor(maxLen * 0.9);

              return (
                <div key={field} className="space-y-1">
                  <label htmlFor={id} className="block text-[11px] font-bold text-[#334155]">
                    {visibleLabel}
                  </label>
                  <textarea
                    id={id}
                    rows={rows}
                    required
                    maxLength={maxLen}
                    aria-label={label}
                    aria-describedby={`${id}-counter`}
                    placeholder={placeholder}
                    value={currentVal}
                    onChange={(e) => onFieldChange(field, e.target.value)}
                    onPaste={onPasteFn ? (e) => onPasteFn(field, e) : undefined}
                    className="w-full px-3 py-2.5 text-xs rounded-xl border border-[#dce4ef] resize-y min-h-[68px]"
                  />
                  <div
                    id={`${id}-counter`}
                    className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px]"
                  >
                    <span
                      className={
                        noticeField === field || redactedContactField === field || isAtLimit
                          ? 'text-[#b45309] font-medium'
                          : 'text-[#60708c]'
                      }
                    >
                      {redactedContactField === field
                        ? 'Correos y teléfonos ocultados con asteriscos (***): las postulaciones llegan por la web.'
                        : noticeField === field
                          ? `Texto pegado ajustado automáticamente al máximo de ${maxLen.toLocaleString('es-PE')} caracteres.`
                          : isAtLimit
                            ? `Alcanzaste el límite de ${maxLen.toLocaleString('es-PE')} caracteres.`
                            : hint}
                    </span>
                    <span
                      className={`tabular-nums font-medium ${
                        isAtLimit ? 'text-[#b91c1c]' : isNearLimit ? 'text-[#b45309]' : 'text-[#60708c]'
                      }`}
                    >
                      {currentLen.toLocaleString('es-PE')} / {maxLen.toLocaleString('es-PE')} caracteres
                    </span>
                  </div>
                </div>
              );
            })}
          </>
        );

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0a162a]/60 backdrop-blur-sm overflow-y-auto">
            <div className="bg-white rounded-[20px] publish-modal-panel w-full p-5 sm:p-8 shadow-2xl border border-[#dce4ef] relative my-8 space-y-5 max-h-[92vh] overflow-y-auto">
              <button
                type="button"
                onClick={() => {
                  const isUnfinishedPack =
                    (pubResult?.plan?.id === 'recruiter' || (savedPendingPayment?.packSlotsTotal || 1) > 1) &&
                    (savedPendingPayment?.packSubmittedTitles?.length || 1) < (savedPendingPayment?.packSlotsTotal || 3);
                  if (submitSuccess && pubResult?.status === 'pending_payment' && (!proofSuccess || isUnfinishedPack)) {
                    closePubModalPreservingDraft();
                  } else {
                    resetPubModal({ discardDraft: true });
                  }
                }}
                className="absolute top-4 right-4 w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-[#f2f5f8] text-[#62718a] hover:text-[#12213f] flex items-center justify-center z-10"
                aria-label="Cerrar modal de publicación"
              >
                <X className="w-4 h-4" />
              </button>

              {submitSuccess ? (() => {
                const qrImageSrc = pubResult?.paymentInstructions?.qrImageUrl || '/yape-qr.jpg';
                const payEmail = pubResult?.paymentInstructions?.contactEmail || ADMIN_EMAIL;
                const refCode = savedPendingPayment?.referenceCode || pubResult?.packReferenceCode || pubResult?.referenceCode || 'En registro';
                const packTotalSlots = pubResult?.plan?.slots || savedPendingPayment?.packSlotsTotal || (pubResult?.plan?.id === 'recruiter' ? 3 : 1);
                const isPackPlan = packTotalSlots > 1 || pubResult?.plan?.id === 'recruiter';
                const packTitles = savedPendingPayment?.packSubmittedTitles?.length
                  ? savedPendingPayment.packSubmittedTitles
                  : [pubForm.title || 'Vacante 1'].filter(Boolean);
                const nextAvailableSlot = packTitles.length < packTotalSlots ? packTitles.length + 1 : null;
                const shouldPreserveDraft =
                  pubResult?.status === 'pending_payment' &&
                  (!proofSuccess || (isPackPlan && packTitles.length < packTotalSlots));
                const mailtoProofUrl = `mailto:${payEmail}?subject=${encodeURIComponent(`Constancia de pago ${refCode} - ${pubForm.companyName}`)}&body=${encodeURIComponent(`Hola Vakania,\n\nEnvío mi constancia de pago por Yape:\n- Código: ${refCode}\n- Empresa: ${pubForm.companyName}\n- Vacante: ${pubForm.title}\n- Monto: S/${pubResult?.amountPen || 0} PEN\n- N.º de operación: ${proofForm.operationNumber || ''}\n`)}`;

                return (
                <div className="text-center py-4 space-y-4">
                  <div className="w-14 h-14 bg-[#e8f6f2] text-[#0b6b5c] rounded-full flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-8 h-8" />
                  </div>
                  <h3 className="text-2xl font-extrabold text-[#12213f]">
                    {pubResult?.status === 'pending_payment'
                      ? 'Solicitud registrada · Pendiente de pago'
                      : 'Vacante enviada a revisión editorial'}
                  </h3>
                  <div className="max-w-lg mx-auto text-sm text-[#4f5f79] space-y-3 text-left bg-[#f6f8fb] border border-[#dce4ef] rounded-2xl p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#e4eaf3]">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-[#12213f]">Código: {refCode}</span>
                        <button
                          type="button"
                          onClick={() => copyReferenceCode(refCode)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-bold rounded-lg bg-white border border-[#dce4ef] text-[#354766] hover:border-[#0b6b5c]"
                        >
                          {copiedRef ? <Check className="w-3 h-3 text-[#0b6b5c]" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedRef ? 'Copiado' : 'Copiar'}</span>
                        </button>
                      </div>
                      <span className="tag priority">
                        Estado: {pubResult?.status === 'pending_payment' ? 'pending_payment' : 'pending_review'}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed">
                      <strong>Empresa:</strong> {pubForm.companyName} · <strong>Cargo:</strong> {pubForm.title}
                      <br />
                      <strong>Plan elegido:</strong> {pubResult?.plan?.label || selectedPlanObj.name} ({pubResult?.publication?.promoLabel ? pubResult.publication.promoLabel : pubResult?.amountPen != null ? `S/${pubResult.amountPen}` : selectedPlanObj.price})
                    </p>
                    {pubResult?.status === 'pending_payment' ? (
                      <div className="space-y-3">
                        <div className="p-3.5 rounded-xl bg-white border border-[#dce4ef] space-y-3 text-xs">
                          <p className="font-bold text-[#12213f] text-sm text-center mb-0">
                            Monto exacto a abonar: S/{pubResult.amountPen} PEN
                          </p>
                          <div className="flex flex-col items-center gap-2 py-1">
                            <img
                              src={qrImageSrc}
                              alt={`Código QR Yape de ${pubResult.paymentInstructions?.holderName || 'Michel E. Rodriguez V.'}`}
                              className="w-44 max-w-full rounded-xl border border-[#dce4ef] shadow-sm"
                            />
                            <span className="font-semibold text-[#12213f]">
                              Titular Yape: {pubResult.paymentInstructions?.holderName || 'Michel E. Rodriguez V.'}
                            </span>
                            <a
                              href={qrImageSrc}
                              download="Vakania-Yape-QR.jpg"
                              className="inline-flex items-center justify-center px-3 py-1.5 rounded-lg bg-[#f3f6fa] border border-[#dce4ef] text-[#102a4c] font-bold hover:border-[#0b6b5c] hover:text-[#0b6b5c] transition-colors"
                            >
                              Descargar QR para pagar desde este celular
                            </a>
                          </div>
                          {pubResult.paymentInstructions?.yapeNumber && (
                            <p><strong>Yape:</strong> {pubResult.paymentInstructions.yapeNumber}</p>
                          )}
                          {pubResult.paymentInstructions?.plinNumber && (
                            <p><strong>Plin:</strong> {pubResult.paymentInstructions.plinNumber}</p>
                          )}

                          {proofSuccess ? (
                            <div className="p-3 rounded-xl bg-[#e8f6f2] border border-[#bbdfd6] text-center space-y-1.5">
                              <CheckCircle2 className="w-6 h-6 text-[#0b6b5c] mx-auto" />
                              <p className="font-bold text-[#102a4c] mb-0">
                                ¡Constancia recibida! ({refCode})
                              </p>
                              <p className="text-[#354766] mb-0">
                                Recibiste un correo confirmando que tu pago entró en verificación. Te avisaremos a <strong>{pubForm.communicationEmail || pubForm.companyEmail}</strong> apenas se apruebe y publique con el enlace directo.
                              </p>
                            </div>
                          ) : (
                            <form onSubmit={handleProofSubmit} className="pt-2 border-t border-[#e8edf4] space-y-2.5">
                              <p className="font-bold text-[#12213f] mb-0">
                                ¿Ya pagaste por Yape? Envía tu constancia aquí mismo sin salir de la web:
                              </p>
                              {proofError && (
                                <div role="alert" className="p-2 rounded-lg bg-red-50 border border-red-200 text-[#c83d3d] font-semibold">
                                  {proofError}
                                </div>
                              )}
                              <input
                                type="text"
                                aria-label="Número de operación de Yape"
                                placeholder="N.º de operación o nombre del titular Yape (opcional)"
                                value={proofForm.operationNumber}
                                onChange={(e) => setProofForm({ ...proofForm, operationNumber: e.target.value })}
                                className="w-full px-3 py-2 text-xs rounded-lg border border-[#dce4ef] bg-[#f9fbfe]"
                              />
                              <div className="relative border border-dashed border-[#b6c5da] rounded-lg p-3 text-center bg-[#f9fbfe] hover:border-[#0b6b5c]">
                                <input
                                  type="file"
                                  accept="image/*,.pdf"
                                  aria-label="Adjuntar captura de constancia Yape"
                                  onChange={(e) => {
                                    if (e.target.files?.[0]) {
                                      setProofForm({ ...proofForm, file: e.target.files[0] });
                                      setProofError('');
                                    }
                                  }}
                                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                                />
                                <div className="flex items-center justify-center gap-2 text-xs font-semibold text-[#354766] pointer-events-none">
                                  <Upload className="w-4 h-4 text-[#0b6b5c] shrink-0" />
                                  <span className="truncate">
                                    {proofForm.file ? proofForm.file.name : 'Adjuntar captura de Yape (.jpg, .png o .pdf, máx. 3 MB)'}
                                  </span>
                                </div>
                              </div>
                              <button
                                type="submit"
                                disabled={proofSending}
                                className="vk-button vk-button-primary w-full min-h-[44px]"
                              >
                                {proofSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                                <span>{proofSending ? 'Enviando constancia...' : `Enviar constancia (${refCode})`}</span>
                              </button>
                              <div className="text-center pt-0.5">
                                <a
                                  href={mailtoProofUrl}
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1557d1] hover:underline"
                                >
                                  <Mail className="w-3 h-3" />
                                  <span>O enviar desde tu app de correo ({payEmail})</span>
                                </a>
                              </div>
                            </form>
                          )}
                        </div>

                        {isPackPlan && (
                          <div className="p-3.5 rounded-xl bg-[#f0f9f6] border border-[#b8dfd5] space-y-2.5 text-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <strong className="text-[#102a4c]">
                                Cupos de tu Pack Reclutador ({packTitles.length} de {packTotalSlots} usadas)
                              </strong>
                              <span className="text-[11px] font-bold text-[#0b6b5c]">
                                Pago único de S/12 por 3 vacantes × 15 días (S/4 c/u)
                              </span>
                            </div>
                            <ul className="space-y-1.5 m-0 p-0 list-none">
                              {Array.from({ length: packTotalSlots }).map((_, idx) => {
                                const slotTitle = packTitles[idx];
                                return (
                                  <li
                                    key={idx}
                                    className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border ${
                                      slotTitle
                                        ? 'bg-white border-[#b8dfd5] text-[#102a4c]'
                                        : 'bg-white/60 border-dashed border-[#b6c5da] text-[#60708c]'
                                    }`}
                                  >
                                    <span className="truncate font-semibold">
                                      {idx + 1}. {slotTitle || `Vacante ${idx + 1} disponible`}
                                    </span>
                                    <span className={`shrink-0 font-bold text-[11px] ${slotTitle ? 'text-[#0b6b5c]' : 'text-[#60708c]'}`}>
                                      {slotTitle ? 'Registrada ✓' : 'Pendiente'}
                                    </span>
                                  </li>
                                );
                              })}
                            </ul>

                            {nextAvailableSlot ? (
                              packComposerSlot ? (
                                <form onSubmit={handlePackSlotSubmit} className="mt-2 p-3 rounded-xl bg-white border border-[#dce4ef] space-y-2.5">
                                  <div className="flex items-center justify-between gap-2">
                                    <strong className="text-[#12213f]">
                                      Registrar vacante {packComposerSlot} de {packTotalSlots} · Pack {refCode}
                                    </strong>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setPackComposerSlot(null);
                                        setPackSlotError('');
                                      }}
                                      className="text-[11px] font-bold text-[#60708c] hover:text-[#12213f] underline"
                                    >
                                      Cancelar
                                    </button>
                                  </div>
                                  <p className="text-[11px] text-[#60708c] m-0">
                                    Usa automáticamente tu empresa ({pubForm.companyName}) y correo ({pubForm.companyEmail}), sin pago adicional.
                                  </p>
                                  {packSlotError && (
                                    <div role="alert" className="p-2 rounded-lg bg-red-50 border border-red-200 text-[#c83d3d] font-semibold">
                                      {packSlotError}
                                    </div>
                                  )}
                                  <div>
                                    <label htmlFor="pack-slot-title" className="block text-[11px] font-bold text-[#334155] mb-1">
                                      Cargo o puesto ({packComposerSlot}/{packTotalSlots}) *
                                    </label>
                                    <input
                                      id="pack-slot-title"
                                      type="text"
                                      required
                                      maxLength={PUBLISH_FIELD_LIMITS.title}
                                      placeholder="Ej. Analista Contable / Supervisor de Obra"
                                      value={packSlotForm.title}
                                      onChange={(e) => updatePackSlotField('title', e.target.value)}
                                      className="w-full px-3 py-2 text-xs rounded-xl border border-[#dce4ef]"
                                    />
                                  </div>
                                  {renderGeoSectorModalitySelects(packSlotForm, updatePackSlotField, 'pack-slot')}
                                  {renderLimitedTextareaFields(packSlotForm, updatePackSlotField, null, '', 'pack-slot')}
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                    <div>
                                      <label htmlFor="pack-slot-salary" className="block text-[11px] font-bold text-[#334155] mb-1">
                                        Sueldo (opcional)
                                      </label>
                                      <input
                                        id="pack-slot-salary"
                                        type="text"
                                        maxLength={PUBLISH_FIELD_LIMITS.salary}
                                        placeholder="Vacío = A convenir"
                                        value={packSlotForm.salary}
                                        onChange={(e) => updatePackSlotField('salary', e.target.value)}
                                        className="w-full px-3 py-2 text-xs rounded-xl border border-[#dce4ef]"
                                      />
                                    </div>
                                    <div>
                                      <label htmlFor="pack-slot-url" className="block text-[11px] font-bold text-[#334155] mb-1">
                                        Web propia para postular (opcional)
                                      </label>
                                      <input
                                        id="pack-slot-url"
                                        type="text"
                                        maxLength={PUBLISH_FIELD_LIMITS.applicationUrl}
                                        placeholder="Vacío = tu correo principal"
                                        value={packSlotForm.applicationUrl}
                                        onChange={(e) => updatePackSlotField('applicationUrl', e.target.value)}
                                        className="w-full px-3 py-2 text-xs rounded-xl border border-[#dce4ef]"
                                      />
                                    </div>
                                  </div>
                                  <button
                                    type="submit"
                                    disabled={packSlotSending}
                                    className="vk-button vk-button-primary w-full min-h-[44px]"
                                  >
                                    {packSlotSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                                    <span>{packSlotSending ? 'Registrando...' : `Enviar vacante ${packComposerSlot} de ${packTotalSlots}`}</span>
                                  </button>
                                </form>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPackSlotForm(createEmptyPubForm('recruiter'));
                                    setPackSlotError('');
                                    setPackComposerSlot(nextAvailableSlot);
                                  }}
                                  className="vk-button vk-button-secondary w-full min-h-[42px] !border-[#0b6b5c] !text-[#0b6b5c] !bg-white hover:!bg-[#e8f6f2]"
                                >
                                  + Cargar vacante {nextAvailableSlot} de {packTotalSlots} con este pack (sin pago extra)
                                </button>
                              )
                            ) : (
                              <p className="font-bold text-[#0b6b5c] text-center m-0 pt-1">
                                ¡Completaste las 3 vacantes de tu Pack Reclutador! Todas pasan a activación tras validar el abono de S/12.
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="text-xs text-[#53627e]">
                        Validaremos RUC / correo corporativo y canal oficial en menos de 24 horas. Al aprobarse pasará a estado activo por 7 días en el listado normal.
                      </p>
                    )}
                  </div>
                  <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => (shouldPreserveDraft
                        ? closePubModalPreservingDraft()
                        : resetPubModal({ discardDraft: true }))}
                      className="vk-button vk-button-secondary"
                    >
                      Cerrar y volver a la bolsa
                    </button>
                    {shouldPreserveDraft && (
                      <button
                        type="button"
                        onClick={handleStartAnotherPublication}
                        className="text-xs font-bold text-[#60708c] hover:text-[#102a4c] underline py-2 px-3"
                      >
                        Descartar y publicar otra vacante
                      </button>
                    )}
                  </div>
                </div>
                );
              })() : (
                <form onSubmit={handleDirectSubmit} className="space-y-4">
                  <div className="pr-14">
                    <span className="eyebrow">PARA EMPRESAS Y RECLUTADORES</span>
                    <h2 className="text-2xl sm:text-3xl font-extrabold text-[#12213f] tracking-tight mt-1 mb-1">
                      Publicar vacante
                    </h2>
                    <p className="text-sm text-[#60708c]">
                      Selecciona el plan para tu convocatoria. Revisamos RUC o correo corporativo antes de activar la publicación.
                    </p>
                  </div>

                  {/* Cuadrícula adaptativa de los 5 planes */}
                  <div className="plans-grid" role="radiogroup" aria-label="Planes de publicación">
                    {PUBLISH_PLANS.map((plan) => {
                      const active = planType === plan.id;
                      const isFreeBlocked = plan.id === 'free' && freeClaimedOnDevice;
                      const hasPromo4OnBasic = plan.id === 'basic' && renewalOfferMeta.promoActive && renewalOfferMeta.promoPricePen === 4;
                      return (
                        <article
                          key={plan.id}
                          className={`plan-card ${active ? 'active' : ''} ${isFreeBlocked ? 'opacity-70' : ''}`}
                          onClick={() => {
                            if (isFreeBlocked) {
                              selectPlanType('basic');
                              showToast('Este dispositivo ya utilizó la publicación gratis. Elige desde S/5.');
                              return;
                            }
                            selectPlanType(plan.id);
                          }}
                        >
                          <span>{plan.name}{hasPromo4OnBasic ? ' · Solo hoy -20%' : ''}</span>
                          <strong>
                            {hasPromo4OnBasic ? (
                              <>
                                <span className="line-through text-sm text-[#94a3b8] font-semibold mr-1.5">{plan.price}</span>
                                <span className="text-[#0b6b5c]">S/4</span>
                              </>
                            ) : plan.price}
                          </strong>
                          <p className="!flex-none !mb-1 font-semibold text-[#12213f]">{plan.duration}</p>
                          <ul className="flex-1 w-full space-y-1 my-2 p-0 list-none text-left text-[11px] leading-snug text-[#4f5f79]">
                            {plan.highlights.map((item) => (
                              <li key={item} className="flex items-start gap-1.5">
                                <Check className="w-3 h-3 text-[#0b6b5c] shrink-0 mt-0.5" />
                                <span>{item}</span>
                              </li>
                            ))}
                          </ul>
                          <button
                            type="button"
                            disabled={isFreeBlocked}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (!isFreeBlocked) selectPlanType(plan.id);
                            }}
                            aria-pressed={active}
                            className={`vk-button vk-button-small w-full ${active ? 'vk-button-primary' : 'vk-button-secondary'}`}
                          >
                            {isFreeBlocked ? 'Ya usada en este equipo' : active ? 'Seleccionado ✓' : plan.buttonLabel}
                          </button>
                        </article>
                      );
                    })}
                  </div>

                  {/* Resumen dinámico de beneficios del plan seleccionado */}
                  <div
                    aria-live="polite"
                    className="rounded-2xl bg-[#f0f9f6] border border-[#b8dfd5] p-3.5 sm:p-4 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#0b6b5c] text-white">
                          {planType === 'basic' && renewalOfferMeta.promoActive ? 'Oferta solo por hoy' : 'Plan seleccionado'}
                        </span>
                        <strong className="text-sm font-extrabold text-[#12213f]">
                          {selectedPlanObj.name} · {planType === 'basic' && renewalOfferMeta.promoActive ? 'S/4 (antes S/5)' : selectedPlanObj.price} ({selectedPlanObj.duration})
                        </strong>
                      </div>
                    </div>
                    <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 m-0 p-0 list-none text-xs text-[#233554]">
                      {selectedPlanObj.benefits.map((benefit) => (
                        <li key={benefit} className="flex items-start gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#0b6b5c] shrink-0 mt-0.5" />
                          <span>{benefit}</span>
                        </li>
                      ))}
                    </ul>
                    <p className="text-[11.5px] font-medium text-[#102a4c] bg-white/80 border border-[#d6ece6] rounded-lg px-3 py-2 m-0">
                      {selectedPlanObj.howItWorks}
                    </p>
                    <p className="text-[11px] text-[#53627e] m-0">
                      La prioridad se aplica dentro de la categoría y ubicación seleccionadas. Las convocatorias oficiales y vacantes provenientes de fuentes externas conservan su fuente visible.
                    </p>
                  </div>

                  {renewalOfferMeta.loading && (
                    <div className="p-3 rounded-xl bg-[#f0f9f6] border border-[#b8dfd5] text-[#0b4f44] text-xs font-semibold flex items-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      <span>Cargando datos de tu vacante para renovar en un clic...</span>
                    </div>
                  )}

                  {!renewalOfferMeta.loading && renewalOfferMeta.promoActive && (
                    <div className="p-3 rounded-xl bg-[#e8f6f2] border border-[#0b6b5c] text-[#0b4f44] text-xs font-semibold">
                      🎁 <strong>Oferta solo por hoy activa:</strong> renueva tu vacante con el Plan Básica por <strong>S/4 PEN</strong> (antes S/5) durante 15 días. Tus datos ya están cargados; solo pulsa <strong>Renovar por S/4</strong>.
                    </div>
                  )}

                  {!renewalOfferMeta.loading && renewalOfferMeta.promoExpired && (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold">
                      {renewalOfferMeta.promoMessage}
                    </div>
                  )}

                  {!renewalOfferMeta.loading && !renewalOfferMeta.promoActive && !renewalOfferMeta.promoExpired && renewalOfferMeta.jobId && (
                    <div className="p-3 rounded-xl bg-[#f0f9f6] border border-[#9ad4c7] text-[#0b4f44] text-xs font-semibold">
                      Datos de tu vacante anterior cargados automáticamente. Revisa o ajusta lo necesario y pulsa <strong>Enviar publicación</strong> para renovar.
                    </div>
                  )}

                  {initialUrlState.continueDraft && (
                    <div className="p-3 rounded-xl bg-[#e8f6f2] border border-[#9ad4c7] text-[#0b4f44] text-xs font-semibold">
                      Continuando tu publicación con el Plan {selectedPlanObj.name} ({selectedPlanObj.price}). Tus datos ya están cargados; solo revisa y pulsa <strong>Enviar publicación</strong>.
                    </div>
                  )}

                  {(() => {
                    const renderSubmitErrorAlert = () => (
                      submitError ? (
                        <div role="alert" className="p-3 rounded-xl bg-red-50 border border-red-200 text-[#b91c1c] text-xs font-semibold space-y-2">
                          <p className="m-0">{submitError}</p>
                          {submitErrorSuggestedPlan === 'basic' && (
                            <div className="flex flex-wrap items-center gap-2 pt-0.5">
                              <button
                                type="button"
                                onClick={() => {
                                  selectPlanType('basic');
                                  showToast('Cambiaste al Plan Básica (S/5). Pulsa "Enviar publicación".');
                                }}
                                className="px-3 py-1.5 rounded-lg bg-[#0b6b5c] text-white font-bold hover:bg-[#09594d] transition-colors"
                              >
                                Cambiar a Plan Básica (S/5) y continuar →
                              </button>
                              <span className="text-[11px] text-[#7f1d1d] font-medium">
                                También te enviamos un enlace directo a tu correo por si deseas retomar luego.
                              </span>
                            </div>
                          )}
                        </div>
                      ) : null
                    );

                    return (
                      <>
                        {renderSubmitErrorAlert()}

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label htmlFor="pub-title" className="block text-[11px] font-bold text-[#334155] mb-1">
                              Cargo o puesto *
                            </label>
                            <input
                              id="pub-title"
                              type="text"
                              required
                              maxLength={PUBLISH_FIELD_LIMITS.title}
                              aria-label="Cargo o título de la vacante"
                              placeholder="Ej. Asistente de Ventas / Chofer"
                              value={pubForm.title}
                              onChange={(e) => updatePubField('title', e.target.value)}
                              className="w-full px-3 py-2.5 text-xs rounded-xl border border-[#dce4ef]"
                            />
                          </div>
                          <div>
                            <label htmlFor="pub-company" className="block text-[11px] font-bold text-[#334155] mb-1">
                              Empresa o razón social *
                            </label>
                            <input
                              id="pub-company"
                              type="text"
                              required
                              maxLength={PUBLISH_FIELD_LIMITS.companyName}
                              aria-label="Razón social o empresa"
                              placeholder="Ej. Constructora Andes SAC"
                              value={pubForm.companyName}
                              onChange={(e) => updatePubField('companyName', e.target.value)}
                              className="w-full px-3 py-2.5 text-xs rounded-xl border border-[#dce4ef]"
                            />
                          </div>
                          <div>
                            <label htmlFor="pub-email" className="block text-[11px] font-bold text-[#334155] mb-1">
                              Correo donde llegarán los CVs (postulación) *
                            </label>
                            <input
                              id="pub-email"
                              type="email"
                              required
                              maxLength={PUBLISH_FIELD_LIMITS.companyEmail}
                              aria-label="Correo donde llegarán los CVs de postulantes"
                              placeholder="Ej. seleccion@empresa.pe"
                              value={pubForm.companyEmail}
                              onChange={(e) => updatePubField('companyEmail', e.target.value)}
                              className="w-full px-3 py-2.5 text-xs rounded-xl border border-[#dce4ef]"
                            />
                            <span className="block mt-1 text-[10.5px] text-[#0b6b5c] font-semibold leading-snug">
                              Importante: los postulantes enviarán sus CVs directo a este correo (salvo que pegues otra web en Opciones adicionales).
                            </span>
                          </div>
                        </div>

                        {renderGeoSectorModalitySelects(pubForm, updatePubField, 'pub')}

                        {renderLimitedTextareaFields(pubForm, updatePubField, handleTextareaPaste, truncatedFieldNotice, 'pub')}

                        <div className="rounded-xl border border-[#e3e9f2] bg-[#f8fafc] overflow-hidden">
                          <button
                            type="button"
                            onClick={() => setShowExtraPubFields((prev) => !prev)}
                            aria-expanded={showExtraPubFields}
                            className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left text-xs font-semibold text-[#12213f] hover:bg-[#f1f5f9] transition-colors"
                          >
                            <span>
                              {showExtraPubFields
                                ? 'Ocultar datos opcionales'
                                : '+ Opciones adicionales (correo solo comunicaciones, sueldo, RUC, WhatsApp, web o cierre)'}
                            </span>
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#60708c] shrink-0">
                              <span>Cierre auto: {PLAN_DURATION_DAYS[planType] || 15} días</span>
                              <ChevronDown
                                className={`w-4 h-4 transition-transform ${showExtraPubFields ? 'rotate-180' : ''}`}
                              />
                            </span>
                          </button>

                          {showExtraPubFields && (
                            <div className="p-3.5 border-t border-[#e3e9f2] bg-white grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                              <div>
                                <label htmlFor="pub-comm-email" className="block text-[11px] font-bold text-[#334155] mb-1">
                                  Correo solo para comunicaciones y pagos (opcional)
                                </label>
                                <input
                                  id="pub-comm-email"
                                  type="email"
                                  maxLength={PUBLISH_FIELD_LIMITS.communicationEmail}
                                  aria-label="Correo solo para comunicaciones de Vakania"
                                  placeholder="Vacío = usamos el correo principal"
                                  value={pubForm.communicationEmail}
                                  onChange={(e) => updatePubField('communicationEmail', e.target.value)}
                                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#dce4ef]"
                                />
                                <span className="block mt-1 text-[10px] text-[#60708c]">
                                  Solo para códigos Yape, pagos y avisos; no se muestra al postulante.
                                </span>
                              </div>
                              <div>
                                <label htmlFor="pub-salary" className="block text-[11px] font-bold text-[#334155] mb-1">
                                  Sueldo referencial (opcional)
                                </label>
                                <input
                                  id="pub-salary"
                                  type="text"
                                  maxLength={PUBLISH_FIELD_LIMITS.salary}
                                  aria-label="Sueldo referencial"
                                  placeholder="Ej. S/ 2,000 (vacío = A convenir)"
                                  value={pubForm.salary}
                                  onChange={(e) => updatePubField('salary', e.target.value)}
                                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#dce4ef]"
                                />
                              </div>
                              <div>
                                <label htmlFor="pub-ruc" className="block text-[11px] font-bold text-[#334155] mb-1">
                                  RUC de empresa (11 dígitos)
                                </label>
                                <input
                                  id="pub-ruc"
                                  type="text"
                                  maxLength={11}
                                  aria-label="RUC de empresa"
                                  placeholder="Recomendado para plan gratis"
                                  value={pubForm.ruc}
                                  onChange={(e) => updatePubField('ruc', e.target.value)}
                                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#dce4ef]"
                                />
                              </div>
                              <div>
                                <label htmlFor="pub-app-url" className="block text-[11px] font-bold text-[#334155] mb-1">
                                  Web o formulario propio para postular (opcional)
                                </label>
                                <input
                                  id="pub-app-url"
                                  type="text"
                                  maxLength={PUBLISH_FIELD_LIMITS.applicationUrl}
                                  aria-label="URL oficial de postulación o correo corporativo"
                                  placeholder="Vacío = postulan a tu correo principal"
                                  value={pubForm.applicationUrl}
                                  onChange={(e) => updatePubField('applicationUrl', e.target.value)}
                                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#dce4ef]"
                                />
                              </div>
                              <div>
                                <label htmlFor="pub-contact-name" className="block text-[11px] font-bold text-[#334155] mb-1">
                                  Nombre de contacto / RRHH
                                </label>
                                <input
                                  id="pub-contact-name"
                                  type="text"
                                  maxLength={PUBLISH_FIELD_LIMITS.contactName}
                                  aria-label="Nombre de persona de contacto"
                                  placeholder="Ej. María Gómez (opcional)"
                                  value={pubForm.contactName}
                                  onChange={(e) => updatePubField('contactName', e.target.value)}
                                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#dce4ef]"
                                />
                              </div>
                              <div>
                                <label htmlFor="pub-phone" className="block text-[11px] font-bold text-[#334155] mb-1">
                                  Teléfono o WhatsApp (opcional)
                                </label>
                                <input
                                  id="pub-phone"
                                  type="tel"
                                  maxLength={PUBLISH_FIELD_LIMITS.contactPhone}
                                  aria-label="Teléfono o WhatsApp de contacto"
                                  placeholder="Ej. 999 888 777"
                                  value={pubForm.contactPhone}
                                  onChange={(e) => updatePubField('contactPhone', e.target.value)}
                                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#dce4ef]"
                                />
                              </div>
                              <div>
                                <label htmlFor="pub-closing-date" className="block text-[11px] font-bold text-[#334155] mb-1">
                                  Fecha de cierre (pre-llenada)
                                </label>
                                <input
                                  id="pub-closing-date"
                                  type="date"
                                  value={pubForm.closingDate}
                                  onChange={(e) => {
                                    setClosingDateEdited(true);
                                    updatePubField('closingDate', e.target.value);
                                  }}
                                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#dce4ef] bg-white"
                                />
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                          <small className="text-xs text-[#60708c]">
                            {planType === 'free'
                              ? 'Plan gratis (1 vez por RUC/dominio corporativo): entra en revisión editorial.'
                              : planType === 'basic' && renewalOfferMeta.promoActive
                                ? 'Oferta solo por hoy: Plan Básica por S/4 (antes S/5 · 15 días) · Queda pendiente de confirmación de pago Yape.'
                                : planType === 'recruiter'
                                  ? 'Pack reclutador (S/12 · 3 vacantes a S/4 c/u): envía aquí tu 1.ª vacante para generar tu código y luego carga las otras 2 sin pagar extra.'
                                  : `Plan seleccionado: ${selectedPlanObj.name} (${selectedPlanObj.price}) · Queda pendiente de confirmación de pago antes de activarse.`}
                          </small>
                          <button
                            type="submit"
                            disabled={isSubmitting}
                            className="vk-button vk-button-primary shrink-0"
                          >
                            {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                            <span>
                              {isSubmitting
                                ? 'Enviando...'
                                : planType === 'basic' && renewalOfferMeta.promoActive
                                  ? 'Renovar por S/4'
                                  : 'Enviar publicación'}
                            </span>
                          </button>
                        </div>

                        {renderLegalConsentNotice('Al enviar esta publicación y proporcionar tus correos', 'pt-0.5')}

                        {renderSubmitErrorAlert()}
                      </>
                    );
                  })()}
                </form>
              )}
            </div>
          </div>
        );
      })()}

      {/* 10. Modal de Contacto Oficial (/api/contact) */}
      {showContactModal && (() => {
        const handleContactSubmit = async (e) => {
          e.preventDefault();
          const cName = contactForm.name.trim();
          const cEmail = contactForm.email.trim();
          const cMsg = contactForm.message.trim();
          if (!cName || !cEmail || cMsg.length < 5) {
            setContactError('Completa tu nombre, correo y un mensaje de al menos 5 caracteres.');
            return;
          }
          setContactSubmitting(true);
          setContactError('');

          try {
            const brevoRes = await fetch('/api/contact', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
              body: JSON.stringify({
                name: cName,
                email: cEmail,
                phone: contactForm.phone.trim(),
                topic: contactForm.topic,
                message: cMsg,
                legalConsentAccepted: true,
                clientMeta: getClientMeta()
              })
            });
            if (brevoRes.ok) {
              setContactSuccess(true);
              setContactSubmitting(false);
              return;
            }
          } catch (err) {
            console.warn('API /api/contact no disponible:', err);
          }

          try {
            const res = await fetch(`https://formsubmit.co/ajax/${ADMIN_EMAIL}`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
              body: JSON.stringify({
                _subject: `[Contacto Vakania] ${contactForm.topic} - ${cName}`,
                _replyto: cEmail,
                Nombre: cName,
                Correo: cEmail,
                Teléfono: contactForm.phone.trim() || '-',
                Motivo: contactForm.topic,
                Mensaje: cMsg
              })
            });
            if (res.ok) setContactSuccess(true);
            else throw new Error('Error');
          } catch {
            setContactError(`No pudimos enviar el mensaje automáticamente. Escribe a ${ADMIN_EMAIL}.`);
          } finally {
            setContactSubmitting(false);
          }
        };

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0a162a]/60 backdrop-blur-sm overflow-y-auto">
            <div className="bg-white rounded-[20px] max-w-lg w-full p-6 shadow-2xl border border-[#dce4ef] relative my-8 space-y-4">
              <button
                type="button"
                onClick={() => { setShowContactModal(false); setContactSuccess(false); }}
                className="absolute top-4 right-4 w-8 h-8 rounded-full bg-[#f2f5f8] text-[#62718a] hover:text-[#12213f] flex items-center justify-center"
                aria-label="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>

              {contactSuccess ? (
                <div className="text-center py-6 space-y-3">
                  <CheckCircle2 className="w-10 h-10 text-[#0b6b5c] mx-auto" />
                  <h3 className="text-xl font-extrabold text-[#12213f]">¡Mensaje enviado con éxito!</h3>
                  <p className="text-xs text-[#60708c]">
                    Tu consulta llegó a <strong>{ADMIN_EMAIL}</strong>. Responderemos a <strong>{contactForm.email}</strong>.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setShowContactModal(false);
                      setContactSuccess(false);
                      setContactForm({ name: '', email: '', phone: '', topic: 'Consulta comercial / Soporte', message: '' });
                    }}
                    className="vk-button vk-button-primary vk-button-small"
                  >
                    Cerrar
                  </button>
                </div>
              ) : (
                <form onSubmit={handleContactSubmit} className="space-y-3.5">
                  <div>
                    <span className="eyebrow">Contacto Vakania</span>
                    <h3 className="text-xl font-extrabold text-[#12213f] mt-1">Escríbenos directamente</h3>
                  </div>

                  <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#f6f8fb] border border-[#dce4ef] text-xs">
                    <span className="font-mono font-bold text-[#12213f] truncate">{ADMIN_EMAIL}</span>
                    <button
                      type="button"
                      onClick={copyAdminEmail}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[#dce4ef] font-bold text-[#354766] shrink-0"
                    >
                      {copiedMail ? <Check className="w-3.5 h-3.5 text-[#0b6b5c]" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedMail ? 'Copiado' : 'Copiar'}</span>
                    </button>
                  </div>

                  {contactError && <p className="text-xs text-[#c83d3d] font-semibold">{contactError}</p>}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      required
                      placeholder="Tu nombre *"
                      value={contactForm.name}
                      onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-[#dce4ef]"
                    />
                    <input
                      type="email"
                      required
                      placeholder="Tu correo electrónico *"
                      value={contactForm.email}
                      onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-[#dce4ef]"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="tel"
                      placeholder="Teléfono / WhatsApp"
                      value={contactForm.phone}
                      onChange={(e) => setContactForm({ ...contactForm, phone: e.target.value })}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-[#dce4ef]"
                    />
                    <select
                      value={contactForm.topic}
                      onChange={(e) => setContactForm({ ...contactForm, topic: e.target.value })}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-[#dce4ef] bg-white"
                    >
                      <option value="Consulta comercial / Soporte">Consulta comercial / Soporte</option>
                      <option value="Ayuda y seguridad">Ayuda y seguridad</option>
                      <option value="Reportar vacante">Reportar vacante o enlace</option>
                      <option value="Contacto comercial / Empresas">Publicar vacantes / Planes</option>
                    </select>
                  </div>
                  <textarea
                    rows="3"
                    required
                    minLength={5}
                    placeholder="¿En qué te ayudamos? *"
                    value={contactForm.message}
                    onChange={(e) => setContactForm({ ...contactForm, message: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#dce4ef] resize-none"
                  />
                  {renderLegalConsentNotice('Al enviar este mensaje con tu correo')}
                  <button
                    type="submit"
                    disabled={contactSubmitting}
                    className="vk-button vk-button-primary w-full"
                  >
                    {contactSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
                    <span>{contactSubmitting ? 'Enviando...' : 'Enviar mensaje'}</span>
                  </button>
                </form>
              )}
            </div>
          </div>
        );
      })()}

      {/* 11. Modal Legal (Privacidad y Términos y Condiciones) */}
      {legalModal && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-[#0a162a]/65 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="legal-modal-title"
        >
          <div className="bg-white rounded-[20px] max-w-2xl w-full p-5 sm:p-7 shadow-2xl border border-[#dce4ef] relative space-y-4 max-h-[88vh] overflow-y-auto">
            <button
              type="button"
              onClick={() => setLegalModal(null)}
              className="absolute top-4 right-4 w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-[#f2f5f8] text-[#62718a] hover:text-[#12213f] flex items-center justify-center"
              aria-label="Cerrar modal legal"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="pr-12 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setLegalModal('terms')}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors ${
                    legalModal === 'terms'
                      ? 'bg-[#102a4c] text-white'
                      : 'bg-[#f2f5f8] text-[#4b5c78] hover:bg-[#e5ecf4]'
                  }`}
                >
                  Términos y Condiciones
                </button>
                <button
                  type="button"
                  onClick={() => setLegalModal('privacy')}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors ${
                    legalModal === 'privacy'
                      ? 'bg-[#102a4c] text-white'
                      : 'bg-[#f2f5f8] text-[#4b5c78] hover:bg-[#e5ecf4]'
                  }`}
                >
                  Política de Privacidad (Ley N.º 29733)
                </button>
              </div>
              <h3 id="legal-modal-title" className="text-lg sm:text-xl font-extrabold text-[#102a4c]">
                {legalModal === 'privacy'
                  ? 'Política de Privacidad y Protección de Datos Personales'
                  : 'Términos y Condiciones de Uso de Vakania'}
              </h3>
              <p className="text-[11px] font-semibold text-[#60708c]">
                Última actualización: 17 de diciembre de 2026 · Lima, Perú · Canal oficial: <strong>{ADMIN_EMAIL}</strong>
              </p>
            </div>

            {legalModal === 'privacy' ? (
              <div className="space-y-3 text-xs sm:text-[13px] text-[#42526e] leading-relaxed">
                <p>
                  <strong>1. Marco legal y responsable del banco de datos:</strong> En estricto cumplimiento de la{' '}
                  <strong>Ley N.º 29733 (Ley de Protección de Datos Personales del Perú)</strong>, su Reglamento aprobado por{' '}
                  <strong>D.S. N.º 003-2013-JUS</strong> y sus modificatorias vigentes (incluido el{' '}
                  <strong>D.S. N.º 016-2024-JUS</strong>), Vakania (operado desde Lima, Perú · contacto oficial{' '}
                  <strong>{ADMIN_EMAIL}</strong>) garantiza el tratamiento lícito, proporcional y seguro de los datos ingresados en{' '}
                  <code>https://vakania.com</code>.
                </p>
                <p>
                  <strong>2. Autorización de contacto electrónico al ingresar tu correo:</strong> Toda persona natural o representante de empresa/reclutador que ingrese y envíe su correo electrónico en cualquiera de los formularios de Vakania (publicación de vacantes, postulación directa con CV, formulario de contacto o verificación de pago) otorga su{' '}
                  <strong>consentimiento libre, previo, expreso, inequívoco e informado</strong> para que Vakania almacene dicha dirección electrónica y pueda contactarlo por correo para: (i) confirmar solicitudes, validar abonos, remitir enlaces de gestión/aprobación o entregar postulaciones; (ii) realizar seguimiento de publicaciones o borradores; y (iii) enviar vacantes recientes afines, novedades de la plataforma, recordatorios o información sobre planes de Vakania.
                </p>
                <p>
                  <strong>3. No comercialización de datos ni retención de CVs:</strong> Vakania no exige registro obligatorio ni vende, alquila o cede listas de correos a terceros ajenos al proceso. Cuando postulas con tu CV a una vacante directa, el documento se reenvía al correo oficial del empleador y{' '}
                  <strong>Vakania nunca almacena archivos CV en sus servidores</strong>; únicamente conserva tu correo y preferencias laborales cuando corresponda emitir confirmaciones o alertas autorizadas.
                </p>
                <p>
                  <strong>4. Encargados tecnológicos, seguridad antifraude y navegador:</strong> Para el envío confiable de correos transaccionales, el alojamiento seguro de la web y la prevención de abusos (como limitar el plan gratuito a una vez por empresa y dispositivo mediante identificadores técnicos anónimos cifrados, cookies de seguridad e IP de conexión) se emplean proveedores especializados (Vercel, Brevo/SMTP, Upstash y Supabase) sujetos a medidas de confidencialidad y seguridad técnica. Las vacantes guardadas y el historial local en tu dispositivo se conservan únicamente mediante <code>localStorage</code>.
                </p>
                <p>
                  <strong>5. Derechos ARCO y revocación gratuita del consentimiento:</strong> Puedes ejercer gratuitamente en cualquier momento tus derechos de{' '}
                  <strong>Acceso, Rectificación, Cancelación y Oposición (ARCO)</strong>, así como{' '}
                  <strong>revocar tu autorización de contacto</strong> y darte de baja de futuros mensajes, escribiendo a{' '}
                  <strong>{ADMIN_EMAIL}</strong> con el asunto <em>&quot;Derechos ARCO&quot;</em> o <em>&quot;Dar de baja&quot;</em>. La baja de alertas o comunicaciones se procesa de manera inmediata/dentro de los plazos previstos por la Ley N.º 29733 (hasta 5 días hábiles para revocación y 10–20 días hábiles para solicitudes ARCO). Si consideras que tu derecho no fue atendido, puedes acudir ante la Autoridad Nacional de Protección de Datos Personales del Ministerio de Justicia y Derechos Humanos.
                </p>
              </div>
            ) : (
              <div className="space-y-3 text-xs sm:text-[13px] text-[#42526e] leading-relaxed">
                <p>
                  <strong>1. Naturaleza del servicio:</strong> <strong>Vakania</strong> (<code>https://vakania.com</code>) es una bolsa de búsqueda de empleos en los 25 departamentos del Perú que reúne vacantes publicadas directamente por empresas y convocatorias obtenidas de fuentes externas públicas o privadas. El acceso y postulación para candidatos es <strong>100 % gratuito</strong>; ningún proceso legítimo en Vakania exige pagos por postular o por entrevistas.
                </p>
                <div className="p-3 rounded-xl bg-[#f4f8fc] border border-[#dce4ef] text-[#102a4c]">
                  <p className="m-0">
                    <strong>2. Autorización expresa para ser contactado por correo electrónico (Todo ingreso de correo):</strong> Toda persona o representante de empresa/reclutador que ingrese, registre o envíe su dirección de correo electrónico en cualquier formulario o canal habilitado de Vakania declara ser su titular o contar con facultades suficientes, acepta íntegramente estos Términos y Condiciones y la Política de Privacidad, y otorga su{' '}
                    <strong>consentimiento libre, previo, expreso, inequívoco e informado</strong> (conforme a la{' '}
                    <strong>Ley N.º 29733</strong> y el artículo 58.1 literal e del Código de Protección y Defensa del Consumidor —{' '}
                    <strong>Ley N.º 29571</strong>) para recibir comunicaciones electrónicas enviadas por Vakania desde{' '}
                    <strong>{ADMIN_EMAIL}</strong> relacionadas con confirmaciones, validación o seguimiento de solicitudes, alertas de empleo afines, novedades, mejoras e información comercial de la plataforma, manteniendo en todo momento su derecho a revocar dicho consentimiento sin costo alguno.
                  </p>
                </div>
                <p>
                  <strong>3. Reglas para empresas y publicaciones directas:</strong> Las empresas y reclutadores son responsables de la veracidad, vigencia y legalidad de sus ofertas (prohibiéndose anuncios discriminatorios conforme a la <strong>Ley N.º 26772</strong> o que soliciten cobros a postulantes). El plan <em>Primera publicación gratis</em> aplica una sola vez por empresa, RUC, dominio corporativo, correo o dispositivo, validado mediante controles antifraude de dispositivo, IP y revisión editorial. Para proteger a los candidatos y canalizar postulaciones seguras a través de Vakania, el sistema enmascara automáticamente correos electrónicos y teléfonos incluidos en la descripción o requisitos de un aviso. Los planes pagos (Básica S/5, Prioritaria S/10, Pack Reclutador S/12 y Destacada S/20) se activan tras verificar el abono y aprobar la revisión editorial, y no son reembolsables una vez activados, salvo falla técnica atribuible a Vakania.
                </p>
                <p>
                  <strong>4. Ofertas de fuentes externas:</strong> Las vacantes importadas de portales o entidades externas conservan su texto, salario y fuente original visibles y redirigen a la web oficial del empleador o entidad convocante (MTPE, SERVIR, empresas privadas), única responsable de cada proceso de selección y contratación.
                </p>
                <p>
                  <strong>5. Propiedad intelectual, bajas y legislación aplicable:</strong> El diseño, marca y código de Vakania están protegidos por la normativa peruana vigente. Estos Términos y Condiciones se rigen por las leyes de la <strong>República del Perú</strong> y cualquier controversia se somete a los jueces y tribunales competentes de Lima, Perú. Para revocar autorizaciones, ejercer derechos ARCO o realizar consultas legales, escribe a <strong>{ADMIN_EMAIL}</strong>.
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#e8edf4]">
              <span className="text-[11px] text-[#60708c]">
                Consultas legales o bajas de correo: <strong>{ADMIN_EMAIL}</strong>
              </span>
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                className="vk-button vk-button-primary vk-button-small"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Botón flotante discreto volver arriba */}
      {scrolledPastHero && !showMobileDetail && !showPublishModal && !legalModal && !showContactModal && (
        <button
          type="button"
          className="back-to-top-btn"
          aria-label="Volver arriba"
          title="Volver arriba"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        >
          <ChevronDown className="w-5 h-5 rotate-180" />
        </button>
      )}

      {/* Notificación Toast */}
      <div className={`vk-toast ${toastMsg ? 'show' : ''}`} role="status" aria-live="polite">
        {toastMsg}
      </div>
    </div>
  );
}
