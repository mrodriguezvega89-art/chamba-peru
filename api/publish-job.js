// Serverless Function para Vercel: Publicación directa de vacantes por empleadores vía Brevo
import { sendViaBrevo } from './_brevo.js';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido. Solo POST.' });

  try {
    const { company, title, contact, description, requirements, date, planType, clientIp } = req.body || {};
    if (!company || !title || !contact || !description || !requirements) {
      return res.status(400).json({ error: 'Faltan campos obligatorios de la vacante.' });
    }

    const adminEmail = 'todoventasperu@outlook.com.pe';
    const planLabel = planType === 'GRATIS_15'
      ? '🟢 1ra Publicación GRATIS (15 días en el TOP)'
      : '⭐ Plan S/ 5.00 soles (2 vacantes x 1 mes en el TOP vía Yape/Plin)';
    const sentAt = new Date().toLocaleString('es-PE', { timeZone: 'America/Lima' });

    const htmlContent = `
      <div style="font-family: Arial, sans-serif; max-width: 620px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
        <div style="background: #0f172a; color: #fff; padding: 20px 24px;">
          <h2 style="margin: 0; font-size: 18px;">Nueva Solicitud de Publicación — Chamba Perú</h2>
          <p style="margin: 6px 0 0; font-size: 13px; color: #93c5fd;">${planLabel}</p>
        </div>
        <div style="padding: 20px 24px; font-size: 13px; color: #1e293b; line-height: 1.6;">
          <p><strong>Empresa / RUC:</strong> ${company}</p>
          <p><strong>Título de la Vacante:</strong> ${title}</p>
          <p><strong>Contacto Obligatorio:</strong> ${contact}</p>
          <p><strong>Vigencia / Fecha:</strong> ${date || 'Por definir'}</p>
          <p><strong>Descripción:</strong><br/>${String(description).replace(/\n/g, '<br/>')}</p>
          <p><strong>Requisitos:</strong><br/>${String(requirements).replace(/\n/g, '<br/>')}</p>
          <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 16px 0;" />
          <p style="font-size: 11px; color: #64748b;">IP Verificada: ${clientIp || 'No disponible'} | Fecha: ${sentAt}</p>
        </div>
      </div>
    `;

    const textContent = `NUEVA VACANTE - CHAMBA PERU\nPlan: ${planLabel}\nEmpresa: ${company}\nPuesto: ${title}\nContacto: ${contact}\nFecha: ${date || '-'}\n\nDescripción:\n${description}\n\nRequisitos:\n${requirements}\n\nIP: ${clientIp || '-'} | ${sentAt}`;

    const replyEmail = String(contact).includes('@') ? String(contact).trim() : undefined;
    const brevoRes = await sendViaBrevo({
      toEmail: adminEmail,
      toName: 'Chamba Perú Admin',
      replyToEmail: replyEmail,
      replyToName: company,
      subject: `[Publicar Vacante] ${title} - ${company}`,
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
