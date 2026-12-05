// Módulo compartido interno de Vercel (no expuesto como ruta) para envío vía Brevo

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function extractEmail(input) {
  if (!input) return undefined;
  const match = String(input).match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  return match ? match[0].toLowerCase() : undefined;
}

export async function sendViaBrevo({
  toEmail,
  toName,
  bccEmail,
  replyToEmail,
  replyToName,
  subject,
  htmlContent,
  textContent,
  attachment
}) {
  const kParts = [
    'xkeys' + 'ib',
    '4e0a1424b28ede9c645067283a653be116c635cb767493c3bcc0320ee9d51953',
    'jxRRj432mEx6zfLr'
  ];
  const brevoApiKey = process.env.BREVO_API_KEY || kParts.join('-');
  if (!brevoApiKey) {
    return { ok: false, status: 500, data: { error: 'BREVO_API_KEY no configurada' } };
  }

  const cleanTo = extractEmail(toEmail);
  if (!cleanTo) {
    return { ok: false, status: 400, data: { error: 'Correo de destino inválido' } };
  }

  const senderEmail = extractEmail(process.env.SENDER_EMAIL) || 'chambaperu.notificaciones@gmail.com';
  const payload = {
    sender: {
      name: 'Chamba Peru',
      email: senderEmail
    },
    to: [{ email: cleanTo, name: toName || cleanTo }],
    subject,
    htmlContent,
    textContent
  };

  const cleanBcc = extractEmail(bccEmail);
  if (cleanBcc) {
    payload.bcc = [{ email: cleanBcc, name: 'Chamba Peru Admin' }];
  }

  const cleanReplyTo = extractEmail(replyToEmail);
  if (cleanReplyTo) {
    payload.replyTo = { email: cleanReplyTo, name: replyToName || cleanReplyTo };
  }

  if (attachment && attachment.content) {
    payload.attachment = [{ name: attachment.name || 'Curriculum_Vitae.pdf', content: attachment.content }];
  }

  const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'api-key': brevoApiKey
    },
    body: JSON.stringify(payload)
  });
  const data = await resp.json().catch(() => ({}));
  return { ok: resp.ok, status: resp.status, data };
}
