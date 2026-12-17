import os
import re
import sys
import json
from datetime import datetime, timezone, timedelta

# Añadir directorio actual al path
sys.path.append(os.path.dirname(os.path.abspath(__file__)))

from sources.peru_public import get_peru_public_jobs
from sources.peru_government_portals import get_all_government_portal_jobs
from sources.peru_private import get_peru_private_jobs
from sources.peru_universities_colleges import get_all_universities_and_colleges_jobs
from sources.peru_mtpe import get_mtpe_jobs
from sources.peru_computrabajo import get_computrabajo_jobs
from sources.remote_apis import get_remote_jobs
from sources.ats_boards import get_ats_jobs
from database import save_to_json, sync_to_supabase
from seo_generator import generate_seo_assets
from contact_masker import mask_direct_contact_info

SPANISH_MONTHS = {
    'ene': 1, 'enero': 1, 'feb': 2, 'febrero': 2, 'mar': 3, 'marzo': 3,
    'abr': 4, 'abril': 4, 'may': 5, 'mayo': 5, 'jun': 6, 'junio': 6,
    'jul': 7, 'julio': 7, 'ago': 8, 'agosto': 8, 'sep': 9, 'sept': 9,
    'septiembre': 9, 'set': 9, 'setiembre': 9, 'oct': 10, 'octubre': 10,
    'nov': 11, 'noviembre': 11, 'dic': 12, 'diciembre': 12
}


def parse_spanish_date_str(raw):
    """Convierte DD/MM/YYYY, DD-MM-YYYY, YYYY-MM-DD o '17 de diciembre del 2026' a YYYY-MM-DD."""
    if not raw:
        return ""
    s = raw.strip()
    m_iso = re.match(r'^(\d{4})-(\d{2})-(\d{2})$', s)
    if m_iso:
        return s
    m_dmy = re.match(r'^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})$', s)
    if m_dmy:
        d, m, y = int(m_dmy.group(1)), int(m_dmy.group(2)), int(m_dmy.group(3))
        if y < 100:
            y += 2000
        try:
            return datetime(y, m, d).strftime("%Y-%m-%d")
        except Exception:
            return ""
    m_txt = re.match(r'^(\d{1,2})\s+(?:de\s+)?([a-záéíóú]{3,12})\s+(?:de(?:l)?\s+)?(\d{4})$', s.lower())
    if m_txt:
        d = int(m_txt.group(1))
        mo_key = m_txt.group(2)
        mo = SPANISH_MONTHS.get(mo_key) or SPANISH_MONTHS.get(mo_key[:3])
        y = int(m_txt.group(3))
        if mo:
            try:
                return datetime(y, mo, d).strftime("%Y-%m-%d")
            except Exception:
                return ""
    return ""


def extract_closing_date_from_text(text):
    """
    Detecta fechas explícitas de cierre o límite de postulación en descripción o título.
    Evita confundir 'Fecha Inicio de Publicación' con fecha de vencimiento.
    """
    if not text:
        return ""
    date_pat = r'(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/.\-]\d{1,2}[/.\-]\d{2,4}|\d{1,2}\s+(?:de\s+)?(?:ene(?:ro)?|feb(?:rero)?|mar(?:zo)?|abr(?:il)?|may(?:o)?|jun(?:io)?|jul(?:io)?|ago(?:sto)?|sep(?:t|tiembre)?|set(?:iembre)?|oct(?:ubre)?|nov(?:iembre)?|dic(?:iembre)?)\s+(?:de(?:l)?\s+)?\d{4})'
    patterns = [
        # "Del 17/11/2026 al 30/11/2026" -> fecha final
        rf'\bdel\s+{date_pat}\s+al\s+({date_pat})',
        # "Postulación / Inscripción / Vigente / Cierre / Límite / Plazo / Fin ... hasta el <DATE>"
        rf'(?:vigente\s+hasta|fecha\s+fin(?:\s+de\s+publicaci[oó]n)?|fecha\s+l[ií]mite|cierre(?:\s+de\s+postulaci[oó]n|\s+de\s+convocatoria)?|vence(?:\s+el)?|vencimiento|plazo(?:\s+m[aá]ximo|\s+de\s+postulaci[oó]n)?|postulaci[oó]n\s+hasta(?:\s+el)?|inscripci[oó]n\s+hasta(?:\s+el)?|recepci[oó]n\s+(?:de\s+cv\s+)?hasta(?:\s+el)?|presentaci[oó]n\s+hasta(?:\s+el)?|hasta\s+el)\s*[:\-]?\s*({date_pat})',
    ]
    found_dates = []
    for pat in patterns:
        for m in re.finditer(pat, text, re.I):
            iso = parse_spanish_date_str(m.group(1))
            if iso and "2020-01-01" <= iso <= "2030-12-31":
                found_dates.append(iso)

    return max(found_dates) if found_dates else ""


