// Helpers compartidos para publicaciones directas de empresas en Vakania
import fs from 'node:fs';
import path from 'node:path';

export const PUBLISH_FIELD_LIMITS = {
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

export const PLAN_CATALOG = {
  free: {
    id: 'free',
    label: 'Primera publicación gratis',
    pricePen: 0,
    durationDays: 7,
    priorityHours: 0,
    slots: 1,
    isFeatured: false,
    badgeLabel: null,
    scopeNote: 'Listado normal · Sin prioridad · 1 sola vez por empresa'
  },
  basic: {
    id: 'basic',
    label: 'Básica',
    pricePen: 5,
    durationDays: 15,
    priorityHours: 0,
    slots: 1,
    isFeatured: false,
    badgeLabel: null,
    scopeNote: 'Listado normal · Revisión editorial y enlace oficial'
  },
  priority: {
    id: 'priority',
    label: 'Prioritaria',
    pricePen: 10,
    durationDays: 30,
    priorityHours: 48,
    slots: 1,
    isFeatured: false,
    badgeLabel: 'Prioritaria',
    scopeNote: 'Prioridad por 48 horas dentro de su categoría y ubicación'
  },
  featured: {
    id: 'featured',
    label: 'Destacada',
    pricePen: 20,
    durationDays: 30,
    priorityHours: 24 * 7,
    slots: 1,
    isFeatured: true,
    badgeLabel: 'Destacada',
    scopeNote: 'Prioridad por 7 días en categoría/ubicación + medición de clics'
  },
  recruiter: {
    id: 'recruiter',
    label: 'Pack reclutador',
    pricePen: 25,
    durationDays: 15,
    priorityHours: 0,
    slots: 3,
    isFeatured: false,
    badgeLabel: null,
    scopeNote: 'Incluye 3 vacantes · 15 días cada una en listado normal'
  }
};

const FREE_WEBMAIL_DOMAINS = new Set([
  'gmail.com',
  'hotmail.com',
  'outlook.com',
  'outlook.es',
  'outlook.com.pe',
  'yahoo.com',
  'yahoo.es',
  'live.com',
  'icloud.com',
  'me.com',
  'protonmail.com',
  'proton.me',
  'gmx.com'
]);

export function resolvePlan(rawPlan) {
  const key = String(rawPlan || 'free').trim().toLowerCase();
  if (PLAN_CATALOG[key]) return PLAN_CATALOG[key];
  if (key === 'gratis_15') return PLAN_CATALOG.free;
  return null;
}

export function normalizeRuc(rawRuc) {
  const digits = String(rawRuc || '').replace(/\D/g, '');
  if (!digits) return null;
  if (!/^(10|15|16|17|20)\d{9}$/.test(digits)) return null;
  return digits;
}

export function extractEmailDomain(email) {
  const s = String(email || '').trim().toLowerCase();
  const at = s.lastIndexOf('@');
  if (at <= 0 || at === s.length - 1) return '';
  return s.slice(at + 1);
}

export function isCorporateEmailDomain(domain) {
  return Boolean(domain && !FREE_WEBMAIL_DOMAINS.has(domain));
}

export function normalizeApplicationChannel(rawUrlOrEmail) {
  const s = String(rawUrlOrEmail || '').trim();
  if (!s) return '';
  if (/^www\.[^\s/$.?#].[^\s]*$/i.test(s)) return `https://${s}`;
  return s;
}

export function isValidApplicationChannel(rawUrlOrEmail) {
  const s = normalizeApplicationChannel(rawUrlOrEmail);
  if (!s) return false;
  if (/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(s)) return true;
  if (/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+/i.test(s)) return true;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return true;
  return false;
}

export function computeLifecycleDates(planConfig, nowDate = new Date()) {
  const publishedAt = nowDate.toISOString();
  const exp = new Date(nowDate.getTime() + planConfig.durationDays * 86400000);
  const expiresAt = exp.toISOString();
  const priorityUntil = planConfig.priorityHours > 0
    ? new Date(nowDate.getTime() + planConfig.priorityHours * 3600000).toISOString()
    : null;
  return { publishedAt, expiresAt, priorityUntil };
}

export function hasConfiguredPaymentGateway() {
  return Boolean(
    process.env.CULQI_SECRET_KEY ||
    process.env.CULQI_PUBLIC_KEY ||
    process.env.MERCADOPAGO_ACCESS_TOKEN ||
    process.env.YAPE_MERCHANT_ID ||
    process.env.PLIN_MERCHANT_ID
  );
}

export function getPaymentInstructions(planConfig, referenceCode) {
  const yapeNumber = process.env.PAYMENT_YAPE_NUMBER || process.env.VITE_PAYMENT_YAPE_NUMBER || '';
  const plinNumber = process.env.PAYMENT_PLIN_NUMBER || process.env.VITE_PAYMENT_PLIN_NUMBER || '';
  const holderName = process.env.PAYMENT_HOLDER_NAME || process.env.VITE_PAYMENT_HOLDER_NAME || 'Michel E. Rodriguez V.';
  const contactEmail = process.env.PAYMENT_CONFIRM_EMAIL || process.env.ADMIN_EMAIL || 'contacto@vakania.com';
  const whatsappNumber = process.env.PAYMENT_WHATSAPP_NUMBER || '';
  const qrImageUrl = process.env.PAYMENT_QR_URL || '/yape-qr.jpg';

  return {
    gatewayConfigured: hasConfiguredPaymentGateway(),
    currency: 'PEN',
    amountPen: planConfig.pricePen,
    referenceCode,
    channelsConfigured: Boolean(qrImageUrl || yapeNumber || plinNumber),
    qrImageUrl: qrImageUrl || null,
    yapeNumber: yapeNumber || null,
    plinNumber: plinNumber || null,
    holderName,
    contactEmail,
    whatsappNumber: whatsappNumber || null,
    instructionsText: `Escanea el QR de Yape (titular ${holderName}) por S/${planConfig.pricePen} indicando el código ${referenceCode} y envía la constancia al correo ${contactEmail}. Tu vacante se activará tras validar el abono y completar la revisión editorial.`
  };
}

export function getUpstashConfig() {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '';
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '';
  if (!url || !token) return null;
  return { url: url.replace(/\/+$/, ''), token };
}

export function getSupabaseConfig() {
  const url = process.env.SUPABASE_URL || '';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || '';
  if (!url || !key) return null;
  return { url: url.replace(/\/+$/, ''), key };
}

function readLocalFeaturedJobs() {
  try {
    const filePath = path.join(process.cwd(), 'backend', 'data', 'featured_jobs.json');
    if (!fs.existsSync(filePath)) return [];
    const raw = fs.readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function checkFreePlanUsage({ ruc, companyEmail, communicationEmail }) {
  const candidates = [companyEmail, communicationEmail]
    .map((e) => String(e || '').trim().toLowerCase())
    .filter(Boolean);
  const candidateDomains = [...new Set(
    candidates
      .map((e) => extractEmailDomain(e))
      .filter((d) => isCorporateEmailDomain(d))
  )];

  // 1. Revisar catálogo estático existente (featured_jobs.json)
  const localFeatured = readLocalFeaturedJobs();
  for (const job of localFeatured) {
    const existingPlan = String(job.plan || (job.tags || []).join(' ')).toLowerCase();
    const wasFree = existingPlan === 'free' || existingPlan.includes('gratis');
    if (!wasFree) continue;

    const jobRuc = normalizeRuc(job.ruc);
    const jobEmails = [
      String(job.companyEmail || '').trim().toLowerCase(),
      String(job.employer_email || '').trim().toLowerCase(),
      String(job.communicationEmail || '').trim().toLowerCase()
    ].filter(Boolean);
    const jobDomains = jobEmails.map((e) => extractEmailDomain(e)).filter(Boolean);

    if (ruc && jobRuc && ruc === jobRuc) {
      return { used: true, reason: 'ruc', source: 'featured_jobs' };
    }
    if (candidateDomains.some((d) => jobDomains.includes(d))) {
      return { used: true, reason: 'corporate_domain', source: 'featured_jobs' };
    }
    if (candidates.some((e) => jobEmails.includes(e))) {
      return { used: true, reason: 'email', source: 'featured_jobs' };
    }
  }

  // 2. Revisar Upstash Redis / Vercel KV si está configurado
  const kv = getUpstashConfig();
  if (kv) {
    try {
      const checks = [];
      if (ruc) checks.push(fetch(`${kv.url}/get/${encodeURIComponent(`vakania_free_ruc:${ruc}`)}`, { headers: { Authorization: `Bearer ${kv.token}` } }));
      for (const dom of candidateDomains) {
        checks.push(fetch(`${kv.url}/get/${encodeURIComponent(`vakania_free_domain:${dom}`)}`, { headers: { Authorization: `Bearer ${kv.token}` } }));
      }
      const results = await Promise.all(checks);
      for (const r of results) {
        if (!r.ok) continue;
        const data = await r.json();
        if (data?.result) return { used: true, reason: 'kv_record', source: 'upstash' };
      }
    } catch {
      // Continuar sin bloquear si KV falla temporalmente
    }
  }

  // 3. Revisar Supabase si está configurado
  const sb = getSupabaseConfig();
  if (sb) {
    try {
      const filters = [];
      if (ruc) filters.push(`ruc.eq.${encodeURIComponent(ruc)}`);
      for (const dom of candidateDomains) {
        filters.push(`company_email.ilike.%40${encodeURIComponent(dom)}`);
      }
      if (filters.length > 0) {
        const res = await fetch(
          `${sb.url}/rest/v1/direct_publications?plan=eq.free&or=(${filters.join(',')})&select=id&limit=1`,
          {
            headers: {
              apikey: sb.key,
              Authorization: `Bearer ${sb.key}`
            }
          }
        );
        if (res.ok) {
          const rows = await res.json();
          if (Array.isArray(rows) && rows.length > 0) {
            return { used: true, reason: 'supabase_record', source: 'supabase' };
          }
        }
      }
    } catch {
      // Continuar sin bloquear si tabla aún no existe
    }
  }

  return { used: false, reason: null, source: null };
}

/**
 * Construye enlaces mailto prellenados para aprobar (con enlace directo y fechas) o reportar error de pago.
 */
export function buildAdminStatusMailtos({
  toEmail,
  referenceCode,
  jobId = '',
  companyName = '',
  title = '',
  planLabel = '',
  startDate = '',
  endDate = '',
  applicationChannel = '',
  amountPen = 0,
  resumeUrl = ''
}) {
  if (!toEmail) return { approveMailto: '', paymentErrorMailto: '' };
  const safeUrl = jobId ? `https://vakania.com/?id=${encodeURIComponent(jobId)}` : 'https://vakania.com/';
  const cleanAppDisplay = String(applicationChannel || '').replace(/^mailto:/i, '').split('?')[0] || toEmail;

  const approveSubject = `Pago aprobado y vacante publicada en Vakania (${referenceCode}) — ${title || 'Tu aviso'}`;
  const approveBody = [
    `Hola${companyName ? ` equipo de ${companyName}` : ''}:`,
    '',
    'Confirmamos que tu pago fue aprobado y tu vacante ya está publicada en Vakania.',
    '',
    'DETALLE DEL PLAN CONTRATADO:',
    `- Código de referencia: ${referenceCode}`,
    `- Cargo publicado: ${title || '-'}`,
    `- Plan: ${planLabel || '-'}${amountPen ? ` (S/${amountPen} PEN)` : ''}`,
    startDate ? `- Fecha de inicio: ${startDate}` : null,
    endDate ? `- Fecha de fin / cierre: ${endDate}` : null,
    `- Enlace directo a tu vacante: ${safeUrl}`,
    '',
    '¿CÓMO FUNCIONA AHORA?',
    `Los postulantes enviarán su CV directamente al correo o enlace que registraste: ${cleanAppDisplay}. Nosotros no retenemos currículums ni cobramos comisiones.`,
    '',
    'Gracias por confiar en Vakania · Bolsa de Empleos en Perú',
    'https://vakania.com/ | contacto@vakania.com'
  ].filter((l) => l !== null).join('\n');

  const errorSubject = `Error en verificación de pago Yape (${referenceCode}) — Vakania`;
  const errorBody = [
    `Hola${companyName ? ` equipo de ${companyName}` : ''}:`,
    '',
    `Revisamos la constancia enviada para "${title || '-'}" (código ${referenceCode}${amountPen ? `, S/${amountPen} PEN` : ''}), pero no pudimos confirmar el ingreso en nuestra cuenta Yape.`,
    '',
    'Por favor verifica:',
    `1. Que la transferencia de S/${amountPen || 0} PEN se haya concretado al titular Michel E. Rodriguez V.`,
    '2. Que la captura adjunta muestre de forma clara monto, fecha y número de operación.',
    '',
    resumeUrl
      ? `Vuelve a subir tu comprobante correcto desde este enlace directo:\n${resumeUrl}`
      : 'Responde este correo adjuntando el comprobante correcto para poder activar tu aviso.',
    '',
    'Equipo Vakania · contacto@vakania.com'
  ].join('\n');

  return {
    approveMailto: `mailto:${toEmail}?subject=${encodeURIComponent(approveSubject)}&body=${encodeURIComponent(approveBody)}`,
    paymentErrorMailto: `mailto:${toEmail}?subject=${encodeURIComponent(errorSubject)}&body=${encodeURIComponent(errorBody)}`
  };
}

export async function persistDirectPublication(record) {
  const result = { persisted: false, backend: 'email_only' };
  const sb = getSupabaseConfig();
  if (sb) {
    try {
      const row = {
        id: record.id,
        source_type: record.sourceType,
        source_name: record.sourceName,
        company_name: record.companyName,
        ruc: record.ruc,
        company_email: record.companyEmail,
        contact_name: record.contactName,
        contact_phone: record.contactPhone,
        title: record.title,
        location: record.location,
        category: record.category,
        modality: record.modality,
        salary: record.salary,
        application_url: record.applicationUrl,
        description: record.description,
        requirements: record.requirements,
        closing_date: record.closingDate,
        plan: record.plan,
        status: record.status,
        published_at: record.publishedAt,
        expires_at: record.expiresAt,
        priority_until: record.priorityUntil,
        is_featured: record.isFeatured,
        is_verified: record.isVerified,
        clicks_to_apply: record.clicksToApply,
        created_at: record.createdAt,
        updated_at: record.updatedAt
      };
      const res = await fetch(`${sb.url}/rest/v1/direct_publications`, {
        method: 'POST',
        headers: {
          apikey: sb.key,
          Authorization: `Bearer ${sb.key}`,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal'
        },
        body: JSON.stringify(row)
      });
      if (res.ok) {
        result.persisted = true;
        result.backend = 'supabase';
      }
    } catch {
      // Fallback limpio a notificación editorial por correo
    }
  }

  const kv = getUpstashConfig();
  if (kv) {
    try {
      const headers = { Authorization: `Bearer ${kv.token}` };
      await fetch(`${kv.url}/set/${encodeURIComponent(`vakania_pub:${record.id}`)}/${encodeURIComponent(JSON.stringify(record))}`, { method: 'POST', headers });
      if (record.plan === 'free') {
        if (record.ruc) await fetch(`${kv.url}/set/${encodeURIComponent(`vakania_free_ruc:${record.ruc}`)}/${encodeURIComponent(record.id)}`, { method: 'POST', headers });
        const dom = extractEmailDomain(record.companyEmail);
        if (isCorporateEmailDomain(dom)) {
          await fetch(`${kv.url}/set/${encodeURIComponent(`vakania_free_domain:${dom}`)}/${encodeURIComponent(record.id)}`, { method: 'POST', headers });
        }
      }
      if (!result.persisted) {
        result.persisted = true;
        result.backend = 'upstash';
      }
    } catch {
      // No bloquear respuesta si KV falla
    }
  }

  return result;
}

const DIRECT_EMAIL_REGEX = /(?<![a-zA-Z0-9._%+-])[a-zA-Z0-9._%+-]+(?:[ \t]*@[ \t]*|[ \t]*(?:\(|\[)[ \t]*(?:arroba|at)[ \t]*(?:\)|\])[ \t]*|[ \t]+arroba[ \t]+)[a-zA-Z0-9-]+(?:[ \t]*(?:\.|[ \t]+(?:punto|dot)[ \t]+)[ \t]*[a-zA-Z0-9-]{2,})+/gi;
const WHATSAPP_URL_REGEX = /(?:https?:\/\/)?(?:www\.)?(?:wa\.me|api\.whatsapp\.com\/send|chat\.whatsapp\.com)[^\s<>)]*/gi;
const LABELED_PHONE_REGEX = /((?:tel[eé]fonos?|telf\.?|tel\.?|cel(?:ular)?\.?|whatsapp|wsp|wasap|wpp|fono|central(?:[ \t]+telef[oó]nica)?|llamar(?:[ \t]+al)?|comun[ií]cate(?:[ \t]+al)?)[ \t]*[:.#-]?[ \t]*)(\+?\d(?:[ \t().-]*\d){6,14})(?!\d)/gi;
const INTL_PHONE_REGEX = /(?<!\d)(?:\+\d{1,3}|00\d{1,3}|\(\s*\+?51\s*\))(?:[ \t().-]*\d){7,12}(?!\d)/g;
const PERU_MOBILE_REGEX = /(?<![\d.,/S$])9(?:[ \t.-]*\d){8,11}(?!\d)/g;
const PERU_LANDLINE_REGEX = /(?<![\d.,/])(?:\([ \t]*0\d{1,2}[ \t]*\)|0[1-9]\d?)[ \t.-]*\d{3}[ \t.-]*\d{3,4}(?!\d)/g;

const toAsterisks = (str) => '*'.repeat(Math.max(str.length, 4));

export function maskDirectContactInfo(value) {
  const original = String(value ?? '');
  if (!original) return { text: '', redacted: false };

  const next = original
    .replace(WHATSAPP_URL_REGEX, (m) => toAsterisks(m))
    .replace(DIRECT_EMAIL_REGEX, (m) => toAsterisks(m))
    .replace(LABELED_PHONE_REGEX, (_, prefix, num) => `${prefix}${toAsterisks(num)}`)
    .replace(INTL_PHONE_REGEX, (m) => toAsterisks(m))
    .replace(PERU_MOBILE_REGEX, (m) => toAsterisks(m))
    .replace(PERU_LANDLINE_REGEX, (m) => toAsterisks(m));

  return { text: next, redacted: next !== original };
}
