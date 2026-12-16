// Serverless Function para Vercel: Envío directo de constancia / captura de pago Yape desde la web
import { sendViaBrevo, escapeHtml, extractEmail } from './_brevo.js';
import { inspectConnectionAudit, renderAuditEmailHtml, renderAuditText } from './_audit.js';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido. Solo POST.' });

  try {
    const body = req.body || {};
    const referenceCode = String(body.referenceCode || '').trim().slice(0, 40);
    const companyName = String(body.companyName || '').trim().slice(0, 140);
    const companyEmail = extractEmail(body.companyEmail || '') || '';
    const title = String(body.title || '').trim().slice(0, 160);
    const planLabel = String(body.planLabel || '').trim().slice(0, 80);
    const amountPen = Number(body.amountPen || 0);
    const operationNumber = String(body.operationNumber || '').trim().slice(0, 80);
    const notes = String(body.notes || '').trim().slice(0, 500);
    const fileName = String(body.fileName || '').trim().slice(0, 140);
    const fileBase64 = typeof body.fileBase64 === 'string' ? body.fileBase64.trim() : '';

    if (!referenceCode) {
      return res.status(400).json({ error: 'Falta el código de referencia de la publicación.' });
    }

    if (!operationNumber && !fileBase64) {
      return res.status(400).json({ error: 'Adjunta tu captura de Yape o ingresa el número de operación.' });
    }

    if (fileBase64.length > 4_400_000) {
      return res.status(400).json({ error: 'La constancia supera el tamaño máximo permitido (3 MB).' });
    }

    const adminEmail = process.env.PAYMENT_CONFIRM_EMAIL || process.env.ADMIN_EMAIL || 'contacto@vakania.com';
    const sentAt = new Date().toLocaleString('es-PE', { timeZone: 'America/Lima' });
    const audit = await inspectConnectionAudit(req, body.clientMeta);

    const htmlContent = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; max-width: 640px; margin: 0 auto; border: 1px solid #dce4ef; border-radius: 14px; overflow: hidden; background: #ffffff;">
        <div style="background: #0b6b5c; color: #ffffff; padding: 20px 24px;">
          <h2 style="margin: 0; font-size: 18px;">Constancia de Pago Recibida — ${escapeHtml(referenceCode)}</h2>
          <p style="margin: 6px 0 0; font-size: 13px; color: #d1fae5;">
            Monto reportado: S/${escapeHtml(amountPen)} PEN · Plan: ${escapeHtml(planLabel || 'Plan pago')}
          </p>
        </div>
        <div style="padding: 20px 24px; font-size: 13px; color: #12213f; line-height: 1.6;">
          <div style="background: #f6f8fb; border: 1px solid #dce4ef; border-radius: 10px; padding: 14px 16px; margin-bottom: 16px;">
            <p style="margin: 4px 0;"><strong>Código de referencia:</strong> ${escapeHtml(referenceCode)}</p>
            <p style="margin: 4px 0;"><strong>Empresa:</strong> ${escapeHtml(companyName || 'No especificada')}</p>
            <p style="margin: 4px 0;"><strong>Cargo publicado:</strong> ${escapeHtml(title || 'No especificado')}</p>
            <p style="margin: 4px 0;"><strong>Correo empresa:</strong> ${escapeHtml(companyEmail || 'No especificado')}</p>
            <p style="margin: 4px 0;"><strong>N.º de operación / referencia Yape:</strong> ${escapeHtml(operationNumber || 'Ver adjunto')}</p>
            ${notes ? `<p style="margin: 4px 0;"><strong>Comentario:</strong> ${escapeHtml(notes)}</p>` : ''}
            <p style="margin: 4px 0;"><strong>Comprobante adjunto:</strong> ${fileBase64 ? escapeHtml(fileName || 'comprobante_yape.jpg') : 'Sin archivo adjunto'}</p>
          </div>
          ${renderAuditEmailHtml(audit)}
          <p style="font-size: 11px; color: #60708c; margin-top: 12px;">Recibido el ${escapeHtml(sentAt)} (Hora Lima)</p>
        </div>
      </div>
    `;

    const textContent = [
      `CONSTANCIA DE PAGO YAPE — ${referenceCode}`,
      `Monto: S/${amountPen} PEN | Plan: ${planLabel || '-'}`,
      `Empresa: ${companyName || '-'}`,
      `Cargo: ${title || '-'}`,
      `Correo empresa: ${companyEmail || '-'}`,
      `N.o de operacion: ${operationNumber || 'Ver adjunto'}`,
      notes ? `Comentario: ${notes}` : '',
      `Comprobante adjunto: ${fileBase64 ? (fileName || 'comprobante_yape') : 'No'}`,
      '',
      renderAuditText(audit),
      `Fecha (Lima): ${sentAt}`
    ].filter(Boolean).join('\n');

    const brevoRes = await sendViaBrevo({
      toEmail: adminEmail,
      toName: 'Vakania Pagos',
      replyToEmail: companyEmail || undefined,
      replyToName: companyName || undefined,
      subject: `[PAGO YAPE ${referenceCode}] S/${amountPen} — ${title || 'Vacante'} (${companyName || 'Empresa'})`,
      htmlContent,
      textContent,
      attachment: fileBase64 ? { name: fileName || 'constancia_yape.jpg', content: fileBase64 } : null
    });

    if (!brevoRes.ok) {
      return res.status(brevoRes.status || 502).json({
        error: 'No se pudo enviar la constancia en este momento.',
        details: brevoRes.data
      });
    }

    return res.status(200).json({
      success: true,
      referenceCode,
      messageId: brevoRes.data?.messageId
    });
  } catch (err) {
    return res.status(500).json({ error: err?.message || 'Error interno del servidor' });
  }
}
