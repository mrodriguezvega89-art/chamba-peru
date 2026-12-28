// Serverless Function para Vercel: Envío Automático de CVs por Servidor
// Entrega directa al empleador, confirmación al postulante y registro opcional para alertas de empleo afines.
import { sendViaBrevo, upsertBrevoApplicant, escapeHtml, extractEmail } from './_brevo.js';
import { inspectConnectionAudit } from './_audit.js';
import { getUpstashConfig, getSupabaseConfig } from './_publications.js';

async function saveCandidateAlert(profile) {
  const backends = [];

  const brevoContact = await upsertBrevoApplicant(profile).catch(() => ({ ok: false }));
  if (brevoContact?.ok) backends.push('brevo_contacts');

  const sb = getSupabaseConfig();
  if (sb) {
    try {
      const res = await fetch(`${sb.url}/rest/v1/candidate_alerts?on_conflict=email`, {
        method: 'POST',
        headers: {
          apikey: sb.key,
          Authorization: `Bearer ${sb.key}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal'
        },
        body: JSON.stringify({
          email: profile.email,
          name: profile.name,
          last_job_id: profile.jobId || null,
          last_job_title: profile.jobTitle,
          last_company: profile.company || null,
          sector: profile.sector || null,
          location: profile.location || null,
          modality: profile.modality || null,
          alerts_opt_in: true,
          updated_at: profile.updatedAt
        })
      });
      if (res.ok) backends.push('supabase');
    } catch {
      // No interrumpir postulación si la tabla opcional aún no existe
    }
  }

  const kv = getUpstashConfig();
  if (kv) {
    try {
      const headers = { Authorization: `Bearer ${kv.token}` };
      const r1 = await fetch(
        `${kv.url}/set/${encodeURIComponent(`vakania_candidate:${profile.email}`)}/${encodeURIComponent(JSON.stringify(profile))}`,
        { method: 'POST', headers }
      );
      await fetch(
        `${kv.url}/sadd/${encodeURIComponent('vakania_candidates_index')}/${encodeURIComponent(profile.email)}`,
        { method: 'POST', headers }
      ).catch(() => null);
      if (r1.ok) backends.push('upstash');
    } catch {
      // No bloquear respuesta si KV falla
    }
  }

  return { saved: backends.length > 0, backends };
}

function buildApplicantConfirmEmail({
  applicantEmail,
  name,
  jobTitle,
  company,
  fileName,
  jobUrl,
  alertsOptIn,
  preferenceLabel,
  supportEmail,
  sentAtPeru
}) {
  const alertNoticeHtml = alertsOptIn
    ? `<div style="background:#f0f9f6;border:1px solid #bbdfd6;border-radius:10px;padding:12px 14px;margin:14px 0;color:#0b4f44;font-size:12.5px;">
        <strong>Alertas activadas según tu postulación:</strong> guardamos tu correo (<strong>${escapeHtml(applicantEmail)}</strong>) y tu interés en <strong>${escapeHtml(preferenceLabel)}</strong> para avisarte cuando publiquen vacantes recientes similares. Nunca almacenamos tu archivo CV. Puedes cancelar cuando quieras respondiendo a <a href="mailto:${escapeHtml(supportEmail)}?subject=Cancelar%20alertas%20Vakania">${escapeHtml(supportEmail)}</a>.
      </div>`
    : '';

  const htmlContent = `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;max-width:580px;margin:0 auto;border:1px solid #dce4ef;border-radius:14px;overflow:hidden;background:#ffffff;">
      <div style="background:#102a4c;color:#ffffff;padding:20px 24px;">
        <h2 style="margin:0;font-size:18px;">Tu CV fue enviado con éxito</h2>
        <p style="margin:6px 0 0;font-size:13px;color:#7de2cf;">${escapeHtml(jobTitle)} · ${escapeHtml(company || 'Empresa en Vakania')}</p>
      </div>
      <div style="padding:20px 24px;font-size:13px;color:#12213f;line-height:1.65;">
        <p>Hola <strong>${escapeHtml(name)}</strong>,</p>
        <p>Confirmamos que recibimos y entregamos tu currículum directamente a <strong>${escapeHtml(company || 'la empresa contratante')}</strong> para el puesto <strong>${escapeHtml(jobTitle)}</strong>.</p>
        <div style="background:#f6f8fb;border:1px solid #dce4ef;border-radius:10px;padding:12px 14px;margin:14px 0;">
          <p style="margin:4px 0;"><strong>Archivo enviado:</strong> ${escapeHtml(fileName || 'Curriculum_Vitae.pdf')}</p>
          <p style="margin:4px 0;"><strong>Fecha de entrega:</strong> ${escapeHtml(sentAtPeru)}</p>
          <p style="margin:4px 0;"><strong>Estado:</strong> Entregado al correo oficial del empleador</p>
        </div>
        ${alertNoticeHtml}
        <div style="text-align:center;margin:20px 0;">
          <a href="${escapeHtml(jobUrl)}" style="display:inline-block;background:#0b6b5c;color:#ffffff;text-decoration:none;font-weight:700;padding:11px 22px;border-radius:10px;">
            Ver vacante o seguir explorando →
          </a>
        </div>
        <p style="font-size:12px;color:#60708c;">
          La evaluación y el contacto posterior dependen directamente de ${escapeHtml(company || 'la empresa')}. Recuerda: ninguna oferta legítima en Vakania cobra por postular ni por entrevistas.<br/>
          Conforme a nuestros Términos y Condiciones y la Ley N.º 29733, autorizaste a Vakania a contactarte por correo electrónico. Si deseas ejercer tus derechos ARCO o darte de baja en cualquier momento, escribe a <a href="mailto:${escapeHtml(supportEmail)}?subject=Dar%20de%20baja%20Vakania">${escapeHtml(supportEmail)}</a>.
        </p>
      </div>
    </div>
  `;

  const textContent = [
    `Hola ${name}:`,
    '',
    `Confirmamos que tu CV (${fileName || 'Curriculum_Vitae.pdf'}) fue entregado directamente a ${company || 'la empresa'} para la vacante "${jobTitle}".`,
    `Fecha de entrega: ${sentAtPeru}`,
    alertsOptIn
      ? `Alertas activadas: guardamos tu correo (${applicantEmail}) e interés (${preferenceLabel}) para enviarte vacantes recientes afines. Nunca almacenamos tu archivo CV. Para darte de baja escribe a ${supportEmail}.`
      : null,
    `Ver vacante / explorar más empleos: ${jobUrl}`,
    `Consultas: ${supportEmail}`
  ].filter(Boolean).join('\n');

  return { htmlContent, textContent };
}

export default async function handler(req, res) {
  // Configuración de CORS para permitir solicitudes desde el frontend
  res.setHeader('Access-Control-Allow-Credentials', true);
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS,PATCH,DELETE,POST,PUT');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version'
  );

  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método no permitido. Solo POST.' });
  }

  try {
    const {
      name,
      phone,
      email,
      message,
      jobId,
      jobTitle,
      company,
      sector,
      location,
      modality,
      alertsOptIn,
      legalConsentAccepted,
      clientMeta,
      targetEmail,
      clientIp,
      fileName,
      fileBase64
    } = req.body || {};

    const cleanName = String(name || '').trim().slice(0, 120);
    const cleanJobTitle = String(jobTitle || '').trim().slice(0, 160);
    const cleanCompany = String(company || '').trim().slice(0, 140);
    const cleanSector = String(sector || '').trim().slice(0, 120);
    const cleanLocation = String(location || '').trim().slice(0, 120);
    const cleanModality = String(modality || '').trim().slice(0, 80);
    const cleanJobId = String(jobId || '').trim().slice(0, 80);
    const wantsAlerts = alertsOptIn !== false;
    const hasLegalConsent = legalConsentAccepted !== false;

    const applicantEmail = extractEmail(email);
    if (!cleanName || !applicantEmail || !cleanJobTitle) {
      return res.status(400).json({ error: 'Faltan campos obligatorios (nombre, correo válido o puesto).' });
    }

    const adminCopy = process.env.ADMIN_EMAIL || 'contacto@vakania.com';
    const companyDestination = extractEmail(targetEmail);
    if (!companyDestination) {
      return res.status(400).json({ error: 'La vacante no tiene un correo de recepción válido configurado.' });
    }
    const audit = await inspectConnectionAudit(req, clientMeta);
    const resolvedIp = audit.ip && audit.ip !== 'No expuesta' ? audit.ip : (clientIp || 'Conexión verificada en servidor');
    const resolvedDevice = `${audit.deviceSummary} (${audit.deviceShortId})`;
    const sentAtPeru = new Date().toLocaleString('es-PE', { timeZone: 'America/Lima' });

    const cleanPhone = (phone || '').replace(/\D/g, '');
    const waLink = cleanPhone.length >= 9
      ? `https://wa.me/${cleanPhone.startsWith('51') ? cleanPhone : '51' + cleanPhone}`
      : '';

    const htmlContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; color: #1e293b; margin: 0; padding: 20px; }
          .container { max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 16px; overflow: hidden; border: 1px solid #e2e8f0; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05); }
          .header { background: linear-gradient(135deg, #1e40af, #2563eb); color: #ffffff; padding: 28px 24px; text-align: center; }
          .header h1 { margin: 0 0 6px 0; font-size: 22px; font-weight: 800; letter-spacing: -0.5px; }
          .header p { margin: 0; font-size: 13px; opacity: 0.9; }
          .badge { display: inline-block; background: #dbeafe; color: #1e40af; font-weight: 700; font-size: 11px; padding: 4px 10px; rounded-full: 9999px; margin-top: 10px; border-radius: 20px; text-transform: uppercase; }
          .body { padding: 24px; }
          .lead { font-size: 14px; line-height: 1.5; color: #334155; margin-bottom: 20px; }
          .table-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 16px; margin-bottom: 20px; }
          .row { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #f1f5f9; font-size: 13px; }
          .row:last-child { border-bottom: none; }
          .label { color: #64748b; font-weight: 500; }
          .value { color: #0f172a; font-weight: 600; text-align: right; }
          .msg-box { background: #eff6ff; border-left: 4px solid #3b82f6; padding: 14px; border-radius: 8px; font-size: 13px; color: #1e3a8a; margin-bottom: 20px; line-height: 1.6; }
          .attachment-notice { background: #ecfdf5; border: 1px solid #a7f3d0; color: #065f46; padding: 14px; border-radius: 10px; font-size: 13px; display: flex; align-items: center; gap: 8px; font-weight: 600; margin-bottom: 24px; }
          .actions { text-align: center; margin-bottom: 10px; }
          .btn { display: inline-block; background: #2563eb; color: #ffffff !important; text-decoration: none; font-weight: 700; font-size: 13px; padding: 12px 24px; border-radius: 10px; margin: 4px; }
          .btn-wa { background: #16a34a; }
          .footer { background: #f1f5f9; padding: 16px 24px; text-align: center; font-size: 11px; color: #64748b; border-top: 1px solid #e2e8f0; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <span class="badge">Vakania · Bolsa de empleos en Perú</span>
            <h1>Nueva Postulación Recibida</h1>
            <p>Puesto: <strong>${escapeHtml(jobTitle)}</strong> en <strong>${escapeHtml(company)}</strong></p>
          </div>
          
          <div class="body">
            <p class="lead">
              Estimado equipo de selección de <strong>${escapeHtml(company)}</strong>,<br><br>
              A través de la bolsa de empleos <strong>Vakania</strong> se ha registrado un nuevo candidato interesado en su vacante laboral. A continuación se presentan los detalles y datos de contacto directo:
            </p>

            <div class="table-box">
              <div class="row">
                <span class="label">Puesto solicitado:</span>
                <span class="value">${escapeHtml(jobTitle)}</span>
              </div>
              <div class="row">
                <span class="label">Nombre del Postulante:</span>
                <span class="value">${escapeHtml(name)}</span>
              </div>
              <div class="row">
                <span class="label">Teléfono / WhatsApp:</span>
                <span class="value">${escapeHtml(phone || 'No especificado')}</span>
              </div>
              <div class="row">
                <span class="label">Correo Electrónico:</span>
                <span class="value">${escapeHtml(applicantEmail)}</span>
              </div>
              <div class="row">
                <span class="label">Fecha y Hora de Envío:</span>
                <span class="value">${new Date().toLocaleString('es-PE', { timeZone: 'America/Lima' })}</span>
              </div>
              <div class="row">
                <span class="label">IP de Origen (Verificada):</span>
                <span class="value">${escapeHtml(resolvedIp)}</span>
              </div>
              <div class="row">
                <span class="label">Dispositivo detectado:</span>
                <span class="value">${escapeHtml(resolvedDevice)}</span>
              </div>
            </div>

            ${message ? `
              <div style="margin-bottom: 6px; font-size: 12px; font-weight: 700; color: #475569; text-transform: uppercase;">
                Mensaje de Presentación del Candidato:
              </div>
              <div class="msg-box">
                "${escapeHtml(message).replace(/\n/g, '<br>')}"
              </div>
            ` : ''}

            <div class="attachment-notice">
              📎 <strong>Archivo Adjunto:</strong> El Currículum Vitae (${escapeHtml(fileName || 'CV.pdf')}) está adjunto a este correo electrónico listo para su revisión y descarga.
            </div>

            <div class="actions">
              <a href="mailto:${encodeURIComponent(applicantEmail)}?subject=Contacto%20por%20Postulaci%C3%B3n%20a%20${encodeURIComponent(jobTitle)}" class="btn">
                Responder al Postulante
              </a>
              ${waLink ? `
                <a href="${waLink}" class="btn btn-wa" target="_blank">
                  Contactar por WhatsApp
                </a>
              ` : ''}
            </div>
          </div>

          <div class="footer">
            Este mensaje fue emitido automáticamente por <strong>Vakania</strong> (https://vakania.com) en respuesta a la postulación del candidato.<br>
            Copia de respaldo archivada para auditoría en ${adminCopy}.<br>
            Alertas de empleo al candidato: ${wantsAlerts ? `Activadas (${escapeHtml(cleanSector || 'General')} · ${escapeHtml(cleanLocation || 'Perú')})` : 'No solicitadas'}.
          </div>
        </div>
      </body>
      </html>
    `;

    const textContent = `VAKANIA PERU - NUEVA POSTULACION RECIBIDA

Puesto al que postula: ${jobTitle}
Empresa: ${company}

DATOS DEL CANDIDATO:
- Nombre: ${name}
- Telefono / WhatsApp: ${phone || 'No especificado'}
- Correo electronico: ${email}
- Fecha y hora de envio: ${new Date().toLocaleString('es-PE', { timeZone: 'America/Lima' })}
- IP verificada: ${resolvedIp}
- Dispositivo: ${resolvedDevice}

${message ? `MENSAJE DE PRESENTACION:\n"${message}"\n\n` : ''}
CURRICULUM VITAE ADJUNTO:
El archivo de CV (${fileName || 'Curriculum_Vitae.pdf'}) se encuentra adjunto a este correo listo para su descarga y evaluacion.

Para contactar directamente al postulante, puede responder a este correo o escribir a ${email}.
Este mensaje fue generado automaticamente a traves de Vakania - Bolsa de empleos en Peru (https://vakania.com).
`;

    // Enviar a través del helper compartido de Brevo
    const brevoRes = await sendViaBrevo({
      toEmail: companyDestination,
      toName: company,
      bccEmail: adminCopy,
      replyToEmail: applicantEmail,
      replyToName: name,
      subject: `[Vakania] Postulacion con CV: ${jobTitle} - ${name} (${company})`,
      htmlContent,
      textContent,
      attachment: fileBase64 ? { name: fileName || 'Curriculum_Vitae.pdf', content: fileBase64 } : null
    });

    if (!brevoRes.ok) {
      console.error('Error en Brevo API:', brevoRes.data);
      return res.status(brevoRes.status || 502).json({
        error: 'Error al enviar por Brevo',
        details: brevoRes.data
      });
    }

    const candidateProfile = {
      email: applicantEmail,
      name: cleanName,
      jobId: cleanJobId,
      jobTitle: cleanJobTitle,
      company: cleanCompany,
      sector: cleanSector,
      location: cleanLocation,
      modality: cleanModality,
      alertsOptIn: wantsAlerts,
      legalConsentAccepted: hasLegalConsent,
      legalConsentAt: new Date().toISOString(),
      ip: resolvedIp,
      deviceSummary: audit.deviceSummary,
      deviceShortId: audit.deviceShortId,
      deviceId: audit.deviceId || '',
      deviceHardwareSig: audit.deviceHardwareSig || '',
      updatedAt: new Date().toISOString()
    };

    const jobUrl = cleanJobId
      ? `https://vakania.com/?id=${encodeURIComponent(cleanJobId)}`
      : 'https://vakania.com/';
    const preferenceLabel = [cleanSector, cleanLocation].filter(Boolean).join(' · ') || 'Empleos afines en Perú';
    const confirmEmailPayload = buildApplicantConfirmEmail({
      applicantEmail,
      name: cleanName,
      jobTitle: cleanJobTitle,
      company: cleanCompany,
      fileName,
      jobUrl,
      alertsOptIn: wantsAlerts,
      preferenceLabel,
      supportEmail: adminCopy,
      sentAtPeru
    });

    const kvForStats = cleanJobId ? getUpstashConfig() : null;
    const incrementJobCvCounter = kvForStats
      ? fetch(`${kvForStats.url}/incr/${encodeURIComponent(`vakania_job_cv_count:${cleanJobId}`)}`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${kvForStats.token}` }
        }).catch(() => null)
      : Promise.resolve(null);

    const [savedSummary, applicantConfirmRes] = await Promise.all([
      wantsAlerts
        ? saveCandidateAlert(candidateProfile)
        : Promise.resolve({ saved: false, backends: [] }),
      sendViaBrevo({
        toEmail: applicantEmail,
        toName: cleanName,
        replyToEmail: adminCopy,
        replyToName: 'Vakania',
        subject: `Postulación enviada: ${cleanJobTitle} — Vakania`,
        htmlContent: confirmEmailPayload.htmlContent,
        textContent: confirmEmailPayload.textContent
      }).catch(() => ({ ok: false })),
      incrementJobCvCounter
    ]);

    return res.status(200).json({
      success: true,
      messageId: brevoRes.data?.messageId,
      confirmationSent: Boolean(applicantConfirmRes?.ok),
      candidateSaved: Boolean(savedSummary?.saved),
      candidateStorage: savedSummary?.backends || []
    });

  } catch (error) {
    console.error('Error interno en send-cv:', error);
    return res.status(500).json({ error: error.message || 'Error interno del servidor' });
  }
}
