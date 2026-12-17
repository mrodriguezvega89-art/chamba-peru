"""Helper CLI para enviar vacantes recientes de Vakania a postulantes guardados según su postulación."""
import argparse
import html
import json
import os
import re
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
JOBS_JSON_PATH = BASE_DIR / "web" / "public" / "data" / "jobs.json"
DEFAULT_LIST_ID = 5

STOPWORDS = {
    "de", "en", "para", "con", "sin", "por", "los", "las", "del", "una",
    "uno", "y", "o", "a", "la", "el", "full", "time", "part", "remoto", "lima", "peru"
}


def tokenize(text):
    raw = re.findall(r"[a-z0-9áéíóúñü]+", (text or "").lower())
    return {w for w in raw if len(w) >= 3 and w not in STOPWORDS}


def brevo_request(path, api_key, method="GET", payload=None):
    url = f"https://api.brevo.com/v3{path}"
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(
        url,
        data=data,
        headers={
            "accept": "application/json",
            "api-key": api_key,
            "content-type": "application/json",
        },
        method=method,
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        raw = resp.read().decode("utf-8")
        return json.loads(raw) if raw else {}


def fetch_all_subscribers(api_key, list_id):
    subscribers = []
    offset = 0
    limit = 50
    while True:
        res = brevo_request(f"/contacts/lists/{list_id}/contacts?limit={limit}&offset={offset}", api_key)
        batch = res.get("contacts") or []
        for c in batch:
            attrs = c.get("attributes") or {}
            if c.get("emailBlacklisted") or attrs.get("OPT_IN") is False:
                continue
            if c.get("email"):
                subscribers.append(c)
        if len(batch) < limit:
            break
        offset += limit
    return subscribers


def load_recent_jobs(days):
    if not JOBS_JSON_PATH.exists():
        return []
    data = json.loads(JOBS_JSON_PATH.read_text(encoding="utf-8"))
    jobs = data.get("jobs") or []
    cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).strftime("%Y-%m-%d")
    recent = []
    for j in jobs:
        if not j.get("is_active", True):
            continue
        pub_date = str(j.get("published_at") or "")[:10]
        if pub_date and pub_date >= cutoff:
            recent.append(j)
    return recent


def match_jobs_for_subscriber(attrs, recent_jobs, limit=5):
    target_sector = (attrs.get("SECTOR_INTERES") or "").strip().lower()
    target_city = (attrs.get("CIUDAD_INTERES") or "").strip().lower()
    target_job = (attrs.get("JOB_TITLE") or "").strip()
    last_job_id = (attrs.get("ULTIMO_JOB_ID") or "").strip()
    title_tokens = tokenize(target_job)

    scored = []
    for job in recent_jobs:
        if last_job_id and job.get("id") == last_job_id:
            continue
        score = 0
        j_sector = str(job.get("sector") or job.get("category") or "").lower()
        j_loc = str(job.get("location") or "").lower()
        j_title_tokens = tokenize(job.get("title") or "")

        if target_sector and target_sector in j_sector:
            score += 4
        if target_city and (target_city in j_loc or "todo perú" in target_city or "remoto" in j_loc):
            score += 3
        overlap = title_tokens & j_title_tokens
        score += len(overlap) * 5
        if job.get("sourceType") == "direct":
            score += 2
        if score > 0:
            scored.append((score, str(job.get("published_at") or ""), job))

    scored.sort(key=lambda item: (item[0], item[1]), reverse=True)
    return [item[2] for item in scored[:limit]]


