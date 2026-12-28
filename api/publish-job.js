// Serverless Function para Vercel: Publicación directa de vacantes por empleadores
import crypto from 'node:crypto';
import { sendViaBrevo, escapeHtml, extractEmail } from './_brevo.js';
import {
  inspectConnectionAudit,
  renderAuditEmailHtml,
  renderAuditText,
  buildDeviceCookieHeaders,
  sha256Hex
} from './_audit.js';
import {
  PUBLISH_FIELD_LIMITS,
  resolvePlan,
  normalizeRuc,
  extractEmailDomain,
  isCorporateEmailDomain,
  normalizeApplicationChannel,
  isValidApplicationChannel,
  computeLifecycleDates,
  getPaymentInstructions,
  checkFreePlanUsage,
  persistDirectPublication,
  loadPublicationByRefOrId,
  verifyRenewalOfferToken,
  buildAdminStatusMailtos,
  buildAdminActionUrls,
  renderAdminQuickActionsHtml,
  maskDirectContactInfo
} from './_publications.js';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');

  if (req.method === 'OPTIONS') return res.status(200).end();

  if (req.method === 'GET') {
    const renewId = String(req.query?.renewId || req.query?.jobId || '').trim();
    const ofertaToken = String(req.query?.oferta || req.query?.promo || '').trim();
    if (!renewId) {
      return res.status(400).json({ error: 'Se requiere renewId válido.' });
    }
    const { record } = await loadPublicationByRefOrId({ jobId: renewId });
    if (!record) {
      return res.status(404).json({ error: 'No encontramos la publicación solicitada.' });
    }

    let promoActive = false;
    let promoExpired = false;
    let promoPricePen = null;
    let promoValidDay = null;
    let promoMessage = '';
    let tokenValid = false;

    if (ofertaToken) {
      const check = verifyRenewalOfferToken({ jobId: renewId, token: ofertaToken });
      if (check.ok) {
        tokenValid = true;
        if (check.mode === 'promo4') {
          promoActive = true;
          promoPricePen = 4;
          promoValidDay = check.validDay;
          promoMessage = 'Oferta solo por hoy activa: Plan Básica rebajado de S/5 a S/4 PEN por 15 días.';
        }
      } else if (check.reason === 'promo_expired') {
        promoExpired = true;
        promoValidDay = check.validDay || null;
        promoMessage = 'La oferta especial de S/4 aplicaba solo por el día indicado y ya expiró; puedes renovar hoy con el Plan Básica (S/5).';
      }
    }

    return res.status(200).json({
      success: true,
      tokenValid,
      promoActive,
      promoExpired,
      promoPricePen,
      promoValidDay,
      promoMessage,
      draft: {
        jobId: record.id,
        referenceCode: record.referenceCode || '',
        companyName: record.companyName || record.company || '',
        ruc: record.ruc || '',
        companyEmail: record.companyEmail || record.employer_email || '',
        communicationEmail: record.communicationEmail || record.companyEmail || '',
        contactName: record.contactName || record.companyName || '',
        contactPhone: record.contactPhone || '',
        title: record.title || '',
        location: record.location || 'Lima',
        category: record.category || record.sector || 'Empresas Privadas Perú',
        modality: record.modality || record.contract_type || 'Tiempo Completo',
        salary: record.salary || '',
        applicationUrl: /^mailto:/i.test(String(record.applicationUrl || '')) ? '' : (record.applicationUrl || ''),
        description: record.description || '',
        requirements: record.requirements || ''
      }
    });
  }

  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido. Solo GET o POST.' });

  try {
    const body = req.body || {};
    const rawCompany = body.companyName || body.company || '';
    const rawRuc = body.ruc || '';
    const rawEmail = body.companyEmail || body.contactEmail || '';
    const rawCommEmail = body.communicationEmail || '';
    const rawContactName = body.contactName || '';
    const rawPhone = body.contactPhone || body.phone || '';
    const rawTitle = body.title || '';
    const rawLocation = body.location || '';
    const rawCategory = body.category || body.sector || '';
    const rawModality = body.modality || '';
    const rawSalary = body.salary || '';
    const rawAppUrl = body.applicationUrl || body.contact || '';
    const rawDescription = body.description || '';
    const rawRequirements = body.requirements || '';
    const rawClosingDate = body.closingDate || body.date || '';
    const rawTools = body.tools || '';
    const rawPlan = body.plan || body.planType || 'free';
    const rawPackRef = String(body.packReferenceCode || '').trim().toUpperCase();
    const parsedPackSlot = parseInt(body.packSlot, 10) || 1;
    const rawRenewFromJobId = String(body.renewFromJobId || '').trim().slice(0, 80);
    const rawRenewalToken = String(body.renewalOfferToken || '').trim().slice(0, 120);

    const planConfig = resolvePlan(rawPlan);
    if (!planConfig) {
      return res.status(400).json({ error: 'El plan seleccionado no es válido.' });
    }

    let promoPriceOverride = null;
    let promoLabel = null;
    let verifiedRenewFromJobId = rawRenewFromJobId || null;
    if (rawRenewalToken && rawRenewFromJobId && planConfig.id === 'basic') {
      const tokenCheck = verifyRenewalOfferToken({ jobId: rawRenewFromJobId, token: rawRenewalToken });
      if (tokenCheck.ok && tokenCheck.mode === 'promo4') {
        promoPriceOverride = 4;
        promoLabel = 'Oferta solo por hoy S/4 · antes S/5';
      } else if (tokenCheck.reason === 'promo_expired') {
        return res.status(409).json({
          error: 'Tu oferta especial de S/4 aplicaba solo por ese día y ya expiró. Elige Plan Básica (S/5) o Pack Reclutador (S/12) para renovar ahora.',
          promoExpired: true,
          suggestedPlan: 'basic'
        });
      }
    }

    const isPackFollowup =
      planConfig.id === 'recruiter' &&
      /^VK-[A-Z0-9]{4,12}$/.test(rawPackRef) &&
      parsedPackSlot >= 2 &&
      parsedPackSlot <= planConfig.slots;
    const effectivePackSlot = planConfig.id === 'recruiter' ? (isPackFollowup ? parsedPackSlot : 1) : 1;

    const cleanCompany = String(rawCompany).trim();
    const cleanTitle = String(rawTitle).trim();
    const cleanLocation = String(rawLocation).trim();
    const cleanCategory = String(rawCategory || 'Empresas Privadas Perú').trim();
    const cleanModality = String(rawModality).trim();
    const descMask = maskDirectContactInfo(String(rawDescription).trim());
    const reqMask = maskDirectContactInfo(String(rawRequirements).trim());
    const cleanDescription = descMask.text;
    const cleanRequirements = reqMask.text;
    const contactInfoRedacted = descMask.redacted || reqMask.redacted;
    const cleanClosingDate = String(rawClosingDate).trim();
    const cleanContactName = String(rawContactName || cleanCompany).trim();
    const cleanPhone = String(rawPhone || '').trim();
    const cleanSalary = String(rawSalary || '').trim() || null;

    // Correo de postulación (donde llegan CVs) vs correo opcional de comunicaciones
    const replyEmail = extractEmail(rawEmail || rawAppUrl);
    const cleanEmail = String(rawEmail || replyEmail || '').trim().toLowerCase();
    const cleanCommEmail = extractEmail(rawCommEmail) || cleanEmail;
    const rawChannel = normalizeApplicationChannel(rawAppUrl) || (cleanEmail ? `mailto:${cleanEmail}` : '');

    // Paso 3 del flujo: revisar que tenga información mínima válida
    if (
      !cleanCompany ||
      !cleanTitle ||
      !cleanLocation ||
      !cleanModality ||
      !cleanClosingDate ||
      !isValidApplicationChannel(rawChannel) ||
      !cleanDescription ||
      !cleanRequirements
    ) {
      return res.status(400).json({
        error: 'Faltan campos mínimos obligatorios: empresa, cargo, ciudad/departamento, modalidad, fecha de cierre, URL o correo oficial de postulación, descripción y requisitos.'
      });
    }

    const fieldLimitsToCheck = [
      { label: 'Razón social o empresa', value: cleanCompany, max: PUBLISH_FIELD_LIMITS.companyName },
      { label: 'Cargo o título del puesto', value: cleanTitle, max: PUBLISH_FIELD_LIMITS.title },
      { label: 'Correo para recibir CVs', value: cleanEmail, max: PUBLISH_FIELD_LIMITS.companyEmail },
      { label: 'Correo de comunicaciones', value: cleanCommEmail, max: PUBLISH_FIELD_LIMITS.communicationEmail },
      { label: 'Nombre de contacto', value: cleanContactName, max: PUBLISH_FIELD_LIMITS.contactName },
      { label: 'Teléfono de contacto', value: cleanPhone, max: PUBLISH_FIELD_LIMITS.contactPhone },
      { label: 'Sueldo referencial', value: cleanSalary || '', max: PUBLISH_FIELD_LIMITS.salary },
      { label: 'URL o correo oficial de postulación', value: rawChannel, max: PUBLISH_FIELD_LIMITS.applicationUrl },
      { label: 'Descripción del puesto', value: cleanDescription, max: PUBLISH_FIELD_LIMITS.description },
      { label: 'Requisitos del puesto', value: cleanRequirements, max: PUBLISH_FIELD_LIMITS.requirements }
    ];
    const exceededField = fieldLimitsToCheck.find((f) => f.value.length > f.max);
    if (exceededField) {
      return res.status(400).json({
        error: `El campo "${exceededField.label}" supera el máximo de ${exceededField.max.toLocaleString('es-PE')} caracteres permitidos (enviaste ${exceededField.value.length.toLocaleString('es-PE')}).`
      });
    }

    // Validar RUC si se ingresó
    const cleanRuc = normalizeRuc(rawRuc);
    if (String(rawRuc || '').trim() && !cleanRuc) {
      return res.status(400).json({
        error: 'El RUC ingresado debe tener 11 dígitos válidos en Perú (ej. 20XXXXXXXXX o 10XXXXXXXXX).'
      });
    }

    // Paso 4 del flujo: auditoría de dispositivo/IP + verificar RUC, dominio corporativo, correo, huella hardware y cookies
    const audit = await inspectConnectionAudit(req, body.clientMeta);
    const rawAuditIp = audit.ip && audit.ip !== 'No expuesta' ? audit.ip : '';
    const emailDomain = extractEmailDomain(cleanEmail);
    const hasCorpEmail = isCorporateEmailDomain(emailDomain);
    if (planConfig.id === 'free') {
      const freeCheck = await checkFreePlanUsage({
        ruc: cleanRuc,
        companyEmail: cleanEmail,
        communicationEmail: cleanCommEmail,
        deviceId: audit.deviceId,
        deviceHardwareSig: audit.deviceHardwareSig,
        ip: rawAuditIp,
        freeCookieMatched: audit.freeCookieMatched,
        localFreeClaimed: audit.localFreeClaimed
      });
      if (freeCheck.used) {
        const upgradeParams = new URLSearchParams({
          continuar: '1',
          plan: 'basic',
          empresa: cleanCompany.slice(0, 120),
          cargo: cleanTitle.slice(0, 120),
          correo: cleanEmail.slice(0, 120),
          ubicacion: cleanLocation.slice(0, 60),
          sector: cleanCategory.slice(0, 60),
          modalidad: cleanModality.slice(0, 40)
        });
        if (cleanCommEmail && cleanCommEmail !== cleanEmail) {
          upgradeParams.set('comunicacion', cleanCommEmail.slice(0, 120));
        }
        if (cleanSalary) upgradeParams.set('sueldo', cleanSalary.slice(0, 60));
        if (rawAppUrl && !/^mailto:/i.test(rawAppUrl)) {
          upgradeParams.set('web', String(rawAppUrl).trim().slice(0, 180));
        }
        upgradeParams.set('desc', cleanDescription.slice(0, 420));
        upgradeParams.set('req', cleanRequirements.slice(0, 280));
        const upgradeUrl = `https://vakania.com/?${upgradeParams.toString()}`;

        const notifyUpgradeEmail = cleanCommEmail || cleanEmail;
        if (notifyUpgradeEmail) {
          const upgradeHtml = `
            <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; max-width: 580px; margin: 0 auto; border: 1px solid #dce4ef; border-radius: 14px; overflow: hidden; background: #ffffff;">
              <div style="background: #102a4c; color: #ffffff; padding: 20px 24px;">
                <h2 style="margin: 0; font-size: 18px;">Tu empresa ya utilizó la publicación gratis</h2>
                <p style="margin: 6px 0 0; font-size: 13px; color: #7de2cf;">Publica "${escapeHtml(cleanTitle)}" desde S/5 en Vakania</p>
              </div>
              <div style="padding: 20px 24px; font-size: 13px; color: #12213f; line-height: 1.65;">
                <p>Hola <strong>${escapeHtml(cleanContactName)}</strong>,</p>
                <p>Notamos que intentaste publicar <strong>${escapeHtml(cleanTitle)}</strong> para <strong>${escapeHtml(cleanCompany)}</strong> con el plan gratuito, pero el beneficio de <em>Primera publicación gratis</em> aplica una sola vez por RUC o empresa.</p>
                <p>Para que no tengas que volver a llenar tus datos, dejamos tu formulario <strong>prellenado automáticamente en el Plan Básica (S/ 5 · 15 días)</strong>:</p>
                <div style="text-align: center; margin: 20px 0;">
                  <a href="${escapeHtml(upgradeUrl)}" style="display: inline-block; background: #0b6b5c; color: #ffffff; text-decoration: none; font-weight: 700; padding: 12px 22px; border-radius: 10px;">
                    Continuar con Plan Básica (S/5) y enviar →
                  </a>
                </div>
                <p style="font-size: 12px; color: #4f5f79;">
                  También puedes elegir dentro del enlace: <strong>Prioritaria (S/10 · 48h arriba)</strong>, <strong>Pack Reclutador (S/12 · 3 vacantes a S/4 c/u)</strong> o <strong>Destacada (S/20 · 7 días arriba + reporte de clics)</strong>.
                </p>
                <p style="font-size: 12px; color: #60708c;">Consultas: <a href="mailto:contacto@vakania.com">contacto@vakania.com</a></p>
              </div>
            </div>
          `;
          const upgradeText = [
            `Hola ${cleanContactName},`,
            `Tu empresa (${cleanCompany}) ya utilizo su primera publicacion gratuita.`,
            `Puedes publicar "${cleanTitle}" ahora mismo con el Plan Basica (S/5 · 15 dias) usando tus datos ya rellenados aqui:`,
            upgradeUrl,
            ``,
            `Equipo Vakania · contacto@vakania.com`
          ].join('\n');

          await sendViaBrevo({
            toEmail: notifyUpgradeEmail,
            toName: cleanContactName,
            replyToEmail: process.env.ADMIN_EMAIL || 'contacto@vakania.com',
            replyToName: 'Vakania',
            subject: `Ya usaste tu publicación gratis — Publica "${cleanTitle}" desde S/5 en Vakania`,
            htmlContent: upgradeHtml,
            textContent: upgradeText
          }).catch(() => null);
        }

        const isDeviceBlock = ['device_cookie', 'device_token', 'device_fingerprint', 'network_ip'].includes(freeCheck.reason);
        const blockedMsg = isDeviceBlock
          ? 'Ya se utilizó la publicación gratuita desde este dispositivo o red. La primera publicación gratis es 1 sola vez; elige Plan Básica (S/5) o superior para publicar este aviso.'
          : 'Tu empresa ya utilizó su primera publicación gratis (1 vez por RUC, correo, dominio corporativo o dispositivo). Elige el plan Básica (S/5) o superior.';

        const lockCookies = buildDeviceCookieHeaders({
          deviceId: audit.deviceId,
          freeClaimRef: audit.freeCookieRef || 'LOCKED'
        });
        if (lockCookies.length > 0) {
          res.setHeader('Set-Cookie', lockCookies);
        }

        return res.status(409).json({
          error: blockedMsg,
          reason: freeCheck.reason,
          suggestedPlan: 'basic',
          upgradeUrl
        });
      }
    }

    const now = new Date();
    const createdAt = now.toISOString();
    const generatedId = crypto
      .createHash('md5')
      .update(`${cleanCompany}|${cleanTitle}|${createdAt}`)
      .digest('hex')
      .slice(0, 16);

    const parsedClosingIso = /^\d{4}-\d{2}-\d{2}$/.test(cleanClosingDate)
      ? `${cleanClosingDate}T23:59:59-05:00`
      : null;

    const channelEmail = extractEmail(rawChannel);
    const cleanApplicationUrl = /^https?:\/\//i.test(rawChannel)
      ? rawChannel
      : (channelEmail || cleanEmail)
        ? `mailto:${channelEmail || cleanEmail}?subject=${encodeURIComponent(`Postulación para ${cleanTitle} — Vakania`)}`
        : rawChannel;

    // Flujo de estados:
    // 2. Nace en "pending_review"
    // 5. Si plan gratis (o cupo adicional de un Pack ya asociado): permanece en "pending_review" para revisión editorial
    // 6. Si plan pagado (cupo 1): cambia a "pending_payment" y no se activa hasta confirmar pago
    const effectivePricePen = isPackFollowup
      ? 0
      : (promoPriceOverride !== null ? promoPriceOverride : planConfig.pricePen);
    const nextStatus = (planConfig.id === 'free' || isPackFollowup) ? 'pending_review' : 'pending_payment';
    const previewDates = computeLifecycleDates(planConfig, now);
    const baseReferenceCode = `VK-${generatedId.slice(0, 8).toUpperCase()}`;
    const referenceCode = isPackFollowup ? `${rawPackRef}-V${effectivePackSlot}` : baseReferenceCode;
    const packGroupCode = planConfig.id === 'recruiter' ? (isPackFollowup ? rawPackRef : referenceCode) : null;

    const directRecord = {
      id: generatedId,
      referenceCode,
      sourceType: 'direct',
      sourceName: 'Publicada directamente en Vakania',
      companyName: cleanCompany,
      ruc: cleanRuc,
      companyEmail: cleanEmail || '',
      communicationEmail: cleanCommEmail || cleanEmail || '',
      contactName: cleanContactName,
      contactPhone: cleanPhone || null,
      title: cleanTitle,
      location: cleanLocation,
      category: cleanCategory,
      modality: cleanModality,
      salary: cleanSalary,
      applicationUrl: cleanApplicationUrl,
      description: cleanDescription,
      requirements: cleanRequirements,
      closingDate: parsedClosingIso,

      plan: planConfig.id,
      customPricePen: promoPriceOverride !== null ? promoPriceOverride : null,
      promoLabel: promoLabel || null,
      renewedFromJobId: verifiedRenewFromJobId,
      packReferenceCode: packGroupCode,
      packSlot: effectivePackSlot,
      status: nextStatus,

      publishedAt: null,
      expiresAt: null,
      priorityUntil: null,
      isFeatured: planConfig.id === 'featured',
      isVerified: false, // Pago nunca equivale a verificada automáticamente
      clicksToApply: 0,
      legalConsentAccepted: body.legalConsentAccepted !== false,
      legalConsentAt: createdAt,
      deviceSummary: audit.deviceSummary,
      deviceShortId: audit.deviceShortId,
      deviceId: audit.deviceId || null,
      deviceHardwareSig: audit.deviceHardwareSig || null,
      ipHash: rawAuditIp ? sha256Hex(rawAuditIp) : null,
      ipFpHash: rawAuditIp && audit.deviceHardwareSig ? sha256Hex(`${rawAuditIp}|${audit.deviceHardwareSig}`) : null,

      createdAt,
      updatedAt: createdAt
    };

    // Snippet listo para activar tras aprobación editorial (y confirmación de pago en planes pagos)
    const activationSnippet = {
      ...directRecord,
      status: 'active',
      publishedAt: previewDates.publishedAt,
      expiresAt: previewDates.expiresAt,
      priorityUntil: previewDates.priorityUntil,
      isVerified: true, // Marcado al aprobar revisión editorial en admin
      company: cleanCompany,
      sector: cleanCategory,
      contract_type: cleanModality,
      apply_url: cleanApplicationUrl,
      source: 'Publicada directamente en Vakania',
      published_at: previewDates.publishedAt.slice(0, 10),
      expires_at: parsedClosingIso ? parsedClosingIso.slice(0, 10) : previewDates.expiresAt.slice(0, 10),
      is_active: true,
      is_featured: planConfig.id === 'featured',
      tools: String(rawTools || '').split(',').map((t) => t.trim()).filter(Boolean)
    };

    const persistenceResult = await persistDirectPublication(directRecord);

    const adminEmail = process.env.ADMIN_EMAIL || 'contacto@vakania.com';
    const sentAt = now.toLocaleString('es-PE', { timeZone: 'America/Lima' });
    const paymentInstructions = effectivePricePen > 0
      ? getPaymentInstructions(planConfig, referenceCode, effectivePricePen)
      : null;

    const resumeUrl = effectivePricePen > 0
      ? `https://vakania.com/?pago=${encodeURIComponent(referenceCode)}&monto=${effectivePricePen}&plan=${encodeURIComponent(planConfig.id)}&empresa=${encodeURIComponent(cleanCompany)}&cargo=${encodeURIComponent(cleanTitle)}&correo=${encodeURIComponent(cleanEmail || '')}&comm=${encodeURIComponent(cleanCommEmail || cleanEmail || '')}`
      : null;

    const { approveMailto, paymentErrorMailto } = buildAdminStatusMailtos({
      toEmail: cleanCommEmail || cleanEmail,
      referenceCode,
      jobId: generatedId,
      companyName: cleanCompany,
      title: cleanTitle,
      planLabel: `${planConfig.label}${effectivePricePen ? ` (S/${effectivePricePen})` : ' (Gratis)'}`,
      startDate: previewDates.publishedAt.slice(0, 10),
      endDate: parsedClosingIso ? parsedClosingIso.slice(0, 10) : previewDates.expiresAt.slice(0, 10),
      applicationChannel: cleanApplicationUrl,
      amountPen: effectivePricePen,
      resumeUrl: resumeUrl || ''
    });
    const adminActionUrls = buildAdminActionUrls({
      referenceCode,
      jobId: generatedId,
      pricePen: effectivePricePen
    });

    const riskTitleTag = audit.riskLevel === 'ALTO' ? '⚠️ [POSIBLE VPN]' : audit.riskLevel === 'MEDIO' ? '⚡ [REVISAR IP]' : '';
    const rucCorpStatus = [
      cleanRuc ? `RUC válido: ${cleanRuc}` : 'Sin RUC informado',
      emailDomain ? (hasCorpEmail ? `Correo corporativo: @${emailDomain}` : `Dominio público: @${emailDomain} (validar manualmente)`) : 'Sin correo'
    ].join(' · ');

    const planSummaryHeader = isPackFollowup
      ? `Vacante ${effectivePackSlot}/3 de Pack Reclutador ${rawPackRef} (pago único S/12 asociado) · Estado: ${nextStatus}`
      : promoLabel
        ? `Renovación ${planConfig.label} (${promoLabel} · S/${effectivePricePen}) · Estado: ${nextStatus}`
        : planConfig.id === 'recruiter'
          ? `Plan: ${planConfig.label} 1/3 (S/${effectivePricePen}) · Estado: ${nextStatus}`
          : `Plan: ${planConfig.label} (S/${effectivePricePen}) · Estado: ${nextStatus}`;

    const htmlContent = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; max-width: 660px; margin: 0 auto; border: 1px solid #dce4ef; border-radius: 14px; overflow: hidden; background: #ffffff;">
        <div style="background: #12213f; color: #fff; padding: 20px 24px;">
          <h2 style="margin: 0; font-size: 18px;">Nueva Solicitud Directa — Vakania (${escapeHtml(referenceCode)})</h2>
          <p style="margin: 6px 0 0; font-size: 13px; color: #7de2cf;">
            ${escapeHtml(planSummaryHeader)}
          </p>
        </div>
        <div style="padding: 20px 24px; font-size: 13px; color: #12213f; line-height: 1.6;">
          <div style="background: #f6f8fb; border: 1px solid #dce4ef; border-radius: 10px; padding: 14px 16px; margin-bottom: 16px;">
            <p style="margin: 4px 0;"><strong>Empresa:</strong> ${escapeHtml(cleanCompany)} (${escapeHtml(rucCorpStatus)})</p>
            <p style="margin: 4px 0;"><strong>Cargo:</strong> ${escapeHtml(cleanTitle)}</p>
            <p style="margin: 4px 0;"><strong>Ubicación / Modalidad / Categoría:</strong> ${escapeHtml(cleanLocation)} · ${escapeHtml(cleanModality)} · ${escapeHtml(cleanCategory)}</p>
            <p style="margin: 4px 0;"><strong>Sueldo:</strong> ${escapeHtml(cleanSalary || 'No especificado')} | <strong>Cierre:</strong> ${escapeHtml(cleanClosingDate)}</p>
            <p style="margin: 4px 0;"><strong>Canal de postulación (donde llegan CVs):</strong> ${escapeHtml(cleanApplicationUrl)}</p>
            <p style="margin: 4px 0;"><strong>Correo para CVs:</strong> ${escapeHtml(cleanEmail || '-')} · <strong>Correo comunicaciones:</strong> ${escapeHtml(cleanCommEmail || cleanEmail || '-')}</p>
            <p style="margin: 4px 0;"><strong>Contacto responsable:</strong> ${escapeHtml(cleanContactName)} · ${escapeHtml(cleanPhone || '-')}</p>
            <p style="margin: 4px 0;"><strong>Autorización de contacto (Términos y Ley N.º 29733):</strong> ${directRecord.legalConsentAccepted ? 'Aceptada al enviar' : 'Implícita'}</p>
            <p style="margin: 4px 0;"><strong>Plan (${planConfig.slots} vacante/s · cupo ${effectivePackSlot}/${planConfig.slots} · ${planConfig.durationDays} días · prioridad ${planConfig.priorityHours}h):</strong> ${escapeHtml(planConfig.label)} — S/${effectivePricePen}${isPackFollowup ? ` (Cubierto por Pack ${escapeHtml(rawPackRef)})` : ''}</p>
            ${contactInfoRedacted ? '<p style="margin: 6px 0 0; color: #b45309; font-weight: 700;">⚠️ Se ocultaron automáticamente correos o teléfonos con asteriscos en la descripción/requisitos para canalizar CVs por Vakania.</p>' : ''}
          </div>
          ${renderAdminQuickActionsHtml({ adminActionUrls, approveMailto, paymentErrorMailto, notifyEmail: cleanCommEmail || cleanEmail, pricePen: effectivePricePen })}
          <p><strong>Descripción:</strong><br/>${escapeHtml(cleanDescription).replace(/\n/g, '<br/>')}</p>
          <p><strong>Requisitos:</strong><br/>${escapeHtml(cleanRequirements).replace(/\n/g, '<br/>')}</p>
          ${renderAuditEmailHtml(audit)}
          <div style="margin-top: 16px; border: 1px solid #cbd5e1; border-radius: 10px; background: #12213f; color: #e2e8f0; padding: 12px 14px;">
            <div style="font-size: 11px; font-weight: 700; color: #7de2cf; margin-bottom: 6px; text-transform: uppercase;">
              JSON para activar tras revisión editorial${effectivePricePen > 0 || isPackFollowup ? ' y pago del pack/aviso confirmado' : ''} (backend/data/featured_jobs.json)
            </div>
            <pre style="margin: 0; font-size: 11px; white-space: pre-wrap; word-break: break-word; font-family: Consolas, Monaco, monospace;">${escapeHtml(JSON.stringify(activationSnippet, null, 2))}</pre>
          </div>
          <p style="font-size: 11px; color: #60708c; margin-top: 12px;">Enviado el ${escapeHtml(sentAt)} (Hora Lima)</p>
        </div>
      </div>
    `;

    const textContent = [
      `SOLICITUD DIRECTA VAKANIA (${referenceCode})`,
      planSummaryHeader,
      `Empresa: ${cleanCompany} (${rucCorpStatus})`,
      `Cargo: ${cleanTitle}`,
      `Ubicacion: ${cleanLocation} | Modalidad: ${cleanModality} | Categoria: ${cleanCategory}`,
      `Canal postulacion: ${cleanApplicationUrl}`,
      `Correo CVs: ${cleanEmail} | Correo comunicaciones: ${cleanCommEmail} | Tel: ${cleanPhone}`,
      '',
      'Descripcion:',
      cleanDescription,
      '',
      'Requisitos:',
      cleanRequirements,
      '',
      renderAuditText(audit),
      '',
      JSON.stringify(activationSnippet, null, 2)
    ].join('\n');

    const adminSubject = isPackFollowup
      ? `${riskTitleTag ? riskTitleTag + ' ' : ''}[PACK ${effectivePackSlot}/3 · ${rawPackRef}] ${cleanTitle} - ${cleanCompany}`
      : `${riskTitleTag ? riskTitleTag + ' ' : ''}[${nextStatus.toUpperCase()}${verifiedRenewFromJobId ? ' · RENOVACIÓN' : ''}] ${cleanTitle} - ${cleanCompany} (${planConfig.label}${promoLabel ? ' Oferta' : ''} S/${effectivePricePen})`;

    const brevoRes = await sendViaBrevo({
      toEmail: adminEmail,
      toName: 'Vakania Editorial',
      replyToEmail: cleanEmail || replyEmail || undefined,
      replyToName: cleanCompany,
      subject: adminSubject,
      htmlContent,
      textContent
    });

    if (!brevoRes.ok) {
      return res.status(brevoRes.status || 502).json({
        error: 'No se pudo enviar la notificación editorial en este momento.',
        details: brevoRes.data
      });
    }

    const applicantNotifyEmail = cleanCommEmail || cleanEmail;
    // Enviar acuse con enlace directo al solicitante (pago pendiente o vacante adicional de Pack)
    if (effectivePricePen > 0 && applicantNotifyEmail && resumeUrl) {
      const cvTargetDisplay = /^https?:\/\//i.test(cleanApplicationUrl) ? cleanApplicationUrl : (extractEmail(cleanApplicationUrl) || cleanEmail);
      const packInfoHtml = planConfig.id === 'recruiter'
        ? `<p style="background: #f0f9f6; border: 1px solid #bbdfd6; border-radius: 10px; padding: 10px 12px; color: #0b6b5c;"><strong>Pack Reclutador (3 vacantes):</strong> esta es tu vacante <strong>1 de 3</strong>. Con el mismo botón de abajo puedes volver en cualquier momento para registrar tus otras <strong>2 vacantes</strong> con el código <strong>${escapeHtml(referenceCode)}</strong> sin volver a pagar.</p>`
        : '';

      const applicantHtml = `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; max-width: 580px; margin: 0 auto; border: 1px solid #dce4ef; border-radius: 14px; overflow: hidden; background: #ffffff;">
          <div style="background: #102a4c; color: #ffffff; padding: 20px 24px;">
            <h2 style="margin: 0; font-size: 18px;">Solicitud recibida — Código ${escapeHtml(referenceCode)}</h2>
            <p style="margin: 6px 0 0; font-size: 13px; color: #7de2cf;">
              Plan ${escapeHtml(planConfig.label)} · Monto exacto: S/${effectivePricePen} PEN
            </p>
          </div>
          <div style="padding: 20px 24px; font-size: 13px; color: #12213f; line-height: 1.6;">
            <p>Hola <strong>${escapeHtml(cleanContactName)}</strong>,</p>
            <p>Registramos la publicación de <strong>${escapeHtml(cleanTitle)}</strong> para <strong>${escapeHtml(cleanCompany)}</strong> en Vakania.</p>
            <p style="background: #f6f8fb; border: 1px solid #dce4ef; border-radius: 8px; padding: 9px 12px; font-size: 12px;">
              <strong>Canal de postulación configurado:</strong> los CVs de postulantes llegarán directamente a <strong>${escapeHtml(cvTargetDisplay)}</strong>.
            </p>
            ${packInfoHtml}
            <p>Si cerraste la ventana antes de pagar o subir tu comprobante de Yape, puedes volver en un clic a esa pantalla con este botón:</p>
            <div style="text-align: center; margin: 20px 0;">
              <a href="${escapeHtml(resumeUrl)}" style="display: inline-block; background: #0b6b5c; color: #ffffff; text-decoration: none; font-weight: 700; padding: 12px 22px; border-radius: 10px;">
                Ver QR Yape y subir constancia (${escapeHtml(referenceCode)}) →
              </a>
            </div>
            <p style="font-size: 12px; color: #60708c;">
              Titular Yape: <strong>${escapeHtml(paymentInstructions?.holderName || 'Michel E. Rodriguez V.')}</strong> · Consultas: <a href="mailto:${escapeHtml(adminEmail)}">${escapeHtml(adminEmail)}</a>
            </p>
          </div>
        </div>
      `;
      const applicantText = [
        `Hola ${cleanContactName},`,
        `Registramos tu vacante "${cleanTitle}" (${cleanCompany}) en Vakania.`,
        `Codigo: ${referenceCode} | Plan: ${planConfig.label} | Monto: S/${effectivePricePen} PEN`,
        `Los CVs llegaran directamente a: ${cvTargetDisplay}`,
        planConfig.id === 'recruiter'
          ? `Tu Pack incluye 3 vacantes de 15 dias cada una. Usa el siguiente enlace para subir tu comprobante y registrar tus otras 2 vacantes con el codigo ${referenceCode}:`
          : `Para volver al QR de Yape y enviar tu constancia en cualquier momento entra aqui:`,
        resumeUrl,
        ``,
        `Consultas: ${adminEmail}`
      ].join('\n');

      await sendViaBrevo({
        toEmail: applicantNotifyEmail,
        toName: cleanContactName,
        replyToEmail: adminEmail,
        replyToName: 'Vakania',
        subject: `Tu código de pago Vakania (${referenceCode}) — ${cleanTitle}`,
        htmlContent: applicantHtml,
        textContent: applicantText
      }).catch(() => null);
    } else if (isPackFollowup && applicantNotifyEmail) {
      const packSlotHtml = `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; max-width: 580px; margin: 0 auto; border: 1px solid #dce4ef; border-radius: 14px; overflow: hidden; background: #ffffff;">
          <div style="background: #102a4c; color: #ffffff; padding: 20px 24px;">
            <h2 style="margin: 0; font-size: 18px;">Vacante ${effectivePackSlot}/3 registrada — Pack ${escapeHtml(rawPackRef)}</h2>
            <p style="margin: 6px 0 0; font-size: 13px; color: #7de2cf;">Sin pago adicional · Cubierta por tu Pack Reclutador</p>
          </div>
          <div style="padding: 20px 24px; font-size: 13px; color: #12213f; line-height: 1.6;">
            <p>Hola <strong>${escapeHtml(cleanContactName)}</strong>,</p>
            <p>Registramos la vacante <strong>${effectivePackSlot} de 3</strong> (<strong>${escapeHtml(cleanTitle)}</strong>) dentro de tu Pack Reclutador <strong>${escapeHtml(rawPackRef)}</strong> (${escapeHtml(referenceCode)}).</p>
            <p>Pasará por revisión editorial junto con tu pack para quedar activa durante <strong>15 días</strong>.</p>
            <p style="font-size: 12px; color: #60708c;">Consultas: <a href="mailto:${escapeHtml(adminEmail)}">${escapeHtml(adminEmail)}</a></p>
          </div>
        </div>
      `;
      await sendViaBrevo({
        toEmail: applicantNotifyEmail,
        toName: cleanContactName,
        replyToEmail: adminEmail,
        replyToName: 'Vakania',
        subject: `Vacante ${effectivePackSlot}/3 de tu Pack ${rawPackRef} — ${cleanTitle}`,
        htmlContent: packSlotHtml,
        textContent: `Hola ${cleanContactName}, registramos tu vacante ${effectivePackSlot}/3 (${cleanTitle}) en tu Pack Reclutador ${rawPackRef} sin costo adicional.`
      }).catch(() => null);
    }

    const respCookies = buildDeviceCookieHeaders({
      deviceId: audit.deviceId,
      freeClaimRef: planConfig.id === 'free' ? referenceCode : ''
    });
    if (respCookies.length > 0) {
      res.setHeader('Set-Cookie', respCookies);
    }

    return res.status(200).json({
      success: true,
      isPackFollowup,
      packReferenceCode: packGroupCode,
      packSlot: effectivePackSlot,
      publication: directRecord,
      referenceCode,
      status: nextStatus,
      amountPen: effectivePricePen,
      plan: planConfig,
      paymentInstructions,
      resumeUrl,
      persistence: persistenceResult,
      contactInfoRedacted,
      messageId: brevoRes.data?.messageId
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Error interno del servidor' });
  }
}
