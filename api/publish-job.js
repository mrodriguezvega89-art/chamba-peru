// Serverless Function para Vercel: Publicación directa de vacantes por empleadores vía Brevo + Auditoría Silenciosa VPN
import crypto from 'node:crypto';
import { sendViaBrevo, escapeHtml, extractEmail } from './_brevo.js';
import { inspectConnectionAudit, renderAuditEmailHtml, renderAuditText } from './_audit.js';

function computeDates(planType, rawDate) {
  const now = new Date();
  const limaNow = new Date(now.toLocaleString('en-US', { timeZone: 'America/Lima' }));
  const fmt = (d) => d.toISOString().slice(0, 10);
  const publishedAt = fmt(limaNow);

  if (/^\d{4}-\d{2}-\d{2}$/.test(String(rawDate || '').trim())) {
    return { publishedAt, expiresAt: String(rawDate).trim() };
  }
  const days = planType === 'GRATIS_15' ? 15 : 30;
  const exp = new Date(limaNow);
  exp.setDate(exp.getDate() + days);
  return { publishedAt, expiresAt: fmt(exp) };
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido. Solo POST.' });

  try {
    const {
      company,
      ruc,
      title,
      location,
      sector,
      modality,
      salary,
      tools,
      contact,
      description,
      requirements,
      date,
      planType,
      clientMeta
    } = req.body || {};

    if (!company || !title || !contact || !description || !requirements) {
      return res.status(400).json({ error: 'Faltan campos obligatorios de la vacante.' });
    }

    const adminEmail = 'todoventasperu@outlook.com.pe';
    const isFreePlan = planType === 'GRATIS_15';
    const planLabelMap = {
      GRATIS_15: '🟢 1ra Publicación GRATIS (15 días en el TOP)',
      PAGADO_S5: '⭐ Plan S/ 5.00 soles (2 vacantes x 1 mes en el TOP vía Yape/Plin)',
      PACK_5_S15: '🏢 Pack Empresas S/ 15.00 soles (Hasta 5 vacantes x 1 mes vía Yape/Plin)',
      ESENCIAL_S39: 'Plan Esencial S/ 39 (1 vacante · 15 días)',
      DESTACADA_S89: '⭐ Plan Destacada S/ 89 (1 vacante TOP · 30 días)',
      EMPRESA_S199: '🏢 Plan Empresa S/ 199 (Hasta 5 vacantes · 30 días)'
    };
    const planLabel = planLabelMap[planType] || planLabelMap.PAGADO_S5;
    const sentAt = new Date().toLocaleString('es-PE', { timeZone: 'America/Lima' });

    const cleanCompany = String(company).trim();
    const cleanRuc = String(ruc || '').trim();
    const companyDisplay = cleanRuc && !cleanCompany.includes(cleanRuc) ? `${cleanCompany} (RUC: ${cleanRuc})` : cleanCompany;
    const cleanTitle = String(title).trim();
    const cleanLocation = String(location || 'Lima / Perú').trim();
    const cleanSector = String(sector || 'Empresas Privadas Perú').trim();
    const cleanModality = String(modality || 'Tiempo Completo').trim();
    const cleanSalary = String(salary || '').trim() || 'A convenir';
    const cleanContact = String(contact).trim();
    const cleanTools = String(tools || '')
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    const replyEmail = extractEmail(cleanContact);
    const phoneDigits = cleanContact.replace(/\D/g, '');
    const waDigits = phoneDigits.length >= 9 ? (phoneDigits.startsWith('51') ? phoneDigits : `51${phoneDigits}`) : '';
    const externalUrlMatch = cleanContact.match(/https?:\/\/[^\s]+/i);
    const applyUrl = externalUrlMatch
      ? externalUrlMatch[0]
      : replyEmail
        ? `mailto:${replyEmail}?subject=Postulaci%C3%B3n%20para%20${encodeURIComponent(cleanTitle)}`
        : waDigits
          ? `https://api.whatsapp.com/send?phone=${waDigits}&text=${encodeURIComponent(`Hola, postulo al puesto de ${cleanTitle} en ${cleanCompany}`)}`
          : '';

    const audit = await inspectConnectionAudit(req, clientMeta);
    const { publishedAt, expiresAt } = computeDates(planType, date);
    const generatedId = crypto.createHash('md5').update(`${cleanCompany}|${cleanTitle}|${publishedAt}`).digest('hex').slice(0, 16);

    const featuredSnippetObj = {
      id: generatedId,
      title: cleanTitle,
      company: cleanCompany,
      location: cleanLocation,
      salary: cleanSalary,
      contract_type: cleanModality,
      sector: cleanSector,
      description: `${String(description).trim()}\n\nRequisitos:\n${String(requirements).trim()}`,
      requirements: String(requirements).trim(),
      tools: cleanTools,
      ...(replyEmail ? { employer_email: replyEmail } : {}),
      ...(waDigits ? { employer_phone: waDigits } : {}),
      is_direct_apply: Boolean(replyEmail),
      apply_url: applyUrl,
      source: 'Vacante Destacada Oficial',
      published_at: publishedAt,
      expires_at: expiresAt,
      is_active: true,
      is_featured: true,
      tags: ['Destacada', 'Verificada', isFreePlan ? '1ra Gratis (15 días)' : planType || 'Plan Empresa', cleanSector]
    };
    const featuredJson = JSON.stringify(featuredSnippetObj, null, 2);

    const riskTitleTag = audit.riskLevel === 'ALTO' ? '⚠️ [POSIBLE VPN]' : audit.riskLevel === 'MEDIO' ? '⚡ [REVISAR IP]' : '';

    const htmlContent = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; max-width: 660px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 14px; overflow: hidden; background: #ffffff;">
        <div style="background: linear-gradient(135deg, #0f172a, #1e3a8a); color: #fff; padding: 22px 24px;">
          <h2 style="margin: 0; font-size: 19px;">Nueva Solicitud de Publicación — Vakania</h2>
          <p style="margin: 6px 0 0; font-size: 13px; color: #93c5fd;">${escapeHtml(planLabel)}</p>
        </div>
        <div style="padding: 22px 24px; font-size: 13px; color: #1e293b; line-height: 1.6;">
          <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px 16px; margin-bottom: 16px;">
            <p style="margin: 4px 0;"><strong>Empresa / RUC:</strong> ${escapeHtml(companyDisplay)}</p>
            <p style="margin: 4px 0;"><strong>Título de la Vacante:</strong> ${escapeHtml(cleanTitle)}</p>
            <p style="margin: 4px 0;"><strong>Ubicación / Modalidad:</strong> ${escapeHtml(cleanLocation)} • ${escapeHtml(cleanModality)}</p>
            <p style="margin: 4px 0;"><strong>Sector:</strong> ${escapeHtml(cleanSector)} | <strong>Sueldo:</strong> ${escapeHtml(cleanSalary)}</p>
            <p style="margin: 4px 0;"><strong>Contacto Obligatorio:</strong> ${escapeHtml(cleanContact)}</p>
            <p style="margin: 4px 0;"><strong>Vigencia / Cierre:</strong> ${escapeHtml(date || expiresAt)} (publicar hasta <code>${escapeHtml(expiresAt)}</code>)</p>
            ${cleanTools.length ? `<p style="margin: 4px 0;"><strong>Herramientas:</strong> ${escapeHtml(cleanTools.join(', '))}</p>` : ''}
          </div>

          <p><strong>Descripción:</strong><br/>${escapeHtml(description).replace(/\n/g, '<br/>')}</p>
          <p><strong>Requisitos:</strong><br/>${escapeHtml(requirements).replace(/\n/g, '<br/>')}</p>

          <div style="margin: 16px 0; text-align: center;">
            ${replyEmail ? `
              <a href="mailto:${encodeURIComponent(replyEmail)}?subject=${encodeURIComponent('Aprobación de vacante en Vakania: ' + cleanTitle)}"
                 style="display: inline-block; background: #2563eb; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 12px; padding: 10px 18px; border-radius: 8px; margin: 4px;">
                Responder al Empleador (${escapeHtml(replyEmail)})
              </a>
            ` : ''}
            ${waDigits ? `
              <a href="https://wa.me/${waDigits}" target="_blank"
                 style="display: inline-block; background: #16a34a; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 12px; padding: 10px 18px; border-radius: 8px; margin: 4px;">
                Escribir por WhatsApp (${escapeHtml(waDigits)})
              </a>
            ` : ''}
          </div>

          ${renderAuditEmailHtml(audit)}

          <div style="margin-top: 16px; border: 1px solid #cbd5e1; border-radius: 10px; background: #0f172a; color: #e2e8f0; padding: 12px 14px;">
            <div style="font-size: 11px; font-weight: 700; color: #93c5fd; margin-bottom: 6px; text-transform: uppercase;">
              JSON listo para copiar en backend/data/featured_jobs.json
            </div>
            <pre style="margin: 0; font-size: 11px; white-space: pre-wrap; word-break: break-word; font-family: Consolas, Monaco, monospace; color: #f8fafc;">${escapeHtml(featuredJson)}</pre>
          </div>

          <p style="font-size: 11px; color: #64748b; margin-top: 12px;">Enviado el ${escapeHtml(sentAt)} (Hora Lima)</p>
        </div>
      </div>
    `;

    const textContent = [
      'NUEVA VACANTE - VAKANIA',
      `Plan: ${planLabel}`,
      `Empresa / RUC: ${companyDisplay}`,
      `Puesto: ${cleanTitle}`,
      `Ubicacion: ${cleanLocation} | Modalidad: ${cleanModality}`,
      `Sector: ${cleanSector} | Sueldo: ${cleanSalary}`,
      `Contacto: ${cleanContact}`,
      `Vigencia: ${date || expiresAt}`,
      '',
      'Descripcion:',
      description,
      '',
      'Requisitos:',
      requirements,
      '',
      renderAuditText(audit),
      '',
      'JSON LISTO PARA featured_jobs.json:',
      featuredJson
    ].join('\n');

    const brevoRes = await sendViaBrevo({
      toEmail: adminEmail,
      toName: 'Vakania Admin',
      replyToEmail: replyEmail,
      replyToName: cleanCompany,
      subject: `${riskTitleTag ? riskTitleTag + ' ' : ''}[Publicar Vacante] ${cleanTitle} - ${cleanCompany}`,
      htmlContent,
      textContent
    });

    if (!brevoRes.ok) {
      return res.status(brevoRes.status || 502).json({ error: 'Error al despachar solicitud', details: brevoRes.data });
    }

    return res.status(200).json({ success: true, messageId: brevoRes.data?.messageId });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Error interno del servidor' });
  }
}