def _load_previous_jobs(json_path):
    """Carga el JSON previo para preservar fechas de descubrimiento y respaldo ante fallos de red."""
    prev_by_id = {}
    prev_by_source = {}
    if not os.path.exists(json_path):
        return prev_by_id, prev_by_source
    try:
        with open(json_path, "r", encoding="utf-8") as f:
            data = json.load(f)
            for j in data.get("jobs", []):
                if j.get("is_directory"):
                    continue
                jid = j.get("id")
                src = j.get("source", "")
                if jid:
                    prev_by_id[jid] = j
                if src:
                    prev_by_source.setdefault(src, []).append(j)
    except Exception as e:
        print(f"[Cache] No se pudo leer JSON previo: {e}")
    return prev_by_id, prev_by_source


def _is_recent_backup(job, min_date_str, today_str):
    exp = parse_spanish_date_str(job.get("expires_at") or "") or (job.get("expires_at") or "").strip()
    if re.match(r"^\d{4}-\d{2}-\d{2}$", exp) and exp < today_str:
        return False
    desc_exp = extract_closing_date_from_text(f"{job.get('title', '')} {job.get('description', '')}")
    if desc_exp and desc_exp < today_str:
        return False
    pub = (job.get("published_at") or "")[:10]
    if re.match(r"^\d{4}-\d{2}-\d{2}$", pub) and pub < min_date_str:
        return False
    return True


