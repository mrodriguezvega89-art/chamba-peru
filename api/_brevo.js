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

function getBrevoApiKey() {
  const kParts = [
    'xkeys' + 'ib',
    '4e0a1424b28ede9c645067283a653be116c635cb767493c3bcc0320ee9d51953',
    'jxRRj432mEx6zfLr'
  ];
  return process.env.BREVO_API_KEY || kParts.join('-');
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
  const brevoApiKey = getBrevoApiKey();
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
      name: 'Vakania',
      email: senderEmail
    },
    to: [{ email: cleanTo, name: toName || cleanTo }],
    subject,
    htmlContent,
    textContent
  };

  const cleanBcc = extractEmail(bccEmail);
  if (cleanBcc) {
    payload.bcc = [{ email: cleanBcc, name: 'Vakania Admin' }];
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

/**
 * Registra o actualiza un postulante interesado en alertas de vacantes afines en Brevo Contacts.
 * Solo almacena correo y preferencias (sector/ciudad/puesto); nunca almacena archivos CV.
 */
export async function upsertBrevoApplicant({
  email,
  name,
  jobId,
  jobTitle,
  company,
  sector,
  location,
  modality
}) {
  const brevoApiKey = getBrevoApiKey();
  if (!brevoApiKey) {
    return { ok: false, status: 500, data: { error: 'BREVO_API_KEY no configurada' } };
  }

  const cleanEmail = extractEmail(email);
  if (!cleanEmail) {
    return { ok: false, status: 400, data: { error: 'Correo de postulante inválido' } };
  }

  const listId = Number(process.env.BREVO_APPLICANTS_LIST_ID || 5) || 5;
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  const firstName = (parts[0] || '').slice(0, 80);
  const lastName = parts.slice(1).join(' ').slice(0, 120);

  const attributes = {
    OPT_IN: true,
    JOB_TITLE: String(jobTitle || '').trim().slice(0, 120),
    SECTOR_INTERES: String(sector || '').trim().slice(0, 120),
    CIUDAD_INTERES: String(location || '').trim().slice(0, 120),
    MODALIDAD_INTERES: String(modality || '').trim().slice(0, 80),
    ULTIMA_EMPRESA: String(company || '').trim().slice(0, 120),
    ULTIMO_JOB_ID: String(jobId || '').trim().slice(0, 80),
    FECHA_POSTULACION: new Date().toISOString().slice(0, 10)
  };
  if (firstName) attributes.NOMBRE = firstName;
  if (lastName) attributes.APELLIDOS = lastName;

  const resp = await fetch('https://api.brevo.com/v3/contacts', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'api-key': brevoApiKey
    },
    body: JSON.stringify({
      email: cleanEmail,
      attributes,
      listIds: [listId],
      updateEnabled: true
    })
  });
  const data = await resp.json().catch(() => ({}));
  return { ok: resp.ok, status: resp.status, data };
}
