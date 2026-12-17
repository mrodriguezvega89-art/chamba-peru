// Utilidad para ocultar automáticamente correos, teléfonos y enlaces de WhatsApp
// dentro de descripciones y requisitos de vacantes directas en Vakania.

const DIRECT_EMAIL_REGEX = /(?<![a-zA-Z0-9._%+-])[a-zA-Z0-9._%+-]+(?:[ \t]*@[ \t]*|[ \t]*(?:\(|\[)[ \t]*(?:arroba|at)[ \t]*(?:\)|\])[ \t]*|[ \t]+arroba[ \t]+)[a-zA-Z0-9-]+(?:[ \t]*(?:\.|[ \t]+(?:punto|dot)[ \t]+)[ \t]*[a-zA-Z0-9-]{2,})+/gi;
const WHATSAPP_URL_REGEX = /(?:https?:\/\/)?(?:www\.)?(?:wa\.me|api\.whatsapp\.com\/send|chat\.whatsapp\.com)[^\s<>)]*/gi;
const LABELED_PHONE_REGEX = /((?:tel[eé]fonos?|telf\.?|tel\.?|cel(?:ular)?\.?|whatsapp|wsp|wasap|wpp|fono|central(?:[ \t]+telef[oó]nica)?|llamar(?:[ \t]+al)?|comun[ií]cate(?:[ \t]+al)?)[ \t]*[:.#-]?[ \t]*)(\+?\d(?:[ \t().-]*\d){6,14})(?!\d)/gi;
const INTL_PHONE_REGEX = /(?<!\d)(?:\+\d{1,3}|00\d{1,3}|\(\s*\+?51\s*\))(?:[ \t().-]*\d){7,12}(?!\d)/g;
const PERU_MOBILE_REGEX = /(?<![\d.,/S$])9(?:[ \t.-]*\d){8,11}(?!\d)/g;
const PERU_LANDLINE_REGEX = /(?<![\d.,/])(?:\([ \t]*0\d{1,2}[ \t]*\)|0[1-9]\d?)[ \t.-]*\d{3}[ \t.-]*\d{3,4}(?!\d)/g;

const toAsterisks = (str) => '*'.repeat(Math.max(str.length, 4));

export function maskDirectContactInfo(value) {
  const original = String(value ?? '');
  if (!original) return { text: '', redacted: false };

  let next = original
    .replace(WHATSAPP_URL_REGEX, (m) => toAsterisks(m))
    .replace(DIRECT_EMAIL_REGEX, (m) => toAsterisks(m))
    .replace(LABELED_PHONE_REGEX, (_, prefix, num) => `${prefix}${toAsterisks(num)}`)
    .replace(INTL_PHONE_REGEX, (m) => toAsterisks(m))
    .replace(PERU_MOBILE_REGEX, (m) => toAsterisks(m))
    .replace(PERU_LANDLINE_REGEX, (m) => toAsterisks(m));

  return { text: next, redacted: next !== original };
}

export function maskDirectContactText(value) {
  return maskDirectContactInfo(value).text;
}
