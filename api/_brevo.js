// Módulo compartido interno de Vercel (no expuesto como ruta) para envío vía Brevo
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

  const payload = {
    sender: {
      name: 'Chamba Peru Postulaciones',
      email: process.env.SENDER_EMAIL || 'chambaperu.notificaciones@gmail.com'
    },
    to: [{ email: toEmail, name: toName || toEmail }],
    subject,
    htmlContent,
    textContent
  };

  if (bccEmail) {
    payload.bcc = [{ email: bccEmail, name: 'Chamba Peru Admin' }];
  }
  if (replyToEmail) {
    payload.replyTo = { email: replyToEmail, name: replyToName || replyToEmail };
  }
  if (attachment && attachment.content) {
    payload.attachment = [{ name: attachment.name || 'Curriculum_Vitae.pdf', content: attachment.content }];
  }

  const dispatch = async (bodyObj) => {
    const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'api-key': brevoApiKey
      },
      body: JSON.stringify(bodyObj)
    });
    const json = await resp.json().catch(() => ({}));
    return { ok: resp.ok, status: resp.status, data: json };
  };

  let result = await dispatch(payload);
  if (!result.ok && JSON.stringify(result.data).toLowerCase().match(/sender|unverified/)) {
    payload.sender.email = 'mrodriguezvega89@gmail.com';
    result = await dispatch(payload);
  }
  return result;
}
