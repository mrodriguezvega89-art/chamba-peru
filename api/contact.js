// Serverless Function para Vercel: Formulario directo de Contacto y Soporte hacia el correo administrador
import { sendViaBrevo, escapeHtml, extractEmail } from './_brevo.js';
import { inspectConnectionAudit, renderAuditEmailHtml, renderAuditText } from './_audit.js';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido. Solo POST.' });

  try {
    const { name, email, phone, topic, message, legalConsentAccepted, clientMeta } = req.body || {};
    const cleanName = String(name || '').trim();
    const cleanEmail = extractEmail(email);
    const cleanPhone = String(phone || '').trim();
    const cleanTopic = String(topic || 'Consulta General / Soporte').trim();
    const cleanMessage = String(message || '').trim();
    const consentStatus = legalConsentAccepted !== false ? 'Aceptado al enviar' : 'Implícito al enviar';

    if (!cleanName || !cleanEmail || cleanMessage.length < 5) {
      return res.status(400).json({
        error: 'Completa tu nombre, un correo electrónico válido y tu mensaje (mínimo 5 caracteres).'
      });
    }

    const adminEmail = process.env.ADMIN_EMAIL || 'contacto@vakania.com';
    const sentAt = new Date().toLocaleString('es-PE', { timeZone: 'America/Lima' });
    const waDigits = cleanPhone.replace(/\D/g, '');
    const waLink = waDigits.length >= 9
      ? `https://wa.me/${waDigits.startsWith('51') ? waDigits : '51' + waDigits}`
      : '';
    const audit = await inspectConnectionAudit(req, clientMeta);

    const htmlContent = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; max-width: 620px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 14px; overflow: hidden; background: #ffffff;">
        <div style="background: linear-gradient(135deg, #0f172a, #1e3a8a); color: #ffffff; padding: 22px 24px;">
          <span style="display: inline-block; background: rgba(255,255,255,0.16); color: #dbeafe; font-size: 11px; font-weight: 700; padding: 4px 10px; border-radius: 999px; text-transform: uppercase;">
            Contacto Web — Vakania
          </span>
          <h2 style="margin: 10px 0 4px; font-size: 20px;">${escapeHtml(cleanTopic)}</h2>
          <p style="margin: 0; font-size: 13px; color: #bfdbfe;">Enviado por ${escapeHtml(cleanName)} (${escapeHtml(cleanEmail)})</p>
        </div>

        <div style="padding: 22px 24px; color: #1e293b; font-size: 13px; line-height: 1.6;">
          <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px 16px; margin-bottom: 18px;">
            <p style="margin: 4px 0;"><strong>Remitente:</strong> ${escapeHtml(cleanName)}</p>
            <p style="margin: 4px 0;"><strong>Correo para responder:</strong> <a href="mailto:${escapeHtml(cleanEmail)}" style="color: #2563eb;">${escapeHtml(cleanEmail)}</a></p>
            <p style="margin: 4px 0;"><strong>Teléfono / WhatsApp:</strong> ${escapeHtml(cleanPhone || 'No especificado')}</p>
            <p style="margin: 4px 0;"><strong>Motivo:</strong> ${escapeHtml(cleanTopic)}</p>
            <p style="margin: 4px 0;"><strong>Autorización de contacto (Términos y Ley N.º 29733):</strong> ${escapeHtml(consentStatus)}</p>
          </div>

          <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #64748b; margin-bottom: 6px;">
            Mensaje recibido:
          </div>
          <div style="background: #eff6ff; border-left: 4px solid #2563eb; padding: 14px 16px; border-radius: 8px; color: #1e3a8a; margin-bottom: 20px;">
            ${escapeHtml(cleanMessage).replace(/\n/g, '<br/>')}
          </div>

          <div style="text-align: center; margin: 18px 0 6px;">
            <a href="mailto:${encodeURIComponent(cleanEmail)}?subject=${encodeURIComponent('Re: ' + cleanTopic + ' — Vakania')}"
               style="display: inline-block; background: #2563eb; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 13px; padding: 11px 22px; border-radius: 10px; margin: 4px;">
              Responder al Remitente
            </a>
            ${waLink ? `
              <a href="${waLink}" target="_blank"
                 style="display: inline-block; background: #16a34a; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 13px; padding: 11px 22px; border-radius: 10px; margin: 4px;">
                Escribir por WhatsApp
              </a>
            ` : ''}
          </div>

          ${renderAuditEmailHtml(audit)}
          <p style="font-size: 11px; color: #64748b; margin: 12px 0 0;">
            Fecha (Lima): ${escapeHtml(sentAt)}
          </p>
        </div>
      </div>
    `;

    const textContent = `CONTACTO WEB - VAKANIA\nMotivo: ${cleanTopic}\nNombre: ${cleanName}\nCorreo: ${cleanEmail}\nWhatsApp/Tel: ${cleanPhone || '-'}\nAutorización de contacto (Términos y Ley N.º 29733): ${consentStatus}\nFecha: ${sentAt}\n\nMensaje:\n${cleanMessage}\n\n${renderAuditText(audit)}`;

    const brevoRes = await sendViaBrevo({
      toEmail: adminEmail,
      toName: 'Vakania Soporte',
      replyToEmail: cleanEmail,
      replyToName: cleanName,
      subject: `[Contacto Web] ${cleanTopic} - ${cleanName}`,
      htmlContent,
      textContent
    });

    if (!brevoRes.ok) {
      return res.status(brevoRes.status || 502).json({
        error: 'No se pudo enviar el mensaje en este momento.',
        details: brevoRes.data
      });
    }

    return res.status(200).json({
      success: true,
      messageId: brevoRes.data?.messageId
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Error interno del servidor' });
  }
}
