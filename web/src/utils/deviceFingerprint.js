// Utilidad ligera de identificación técnica de dispositivo y control local antifraude
const DEVICE_ID_STORAGE_KEY = 'vakania_device_id';
const FREE_CLAIMED_STORAGE_KEY = 'vakania_free_claimed';

/**
 * Hash FNV-1a de 64 bits (dos mitades de 32 bits en hex) para firmas compactas sin dependencias.
 */
function hash64Hex(input) {
  const str = String(input || '');
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < str.length; i += 1) {
    const ch = str.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i << 1);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${part1}${part2}`;
}

export function getOrCreatePersistentDeviceId() {
  try {
    let existing = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && /^[a-z0-9_-]{12,64}$/i.test(existing)) {
      return existing;
    }
    const randomPart =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '')
        : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
    existing = `vkd_${randomPart.slice(0, 28)}`;
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, existing);
    return existing;
  } catch {
    return '';
  }
}

export function getLocalFreeClaim() {
  try {
    const raw = localStorage.getItem(FREE_CLAIMED_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : { claimed: true };
  } catch {
    return null;
  }
}

export function markLocalFreeClaim(meta = {}) {
  try {
    localStorage.setItem(
      FREE_CLAIMED_STORAGE_KEY,
      JSON.stringify({
        claimed: true,
        referenceCode: meta.referenceCode || null,
        companyName: meta.companyName || null,
        claimedAt: new Date().toISOString()
      })
    );
  } catch {
    // Ignorar si almacenamiento local está bloqueado
  }
}

function getCanvasHash() {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 240;
    canvas.height = 48;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    ctx.textBaseline = 'top';
    ctx.fillStyle = '#102a4c';
    ctx.fillRect(0, 0, 240, 48);
    ctx.fillStyle = '#14a58b';
    ctx.font = '14px Arial, sans-serif';
    ctx.fillText('Vakania·PE·2026#973', 8, 8);
    ctx.fillStyle = 'rgba(255, 190, 90, 0.72)';
    ctx.font = 'italic 12px Georgia, serif';
    ctx.fillText('empleo-verificado', 12, 26);

    return hash64Hex(canvas.toDataURL());
  } catch {
    return '';
  }
}

function getFontSignature() {
  try {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    const sample = 'mmmmmmmmmmlli12345PE';
    const baseFonts = ['monospace', 'sans-serif', 'serif'];
    const probeFonts = [
      'Segoe UI',
      'Calibri',
      'Consolas',
      'Roboto',
      'Helvetica Neue',
      'Menlo',
      'Georgia',
      'Verdana'
    ];
    const baseWidths = baseFonts.map((bf) => {
      ctx.font = `16px ${bf}`;
      return Math.round(ctx.measureText(sample).width);
    });
    const diffs = probeFonts.map((font, idx) => {
      const base = baseFonts[idx % baseFonts.length];
      ctx.font = `16px "${font}", ${base}`;
      return Math.round(ctx.measureText(sample).width) !== baseWidths[idx % baseFonts.length] ? '1' : '0';
    });
    return diffs.join('');
  } catch {
    return '';
  }
}

function getWebGLGpuInfo() {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (!gl) return '';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const vendor = String(gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) || '').trim();
      const renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '').trim();
      return [vendor, renderer].filter(Boolean).join(' | ').slice(0, 140);
    }
    return String(gl.getParameter(gl.RENDERER) || '').slice(0, 140);
  } catch {
    return '';
  }
}

let cachedStableSignals = null;

/**
 * Recopila señales estables del dispositivo para auditoría de seguridad y control antifraude.
 */
export function collectClientDeviceMeta() {
  try {
    if (!cachedStableSignals) {
      const nav = typeof navigator !== 'undefined' ? navigator : {};
      const scr = typeof screen !== 'undefined' ? screen : {};
      const uad = nav.userAgentData || null;
      const uaPlatform = uad?.platform || nav.platform || '';
      const mobileHint = typeof uad?.mobile === 'boolean'
        ? uad.mobile
        : /Android|iPhone|iPad|iPod|Mobile/i.test(nav.userAgent || '');

      cachedStableSignals = {
        platform: String(uaPlatform).slice(0, 60),
        mobileHint: Boolean(mobileHint),
        screen: `${scr.width || 0}x${scr.height || 0}x${scr.colorDepth || 0}`,
        avail: `${scr.availWidth || 0}x${scr.availHeight || 0}`,
        dpr: Number((typeof window !== 'undefined' ? window.devicePixelRatio : 1) || 1),
        cores: Number(nav.hardwareConcurrency || 0),
        mem: Number(nav.deviceMemory || 0),
        touch: Number(nav.maxTouchPoints || 0),
        gpu: getWebGLGpuInfo(),
        canvasHash: getCanvasHash(),
        fontSig: getFontSignature()
      };
    }

    return {
      tz: Intl.DateTimeFormat().resolvedOptions().timeZone || '',
      lang: navigator.language || '',
      offsetMin: new Date().getTimezoneOffset(),
      deviceId: getOrCreatePersistentDeviceId(),
      localFreeClaimed: Boolean(getLocalFreeClaim()),
      ...cachedStableSignals
    };
  } catch {
    return {};
  }
}
