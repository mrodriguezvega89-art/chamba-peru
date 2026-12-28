// Helpers compartidos para publicaciones directas de empresas en Vakania
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { sendViaBrevo, escapeHtml } from './_brevo.js';
import { sha256Hex } from './_audit.js';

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
    pricePen: 12,
    durationDays: 15,
    priorityHours: 0,
    slots: 3,
    isFeatured: false,
    badgeLabel: null,
    scopeNote: 'Incluye 3 vacantes × 15 días en listado normal (S/4 c/u · ahorras S/3)'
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

export function getPaymentInstructions(planConfig, referenceCode, overridePricePen = null) {
  const finalAmountPen = Number.isFinite(Number(overridePricePen)) && overridePricePen !== null
    ? Number(overridePricePen)
    : planConfig.pricePen;
  const yapeNumber = process.env.PAYMENT_YAPE_NUMBER || process.env.VITE_PAYMENT_YAPE_NUMBER || '';
  const plinNumber = process.env.PAYMENT_PLIN_NUMBER || process.env.VITE_PAYMENT_PLIN_NUMBER || '';
  const holderName = process.env.PAYMENT_HOLDER_NAME || process.env.VITE_PAYMENT_HOLDER_NAME || 'Michel E. Rodriguez V.';
  const contactEmail = process.env.PAYMENT_CONFIRM_EMAIL || process.env.ADMIN_EMAIL || 'contacto@vakania.com';
  const whatsappNumber = process.env.PAYMENT_WHATSAPP_NUMBER || '';
  const qrImageUrl = process.env.PAYMENT_QR_URL || '/yape-qr.jpg';

  return {
    gatewayConfigured: hasConfiguredPaymentGateway(),
    currency: 'PEN',
    amountPen: finalAmountPen,
    referenceCode,
    channelsConfigured: Boolean(qrImageUrl || yapeNumber || plinNumber),
    qrImageUrl: qrImageUrl || null,
    yapeNumber: yapeNumber || null,
    plinNumber: plinNumber || null,
    holderName,
    contactEmail,
    whatsappNumber: whatsappNumber || null,
    instructionsText: `Escanea el QR de Yape (titular ${holderName}) por S/${finalAmountPen} indicando el código ${referenceCode} y envía la constancia al correo ${contactEmail}. Tu vacante se activará tras validar el abono y completar la revisión editorial.`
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

export async function checkFreePlanUsage({
  ruc,
  companyEmail,
  communicationEmail,
  deviceId = '',
  deviceHardwareSig = '',
  ip = '',
  freeCookieMatched = false,
  localFreeClaimed = false
}) {
  if (freeCookieMatched) {
    return { used: true, reason: 'device_cookie', source: 'http_cookie' };
  }
  if (localFreeClaimed) {
    return { used: true, reason: 'device_token', source: 'local_storage' };
  }

  const candidates = [companyEmail, communicationEmail]
    .map((e) => String(e || '').trim().toLowerCase())
    .filter(Boolean);
  const uniqueCandidates = [...new Set(candidates)];
  const candidateDomains = [...new Set(
    uniqueCandidates
      .map((e) => extractEmailDomain(e))
      .filter((d) => isCorporateEmailDomain(d))
  )];
  const cleanIp = String(ip || '').trim();
  const cleanDeviceId = String(deviceId || '').trim();
  const cleanHwSig = String(deviceHardwareSig || '').trim();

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
    if (uniqueCandidates.some((e) => jobEmails.includes(e))) {
      return { used: true, reason: 'email', source: 'featured_jobs' };
    }
  }

  // 2. Revisar Upstash Redis / Vercel KV (RUC, dominio corporativo, correo exacto, token de dispositivo, huella hardware e IP)
  const kv = getUpstashConfig();
  if (kv) {
    try {
      const keyedChecks = [];
      if (ruc) keyedChecks.push({ key: `vakania_free_ruc:${ruc}`, reason: 'ruc' });
      for (const dom of candidateDomains) {
        keyedChecks.push({ key: `vakania_free_domain:${dom}`, reason: 'corporate_domain' });
      }
      for (const cand of uniqueCandidates) {
        keyedChecks.push({ key: `vakania_free_email:${sha256Hex(cand)}`, reason: 'email' });
      }
      if (cleanDeviceId) {
        keyedChecks.push({ key: `vakania_free_dev:${cleanDeviceId}`, reason: 'device_token' });
      }
      if (cleanHwSig) {
        keyedChecks.push({ key: `vakania_free_fp:${cleanHwSig}`, reason: 'device_fingerprint' });
      }
      if (cleanIp && cleanHwSig) {
        keyedChecks.push({ key: `vakania_free_ipfp:${sha256Hex(`${cleanIp}|${cleanHwSig}`)}`, reason: 'device_fingerprint' });
      }
      if (cleanIp) {
        keyedChecks.push({ key: `vakania_free_ip:${sha256Hex(cleanIp)}`, reason: 'network_ip' });
      }

      const responses = await Promise.all(
        keyedChecks.map((item) =>
          fetch(`${kv.url}/get/${encodeURIComponent(item.key)}`, {
            headers: { Authorization: `Bearer ${kv.token}` }
          }).then(async (res) => {
            if (!res.ok) return null;
            const json = await res.json().catch(() => null);
            return json?.result ? item.reason : null;
          }).catch(() => null)
        )
      );
      const matchedReason = responses.find(Boolean);
      if (matchedReason) {
        return { used: true, reason: matchedReason, source: 'upstash' };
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
      for (const cand of uniqueCandidates) {
        filters.push(`company_email.eq.${encodeURIComponent(cand)}`);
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
      const storedRecord = {
        ...record,
        createdAt: record.createdAt || new Date().toISOString()
      };
      const okSet = await upstashCmd(kv, 'SET', `vakania_pub:${record.id}`, JSON.stringify(storedRecord));
      if (record.referenceCode) {
        await upstashCmd(kv, 'SET', `vakania_ref:${String(record.referenceCode).toUpperCase()}`, record.id);
      }
      if (record.status !== 'active') {
        await upstashCmd(kv, 'SADD', 'vakania_pending_ids', record.id);
      }
      if (record.plan === 'free') {
        const freeLocks = [];
        if (record.ruc) freeLocks.push([`vakania_free_ruc:${record.ruc}`, 0]);
        for (const emailField of [record.companyEmail, record.communicationEmail]) {
          const cleanMail = String(emailField || '').trim().toLowerCase();
          if (!cleanMail) continue;
          freeLocks.push([`vakania_free_email:${sha256Hex(cleanMail)}`, 0]);
          const dom = extractEmailDomain(cleanMail);
          if (isCorporateEmailDomain(dom)) {
            freeLocks.push([`vakania_free_domain:${dom}`, 0]);
          }
        }
        if (record.deviceId) freeLocks.push([`vakania_free_dev:${record.deviceId}`, 15552000]);
        if (record.deviceHardwareSig) freeLocks.push([`vakania_free_fp:${record.deviceHardwareSig}`, 15552000]);
        if (record.ipFpHash) freeLocks.push([`vakania_free_ipfp:${record.ipFpHash}`, 15552000]);
        if (record.ipHash) freeLocks.push([`vakania_free_ip:${record.ipHash}`, 2592000]);

        await Promise.all(
          freeLocks.map(([lockKey, ttlSec]) =>
            ttlSec > 0
              ? upstashCmd(kv, 'SET', lockKey, record.id, 'EX', String(ttlSec))
              : upstashCmd(kv, 'SET', lockKey, record.id)
          )
        );
      }
      if (okSet && !result.persisted) {
        result.persisted = true;
        result.backend = 'upstash';
      }
    } catch {
      // No bloquear respuesta si KV falla
    }
  }

  return result;
}

async function upstashCmd(kv, ...args) {
  if (!kv) return null;
  const res = await fetch(kv.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${kv.token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(args)
  });
  if (!res.ok) return null;
  const data = await res.json().catch(() => null);
  return data?.result ?? null;
}

export function getAdminActionSecret() {
  return String(
    process.env.ADMIN_ACTION_SECRET ||
    process.env.ADMIN_STATS_TOKEN ||
    process.env.GITHUB_TOKEN ||
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    process.env.KV_REST_API_TOKEN ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    ''
  ).trim();
}

export function signAdminAction({ action, ref = '', jobId = '', ts }) {
  const secret = getAdminActionSecret();
  if (!secret) return '';
  const payload = `${String(action || '')}|${String(ref || '').toUpperCase()}|${String(jobId || '')}|${String(ts || '')}`;
  return crypto.createHmac('sha256', secret).update(payload).digest('hex');
}

export function verifyAdminAction({ action, ref = '', jobId = '', ts, sig }) {
  const secret = getAdminActionSecret();
  if (!secret || !sig || !ts) return { ok: false, reason: 'missing_secret_or_signature' };
  const tsNum = Number(ts);
  if (!Number.isFinite(tsNum) || Math.abs(Date.now() - tsNum) > 30 * 86400 * 1000) {
    return { ok: false, reason: 'expired' };
  }
  const expected = signAdminAction({ action, ref, jobId, ts: String(ts) });
  const a = Buffer.from(String(sig), 'utf8');
  const b = Buffer.from(String(expected), 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, reason: 'invalid_signature' };
  }
  return { ok: true };
}

export function buildAdminActionUrls({ referenceCode, jobId = '', pricePen = 0 }) {
  const secret = getAdminActionSecret();
  if (!secret || !referenceCode) return null;
  const ts = String(Date.now());
  const cleanRef = String(referenceCode).trim().toUpperCase();
  const cleanId = String(jobId || '').trim();
  const makeUrl = (action) => {
    const sig = signAdminAction({ action, ref: cleanRef, jobId: cleanId, ts });
    const params = new URLSearchParams({ action, ref: cleanRef, id: cleanId, ts, sig });
    return `https://vakania.com/api/admin-action?${params.toString()}`;
  };
  return {
    approveUrl: makeUrl('approve'),
    paymentErrorUrl: Number(pricePen) > 0 ? makeUrl('payment_error') : null,
    rejectUrl: makeUrl('reject')
  };
}

export function renderAdminQuickActionsHtml({
  adminActionUrls,
  approveMailto = '',
  paymentErrorMailto = '',
  notifyEmail = '',
  pricePen = 0
}) {
  if (!adminActionUrls && !notifyEmail) return '';
  if (adminActionUrls) {
    return `
      <div style="background: #f0fdf4; border: 1px solid #86efac; border-radius: 10px; padding: 14px 16px; margin-bottom: 16px;">
        <p style="margin: 0 0 10px; font-size: 12.5px; font-weight: 700; color: #064e3b;">Acciones en 1 clic (publica en vakania.com y notifica automáticamente):</p>
        <a href="${escapeHtml(adminActionUrls.approveUrl)}" style="display: inline-block; margin: 0 8px 8px 0; background: #0b6b5c; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 12.5px; padding: 10px 16px; border-radius: 8px;">
          ✓ Aprobar, publicar y avisar →
        </a>
        ${adminActionUrls.paymentErrorUrl ? `<a href="${escapeHtml(adminActionUrls.paymentErrorUrl)}" style="display: inline-block; margin: 0 8px 8px 0; background: #b91c1c; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 12.5px; padding: 10px 14px; border-radius: 8px;">
          ✕ Enviar error de pago →
        </a>` : ''}
        <a href="${escapeHtml(adminActionUrls.rejectUrl)}" style="display: inline-block; margin: 0 0 8px; background: #475569; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 12px; padding: 10px 12px; border-radius: 8px;">
          Rechazar aviso
        </a>
        ${notifyEmail && approveMailto ? `<p style="margin: 6px 0 0; font-size: 11px; color: #475569;">O si prefieres redactar correo manual: <a href="${escapeHtml(approveMailto)}">Aprobar por correo</a>${Number(pricePen) > 0 && paymentErrorMailto ? ` · <a href="${escapeHtml(paymentErrorMailto)}">Error por correo</a>` : ''}</p>` : ''}
      </div>
    `;
  }

  return `
    <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 10px; padding: 12px 14px; margin-bottom: 16px;">
      <p style="margin: 0 0 8px; font-size: 12px; font-weight: 700; color: #102a4c;">Respuestas rápidas al solicitante (${escapeHtml(notifyEmail)}):</p>
      <a href="${escapeHtml(approveMailto)}" style="display: inline-block; margin: 0 8px 6px 0; background: #0b6b5c; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 12px; padding: 8px 13px; border-radius: 8px;">
        ✓ Aprobar y avisar publicación →
      </a>
      ${Number(pricePen) > 0 && paymentErrorMailto ? `<a href="${escapeHtml(paymentErrorMailto)}" style="display: inline-block; margin: 0 0 6px; background: #b91c1c; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 12px; padding: 8px 13px; border-radius: 8px;">
        ✕ Enviar error de pago →
      </a>` : ''}
    </div>
  `;
}

function mapSupabaseRowToRecord(row) {
  if (!row) return null;
  return {
    id: row.id,
    referenceCode: row.reference_code || `VK-${String(row.id || '').slice(0, 8).toUpperCase()}`,
    sourceType: row.source_type || 'direct',
    sourceName: row.source_name || 'Publicada directamente en Vakania',
    companyName: row.company_name,
    ruc: row.ruc || null,
    companyEmail: row.company_email || '',
    communicationEmail: row.communication_email || row.company_email || '',
    contactName: row.contact_name || row.company_name,
    contactPhone: row.contact_phone || null,
    title: row.title,
    location: row.location || 'Lima',
    category: row.category || 'Empresas Privadas Perú',
    modality: row.modality || 'Tiempo Completo',
    salary: row.salary || null,
    applicationUrl: row.application_url || '',
    description: row.description || '',
    requirements: row.requirements || '',
    closingDate: row.closing_date || null,
    plan: row.plan || 'basic',
    status: row.status || 'pending_review',
    publishedAt: row.published_at || null,
    expiresAt: row.expires_at || null,
    priorityUntil: row.priority_until || null,
    isFeatured: Boolean(row.is_featured),
    isVerified: Boolean(row.is_verified),
    clicksToApply: Number(row.clicks_to_apply || 0),
    createdAt: row.created_at || null,
    updatedAt: row.updated_at || null
  };
}

export async function loadPublicationByRefOrId({ jobId = '', referenceCode = '' }) {
  const cleanId = String(jobId || '').trim();
  const cleanRef = String(referenceCode || '').trim().toUpperCase();
  const kv = getUpstashConfig();
  if (kv) {
    try {
      let targetId = cleanId;
      if (!targetId && cleanRef) {
        targetId = (await upstashCmd(kv, 'GET', `vakania_ref:${cleanRef}`)) || '';
      }
      if (targetId) {
        const raw = await upstashCmd(kv, 'GET', `vakania_pub:${targetId}`);
        if (raw) {
          const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
          if (parsed && parsed.id) return { record: parsed, backend: 'upstash' };
        }
      }
    } catch {
      // Continuar a Supabase
    }
  }

  const sb = getSupabaseConfig();
  if (sb && cleanId) {
    try {
      const res = await fetch(`${sb.url}/rest/v1/direct_publications?id=eq.${encodeURIComponent(cleanId)}&limit=1`, {
        headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}` }
      });
      if (res.ok) {
        const rows = await res.json();
        if (Array.isArray(rows) && rows[0]) {
          return { record: mapSupabaseRowToRecord(rows[0]), backend: 'supabase' };
        }
      }
    } catch {
      // Fallback
    }
  }

  return { record: null, backend: null };
}

export async function markProofReceivedInStorage({ referenceCode, jobId = '', operationNumber = '', fileName = '' }) {
  const { record } = await loadPublicationByRefOrId({ jobId, referenceCode });
  if (!record) return false;
  const updated = {
    ...record,
    proofOperationNumber: operationNumber || record.proofOperationNumber || '',
    proofFileName: fileName || record.proofFileName || '',
    proofReceivedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  const kv = getUpstashConfig();
  if (kv) {
    await upstashCmd(kv, 'SET', `vakania_pub:${updated.id}`, JSON.stringify(updated));
    return true;
  }
  return false;
}

export function formatPublicationForBoard(record) {
  const safeDesc = maskDirectContactInfo(record.description || '').text;
  const safeReq = maskDirectContactInfo(record.requirements || '').text;
  const planConfig = resolvePlan(record.plan) || PLAN_CATALOG.basic;
  const isFeatured = record.plan === 'featured';
  const appUrl = record.applicationUrl || record.apply_url || '';
  const hasEmailApply = appUrl.startsWith('mailto:') || (!/^https?:\/\//i.test(appUrl) && Boolean(record.companyEmail || record.employer_email));
  const cleanEmail = record.companyEmail || record.employer_email || '';
  const publishedDate = (record.publishedAt || new Date().toISOString()).slice(0, 10);
  const expiresDate = (record.closingDate || record.expiresAt || '').slice(0, 10);

  return {
    ...record,
    sourceType: 'direct',
    sourceName: 'Publicada directamente en Vakania',
    source: 'Publicada directamente en Vakania',
    company: record.companyName || record.company,
    companyName: record.companyName || record.company,
    sector: record.category || record.sector || 'Empresas Privadas Perú',
    category: record.category || record.sector || 'Empresas Privadas Perú',
    contract_type: record.modality || record.contract_type || 'Tiempo Completo',
    modality: record.modality || record.contract_type || 'Tiempo Completo',
    description: safeDesc,
    requirements: safeReq,
    responsibilities: safeDesc,
    applicationUrl: appUrl || (cleanEmail ? `mailto:${cleanEmail}?subject=${encodeURIComponent(`Postulación para ${record.title} — Vakania`)}` : ''),
    apply_url: appUrl || (cleanEmail ? `mailto:${cleanEmail}?subject=${encodeURIComponent(`Postulación para ${record.title} — Vakania`)}` : ''),
    employer_email: cleanEmail,
    is_direct_apply: hasEmailApply,
    published_at: publishedDate,
    expires_at: expiresDate,
    is_active: record.status === 'active',
    is_directory: false,
    isFeatured,
    is_featured: isFeatured,
    isVerified: Boolean(record.isVerified),
    tags: [
      isFeatured ? 'Destacada' : planConfig.id === 'priority' ? 'Prioritaria' : null,
      record.isVerified ? 'Verificada' : null,
      record.category || 'Empresas Privadas Perú',
      hasEmailApply ? 'Postulación Directa con CV' : null
    ].filter(Boolean)
  };
}

export async function activateDirectPublicationInStorage(record) {
  const now = new Date();
  const planConfig = resolvePlan(record.plan) || PLAN_CATALOG.basic;
  const dates = computeLifecycleDates(planConfig, now);
  const explicitCloseIso = /^\d{4}-\d{2}-\d{2}/.test(String(record.closingDate || ''))
    ? String(record.closingDate)
    : null;
  const finalExpiresAt =
    explicitCloseIso && explicitCloseIso.slice(0, 10) >= dates.publishedAt.slice(0, 10)
      ? explicitCloseIso
      : dates.expiresAt;

  const updated = formatPublicationForBoard({
    ...record,
    status: 'active',
    publishedAt: dates.publishedAt,
    expiresAt: finalExpiresAt,
    closingDate: finalExpiresAt,
    priorityUntil: dates.priorityUntil,
    isFeatured: planConfig.id === 'featured',
    isVerified: true,
    updatedAt: now.toISOString()
  });

  const savedTo = [];
  const kv = getUpstashConfig();
  if (kv) {
    const okSet = await upstashCmd(kv, 'SET', `vakania_pub:${updated.id}`, JSON.stringify(updated));
    await upstashCmd(kv, 'SADD', 'vakania_active_direct_ids', updated.id);
    await upstashCmd(kv, 'SREM', 'vakania_pending_ids', updated.id);
    if (updated.referenceCode) {
      await upstashCmd(kv, 'SET', `vakania_ref:${String(updated.referenceCode).toUpperCase()}`, updated.id);
    }
    if (okSet) savedTo.push('upstash');
  }

  const sb = getSupabaseConfig();
  if (sb) {
    try {
      const res = await fetch(`${sb.url}/rest/v1/direct_publications?id=eq.${encodeURIComponent(updated.id)}`, {
        method: 'PATCH',
        headers: {
          apikey: sb.key,
          Authorization: `Bearer ${sb.key}`,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal'
        },
        body: JSON.stringify({
          status: 'active',
          published_at: updated.publishedAt,
          expires_at: updated.expiresAt,
          priority_until: updated.priorityUntil,
          is_featured: updated.isFeatured,
          is_verified: true,
          updated_at: updated.updatedAt
        })
      });
      if (res.ok) savedTo.push('supabase');
    } catch {
      // Ignorar fallo secundario
    }
  }

  const ghRes = await syncApprovedJobToGitHub(updated);
  if (ghRes.ok) savedTo.push('github');

  return { updated, savedTo };
}

export async function rejectDirectPublicationInStorage(record) {
  const nowIso = new Date().toISOString();
  const updated = { ...record, status: 'rejected', is_active: false, updatedAt: nowIso };
  const kv = getUpstashConfig();
  if (kv) {
    await upstashCmd(kv, 'SET', `vakania_pub:${updated.id}`, JSON.stringify(updated));
    await upstashCmd(kv, 'SREM', 'vakania_active_direct_ids', updated.id);
    await upstashCmd(kv, 'SREM', 'vakania_pending_ids', updated.id);
  }
  const sb = getSupabaseConfig();
  if (sb) {
    await fetch(`${sb.url}/rest/v1/direct_publications?id=eq.${encodeURIComponent(updated.id)}`, {
      method: 'PATCH',
      headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'rejected', updated_at: nowIso })
    }).catch(() => null);
  }
  return updated;
}

export async function listActiveDirectPublicationsFromStorage() {
  const nowIso = new Date().toISOString();
  const kv = getUpstashConfig();
  if (kv) {
    try {
      const ids = await upstashCmd(kv, 'SMEMBERS', 'vakania_active_direct_ids');
      if (Array.isArray(ids) && ids.length > 0) {
        const keys = ids.map((id) => `vakania_pub:${id}`);
        const rawList = await upstashCmd(kv, 'MGET', ...keys);
        const jobs = [];
        for (const item of rawList || []) {
          if (!item) continue;
          const rec = typeof item === 'string' ? JSON.parse(item) : item;
          if (!rec || rec.status !== 'active') continue;
          if (rec.expiresAt && rec.expiresAt < nowIso) continue;
          jobs.push(formatPublicationForBoard(rec));
        }
        return jobs;
      }
      return [];
    } catch {
      // Fallback a Supabase
    }
  }

  const sb = getSupabaseConfig();
  if (sb) {
    try {
      const res = await fetch(`${sb.url}/rest/v1/direct_publications?status=eq.active&order=published_at.desc&limit=50`, {
        headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}` }
      });
      if (res.ok) {
        const rows = await res.json();
        return (rows || [])
          .map(mapSupabaseRowToRecord)
          .filter((r) => r && (!r.expiresAt || r.expiresAt >= nowIso))
          .map(formatPublicationForBoard);
      }
    } catch {
      // Sin almacenamiento remoto activo
    }
  }
  return [];
}

