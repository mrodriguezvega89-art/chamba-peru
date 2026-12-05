import os
import re
import sys
import json
from datetime import datetime, timezone, timedelta

# Añadir directorio actual al path
sys.path.append(os.path.dirname(os.path.abspath(__file__)))

from sources.peru_public import get_peru_public_jobs
from sources.peru_government_portals import get_all_government_portal_jobs
from sources.peru_agro_professions import get_agro_and_specialized_professions_jobs
from sources.peru_private import get_peru_private_jobs
from sources.peru_top100 import get_top100_jobs
from sources.peru_construction import get_construction_realestate_jobs
from sources.peru_universities_colleges import get_all_universities_and_colleges_jobs
from sources.peru_mtpe import get_mtpe_jobs
from sources.peru_computrabajo import get_computrabajo_jobs
from sources.remote_apis import get_remote_jobs
from sources.ats_boards import get_ats_jobs
from database import save_to_json, sync_to_supabase
from seo_generator import generate_seo_assets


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
    exp = (job.get("expires_at") or "").strip()
    if re.match(r"^\d{4}-\d{2}-\d{2}$", exp) and exp < today_str:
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

    print("===========================================================")
    print("  SINCRONIZACIÓN AUTOMÁTICA DE EMPLEOS - CHAMBA PERÚ")
    print(f"  Hora de inicio: {now_utc.isoformat()}")
    print("===========================================================")

    base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    json_path = os.path.join(base_dir, "web", "public", "data", "jobs.json")
    prev_by_id, prev_by_source = _load_previous_jobs(json_path)

    all_jobs = []
    sync_stats = {}

    # 0. Vacantes Destacadas / Patrocinadas (Prioritarias de empresas locales)
    try:
        featured_file = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "featured_jobs.json")
        if os.path.exists(featured_file):
            with open(featured_file, "r", encoding="utf-8") as f:
                featured_data = json.load(f)
                active_featured = []
                for fj in featured_data:
                    exp = fj.get("expires_at") or ""
                    if not re.match(r"^\d{4}-\d{2}-\d{2}$", exp) or exp >= today_str:
                        fj["is_featured"] = True
                        fj["is_directory"] = False
                        active_featured.append(fj)
                all_jobs.extend(active_featured)
                sync_stats["featured"] = len(active_featured)
                print(f"[Featured] {len(active_featured)} vacantes destacadas cargadas en el TOP.")
    except Exception as e:
        sync_stats["featured"] = 0
        print(f"[Error] Falló la carga de vacantes destacadas: {e}")

    # 1. Fuentes dinámicas en tiempo real (Privado + Público)
    extractors = [
        ("computrabajo", get_computrabajo_jobs, ["Computrabajo Perú"]),
        ("mtpe", lambda: get_mtpe_jobs(max_jobs=100), ["MTPE Empleos Perú"]),
        ("convocatorias_peru", get_peru_public_jobs, ["Convocatorias Perú (Datos Públicos)"]),
        ("gov_portals", get_all_government_portal_jobs, ["SERVIR - Talento Perú", "MTC - Convocatoria CAS", "MVCS - Convocatorias CAC", "PNSU - Saneamiento Urbano"]),
        ("peru_private", get_peru_private_jobs, ["Bolsa de Trabajo CIP Lima", "TYPSA Portal de Empleo"]),
        ("univ_colleges", get_all_universities_and_colleges_jobs, []),
        ("remote_apis", get_remote_jobs, ["Jobicy (API Oficial)", "Remotive (API Oficial)"]),
        ("ats_boards", get_ats_jobs, []),
        ("agro_tech", get_agro_and_specialized_professions_jobs, []),
        ("top100", get_top100_jobs, []),
        ("construction", get_construction_realestate_jobs, []),
    ]

    for key, fn, critical_sources in extractors:
        extracted = []
        try:
            extracted = fn() or []
        except Exception as e:
            print(f"[Error] Falló extractor {key}: {e}")

        sync_stats[key] = len(extracted)

        # Respaldo inteligente: si una fuente crítica remota devolvió 0 (timeout o bloqueo IP), conservar vigentes recientes del cache previo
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

    # 2. Preservar fecha real de descubrimiento para portales que no publican hora exacta
    sources_without_exact_date = {
        "Convocatorias Perú (Datos Públicos)",
        "TYPSA Portal de Empleo"
    }
    for j in all_jobs:
        jid = j.get("id")
        src = j.get("source", "")
        if j.get("is_directory"):
            continue
        if src in sources_without_exact_date:
            prev_job = prev_by_id.get(jid)
            if prev_job and prev_job.get("published_at"):
                j["published_at"] = prev_job["published_at"]
            elif j.get("published_at") == today_str:
                j["published_at"] = now_iso_sec

    # 3. Normalización estricta de vigencia y límite superior de fecha de publicación (nunca futuro)
    for j in all_jobs:
        pub = (j.get("published_at") or "").strip()
        if pub and pub[:10] > today_str:
            j["published_at"] = today_str

        exp = (j.get("expires_at") or "").strip()
        if exp:
            if "/" in exp:
                parts = exp.split("/")
                if len(parts) == 3:
                    try:
                        exp = f"{parts[2]}-{int(parts[1]):02d}-{int(parts[0]):02d}"
                        j["expires_at"] = exp
                    except Exception:
                        pass
            if re.match(r"^\d{4}-\d{2}-\d{2}$", exp) and exp < today_str:
                j["is_active"] = False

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

    # Ordenar estrictamente: Destacadas TOP > Vacantes reales recientes > Directorio
    final_jobs = list(unique_jobs.values())
    final_jobs.sort(
        key=lambda x: (
            1 if x.get("is_featured") else 0,
            0 if x.get("is_directory") else 1,
            x.get("published_at", "")
        ),
        reverse=True
    )

    live_count = sum(1 for j in final_jobs if not j.get("is_directory") and j.get("is_active", True))
    featured_count = sum(1 for j in final_jobs if j.get("is_featured"))
    print(f"\n[Resultado] Total extraídos: {len(all_jobs)} | Únicos: {len(final_jobs)} | Vacantes reales en vivo: {live_count} | TOP: {featured_count}")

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