def build_digest_email(email, attrs, matched_jobs):
    first_name = (attrs.get("NOMBRE") or "").strip()
    greeting = f"Hola {first_name}" if first_name else "Hola"
    ref_job = (attrs.get("JOB_TITLE") or "tu postulación reciente").strip()
    ref_pref = " · ".join(
        p for p in [attrs.get("SECTOR_INTERES"), attrs.get("CIUDAD_INTERES")] if p
    ) or "Perú"

    subject = f"Nuevas vacantes recientes para ti ({ref_job}) — Vakania"
    rows_html = []
    rows_text = []
    for j in matched_jobs:
        j_url = f"https://vakania.com/?id={urllib.parse.quote(str(j.get('id') or ''))}"
        j_title = str(j.get("title") or "Vacante")
        j_company = str(j.get("company") or "Empresa")
        j_loc = str(j.get("location") or "Perú")
        j_salary = str(j.get("salary") or "Sueldo a convenir")
        rows_html.append(
            f"""
            <div style="border:1px solid #dce4ef;border-radius:10px;padding:12px 14px;margin-bottom:10px;background:#f8fafd;">
              <div style="font-size:14px;font-weight:700;color:#102a4c;">{html.escape(j_title)}</div>
              <div style="font-size:12px;color:#0b6b5c;font-weight:600;margin-top:2px;">{html.escape(j_company)} · {html.escape(j_loc)}</div>
              <div style="font-size:12px;color:#60708c;margin-top:4px;">{html.escape(j_salary)}</div>
              <div style="margin-top:8px;">
                <a href="{html.escape(j_url)}" style="font-size:12px;font-weight:700;color:#1557d1;text-decoration:none;">Ver vacante y postular →</a>
              </div>
            </div>
            """
        )
        rows_text.append(f"- {j_title} | {j_company} ({j_loc}) -> {j_url}")

    unsub_mailto = f"mailto:contacto@vakania.com?subject={urllib.parse.quote('Cancelar alertas Vakania — ' + email)}"
    html_body = f"""
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;max-width:580px;margin:0 auto;border:1px solid #dce4ef;border-radius:14px;overflow:hidden;background:#ffffff;">
      <div style="background:#102a4c;color:#ffffff;padding:20px 24px;">
        <h2 style="margin:0;font-size:18px;">Vacantes recientes según tu perfil</h2>
        <p style="margin:6px 0 0;font-size:13px;color:#7de2cf;">Referencia: {html.escape(ref_job)} · {html.escape(ref_pref)}</p>
      </div>
      <div style="padding:20px 24px;font-size:13px;color:#12213f;line-height:1.6;">
        <p>{html.escape(greeting)}, seleccionamos oportunidades publicadas recientemente en Vakania acordes con tu postulación:</p>
        {''.join(rows_html)}
        <p style="font-size:12px;color:#60708c;margin-top:16px;">
          ¿Ya encontraste empleo o prefieres no recibir avisos? <a href="{unsub_mailto}">Solicitar baja aquí</a>.
        </p>
      </div>
    </div>
    """
    text_body = "\n".join([
        f"{greeting},",
        "",
        f"Vacantes recientes en Vakania afines a {ref_job} ({ref_pref}):",
        *rows_text,
        "",
        "Explorar más empleos: https://vakania.com/",
        "Para darte de baja responde a contacto@vakania.com.",
    ])
    return subject, html_body, text_body


def main():
    parser = argparse.ArgumentParser(description="Enviar alertas de vacantes recientes según postulación previa")
    parser.add_argument("--list-id", type=int, default=DEFAULT_LIST_ID)
    parser.add_argument("--days", type=int, default=7, help="Antigüedad máxima en días de las vacantes")
    parser.add_argument("--limit", type=int, default=5, help="Máximo de vacantes por correo")
    parser.add_argument("--send", action="store_true", help="Enviar correos reales vía Brevo (sin este flag solo muestra vista previa)")
    args = parser.parse_args()

    api_key = os.environ.get("BREVO_API_KEY", "").strip()
    if not api_key:
        raise SystemExit("Falta variable de entorno BREVO_API_KEY.")

    subscribers = fetch_all_subscribers(api_key, args.list_id)
    recent_jobs = load_recent_jobs(args.days)
    print(f"Postulantes activos en lista #{args.list_id}: {len(subscribers)} | Vacantes recientes (<={args.days}d): {len(recent_jobs)}")

    for sub in subscribers:
        email = sub.get("email")
        attrs = sub.get("attributes") or {}
        matched = match_jobs_for_subscriber(attrs, recent_jobs, limit=args.limit)
        if not matched:
            print(f"[SKIP] {email} (sin coincidencias recientes)")
            continue
        subject, html_body, text_body = build_digest_email(email, attrs, matched)
        titles_preview = ", ".join(str(j.get("title") or "")[:40] for j in matched[:3])
        if args.send:
            res = brevo_request(
                "/smtp/email",
                api_key,
                method="POST",
                payload={
                    "sender": {"name": "Vakania", "email": "contacto@vakania.com"},
                    "to": [{"email": email, "name": attrs.get("NOMBRE") or email}],
                    "replyTo": {"email": "contacto@vakania.com", "name": "Vakania"},
                    "subject": subject,
                    "htmlContent": html_body,
                    "textContent": text_body,
                },
            )
            print(f"[SENT] {email} ({len(matched)} vacantes) -> messageId={res.get('messageId')}")
        else:
            print(f"[DRY-RUN] {email} | {attrs.get('JOB_TITLE', '-')} ({len(matched)} vacantes): {titles_preview}")


if __name__ == "__main__":
    main()