export async function syncApprovedJobToGitHub(activeJob) {
  const token = String(process.env.GITHUB_TOKEN || '').trim();
  const repo = String(process.env.GITHUB_REPO || 'mrodriguezvega89-art/chamba-peru').trim();
  const branch = String(process.env.GITHUB_BRANCH || 'main').trim();
  if (!token) return { ok: false, skipped: true };

  const ghHeaders = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'User-Agent': 'vakania-admin-action',
    'X-GitHub-Api-Version': '2022-11-28'
  };

  try {
    const [refRes, featRes, jobsRes] = await Promise.all([
      fetch(`https://api.github.com/repos/${repo}/git/ref/heads/${branch}`, { headers: ghHeaders }),
      fetch(`https://api.github.com/repos/${repo}/contents/backend/data/featured_jobs.json?ref=${branch}`, { headers: ghHeaders }),
      fetch(`https://api.github.com/repos/${repo}/contents/web/public/data/jobs.json?ref=${branch}`, { headers: ghHeaders })
    ]);
    if (!refRes.ok || !featRes.ok) return { ok: false, status: featRes.status };

    const refData = await refRes.json();
    const headCommitSha = refData.object.sha;
    const commitRes = await fetch(`https://api.github.com/repos/${repo}/git/commits/${headCommitSha}`, { headers: ghHeaders });
    if (!commitRes.ok) return { ok: false, status: commitRes.status };
    const commitData = await commitRes.json();
    const baseTreeSha = commitData.tree.sha;

    const featFile = await featRes.json();
    const featList = JSON.parse(Buffer.from(featFile.content, 'base64').toString('utf8'));
    const nextFeatured = [activeJob, ...(Array.isArray(featList) ? featList.filter((j) => j.id !== activeJob.id) : [])];

    const treeItems = [];
    const createBlob = async (contentStr) => {
      const bRes = await fetch(`https://api.github.com/repos/${repo}/git/blobs`, {
        method: 'POST',
        headers: { ...ghHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: contentStr, encoding: 'utf-8' })
      });
      if (!bRes.ok) return null;
      const bData = await bRes.json();
      return bData.sha;
    };

    const featBlobSha = await createBlob(`${JSON.stringify(nextFeatured, null, 2)}\n`);
    if (!featBlobSha) return { ok: false };
    treeItems.push({ path: 'backend/data/featured_jobs.json', mode: '100644', type: 'blob', sha: featBlobSha });

    if (jobsRes.ok) {
      const jobsFile = await jobsRes.json();
      let rawJobsStr = '';
      if (jobsFile.content) {
        rawJobsStr = Buffer.from(jobsFile.content, 'base64').toString('utf8');
      } else if (jobsFile.download_url) {
        const dl = await fetch(jobsFile.download_url, { headers: ghHeaders });
        if (dl.ok) rawJobsStr = await dl.text();
      }
      if (rawJobsStr) {
        const jobsPayload = JSON.parse(rawJobsStr);
        const existingJobs = Array.isArray(jobsPayload.jobs) ? jobsPayload.jobs : [];
        jobsPayload.jobs = [activeJob, ...existingJobs.filter((j) => j.id !== activeJob.id)];
        if (jobsPayload.metadata) {
          jobsPayload.metadata.last_updated = new Date().toISOString();
          jobsPayload.metadata.total_active = jobsPayload.jobs.length;
        }
        const jobsBlobSha = await createBlob(JSON.stringify(jobsPayload, null, 2));
        if (jobsBlobSha) {
          treeItems.push({ path: 'web/public/data/jobs.json', mode: '100644', type: 'blob', sha: jobsBlobSha });
        }
      }
    }

    const newTreeRes = await fetch(`https://api.github.com/repos/${repo}/git/trees`, {
      method: 'POST',
      headers: { ...ghHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ base_tree: baseTreeSha, tree: treeItems })
    });
    if (!newTreeRes.ok) return { ok: false, status: newTreeRes.status };
    const newTree = await newTreeRes.json();

    const newCommitRes = await fetch(`https://api.github.com/repos/${repo}/git/commits`, {
      method: 'POST',
      headers: { ...ghHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: `chore(publish): aprobar y publicar ${activeJob.title} (${activeJob.referenceCode || activeJob.id})`,
        tree: newTree.sha,
        parents: [headCommitSha]
      })
    });
    if (!newCommitRes.ok) return { ok: false, status: newCommitRes.status };
    const newCommit = await newCommitRes.json();

    const updRefRes = await fetch(`https://api.github.com/repos/${repo}/git/refs/heads/${branch}`, {
      method: 'PATCH',
      headers: { ...ghHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ sha: newCommit.sha })
    });
    return { ok: updRefRes.ok, sha: newCommit.sha };
  } catch (err) {
    return { ok: false, error: err?.message || 'github_sync_error' };
  }
}

