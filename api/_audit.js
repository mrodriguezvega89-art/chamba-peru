// Módulo compartido interno de Vercel: Auditoría silenciosa de IP real, huella de dispositivo y cookies antifraude
import crypto from 'node:crypto';
import { escapeHtml } from './_brevo.js';

const VPN_OR_DATACENTER_PATTERN = /nordvpn|proton|mullvad|expressvpn|surfshark|private internet access|cyberghost|windscribe|tunnelbear|vyprvpn|hola\b|ipvanish|hide\.me|warp|cloudflare|m247|datacamp|cdn77|hetzner|ovh|digitalocean|linode|akamai connected|vultr|amazon|aws|google cloud|azure|oracle|choopa|leaseweb|contabo|scaleway|upcloud|kamatera|frantech|buyvm|packet|teredo|tor\b/i;

function getCookieSecret() {
  return (
    process.env.DEVICE_COOKIE_SECRET ||
    process.env.ADMIN_ACTION_SECRET ||
    process.env.BREVO_API_KEY ||
    'vakania-device-guard-v1-2026'
  );
}

export function sha256Hex(value) {
  return crypto.createHash('sha256').update(String(value || '')).digest('hex');
}

export function parseCookies(req) {
  const header = String(req?.headers?.cookie || '');
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

export function signDeviceCookieValue(payload) {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getCookieSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySignedDeviceCookie(rawValue) {
  try {
    const str = String(rawValue || '').trim();
    const dotIdx = str.indexOf('.');
    if (dotIdx <= 0) return null;
    const encoded = str.slice(0, dotIdx);
    const sig = str.slice(dotIdx + 1);
    const expectedSig = crypto.createHmac('sha256', getCookieSecret()).update(encoded).digest('base64url');
    const bufA = Buffer.from(sig, 'utf8');
    const bufB = Buffer.from(expectedSig, 'utf8');
    if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) return null;
    const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    return decoded && typeof decoded === 'object' ? decoded : null;
  } catch {
    return null;
  }
}

export function buildDeviceCookieHeaders({ deviceId, freeClaimRef }) {
  const cookies = [];
  const baseFlags = 'Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=31536000';
  if (deviceId && /^[a-z0-9_-]{12,64}$/i.test(deviceId)) {
    const signedDid = signDeviceCookieValue({ did: deviceId, iat: Date.now() });
    cookies.push(`vk_did=${encodeURIComponent(signedDid)}; ${baseFlags}`);
  }
  if (freeClaimRef) {
    const signedLock = signDeviceCookieValue({ claimed: true, ref: freeClaimRef, iat: Date.now() });
    cookies.push(`vk_free_lock=${encodeURIComponent(signedLock)}; ${baseFlags}`);
  }
  return cookies;
}

function summarizeClientDevice(req, clientMeta = {}) {
  const headers = req?.headers || {};
  const ua = String(headers['user-agent'] || '');
  const chMobile = String(headers['sec-ch-ua-mobile'] || '');
  const chPlatform = String(headers['sec-ch-ua-platform'] || '').replace(/["']/g, '').trim();
  const chModel = String(headers['sec-ch-ua-model'] || '').replace(/["']/g, '').trim();

  const isTablet = /iPad|Tablet|PlayBook|Silk/i.test(ua);
  const isMobile =
    !isTablet &&
    (chMobile === '?1' || clientMeta?.mobileHint === true || /Android|iPhone|iPod|Mobile|BlackBerry|IEMobile/i.test(ua));
  const deviceType = isTablet ? 'tablet' : isMobile ? 'mobile' : 'desktop';

  let osLabel = chPlatform || String(clientMeta?.platform || '').trim();
  if (/iPhone|iPad|iPod/i.test(ua)) osLabel = 'iOS';
  else if (/Android/i.test(ua)) osLabel = 'Android';
  else if (/Windows NT/i.test(ua) || /Win/i.test(osLabel)) osLabel = 'Windows';
  else if (/Mac OS X|macOS/i.test(ua) || /Mac/i.test(osLabel)) osLabel = 'macOS';
  else if (/Linux/i.test(ua)) osLabel = 'Linux';
  osLabel = osLabel || 'Sistema no reportado';

  let browser = 'Navegador web';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/SamsungBrowser/i.test(ua)) browser = 'Samsung Internet';
  else if (/Chrome\/|CriOS\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\/|FxiOS\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome|Chromium/i.test(ua)) browser = 'Safari';

  const formLabel = deviceType === 'mobile' ? '📱 Celular' : deviceType === 'tablet' ? '📱 Tablet' : '💻 PC / Laptop';
  const modelPart = chModel ? ` (${chModel})` : '';
  const screenRaw = String(clientMeta?.screen || '').trim().slice(0, 32);
  const dprNum = Number(clientMeta?.dpr || 1);
  const gpuRaw = String(clientMeta?.gpu || '').trim().slice(0, 140);
  const canvasHash = String(clientMeta?.canvasHash || '').trim().slice(0, 32);
  const fontSig = String(clientMeta?.fontSig || '').trim().slice(0, 32);
  const coresNum = Number(clientMeta?.cores || 0);
  const memNum = Number(clientMeta?.mem || 0);
  const touchNum = Number(clientMeta?.touch || 0);

  // Huella hardware estable entre navegación normal, Incógnito y limpieza de cookies/storage
  const hasHardwareSignals = Boolean(screenRaw && screenRaw !== '0x0x0' && (canvasHash || gpuRaw || coresNum > 0));
  const deviceHardwareSig = hasHardwareSignals
    ? sha256Hex([
        osLabel,
        String(clientMeta?.platform || '').trim().toLowerCase(),
        screenRaw,
        String(clientMeta?.avail || '').trim(),
        dprNum.toFixed(2),
        coresNum,
        memNum,
        touchNum,
        gpuRaw.toLowerCase(),
        canvasHash,
        fontSig,
        String(clientMeta?.tz || '').trim()
      ].join('|'))
    : '';

  const cookies = parseCookies(req);
  const verifiedDid = verifySignedDeviceCookie(cookies.vk_did)?.did || '';
  const clientDidRaw = String(clientMeta?.deviceId || '').trim();
  const clientDid = /^[a-z0-9_-]{12,64}$/i.test(clientDidRaw) ? clientDidRaw : '';
  const deviceId = verifiedDid || clientDid || '';
  const freeCookiePayload = verifySignedDeviceCookie(cookies.vk_free_lock);

  const screenDisplay = screenRaw && screenRaw !== '0x0x0'
    ? `${screenRaw.replace(/x\d+$/, '')}${dprNum > 1 ? ` @${dprNum}x` : ''}`
    : '';
  const hwExtras = [
    screenDisplay ? `Pant: ${screenDisplay}` : '',
    coresNum > 0 ? `${coresNum} núcleos` : '',
    memNum > 0 ? `${memNum} GB RAM` : ''
  ].filter(Boolean).join(' · ');

  const deviceSummary = `${formLabel} ${osLabel}${modelPart} · ${browser}${screenDisplay ? ` (${screenDisplay})` : ''}`;
  const deviceShortId = deviceHardwareSig
    ? `#FP-${deviceHardwareSig.slice(0, 10).toUpperCase()}`
    : (deviceId ? `#ID-${deviceId.slice(-8).toUpperCase()}` : 'Sin huella');

  return {
    deviceType,
    deviceSummary,
    deviceId,
    deviceHardwareSig,
    deviceShortId,
    deviceGpu: gpuRaw || 'No reportada',
    deviceHwDetails: hwExtras || 'Sin telemetría de hardware',
    freeCookieMatched: Boolean(freeCookiePayload?.claimed),
    freeCookieRef: freeCookiePayload?.ref || '',
    localFreeClaimed: Boolean(clientMeta?.localFreeClaimed)
  };
}

export function getRequestIp(req) {
  const headers = req?.headers || {};
  const candidates = [
    headers['x-vercel-proxied-for'],
    headers['x-forwarded-for'],
    headers['x-real-ip'],
    req?.socket?.remoteAddress
  ];
  for (const raw of candidates) {
    if (!raw) continue;
    const first = String(raw).split(',')[0].trim().replace(/^::ffff:/, '');
    if (first && first !== '::1' && first !== '127.0.0.1') {
      return first;
    }
  }
  return '';
}

function getVercelGeoHints(req) {
  const headers = req?.headers || {};
  const decodeHeader = (val) => {
    if (!val) return '';
    try {
      return decodeURIComponent(String(val));
    } catch {
      return String(val);
    }
  };
  return {
    countryCode: String(headers['x-vercel-ip-country'] || '').toUpperCase(),
    region: decodeHeader(headers['x-vercel-ip-country-region'] || ''),
    city: decodeHeader(headers['x-vercel-ip-city'] || ''),
    userAgent: String(headers['user-agent'] || '').slice(0, 220)
  };
}

async function fetchJsonWithTimeout(url, timeoutMs = 2400) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    if (!resp.ok) return null;
    return await resp.json().catch(() => null);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function inspectConnectionAudit(req, clientMeta = {}) {
  const ip = getRequestIp(req);
  const geoHints = getVercelGeoHints(req);
  const browserTz = String(clientMeta?.tz || '').trim();
  const browserLang = String(clientMeta?.lang || '').trim();
  const offsetMin = Number.isFinite(Number(clientMeta?.offsetMin)) ? Number(clientMeta.offsetMin) : null;
  const deviceInfo = summarizeClientDevice(req, clientMeta);

  let intel = null;
  if (ip) {
    const ipApi = await fetchJsonWithTimeout(
      `http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,country,countryCode,regionName,city,isp,org,as,proxy,hosting,mobile,query`
    );
    if (ipApi && ipApi.status === 'success') {
      intel = {
        country: ipApi.country || '',
        countryCode: String(ipApi.countryCode || '').toUpperCase(),
        region: ipApi.regionName || '',
        city: ipApi.city || '',
        isp: ipApi.isp || '',
        org: ipApi.org || '',
        asn: ipApi.as || '',
        isProxy: Boolean(ipApi.proxy),
        isHosting: Boolean(ipApi.hosting),
        isMobile: Boolean(ipApi.mobile)
      };
    } else {
      const ipWho = await fetchJsonWithTimeout(`https://ipwho.is/${encodeURIComponent(ip)}`);
      if (ipWho && ipWho.success) {
        intel = {
          country: ipWho.country || '',
          countryCode: String(ipWho.country_code || '').toUpperCase(),
          region: ipWho.region || '',
          city: ipWho.city || '',
          isp: ipWho.connection?.isp || '',
          org: ipWho.connection?.org || '',
          asn: ipWho.connection?.asn ? `AS${ipWho.connection.asn}` : '',
          isProxy: false,
          isHosting: false,
          isMobile: false
        };
      }
    }
  }

  const countryCode = intel?.countryCode || geoHints.countryCode || '';
  const country = intel?.country || (countryCode === 'PE' ? 'Peru' : countryCode) || 'No determinado';
  const city = intel?.city || geoHints.city || '';
  const region = intel?.region || geoHints.region || '';
  const locationLabel = [city, region, country].filter(Boolean).join(', ') || 'No disponible';
  const providerText = [intel?.isp, intel?.org, intel?.asn].filter(Boolean).join(' | ');
  const knownVpnProvider = VPN_OR_DATACENTER_PATTERN.test(providerText);

  const signals = [];
  if (intel?.isProxy) signals.push('Flag directo Proxy/VPN/Tor detectado');
  if (intel?.isHosting) signals.push('IP pertenece a centro de datos / VPS (común en VPN)');
  if (knownVpnProvider && !intel?.isHosting && !intel?.isProxy) {
    signals.push('Proveedor/ASN asociado a infraestructura VPN o nube');
  }
  if (countryCode && countryCode !== 'PE' && browserTz === 'America/Lima') {
    signals.push(`IP fuera de Perú (${countryCode}) pero navegador en zona America/Lima`);
  } else if (countryCode === 'PE' && browserTz && !browserTz.includes('Lima')) {
    signals.push(`IP de Perú con zona horaria distinta (${browserTz})`);
  }
  if (offsetMin !== null && countryCode === 'PE' && offsetMin !== 300) {
    signals.push(`Desfase horario local (${offsetMin} min vs 300 min de Perú)`);
  }

  let riskLevel = 'BAJO';
  let riskBadge = '🟢 Sin VPN detectada (Conexión normal)';
  let riskColor = '#065f46';
  let riskBg = '#ecfdf5';
  let riskBorder = '#a7f3d0';

  if (intel?.isProxy || (intel?.isHosting && countryCode !== 'PE') || signals.length >= 2) {
    riskLevel = 'ALTO';
    riskBadge = '🔴 Alta probabilidad de VPN / Proxy / Tor';
    riskColor = '#991b1b';
    riskBg = '#fef2f2';
    riskBorder = '#fecaca';
  } else if (intel?.isHosting || knownVpnProvider || signals.length === 1) {
    riskLevel = 'MEDIO';
    riskBadge = '🟡 Sospecha de VPN / Datacenter o ubicación distinta';
    riskColor = '#92400e';
    riskBg = '#fffbeb';
    riskBorder = '#fde68a';
  } else if (!ip) {
    riskLevel = 'DESCONOCIDO';
    riskBadge = '⚪ IP local o no expuesta por proxy';
    riskColor = '#475569';
    riskBg = '#f8fafc';
    riskBorder = '#cbd5e1';
  }

  return {
    ip: ip || 'No expuesta',
    locationLabel,
    countryCode: countryCode || '-',
    providerLabel: providerText || 'No identificado',
    isProxy: Boolean(intel?.isProxy),
    isHosting: Boolean(intel?.isHosting),
    isMobile: Boolean(intel?.isMobile),
    browserTz: browserTz || 'No reportada',
    browserLang: browserLang || 'No reportado',
    userAgent: geoHints.userAgent || 'No reportado',
    ...deviceInfo,
    signals,
    riskLevel,
    riskBadge,
    riskColor,
    riskBg,
    riskBorder
  };
}

export function renderAuditEmailHtml(audit) {
  const signalList = audit.signals.length > 0
    ? `<ul style="margin: 6px 0 0; padding-left: 18px; color: ${audit.riskColor};">${audit.signals.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ul>`
    : '<p style="margin: 4px 0 0; color: #047857;">• Red residencial/móvil consistente; sin indicadores de VPN, proxy o datacenter.</p>';

  return `
    <div style="margin-top: 18px; border: 1px solid ${audit.riskBorder}; background: ${audit.riskBg}; border-radius: 10px; padding: 14px 16px; font-size: 12px; color: #1e293b;">
      <div style="font-weight: 800; color: ${audit.riskColor}; margin-bottom: 6px;">
        Auditoría Silenciosa de Seguridad (Solo Admin): ${escapeHtml(audit.riskBadge)}
      </div>
      <p style="margin: 3px 0;"><strong>IP Real (Servidor):</strong> <code>${escapeHtml(audit.ip)}</code></p>
      <p style="margin: 3px 0;"><strong>Ubicación IP:</strong> ${escapeHtml(audit.locationLabel)}</p>
      <p style="margin: 3px 0;"><strong>ISP / ASN:</strong> ${escapeHtml(audit.providerLabel)}${audit.isMobile ? ' (Red Móvil)' : ''}</p>
      <p style="margin: 3px 0;"><strong>Dispositivo detectado:</strong> ${escapeHtml(audit.deviceSummary)} · <code>${escapeHtml(audit.deviceShortId)}</code></p>
      <p style="margin: 3px 0;"><strong>Hardware / GPU:</strong> ${escapeHtml(audit.deviceHwDetails)} | GPU: ${escapeHtml(audit.deviceGpu)}</p>
      <p style="margin: 3px 0;"><strong>Navegador:</strong> Zona ${escapeHtml(audit.browserTz)} | Idioma ${escapeHtml(audit.browserLang)}${audit.deviceId ? ` | Token: <code>${escapeHtml(audit.deviceId.slice(0, 14))}…</code>` : ''}</p>
      ${signalList}
      <p style="margin: 8px 0 0; font-size: 10px; color: #64748b;">UA: ${escapeHtml(audit.userAgent)}</p>
    </div>
  `;
}

export function renderAuditText(audit) {
  const reasons = audit.signals.length > 0 ? audit.signals.join('; ') : 'Sin indicadores de VPN/Proxy';
  return [
    'AUDITORIA SILENCIOSA (SOLO ADMIN):',
    `- Estado: ${audit.riskBadge} [${audit.riskLevel}]`,
    `- IP Real (Servidor): ${audit.ip}`,
    `- Ubicacion IP: ${audit.locationLabel}`,
    `- ISP / ASN: ${audit.providerLabel}`,
    `- Dispositivo: ${audit.deviceSummary} (${audit.deviceShortId})`,
    `- Hardware / GPU: ${audit.deviceHwDetails} | GPU: ${audit.deviceGpu}`,
    `- Navegador TZ/Idioma: ${audit.browserTz} / ${audit.browserLang}`,
    `- Senales: ${reasons}`
  ].join('\n');
}