def run_synchronization():
    now_utc = datetime.now(timezone.utc)
    now_iso_sec = now_utc.strftime("%Y-%m-%dT%H:%M:%SZ")
    today_str = now_utc.strftime("%Y-%m-%d")
    backup_cutoff_str = (now_utc - timedelta(days=10)).strftime("%Y-%m-%d")
    stale_gov_cutoff = (now_utc - timedelta(days=35)).strftime("%Y-%m-%d")
    stale_cip_cutoff = (now_utc - timedelta(days=45)).strftime("%Y-%m-%d")

    print("===========================================================")
    print("  SINCRONIZACIÓN AUTOMÁTICA DE EMPLEOS - CHAMBA PERÚ")
    print(f"  Hora de inicio: {now_utc.isoformat()}")
    print("===========================================================")

    base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    json_path = os.path.join(base_dir, "web", "public", "data", "jobs.json")
    prev_by_id, prev_by_source = _load_previous_jobs(json_path)

    all_jobs = []
    sync_stats = {}

    # 0. Vacantes directas activas publicadas en Vakania (respetando status, expiresAt y priorityUntil por plan)
    try:
        featured_file = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "featured_jobs.json")
        if os.path.exists(featured_file):
            with open(featured_file, "r", encoding="utf-8") as f:
                featured_data = json.load(f)
                active_direct = []
                for fj in featured_data:
                    st = (fj.get("status") or ("active" if fj.get("is_active", True) else "expired")).lower()
                    if st != "active":
                        continue
                    raw_exp = fj.get("expiresAt") or fj.get("expires_at") or ""
                    exp = parse_spanish_date_str(raw_exp[:10] if raw_exp else "") or (raw_exp[:10] if len(raw_exp) >= 10 else "")
                    if re.match(r"^\d{4}-\d{2}-\d{2}$", exp) and exp < today_str:
                        fj["status"] = "expired"
                        fj["is_active"] = False
                        continue
                    fj.setdefault("sourceType", "direct")
                    fj.setdefault("sourceName", "Publicada directamente en Vakania")
                    fj.setdefault("source", fj["sourceName"])
                    fj["is_directory"] = False
                    # Ocultar automáticamente correos o teléfonos en descripción/requisitos de avisos directos
                    if fj.get("description"):
                        fj["description"] = mask_direct_contact_info(fj["description"])
                    if fj.get("requirements"):
                        fj["requirements"] = mask_direct_contact_info(fj["requirements"])
                    if fj.get("responsibilities"):
                        fj["responsibilities"] = mask_direct_contact_info(fj["responsibilities"])
                    # Nunca forzar is_featured / isVerified por defecto; respetar plan y priorityUntil
                    pri_until = (fj.get("priorityUntil") or "")
                    pri_active = bool(pri_until and pri_until >= now_iso_sec)
                    plan_id = (fj.get("plan") or ("featured" if fj.get("isFeatured") or fj.get("is_featured") else "basic")).lower()
                    fj["plan"] = plan_id
                    fj["isFeatured"] = bool(plan_id == "featured" and pri_active)
                    fj["is_featured"] = fj["isFeatured"]
                    fj["isVerified"] = bool(fj.get("isVerified", False))
                    active_direct.append(fj)
                all_jobs.extend(active_direct)
                sync_stats["direct_active"] = len(active_direct)
                print(f"[Direct] {len(active_direct)} vacantes directas activas cargadas.")
    except Exception as e:
        sync_stats["direct_active"] = 0
        print(f"[Error] Falló la carga de vacantes directas: {e}")

    # 1. Fuentes dinámicas 100% reales con enlace directo al puesto
    extractors = [
        ("computrabajo", get_computrabajo_jobs, ["Computrabajo Perú"]),
        ("mtpe", lambda: get_mtpe_jobs(max_jobs=120), ["MTPE Empleos Perú"]),
        ("convocatorias_peru", get_peru_public_jobs, ["Convocatorias Perú (Datos Públicos)"]),
        ("gov_portals", get_all_government_portal_jobs, ["SERVIR - Talento Perú", "MTC - Convocatoria CAS", "MVCS - Convocatorias CAC", "PNSU - Saneamiento Urbano"]),
        ("peru_private", get_peru_private_jobs, ["Bolsa de Trabajo CIP Lima", "TYPSA Portal de Empleo", "Portal Oficial Aenza (HiringRoom)"]),
        ("univ_colleges", get_all_universities_and_colleges_jobs, ["Bolsa de Trabajo CAL (Colegio de Abogados de Lima)"]),
        ("remote_apis", get_remote_jobs, ["Jobicy (API Oficial)", "Remotive (API Oficial)"]),
        ("ats_boards", get_ats_jobs, []),
    ]

    for key, fn, critical_sources in extractors:
        extracted = []
        try:
            extracted = fn() or []
        except Exception as e:
            print(f"[Error] Falló extractor {key}: {e}")

        sync_stats[key] = len(extracted)

        if critical_sources:
            found_sources = {j.get("source") for j in extracted}
            for src_name in critical_sources:
                if src_name not in found_sources and src_name in prev_by_source:
                    recovered = [
                        old_j for old_j in prev_by_source[src_name]
                        if _is_recent_backup(old_j, backup_cutoff_str, today_str)
                    ]
                    if recovered:
                        extracted.extend(recovered)
                        sync_stats[f"{key}_cached_{src_name[:12]}"] = len(recovered)
                        print(f"[Cache Fallback] Se conservaron {len(recovered)} vacantes vigentes previas de '{src_name}' tras fallo temporal.")

        all_jobs.extend(extracted)

    # 2. Preservar fecha real de descubrimiento para portales sin hora exacta en listado
    sources_without_exact_date = {
        "Convocatorias Perú (Datos Públicos)",
        "TYPSA Portal de Empleo",
        "Portal Oficial Aenza (HiringRoom)"
    }
    for j in all_jobs:
        jid = j.get("id")
        src = j.get("source", "")
        if src in sources_without_exact_date:
            prev_job = prev_by_id.get(jid)
            if prev_job and prev_job.get("published_at"):
                j["published_at"] = prev_job["published_at"]
            elif j.get("published_at") == today_str:
                j["published_at"] = now_iso_sec

    # 3. Filtrado estricto de vigencia: revisar expires_at, fechas de postulación dentro de descripción/título y antigüedad
    expired_removed = 0
    for j in all_jobs:
        pub = (j.get("published_at") or "").strip()
        if pub and pub[:10] > today_str:
            j["published_at"] = today_str

        # A) Normalizar expires_at si existe
        raw_exp = (j.get("expires_at") or "").strip()
        iso_exp = parse_spanish_date_str(raw_exp)
        if iso_exp:
            j["expires_at"] = iso_exp
            if iso_exp < today_str:
                j["is_active"] = False
                expired_removed += 1
                continue

        # B) Revisar fechas de cierre/postulación dentro de descripción y título
        desc_closing = extract_closing_date_from_text(f"{j.get('title', '')}\n{j.get('description', '')}")
        if desc_closing:
            if not iso_exp:
                j["expires_at"] = desc_closing
            if desc_closing < today_str:
                j["is_active"] = False
                expired_removed += 1
                continue

        # C) Filtrar convocatorias estatales/CIP antiguas sin fecha de cierre futura (evita procesos zombi de meses pasados)
        src = j.get("source", "")
        pub_date = (j.get("published_at") or "")[:10]
        if not iso_exp and re.match(r"^\d{4}-\d{2}-\d{2}$", pub_date):
            if src in ("PNSU - Saneamiento Urbano", "MVCS - Convocatorias CAC") and pub_date < stale_gov_cutoff:
                j["is_active"] = False
                expired_removed += 1
            elif src == "Bolsa de Trabajo CIP Lima" and pub_date < stale_cip_cutoff:
                j["is_active"] = False
                expired_removed += 1

    sync_stats["expired_filtered"] = expired_removed

    # 4. Deduplicación por hash de empleo
    unique_jobs = {}
    for j in all_jobs:
        jid = j.get("id")
        if not jid:
            continue
        if jid not in unique_jobs:
            unique_jobs[jid] = j
        else:
            if j.get("is_active") and not unique_jobs[jid].get("is_active"):
                unique_jobs[jid] = j

    # Ordenar por prioridad vigente dentro de su nivel y fecha de publicación
    final_jobs = list(unique_jobs.values())
    final_jobs.sort(
        key=lambda x: (
            1 if (x.get("isFeatured") or x.get("is_featured")) else 0,
            x.get("published_at", "")
        ),
        reverse=True
    )

    active_count = sum(1 for j in final_jobs if j.get("is_active", True))
    print(f"\n[Resultado] Extraídas: {len(all_jobs)} | Únicas: {len(final_jobs)} | Activas vigentes: {active_count} | Vencidas descartadas: {expired_removed}")

    # 5. Guardar en JSON público para la Web
    save_to_json(final_jobs, json_path, sync_stats=sync_stats)

    # 6. Generar Sitemap y Robots.txt para Google y Bing
    try:
        generate_seo_assets(final_jobs, base_dir)
    except Exception as e:
        print(f"[Error] Falló generación de Sitemap/SEO: {e}")

    # 7. Opcional: Sincronizar con Supabase si existen credenciales
    sync_to_supabase(final_jobs)

    print("===========================================================")
    print("  SINCRONIZACIÓN COMPLETADA CON ÉXITO")
    print("===========================================================\n")


if __name__ == '__main__':
    run_synchronization()