export async function sendApprovalNotificationEmail(record) {
  const toEmail = record.communicationEmail || record.companyEmail;
  if (!toEmail) return { ok: false, reason: 'missing_email' };
  const planConfig = resolvePlan(record.plan) || PLAN_CATALOG.basic;
  const effectivePricePen = Number.isFinite(Number(record.customPricePen))
    ? Number(record.customPricePen)
    : planConfig.pricePen;
  const planText = `${planConfig.label}${record.promoLabel ? ` (${record.promoLabel})` : ''}${effectivePricePen ? ` (S/${effectivePricePen})` : ' (Gratis)'}`;
  const startDate = (record.publishedAt || new Date().toISOString()).slice(0, 10);
  const endDate = (record.closingDate || record.expiresAt || '').slice(0, 10);
  const directUrl = `https://vakania.com/?id=${encodeURIComponent(record.id)}`;
  const channel = String(record.applicationUrl || record.companyEmail || toEmail).replace(/^mailto:/i, '').split('?')[0];
  const ref = record.referenceCode || `VK-${String(record.id || '').slice(0, 8).toUpperCase()}`;
  const isPaid = effectivePricePen > 0;

  const subject = isPaid
    ? `Pago aprobado y vacante publicada en Vakania (${ref}) — ${record.title}`
    : `Vacante aprobada y publicada en Vakania (${ref}) — ${record.title}`;

  const htmlContent = `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;max-width:580px;margin:0 auto;border:1px solid #dce4ef;border-radius:14px;overflow:hidden;background:#ffffff;">
      <div style="background:#0b6b5c;color:#ffffff;padding:20px 24px;">
        <h2 style="margin:0;font-size:18px;">Vacante aprobada y publicada (${escapeHtml(ref)})</h2>
        <p style="margin:6px 0 0;font-size:13px;color:#d1fae5;">Plan ${escapeHtml(planText)} · Vigencia del ${escapeHtml(startDate)} al ${escapeHtml(endDate)}</p>
      </div>
      <div style="padding:20px 24px;font-size:13px;color:#12213f;line-height:1.65;">
        <p>Hola equipo de <strong>${escapeHtml(record.companyName || 'su empresa')}</strong>,</p>
        <p>Confirmamos que ${isPaid ? 'tu abono fue verificado y tu aviso' : 'tu revisión editorial fue aprobada y tu aviso'} <strong>${escapeHtml(record.title)}</strong> ya se encuentra activo en Vakania.</p>
        <div style="background:#f6f8fb;border:1px solid #dce4ef;border-radius:10px;padding:12px 14px;margin:14px 0;">
          <p style="margin:4px 0;"><strong>Plan contratado:</strong> ${escapeHtml(planText)}</p>
          <p style="margin:4px 0;"><strong>Fecha de inicio:</strong> ${escapeHtml(startDate)}</p>
          <p style="margin:4px 0;"><strong>Fecha de fin / cierre:</strong> ${escapeHtml(endDate)}</p>
          <p style="margin:4px 0;"><strong>Canal de postulación (CVs):</strong> ${escapeHtml(channel)}</p>
        </div>
        <div style="text-align:center;margin:20px 0;">
          <a href="${escapeHtml(directUrl)}" style="display:inline-block;background:#0b6b5c;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:10px;">
            Ver tu vacante publicada en Vakania →
          </a>
        </div>
        <p style="font-size:12px;color:#354766;">
          <strong>¿Cómo funciona?</strong> Los postulantes revisan tu aviso y envían su CV directamente a través de Vakania hacia <strong>${escapeHtml(channel)}</strong> sin intermediarios ni comisiones.
        </p>
        <p style="font-size:12px;color:#60708c;">Consultas: contacto@vakania.com · https://vakania.com/</p>
      </div>
    </div>
  `;

  const textContent = [
    `Hola equipo de ${record.companyName || 'su empresa'}:`,
    '',
    `Confirmamos que tu aviso "${record.title}" (${ref}) ya está aprobado y publicado en Vakania.`,
    `Plan: ${planText} | Vigencia: ${startDate} al ${endDate}`,
    `Enlace directo: ${directUrl}`,
    `Los postulantes enviarán sus CVs directamente a ${channel} sin intermediarios.`,
    '',
    'Equipo Vakania · contacto@vakania.com'
  ].join('\n');

  return sendViaBrevo({
    toEmail,
    toName: record.companyName || 'Empresa',
    bccEmail: process.env.ADMIN_EMAIL || 'contacto@vakania.com',
    replyToEmail: process.env.ADMIN_EMAIL || 'contacto@vakania.com',
    replyToName: 'Vakania',
    subject,
    htmlContent,
    textContent
  });
}

