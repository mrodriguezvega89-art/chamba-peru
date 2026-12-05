// Módulo compartido interno de Vercel: Auditoría silenciosa de IP real + detección heurística de VPN/Proxy
import { escapeHtml } from './_brevo.js';

const VPN_OR_DATACENTER_PATTERN = /nordvpn|proton|mullvad|expressvpn|surfshark|private internet access|cyberghost|windscribe|tunnelbear|vyprvpn|hola\b|ipvanish|hide\.me|warp|cloudflare|m247|datacamp|cdn77|hetzner|ovh|digitalocean|linode|akamai connected|vultr|amazon|aws|google cloud|azure|oracle|choopa|leaseweb|contabo|scaleway|upcloud|kamatera|frantech|buyvm|packet|teredo|tor\b/i;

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
      <p style="margin: 3px 0;"><strong>Navegador:</strong> Zona ${escapeHtml(audit.browserTz)} | Idioma ${escapeHtml(audit.browserLang)}</p>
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
    `- Navegador TZ/Idioma: ${audit.browserTz} / ${audit.browserLang}`,
    `- Senales: ${reasons}`
  ].join('\n');
}
