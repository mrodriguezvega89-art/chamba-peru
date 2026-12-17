"""Oculta correos electrónicos, teléfonos y enlaces de WhatsApp en vacantes directas."""
import re

DIRECT_EMAIL_REGEX = re.compile(
    r"(?<![a-zA-Z0-9._%+-])[a-zA-Z0-9._%+-]+(?:[ \t]*@[ \t]*|[ \t]*(?:\(|\[)[ \t]*(?:arroba|at)[ \t]*(?:\)|\])[ \t]*|[ \t]+arroba[ \t]+)[a-zA-Z0-9-]+(?:[ \t]*(?:\.|[ \t]+(?:punto|dot)[ \t]+)[ \t]*[a-zA-Z0-9-]{2,})+",
    re.IGNORECASE,
)
WHATSAPP_URL_REGEX = re.compile(
    r"(?:https?://)?(?:www\.)?(?:wa\.me|api\.whatsapp\.com/send|chat\.whatsapp\.com)\S*",
    re.IGNORECASE,
)
LABELED_PHONE_REGEX = re.compile(
    r"((?:tel[eé]fonos?|telf\.?|tel\.?|cel(?:ular)?\.?|whatsapp|wsp|wasap|wpp|fono|central(?:[ \t]+telef[oó]nica)?|llamar(?:[ \t]+al)?|comun[ií]cate(?:[ \t]+al)?)[ \t]*[:#\-]?[ \t]*)(\+?\d(?:[ \t().-]*\d){6,14})(?!\d)",
    re.IGNORECASE,
)
INTL_PHONE_REGEX = re.compile(
    r"(?<!\d)(?:\+\d{1,3}|00\d{1,3}|\(\s*\+?51\s*\))(?:[ \t().-]*\d){7,12}(?!\d)"
)
PERU_MOBILE_REGEX = re.compile(r"(?<![\d.,/S$])9(?:[ \t.-]*\d){8,11}(?!\d)")
PERU_LANDLINE_REGEX = re.compile(
    r"(?<![\d.,/])(?:\([ \t]*0\d{1,2}[ \t]*\)|0[1-9]\d?)[ \t.-]*\d{3}[ \t.-]*\d{3,4}(?!\d)"
)


def _asterisks(text: str) -> str:
    return "*" * max(len(text), 4)


def mask_direct_contact_info(value: str) -> str:
    """Reemplaza correos, números de teléfono y enlaces de WhatsApp por asteriscos."""
    original = str(value or "")
    if not original:
        return ""
    masked = WHATSAPP_URL_REGEX.sub(lambda m: _asterisks(m.group(0)), original)
    masked = DIRECT_EMAIL_REGEX.sub(lambda m: _asterisks(m.group(0)), masked)
    masked = LABELED_PHONE_REGEX.sub(
        lambda m: f"{m.group(1)}{_asterisks(m.group(2))}", masked
    )
    masked = INTL_PHONE_REGEX.sub(lambda m: _asterisks(m.group(0)), masked)
    masked = PERU_MOBILE_REGEX.sub(lambda m: _asterisks(m.group(0)), masked)
    masked = PERU_LANDLINE_REGEX.sub(lambda m: _asterisks(m.group(0)), masked)
    return masked