export async function sendPaymentErrorNotificationEmail(record) {
  const toEmail = record.communicationEmail || record.companyEmail;
  if (!toEmail) return { ok: false, reason: 'missing_email' };
  const planConfig = resolvePlan(record.plan) || PLAN_CATALOG.basic;
  const effectivePricePen = Number.isFinite(Number(record.customPricePen))
    ? Number(record.customPricePen)
    : planConfig.pricePen;
  const ref = record.referenceCode || `VK-${String(record.id || '').slice(0, 8).toUpperCase()}`;
  const resumeUrl = `https://vakania.com/?pago=${encodeURIComponent(ref)}&monto=${effectivePricePen}&plan=${encodeURIComponent(planConfig.id)}&empresa=${encodeURIComponent(record.companyName || '')}&cargo=${encodeURIComponent(record.title || '')}&correo=${encodeURIComponent(record.companyEmail || toEmail)}&comm=${encodeURIComponent(toEmail)}`;

  const htmlContent = `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;max-width:580px;margin:0 auto;border:1px solid #fecaca;border-radius:14px;overflow:hidden;background:#ffffff;">
      <div style="background:#b91c1c;color:#ffffff;padding:20px 24px;">
        <h2 style="margin:0;font-size:18px;">Error al verificar tu pago Yape (${escapeHtml(ref)})</h2>
      </div>
      <div style="padding:20px 24px;font-size:13px;color:#12213f;line-height:1.65;">
        <p>Hola equipo de <strong>${escapeHtml(record.companyName || 'su empresa')}</strong>,</p>
        <p>Revisamos la constancia enviada para <strong>${escapeHtml(record.title)}</strong> (código <strong>${escapeHtml(ref)}</strong> · S/${effectivePricePen} PEN), pero no pudimos confirmar el ingreso en nuestra cuenta Yape.</p>
        <p>Por favor verifica que el abono esté realizado a nombre de <strong>Michel E. Rodriguez V.</strong> y vuelve a subir la captura real desde este enlace:</p>
        <div style="text-align:center;margin:18px 0;">
          <a href="${escapeHtml(resumeUrl)}" style="display:inline-block;background:#102a4c;color:#ffffff;text-decoration:none;font-weight:700;padding:11px 20px;border-radius:10px;">
            Volver a subir comprobante (${escapeHtml(ref)}) →
          </a>
        </div>
        <p style="font-size:12px;color:#60708c;">Si consideras que hubo un error bancario, responde a contacto@vakania.com.</p>
      </div>
    </div>
  `;

  const textContent = [
    `Hola equipo de ${record.companyName || 'su empresa'}:`,
    `No pudimos confirmar el abono Yape de "${record.title}" (${ref} · S/${effectivePricePen} PEN).`,
    `Vuelve a subir tu comprobante correcto aquí: ${resumeUrl}`,
    `Consultas: contacto@vakania.com`
  ].join('\n');

  return sendViaBrevo({
    toEmail,
    toName: record.companyName || 'Empresa',
    bccEmail: process.env.ADMIN_EMAIL || 'contacto@vakania.com',
    replyToEmail: process.env.ADMIN_EMAIL || 'contacto@vakania.com',
    replyToName: 'Vakania',
    subject: `Error en verificación de pago Yape (${ref}) — Vakania`,
    htmlContent,
    textContent
  });
}

