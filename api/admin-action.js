// Serverless Function para Vercel: Aprobación / Rechazo / Error de pago en 1 clic desde correo administrativo
import { escapeHtml } from './_brevo.js';
import {
  resolvePlan,
  verifyAdminAction,
  loadPublicationByRefOrId,
  activateDirectPublicationInStorage,
  rejectDirectPublicationInStorage,
  sendApprovalNotificationEmail,
  sendPaymentErrorNotificationEmail,
  sendRejectedNotificationEmail,
  publishDirectJobToFacebook
} from './_publications.js';

function renderAdminHtmlPage({ title, subtitle = '', tone = 'navy', bodyHtml }) {
  const headerBg = tone === 'green' ? '#0b6b5c' : tone === 'red' ? '#b91c1c' : '#102a4c';
  const subColor = tone === 'green' ? '#d1fae5' : tone === 'red' ? '#fee2e2' : '#7de2cf';
  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="robots" content="noindex, nofollow" />
  <title>${escapeHtml(title)} — Vakania Admin</title>
  <style>
    body { margin: 0; padding: 24px 16px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; background: #f3f6fb; color: #12213f; }
    .card { max-width: 560px; margin: 24px auto; background: #ffffff; border: 1px solid #dce4ef; border-radius: 16px; overflow: hidden; box-shadow: 0 12px 32px rgba(16, 42, 76, 0.08); }
    .hd { background: ${headerBg}; color: #ffffff; padding: 22px 24px; }
    .hd h1 { margin: 0; font-size: 19px; line-height: 1.3; }
    .hd p { margin: 6px 0 0; font-size: 13px; color: ${subColor}; }
    .bd { padding: 22px 24px; font-size: 14px; line-height: 1.6; }
    .box { background: #f6f8fb; border: 1px solid #dce4ef; border-radius: 12px; padding: 14px 16px; margin: 14px 0; font-size: 13px; }
    .box p { margin: 5px 0; }
    .btn { display: inline-block; width: 100%; box-sizing: border-box; text-align: center; border: 0; cursor: pointer; font-size: 15px; font-weight: 700; padding: 14px 20px; border-radius: 12px; color: #ffffff; text-decoration: none; }
    .btn-green { background: #0b6b5c; }
    .btn-red { background: #b91c1c; }
    .btn-navy { background: #102a4c; }
    .muted { font-size: 12px; color: #60708c; margin-top: 12px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="hd">
      <h1>${escapeHtml(title)}</h1>
      ${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ''}
    </div>
    <div class="bd">
      ${bodyHtml}
    </div>
  </div>
</body>
</html>`;
}

function parseParams(req) {
  let rawBody = req.body;
  if (typeof rawBody === 'string') {
    const trimmed = rawBody.trim();
    if (trimmed.startsWith('{')) {
      try {
        rawBody = JSON.parse(trimmed);
      } catch {
        rawBody = {};
      }
    } else {
      rawBody = Object.fromEntries(new URLSearchParams(trimmed));
    }
  }
  const src = { ...(req.query || {}), ...(rawBody || {}) };
  return {
    action: String(src.action || '').trim().toLowerCase(),
    ref: String(src.ref || '').trim().toUpperCase(),
    id: String(src.id || '').trim(),
    ts: String(src.ts || '').trim(),
    sig: String(src.sig || '').trim()
  };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');

  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).send(
      renderAdminHtmlPage({
        title: 'Método no permitido',
        tone: 'red',
        bodyHtml: '<p>Esta ruta solo acepta solicitudes GET o POST desde enlaces firmados de Vakania.</p>'
      })
    );
  }

  const { action, ref, id, ts, sig } = parseParams(req);
  if (!['approve', 'payment_error', 'reject'].includes(action)) {
    return res.status(400).send(
      renderAdminHtmlPage({
        title: 'Acción no válida',
        tone: 'red',
        bodyHtml: '<p>El enlace no especifica una acción válida (approve, payment_error o reject).</p>'
      })
    );
  }

  const auth = verifyAdminAction({ action, ref, jobId: id, ts, sig });
  if (!auth.ok) {
    const msg =
      auth.reason === 'expired'
        ? 'Este enlace expiró (más de 30 días). Puedes aprobar revisando el código en tu correo.'
        : 'Firma de seguridad inválida o secreto administrativo no configurado en Vercel.';
    return res.status(403).send(
      renderAdminHtmlPage({
        title: 'Enlace no autorizado',
        tone: 'red',
        bodyHtml: `<p>${escapeHtml(msg)}</p>`
      })
    );
  }

  const { record } = await loadPublicationByRefOrId({ jobId: id, referenceCode: ref });
  if (!record) {
    return res.status(404).send(
      renderAdminHtmlPage({
        title: 'Publicación no encontrada en base de datos',
        subtitle: `Código ${ref || id || '-'}`,
        tone: 'red',
        bodyHtml: `
          <p>No se encontró la solicitud <strong>${escapeHtml(ref || id)}</strong> en el almacenamiento de Vercel.</p>
          <p class="muted">Verifica que <code>UPSTASH_REDIS_REST_URL</code> y <code>UPSTASH_REDIS_REST_TOKEN</code> (o Supabase) estén activos en Vercel para guardar solicitudes previas a su aprobación.</p>
        `
      })
    );
  }

  const planConfig = resolvePlan(record.plan) || { label: record.plan || 'Plan', pricePen: 0 };
  const effectivePricePen = Number.isFinite(Number(record.customPricePen))
    ? Number(record.customPricePen)
    : Number(planConfig.pricePen || 0);
  const notifyEmail = record.communicationEmail || record.companyEmail || '-';
  const directUrl = `https://vakania.com/?id=${encodeURIComponent(record.id)}`;

  if (req.method === 'GET') {
    if (action === 'approve' && record.status === 'active') {
      return res.status(200).send(
        renderAdminHtmlPage({
          title: 'Vacante ya publicada en Vakania',
          subtitle: `${ref || record.referenceCode} · ${record.companyName}`,
          tone: 'green',
          bodyHtml: `
            <p>La vacante <strong>${escapeHtml(record.title)}</strong> ya había sido aprobada y está visible al público.</p>
            <a href="${escapeHtml(directUrl)}" class="btn btn-green">Ver vacante publicada →</a>
          `
        })
      );
    }

    const actionMeta =
      action === 'approve'
        ? {
            heading: 'Confirmar aprobación y publicación',
            subtitle: `Código ${ref || record.referenceCode} · ${planConfig.label} (S/${effectivePricePen})`,
            tone: 'green',
            btnText: '✓ Confirmar: aprobar, publicar y avisar al cliente',
            btnClass: 'btn-green',
            desc: 'Al confirmar, la vacante se publicará inmediatamente en vakania.com y se enviará el correo oficial con el enlace directo y fechas de vigencia.'
          }
        : action === 'payment_error'
          ? {
              heading: 'Reportar error en comprobante Yape',
              subtitle: `Código ${ref || record.referenceCode} · S/${effectivePricePen} PEN`,
              tone: 'red',
              btnText: '✕ Confirmar: enviar aviso de error de pago',
              btnClass: 'btn-red',
              desc: 'La vacante NO se publicará. Se enviará un correo estandarizado indicando que no se confirmó el abono y dándole el enlace para volver a subir su constancia.'
            }
          : {
              heading: 'Confirmar rechazo de publicación',
              subtitle: `Código ${ref || record.referenceCode}`,
              tone: 'navy',
              btnText: '✕ Confirmar rechazo y notificar',
              btnClass: 'btn-red',
              desc: 'La solicitud quedará marcada como rechazada (no aparecerá en Vakania) y se notificará a la empresa.'
            };

    return res.status(200).send(
      renderAdminHtmlPage({
        title: actionMeta.heading,
        subtitle: actionMeta.subtitle,
        tone: actionMeta.tone,
        bodyHtml: `
          <p>${escapeHtml(actionMeta.desc)}</p>
          <div class="box">
            <p><strong>Empresa:</strong> ${escapeHtml(record.companyName)}</p>
            <p><strong>Cargo:</strong> ${escapeHtml(record.title)}</p>
            <p><strong>Ubicación / Sector:</strong> ${escapeHtml(record.location)} · ${escapeHtml(record.category)}</p>
            <p><strong>Plan:</strong> ${escapeHtml(planConfig.label)} (S/${escapeHtml(effectivePricePen)})</p>
            <p><strong>Correo destino (aviso):</strong> ${escapeHtml(notifyEmail)}</p>
            <p><strong>Correo CVs:</strong> ${escapeHtml(record.companyEmail || '-')}</p>
            ${record.proofOperationNumber ? `<p><strong>N.º operación Yape reportado:</strong> ${escapeHtml(record.proofOperationNumber)}</p>` : ''}
            <p><strong>Estado actual:</strong> ${escapeHtml(record.status)}</p>
          </div>
          <form method="POST" action="/api/admin-action">
            <input type="hidden" name="action" value="${escapeHtml(action)}" />
            <input type="hidden" name="ref" value="${escapeHtml(ref)}" />
            <input type="hidden" name="id" value="${escapeHtml(record.id)}" />
            <input type="hidden" name="ts" value="${escapeHtml(ts)}" />
            <input type="hidden" name="sig" value="${escapeHtml(sig)}" />
            <button type="submit" class="btn ${actionMeta.btnClass}">${escapeHtml(actionMeta.btnText)}</button>
          </form>
        `
      })
    );
  }

  // POST: ejecutar acción real de forma atómica
  if (action === 'approve') {
    if (record.status === 'active') {
      return res.status(200).send(
        renderAdminHtmlPage({
          title: 'Vacante ya estaba publicada',
          subtitle: `${ref || record.referenceCode}`,
          tone: 'green',
          bodyHtml: `
            <p><strong>${escapeHtml(record.title)}</strong> ya figura activa (evitamos duplicar el correo al cliente).</p>
            <a href="${escapeHtml(directUrl)}" class="btn btn-green">Ver vacante en Vakania →</a>
          `
        })
      );
    }

    const { updated, savedTo } = await activateDirectPublicationInStorage(record);
    const [mailRes, fbRes] = await Promise.all([
      sendApprovalNotificationEmail(updated),
      publishDirectJobToFacebook(updated)
    ]);
    const syncNote = savedTo.length > 0 ? savedTo.join(', ') : 'sin almacenamiento externo';
    const fbNote = fbRes?.ok
      ? (fbRes.skipped ? `Ya publicada anteriormente (${fbRes.postId || 'OK'})` : `Publicada en Facebook Vakania (ID ${fbRes.postId})`)
      : fbRes?.skipped
        ? 'Pendiente: falta configurar FACEBOOK_PAGE_ID y FACEBOOK_PAGE_ACCESS_TOKEN en Vercel'
        : `No se pudo publicar (${fbRes?.error || 'error'})`;

    const vacanteShareUrl = `https://vakania.com/vacante/${encodeURIComponent(updated.id)}`;
    const waShareMessage = [
      `📢 *${updated.title}*`,
      `🏢 ${updated.companyName}`,
      `📍 ${updated.location || 'Perú'} · ${updated.modality || 'Tiempo Completo'}`,
      `✅ Postula gratis aquí 👉 ${vacanteShareUrl}`
    ].join('\n');
    const waShareHref = `https://wa.me/?text=${encodeURIComponent(waShareMessage)}`;

    return res.status(200).send(
      renderAdminHtmlPage({
        title: '¡Vacante aprobada y publicada!',
        subtitle: `${updated.referenceCode || ref} · Vigencia ${updated.published_at} al ${updated.expires_at}`,
        tone: 'green',
        bodyHtml: `
          <p><strong>${escapeHtml(updated.title)}</strong> (${escapeHtml(updated.companyName)}) ya está activa en Vakania.</p>
          <div class="box">
            <p><strong>Correo de aprobación al cliente:</strong> ${mailRes?.ok ? `Enviado a ${escapeHtml(notifyEmail)}` : 'No se pudo enviar automáticamente'}</p>
            <p><strong>Facebook Vakania:</strong> ${escapeHtml(fbNote)}</p>
            <p><strong>Almacenamiento actualizado:</strong> ${escapeHtml(syncNote)}</p>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:16px;">
            <a href="${escapeHtml(directUrl)}" class="btn btn-green" style="margin-top:0;">Ver vacante publicada →</a>
            <a href="${escapeHtml(waShareHref)}" class="btn" style="margin-top:0;background:#16a34a;color:#ffffff;" target="_blank" rel="noopener noreferrer">Reenviar a Canal WhatsApp →</a>
          </div>
        `
      })
    );
  }

  if (action === 'payment_error') {
    const mailRes = await sendPaymentErrorNotificationEmail(record);
    return res.status(200).send(
      renderAdminHtmlPage({
        title: 'Error de pago notificado',
        subtitle: `${record.referenceCode || ref}`,
        tone: 'red',
        bodyHtml: `
          <p>La vacante permanece desactivada y se envió el aviso de error de pago a <strong>${escapeHtml(notifyEmail)}</strong> (${mailRes?.ok ? 'enviado vía Brevo' : 'error de envío'}).</p>
          <a href="https://vakania.com/" class="btn btn-navy">Volver a Vakania</a>
        `
      })
    );
  }

  await rejectDirectPublicationInStorage(record);
  const rejMail = await sendRejectedNotificationEmail(record);
  return res.status(200).send(
    renderAdminHtmlPage({
      title: 'Publicación rechazada',
      subtitle: `${record.referenceCode || ref}`,
      tone: 'navy',
      bodyHtml: `
        <p>La solicitud quedó rechazada y no aparecerá en Vakania. Notificación a <strong>${escapeHtml(notifyEmail)}</strong>: ${rejMail?.ok ? 'enviada' : 'omitida'}.</p>
        <a href="https://vakania.com/" class="btn btn-navy">Volver a Vakania</a>
      `
    })
  );
}