export async function sendRejectedNotificationEmail(record) {
  const toEmail = record.communicationEmail || record.companyEmail;
  if (!toEmail) return { ok: false, reason: 'missing_email' };
  const ref = record.referenceCode || `VK-${String(record.id || '').slice(0, 8).toUpperCase()}`;

  return sendViaBrevo({
    toEmail,
    toName: record.companyName || 'Empresa',
    bccEmail: process.env.ADMIN_EMAIL || 'contacto@vakania.com',
    replyToEmail: process.env.ADMIN_EMAIL || 'contacto@vakania.com',
    replyToName: 'Vakania',
    subject: `Revisión de tu publicación (${ref}) — Vakania`,
    htmlContent: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:20px;border:1px solid #dce4ef;border-radius:12px;"><h3 style="margin-top:0;color:#102a4c;">Publicación no aprobada (${escapeHtml(ref)})</h3><p style="font-size:13px;color:#334155;line-height:1.6;">Hola equipo de <strong>${escapeHtml(record.companyName || 'su empresa')}</strong>,<br/>La solicitud para <strong>${escapeHtml(record.title || 'tu aviso')}</strong> no superó la revisión editorial de Vakania. Si necesitas corregir datos o aclarar la oferta, responde a <a href="mailto:contacto@vakania.com">contacto@vakania.com</a>.</p></div>`,
    textContent: `Hola ${record.companyName || ''}, tu solicitud "${record.title || ''}" (${ref}) no superó la revisión editorial de Vakania. Escribe a contacto@vakania.com si deseas más detalles.`
  });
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

export function toLimaDateStr(dateInput = new Date()) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(d);
}

export function formatLimaDateHuman(ymd) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || '').trim());
  if (!m) return String(ymd || '');
  const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const idx = Math.max(0, Math.min(11, parseInt(m[2], 10) - 1));
  return `${parseInt(m[3], 10)} ${months[idx]} ${m[1]}`;
}

export function diffLimaCalendarDays(targetYmd, baseYmd) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(targetYmd || '')) || !/^\d{4}-\d{2}-\d{2}$/.test(String(baseYmd || ''))) {
    return null;
  }
  const t = Date.parse(`${targetYmd}T12:00:00Z`);
  const b = Date.parse(`${baseYmd}T12:00:00Z`);
  return Math.round((t - b) / 86400000);
}

export function addLimaCalendarDays(ymd, days) {
  const t = Date.parse(`${ymd}T12:00:00Z`);
  if (Number.isNaN(t)) return ymd;
  return new Date(t + days * 86400000).toISOString().slice(0, 10);
}

export function signRenewalOfferToken({ jobId, mode = 'renew5', pricePen = 5, validDay }) {
  const secret = getAdminActionSecret();
  if (!secret || !jobId || !validDay) return '';
  const payload = `renew|${String(jobId).trim()}|${String(mode)}|${Number(pricePen)}|${String(validDay)}`;
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('hex').slice(0, 32);
  return `${mode}.${Number(pricePen)}.${validDay}.${sig}`;
}

export function verifyRenewalOfferToken({ jobId, token }) {
  const secret = getAdminActionSecret();
  const cleanId = String(jobId || '').trim();
  const rawToken = String(token || '').trim();
  if (!secret || !cleanId || !rawToken) return { ok: false, reason: 'missing_token' };

  const parts = rawToken.split('.');
  if (parts.length !== 4) return { ok: false, reason: 'malformed_token' };
  const [mode, priceStr, validDay, sig] = parts;
  const pricePen = Number(priceStr);
  if (!['renew5', 'promo4'].includes(mode)) return { ok: false, reason: 'invalid_mode' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(validDay)) return { ok: false, reason: 'invalid_date' };
  if ((mode === 'promo4' && pricePen !== 4) || (mode === 'renew5' && pricePen !== 5)) {
    return { ok: false, reason: 'invalid_price' };
  }

  const payload = `renew|${cleanId}|${mode}|${pricePen}|${validDay}`;
  const expectedSig = crypto.createHmac('sha256', secret).update(payload).digest('hex').slice(0, 32);
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, reason: 'invalid_signature' };
  }

  const todayLima = toLimaDateStr(new Date());
  if (mode === 'promo4') {
    if (todayLima !== validDay) {
      return { ok: false, reason: 'promo_expired', mode, pricePen, validDay, todayLima };
    }
  } else if (todayLima > validDay) {
    return { ok: false, reason: 'token_expired', mode, pricePen, validDay, todayLima };
  }

  return { ok: true, mode, pricePen, validDay, todayLima };
}

function normalizeCompanyToken(name) {
  return String(name || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(?:s\.?\s*a\.?\s*c\.?|s\.?\s*a\.?\s*a\.?|s\.?\s*a\.?|e\.?\s*i\.?\s*r\.?\s*l\.?|s\.?\s*r\.?\s*l\.?)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export async function listAllDirectPublicationsForLifecycle() {
  const kv = getUpstashConfig();
  if (kv) {
    try {
      const [activeIds, pendingIds, expiredIds] = await Promise.all([
        upstashCmd(kv, 'SMEMBERS', 'vakania_active_direct_ids'),
        upstashCmd(kv, 'SMEMBERS', 'vakania_pending_ids'),
        upstashCmd(kv, 'SMEMBERS', 'vakania_expired_direct_ids')
      ]);
      const idSet = new Set([
        ...(Array.isArray(activeIds) ? activeIds : []),
        ...(Array.isArray(pendingIds) ? pendingIds : []),
        ...(Array.isArray(expiredIds) ? expiredIds : [])
      ].filter(Boolean));
      if (idSet.size > 0) {
        const keys = [...idSet].map((id) => `vakania_pub:${id}`);
        const rawList = await upstashCmd(kv, 'MGET', ...keys);
        const records = [];
        for (const item of rawList || []) {
          if (!item) continue;
          const rec = typeof item === 'string' ? JSON.parse(item) : item;
          if (rec && rec.id) records.push(rec);
        }
        return { records, backend: 'upstash' };
      }
      return { records: [], backend: 'upstash' };
    } catch {
      // Continuar a Supabase
    }
  }

  const sb = getSupabaseConfig();
  if (sb) {
    try {
      const res = await fetch(`${sb.url}/rest/v1/direct_publications?order=created_at.desc&limit=200`, {
        headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}` }
      });
      if (res.ok) {
        const rows = await res.json();
        return { records: (rows || []).map(mapSupabaseRowToRecord).filter(Boolean), backend: 'supabase' };
      }
    } catch {
      // Sin almacenamiento remoto
    }
  }
  return { records: [], backend: 'none' };
}

export function findCompanyFollowupPublication(targetJob, allRecords) {
  if (!targetJob || !Array.isArray(allRecords)) return null;
  const targetRuc = normalizeRuc(targetJob.ruc);
  const targetEmails = new Set(
    [targetJob.companyEmail, targetJob.communicationEmail, targetJob.employer_email]
      .map((e) => String(e || '').trim().toLowerCase())
      .filter(Boolean)
  );
  const targetDomains = new Set(
    [...targetEmails].map((e) => extractEmailDomain(e)).filter((d) => isCorporateEmailDomain(d))
  );
  const targetCompanyNorm = normalizeCompanyToken(targetJob.companyName || targetJob.company);
  const targetCreatedMs = Date.parse(targetJob.createdAt || targetJob.publishedAt || '') || 0;
  const followStatuses = new Set(['active', 'pending_payment', 'pending_review']);

  for (const other of allRecords) {
    if (!other || other.id === targetJob.id) continue;
    if (!followStatuses.has(other.status)) continue;

    const otherRuc = normalizeRuc(other.ruc);
    const otherEmails = [other.companyEmail, other.communicationEmail, other.employer_email]
      .map((e) => String(e || '').trim().toLowerCase())
      .filter(Boolean);
    const otherDomains = otherEmails.map((e) => extractEmailDomain(e)).filter((d) => isCorporateEmailDomain(d));
    const otherCompanyNorm = normalizeCompanyToken(other.companyName || other.company);

    const sameCompany =
      (targetRuc && otherRuc && targetRuc === otherRuc) ||
      otherEmails.some((e) => targetEmails.has(e)) ||
      otherDomains.some((d) => targetDomains.has(d)) ||
      (targetCompanyNorm && targetCompanyNorm.length >= 4 && targetCompanyNorm === otherCompanyNorm);

    if (!sameCompany) continue;

    if (other.renewedFromJobId && other.renewedFromJobId === targetJob.id) {
      return other;
    }
    const otherCreatedMs = Date.parse(other.createdAt || other.publishedAt || '') || 0;
    if (otherCreatedMs > targetCreatedMs) {
      return other;
    }
  }
  return null;
}

export async function getJobEngagementStats(jobId) {
  const cleanId = String(jobId || '').trim();
  const kv = getUpstashConfig();
  if (!cleanId || !kv) return { cvCount: 0, clicksCount: 0 };
  try {
    const res = await upstashCmd(
      kv,
      'MGET',
      `vakania_job_cv_count:${cleanId}`,
      `vakania_job_clicks:${cleanId}`
    );
    return {
      cvCount: Number(res?.[0] || 0),
      clicksCount: Number(res?.[1] || 0)
    };
  } catch {
    return { cvCount: 0, clicksCount: 0 };
  }
}

export async function markPublicationExpiredInStorage(record) {
  if (!record || !record.id) return;
  const nowIso = new Date().toISOString();
  const updated = { ...record, status: 'expired', is_active: false, updatedAt: nowIso };
  const kv = getUpstashConfig();
  if (kv) {
    await upstashCmd(kv, 'SET', `vakania_pub:${updated.id}`, JSON.stringify(updated));
    await upstashCmd(kv, 'SADD', 'vakania_expired_direct_ids', updated.id);
    await upstashCmd(kv, 'SREM', 'vakania_active_direct_ids', updated.id);
  }
  const sb = getSupabaseConfig();
  if (sb) {
    await fetch(`${sb.url}/rest/v1/direct_publications?id=eq.${encodeURIComponent(updated.id)}`, {
      method: 'PATCH',
      headers: { apikey: sb.key, Authorization: `Bearer ${sb.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'expired', updated_at: nowIso })
    }).catch(() => null);
  }
}

function buildLifecycleEmailContent({ record, stage, expYmd, todayLima, stats, offerUrl }) {
  const title = record.title || 'Tu vacante';
  const company = record.companyName || record.company || 'su empresa';
  const ref = record.referenceCode || `VK-${String(record.id || '').slice(0, 8).toUpperCase()}`;
  const jobDirectUrl = `https://vakania.com/?id=${encodeURIComponent(record.id)}`;
  const expHuman = formatLimaDateHuman(expYmd);
  const todayHuman = formatLimaDateHuman(todayLima);
  const engagementLine = stats.cvCount > 0
    ? `Además, tu aviso ya generó ${stats.cvCount === 1 ? '1 postulación directa con CV' : `${stats.cvCount} postulaciones con CV`} en Vakania.`
    : 'Durante estos días tu aviso estuvo visible en nuestro buscador y redes para candidatos de todo el Perú.';

  if (stage === 'day_minus_1') {
    const subject = stats.cvCount > 0
      ? `Ya recibiste postulantes en Vakania — tu vacante vence mañana (${expHuman})`
      : `Tu vacante "${title}" vence mañana (${expHuman}) en Vakania`;
    const htmlContent = `
      <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;max-width:580px;margin:0 auto;border:1px solid #dce4ef;border-radius:14px;overflow:hidden;background:#ffffff;">
        <div style="background:#102a4c;color:#ffffff;padding:20px 24px;">
          <h2 style="margin:0;font-size:18px;">Tu vacante vence mañana (${escapeHtml(expHuman)})</h2>
          <p style="margin:6px 0 0;font-size:13px;color:#7de2cf;">${escapeHtml(title)} · Código ${escapeHtml(ref)}</p>
        </div>
        <div style="padding:20px 24px;font-size:13px;color:#12213f;line-height:1.65;">
          <p>Hola equipo de <strong>${escapeHtml(company)}</strong>,</p>
          <p>Te avisamos que tu vacante <strong>${escapeHtml(title)}</strong> (<a href="${escapeHtml(jobDirectUrl)}">ver aviso</a>) vence mañana <strong>${escapeHtml(expHuman)}</strong>.</p>
          <p>${escapeHtml(engagementLine)}</p>
          <p>Si aún siguen buscando candidatos o desean publicar nuevos puestos, dejamos tus datos listos para renovar en 1 clic sin volver a llenar todo el formulario:</p>
          <div style="background:#f6f8fb;border:1px solid #dce4ef;border-radius:10px;padding:12px 14px;margin:14px 0;">
            <p style="margin:4px 0;">• <strong>Plan Básico (S/ 5):</strong> 15 días más activa.</p>
            <p style="margin:4px 0;">• <strong>Pack Reclutador (S/ 12):</strong> 3 vacantes × 15 días (S/ 4 por aviso).</p>
          </div>
          <div style="text-align:center;margin:20px 0;">
            <a href="${escapeHtml(offerUrl)}" style="display:inline-block;background:#0b6b5c;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:10px;">
              Renovar vacante ahora (desde S/ 5) →
            </a>
          </div>
          <p style="font-size:12px;color:#60708c;">Pago directo por Yape sin comisiones por postulante · Consultas: contacto@vakania.com</p>
        </div>
      </div>
    `;
    const textContent = [
      `Hola equipo de ${company}:`,
      `Tu vacante "${title}" (${ref}) vence mañana ${expHuman}. ${engagementLine}`,
      `Para renovarla 15 días más por S/ 5 (o elegir Pack 3 vacantes por S/ 12) con tus datos ya cargados, entra aquí:`,
      offerUrl,
      `Equipo Vakania · contacto@vakania.com`
    ].join('\n\n');
    return { subject, htmlContent, textContent };
  }

  if (stage === 'day_0') {
    const subject = `Último día: tu vacante "${title}" vence hoy en Vakania (${ref})`;
    const htmlContent = `
      <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;max-width:580px;margin:0 auto;border:1px solid #fde68a;border-radius:14px;overflow:hidden;background:#ffffff;">
        <div style="background:#b45309;color:#ffffff;padding:20px 24px;">
          <h2 style="margin:0;font-size:18px;">Último día activo · Vence hoy (${escapeHtml(expHuman)})</h2>
          <p style="margin:6px 0 0;font-size:13px;color:#fef3c7;">${escapeHtml(title)} · Código ${escapeHtml(ref)}</p>
        </div>
        <div style="padding:20px 24px;font-size:13px;color:#12213f;line-height:1.65;">
          <p>Hola equipo de <strong>${escapeHtml(company)}</strong>,</p>
          <p>Hoy es el <strong>último día</strong> en que tu vacante <strong>${escapeHtml(title)}</strong> permanecerá visible en Vakania antes de cerrarse automáticamente.</p>
          <p>${escapeHtml(engagementLine)}</p>
          <p>Si todavía necesitas seguir recibiendo CVs, renuévala hoy con tus datos ya prellenados:</p>
          <div style="text-align:center;margin:20px 0;">
            <a href="${escapeHtml(offerUrl)}" style="display:inline-block;background:#0b6b5c;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:10px;">
              Renovar 15 días más por S/ 5 →
            </a>
          </div>
          <p style="font-size:12px;color:#60708c;">También disponible Pack Reclutador (3 vacantes × 15 días por S/ 12) · contacto@vakania.com</p>
        </div>
      </div>
    `;
    const textContent = [
      `Hola equipo de ${company}:`,
      `Hoy ${expHuman} es el último día de tu vacante "${title}" (${ref}) en Vakania. ${engagementLine}`,
      `Renuévala 15 días más por S/ 5 (datos ya cargados) aquí:`,
      offerUrl,
      `Equipo Vakania · contacto@vakania.com`
    ].join('\n\n');
    return { subject, htmlContent, textContent };
  }

  // stage === 'day_plus_1_promo4'
  const subject = `Solo por hoy S/ 4 (antes S/ 5): renueva tu vacante "${title}" en Vakania`;
  const htmlContent = `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;max-width:580px;margin:0 auto;border:1px solid #9ad4c7;border-radius:14px;overflow:hidden;background:#ffffff;">
      <div style="background:#0b6b5c;color:#ffffff;padding:20px 24px;">
        <span style="display:inline-block;background:#ffffff;color:#0b6b5c;font-size:11px;font-weight:800;padding:3px 9px;border-radius:999px;text-transform:uppercase;">Oferta solo por hoy · ${escapeHtml(todayHuman)}</span>
        <h2 style="margin:8px 0 0;font-size:19px;">Renueva tu vacante por S/ 4 (antes S/ 5)</h2>
        <p style="margin:6px 0 0;font-size:13px;color:#d1fae5;">${escapeHtml(title)} · 15 días más en Vakania</p>
      </div>
      <div style="padding:20px 24px;font-size:13px;color:#12213f;line-height:1.65;">
        <p>Hola equipo de <strong>${escapeHtml(company)}</strong>,</p>
        <p>Tu vacante <strong>${escapeHtml(title)}</strong> cerró ayer en Vakania y notamos que aún no la has renovado ni publicado otra.</p>
        <p>${escapeHtml(engagementLine)}</p>
        <div style="background:#f0f9f6;border:1px solid #9ad4c7;border-radius:12px;padding:14px 16px;margin:14px 0;text-align:center;">
          <p style="margin:0;font-size:12px;color:#0b4f44;font-weight:700;">DESCUENTO DE HOY (${escapeHtml(todayHuman)} HASTA LAS 11:59 P. M.)</p>
          <p style="margin:6px 0 0;font-size:20px;font-weight:900;color:#102a4c;">
            <span style="text-decoration:line-through;color:#94a3b8;font-size:15px;font-weight:600;margin-right:6px;">S/ 5</span>
            S/ 4 PEN · 15 días activa
          </p>
        </div>
        <p>Este enlace abre tu aviso ya prellenado con la tarifa rebajada de <strong>S/ 4</strong> aplicada automáticamente solo por hoy:</p>
        <div style="text-align:center;margin:20px 0;">
          <a href="${escapeHtml(offerUrl)}" style="display:inline-block;background:#0b6b5c;color:#ffffff;text-decoration:none;font-weight:800;padding:13px 24px;border-radius:10px;font-size:14px;">
            Renovar solo por hoy a S/ 4 →
          </a>
        </div>
        <p style="font-size:12px;color:#60708c;">Pago directo vía Yape (sin comisiones por postulante). Válido únicamente hoy ${escapeHtml(todayHuman)} · contacto@vakania.com</p>
      </div>
    </div>
  `;
  const textContent = [
    `Hola equipo de ${company}:`,
    `Tu vacante "${title}" (${ref}) venció ayer y aún no registras renovación ni un nuevo aviso.`,
    `SOLO POR HOY (${todayHuman} hasta medianoche): te rebajamos el Plan Básico de S/ 5 a S/ 4 PEN para reactivarla 15 días más.`,
    `Abre este enlace exclusivo con tus datos cargados y el descuento de S/ 4 activo:`,
    offerUrl,
    `Equipo Vakania · contacto@vakania.com`
  ].join('\n\n');

  return { subject, htmlContent, textContent };
}

export async function runRenewalLifecycleSweep({ dryRun = false, forceJobId = '' } = {}) {
  const now = new Date();
  const nowIso = now.toISOString();
  const todayLima = toLimaDateStr(now);
  const { records, backend } = await listAllDirectPublicationsForLifecycle();
  const kv = getUpstashConfig();
  const summary = {
    ok: true,
    dryRun: Boolean(dryRun),
    backend,
    todayLima,
    checkedCount: records.length,
    sent: [],
    skipped: [],
    expiredUpdated: [],
    facebookPosted: [],
    facebookErrors: []
  };

  for (const rec of records) {
    if (!rec || !rec.id) continue;
    if (forceJobId && rec.id !== forceJobId) continue;
    if (!['active', 'expired'].includes(rec.status)) {
      summary.skipped.push({ id: rec.id, reason: `status_${rec.status}` });
      continue;
    }

    const expSource = rec.closingDate || rec.expiresAt;
    if (!expSource) {
      summary.skipped.push({ id: rec.id, reason: 'missing_expiration' });
      continue;
    }
    const expYmd = toLimaDateStr(expSource);
    const diffDays = diffLimaCalendarDays(expYmd, todayLima);
    if (diffDays === null) {
      summary.skipped.push({ id: rec.id, reason: 'invalid_expiration' });
      continue;
    }

    // Marcar automáticamente como expirada en almacenamiento si ya venció su fecha/hora
    const expMs = Date.parse(expSource);
    const isPastExpiration = (!Number.isNaN(expMs) && expMs < now.getTime()) || diffDays < 0;
    if (rec.status === 'active' && isPastExpiration && !dryRun) {
      await markPublicationExpiredInStorage(rec);
      rec.status = 'expired';
      summary.expiredUpdated.push(rec.id);
    }

    // Respaldo automático: asegurar que toda vacante directa vigente quede publicada como flyer PNG en Facebook
    if (rec.status === 'active' && !isPastExpiration && !dryRun) {
      const flyerKey = `vakania_fb_flyer_v2:${rec.id}`;
      const alreadyFlyer = Boolean(rec.facebookPhotoFlyer) || (kv ? Boolean(await upstashCmd(kv, 'GET', flyerKey).catch(() => null)) : false);
      const fbSync = await publishDirectJobToFacebook(rec, { force: !alreadyFlyer && Boolean(rec.facebookPostId) });
      if (fbSync?.ok && !fbSync?.skipped) {
        rec.facebookPostId = fbSync.postId;
        rec.facebookPhotoFlyer = Boolean(fbSync.usedPhotoFlyer);
        summary.facebookPosted.push({ id: rec.id, postId: fbSync.postId, usedPhotoFlyer: Boolean(fbSync.usedPhotoFlyer) });
      } else if (fbSync && !fbSync.ok && !fbSync.skipped) {
        summary.facebookErrors.push({ id: rec.id, error: fbSync.error || 'facebook_error' });
      }
    }

    let stage = null;
    if (diffDays === 1 && rec.status === 'active') stage = 'day_minus_1';
    else if (diffDays === 0 && rec.status === 'active') stage = 'day_0';
    else if (diffDays === -1) stage = 'day_plus_1_promo4';

    if (!stage) {
      summary.skipped.push({ id: rec.id, diffDays, reason: 'outside_email_window' });
      continue;
    }

    const toEmail = rec.communicationEmail || rec.companyEmail || rec.employer_email;
    if (!toEmail) {
      summary.skipped.push({ id: rec.id, stage, reason: 'missing_email' });
      continue;
    }

    // Solo si NO renovó ni publicó otra vacante
    const followup = findCompanyFollowupPublication(rec, records);
    if (followup) {
      summary.skipped.push({
        id: rec.id,
        stage,
        reason: 'already_renewed_or_new_job',
        followupId: followup.id,
        followupStatus: followup.status
      });
      continue;
    }

    // Evitar duplicados en la misma etapa (por Upstash lock + registro)
    const lockKey = `vakania_lifecycle_sent:${rec.id}:${stage}`;
    let alreadySent = Boolean(rec.lifecycleEmailsSent?.[stage]);
    if (!alreadySent && kv) {
      const existingLock = await upstashCmd(kv, 'GET', lockKey).catch(() => null);
      if (existingLock) alreadySent = true;
    }
    if (alreadySent) {
      summary.skipped.push({ id: rec.id, stage, reason: 'already_sent' });
      continue;
    }

    const stats = await getJobEngagementStats(rec.id);
    const offerToken = stage === 'day_plus_1_promo4'
      ? signRenewalOfferToken({ jobId: rec.id, mode: 'promo4', pricePen: 4, validDay: todayLima })
      : signRenewalOfferToken({ jobId: rec.id, mode: 'renew5', pricePen: 5, validDay: addLimaCalendarDays(expYmd, 14) });

    if (!offerToken) {
      summary.skipped.push({ id: rec.id, stage, reason: 'missing_signing_secret' });
      continue;
    }

    const offerParams = new URLSearchParams({
      renovar: '1',
      jobId: rec.id,
      plan: 'basic',
      oferta: offerToken
    });
    const offerUrl = `https://vakania.com/?${offerParams.toString()}`;
    const emailPayload = buildLifecycleEmailContent({
      record: rec,
      stage,
      expYmd,
      todayLima,
      stats,
      offerUrl
    });

    if (dryRun) {
      summary.sent.push({
        id: rec.id,
        toEmail,
        stage,
        subject: emailPayload.subject,
        offerUrl,
        stats,
        dryRun: true
      });
      continue;
    }

    const mailRes = await sendViaBrevo({
      toEmail,
      toName: rec.companyName || 'Empresa',
      bccEmail: process.env.ADMIN_EMAIL || 'contacto@vakania.com',
      replyToEmail: process.env.ADMIN_EMAIL || 'contacto@vakania.com',
      replyToName: 'Vakania',
      subject: emailPayload.subject,
      htmlContent: emailPayload.htmlContent,
      textContent: emailPayload.textContent
    }).catch((err) => ({ ok: false, error: err?.message || 'brevo_error' }));

    if (mailRes?.ok) {
      if (kv) {
        await upstashCmd(kv, 'SET', lockKey, nowIso);
        const updatedRec = {
          ...rec,
          lifecycleEmailsSent: {
            ...(rec.lifecycleEmailsSent || {}),
            [stage]: nowIso
          },
          updatedAt: nowIso
        };
        await upstashCmd(kv, 'SET', `vakania_pub:${rec.id}`, JSON.stringify(updatedRec));
      }
      summary.sent.push({
        id: rec.id,
        toEmail,
        stage,
        subject: emailPayload.subject,
        messageId: mailRes.data?.messageId || null
      });
    } else {
      summary.skipped.push({
        id: rec.id,
        stage,
        reason: 'send_failed',
        details: mailRes?.data || mailRes?.error || 'unknown'
      });
    }
  }

  return summary;
}

export function getFacebookConfig() {
  const pageId = String(process.env.FACEBOOK_PAGE_ID || '').trim();
  const pageToken = String(process.env.FACEBOOK_PAGE_ACCESS_TOKEN || '').trim();
  const graphVersion = String(process.env.FACEBOOK_GRAPH_VERSION || 'v22.0').trim() || 'v22.0';
  if (!pageId || !pageToken) return null;
  return { pageId, pageToken, graphVersion };
}

export function buildFacebookJobPostPayload(record) {
  const directUrl = `https://vakania.com/vacante/${encodeURIComponent(record.id)}`;
  const planId = String(record.plan || '').toLowerCase();
  const planTag = (planId === 'featured' || record.isFeatured)
    ? '⭐ VACANTE DESTACADA'
    : planId === 'priority'
      ? '📌 VACANTE PRIORITARIA'
      : '📢 SE BUSCA';

  const title = String(record.title || 'Vacante laboral').trim();
  const company = String(record.companyName || record.company || 'Empresa en Perú').trim();
  const location = String(record.location || 'Perú').trim();
  const modality = String(record.modality || 'Tiempo Completo').trim();
  const salaryRaw = String(record.salary || '').trim();
  const hasRealSalary = /S\/\s*\d|S\/\.\s*\d|\d+\s*(soles|PEN)/i.test(salaryRaw);
  const salaryLine = hasRealSalary ? `💰 Sueldo: ${salaryRaw}` : '💰 Sueldo a convenir';

  const reqBullets = maskDirectContactInfo(record.requirements || '').text
    .replace(/\r/g, '')
    .split('\n')
    .map((line) => line.trim().replace(/^[•*\-✓✔]+\s*/, '').trim())
    .filter(Boolean)
    .slice(0, 3);

  const cleanTag = (raw) => String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '');
  const locTag = cleanTag(location);
  const hashtags = ['#EmpleosPeru', '#TrabajoPeru', '#Vakania', locTag ? `#${locTag}` : '']
    .filter(Boolean)
    .join(' ');

  const lines = [
    `${planTag}: ${title} — ${location}`,
    `🏢 ${company} · 🕒 ${modality} · ${salaryLine}`
  ];
  if (reqBullets.length > 0) {
    lines.push('', '📋 Requisitos clave:', ...reqBullets.map((r) => `• ${r}`));
  }
  lines.push(
    '',
    '✅ Revisa el aviso completo y postula gratis directo en Vakania:',
    `👉 ${directUrl}`,
    '',
    hashtags
  );

  return {
    message: lines.join('\n'),
    link: directUrl
  };
}

export async function publishDirectJobToFacebook(record, { force = false } = {}) {
  if (!record || !record.id) {
    return { ok: false, skipped: true, reason: 'missing_record' };
  }
  if (record.status !== 'active') {
    return { ok: false, skipped: true, reason: `status_${record.status || 'unknown'}` };
  }
  if (record.sourceType && record.sourceType !== 'direct') {
    return { ok: false, skipped: true, reason: 'non_direct_source' };
  }

  const fb = getFacebookConfig();
  if (!fb) {
    return { ok: false, skipped: true, reason: 'missing_facebook_credentials' };
  }

  const kv = getUpstashConfig();
  const lockKey = `vakania_fb_posted:${record.id}`;
  if (!force) {
    if (record.facebookPostId) {
      return { ok: true, skipped: true, reason: 'already_posted', postId: record.facebookPostId };
    }
    if (kv) {
      const existing = await upstashCmd(kv, 'GET', lockKey).catch(() => null);
      if (existing) {
        return { ok: true, skipped: true, reason: 'already_posted', postId: existing };
      }
    }
  }

  const payload = buildFacebookJobPostPayload(record);

  let pngBuffer = null;
  try {
    const { renderJobCardPng } = await import('./_jobCard.js');
    pngBuffer = await renderJobCardPng(record, { format: 'square' });
  } catch (renderErr) {
    console.warn('No se pudo renderizar flyer PNG, usando fallback link feed:', renderErr?.message || renderErr);
  }

  try {
    let endpoint;
    let fetchOpts;
    if (pngBuffer && pngBuffer.length > 0) {
      const form = new FormData();
      form.append('source', new Blob([pngBuffer], { type: 'image/png' }), `vakania-${record.id}.png`);
      form.append('message', payload.message);
      form.append('access_token', fb.pageToken);
      endpoint = `https://graph.facebook.com/${encodeURIComponent(fb.graphVersion)}/${encodeURIComponent(fb.pageId)}/photos`;
      fetchOpts = { method: 'POST', body: form };
    } else {
      endpoint = `https://graph.facebook.com/${encodeURIComponent(fb.graphVersion)}/${encodeURIComponent(fb.pageId)}/feed`;
      fetchOpts = {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          message: payload.message,
          link: payload.link,
          access_token: fb.pageToken
        })
      };
    }

    const res = await fetch(endpoint, fetchOpts);
    const data = await res.json().catch(() => ({}));
    const finalPostId = data?.post_id || data?.id || '';

    if (!res.ok || !finalPostId) {
      return {
        ok: false,
        status: res.status,
        error: data?.error?.message || 'Error al publicar en Facebook Graph API.'
      };
    }

    const nowIso = new Date().toISOString();
    const usedPhotoFlyer = Boolean(pngBuffer && pngBuffer.length > 0);
    if (kv) {
      await upstashCmd(kv, 'SET', lockKey, String(finalPostId)).catch(() => null);
      if (usedPhotoFlyer) {
        await upstashCmd(kv, 'SET', `vakania_fb_flyer_v2:${record.id}`, String(finalPostId)).catch(() => null);
      }
      const latestRaw = await upstashCmd(kv, 'GET', `vakania_pub:${record.id}`).catch(() => null);
      const baseRec = latestRaw ? (() => { try { return JSON.parse(latestRaw); } catch { return record; } })() : record;
      const updatedRec = {
        ...baseRec,
        facebookPostId: String(finalPostId),
        facebookPhotoFlyer: usedPhotoFlyer,
        facebookPostedAt: nowIso,
        updatedAt: nowIso
      };
      await upstashCmd(kv, 'SET', `vakania_pub:${record.id}`, JSON.stringify(updatedRec)).catch(() => null);
    }

    return {
      ok: true,
      postId: String(finalPostId),
      link: payload.link,
      usedPhotoFlyer
    };
  } catch (err) {
    return {
      ok: false,
      error: err?.message || 'Error de red publicando en Facebook.'
    };
  }
}
