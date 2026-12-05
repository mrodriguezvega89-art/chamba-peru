"""
Extractor en tiempo real de vacantes privadas y profesionales de Computrabajo Perú.
Extrae ofertas recién publicadas (ordenadas por fecha de publicación) en Lima y regiones.
"""

import re
import ssl
import json
import time
import html as html_lib
import hashlib
import urllib.request
from datetime import datetime, timezone, timedelta
from concurrent.futures import ThreadPoolExecutor
from bs4 import BeautifulSoup

CHROME_HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'es-PE,es;q=0.9,en;q=0.8',
    'Referer': 'https://pe.computrabajo.com/'
}

COMPUTRABAJO_ENDPOINTS = [
    ("Lima P1", "https://pe.computrabajo.com/empleos-en-lima?by=publicationtime"),
    ("Lima P2", "https://pe.computrabajo.com/empleos-en-lima?by=publicationtime&p=2"),
    ("Lima P3", "https://pe.computrabajo.com/empleos-en-lima?by=publicationtime&p=3"),
    ("Callao", "https://pe.computrabajo.com/empleos-en-callao?by=publicationtime"),
    ("Arequipa", "https://pe.computrabajo.com/empleos-en-arequipa?by=publicationtime"),
    ("La Libertad", "https://pe.computrabajo.com/empleos-en-la-libertad?by=publicationtime"),
    ("Piura", "https://pe.computrabajo.com/empleos-en-piura?by=publicationtime"),
    ("Cusco", "https://pe.computrabajo.com/empleos-en-cusco?by=publicationtime"),
    ("Ica", "https://pe.computrabajo.com/empleos-en-ica?by=publicationtime"),
    ("Lambayeque", "https://pe.computrabajo.com/empleos-en-lambayeque?by=publicationtime"),
    ("Junín", "https://pe.computrabajo.com/empleos-en-junin?by=publicationtime"),
    ("Áncash", "https://pe.computrabajo.com/empleos-en-ancash?by=publicationtime"),
    ("Ingeniero", "https://pe.computrabajo.com/trabajo-de-ingeniero?by=publicationtime"),
    ("Cadista", "https://pe.computrabajo.com/trabajo-de-cadista?by=publicationtime"),
    ("Civil 3D", "https://pe.computrabajo.com/trabajo-de-civil-3d?by=publicationtime"),
    ("AutoCAD", "https://pe.computrabajo.com/trabajo-de-autocad?by=publicationtime"),
    ("BIM", "https://pe.computrabajo.com/trabajo-de-bim?by=publicationtime"),
    ("Revit", "https://pe.computrabajo.com/trabajo-de-revit?by=publicationtime"),
    ("Topógrafo", "https://pe.computrabajo.com/trabajo-de-topografo?by=publicationtime"),
    ("Costos y Presupuestos", "https://pe.computrabajo.com/trabajo-de-costos-y-presupuestos?by=publicationtime"),
    ("Producción", "https://pe.computrabajo.com/trabajo-de-produccion?by=publicationtime"),
    ("Mantenimiento", "https://pe.computrabajo.com/trabajo-de-mantenimiento?by=publicationtime"),
    ("Calidad", "https://pe.computrabajo.com/trabajo-de-calidad?by=publicationtime"),
    ("Logística", "https://pe.computrabajo.com/trabajo-de-logistica?by=publicationtime"),
    ("Administración", "https://pe.computrabajo.com/trabajo-de-administracion?by=publicationtime"),
    ("Chofer", "https://pe.computrabajo.com/trabajo-de-chofer?by=publicationtime"),
    ("Contador", "https://pe.computrabajo.com/trabajo-de-contador?by=publicationtime"),
    ("Almacén", "https://pe.computrabajo.com/trabajo-de-almacen?by=publicationtime"),
    ("Practicante", "https://pe.computrabajo.com/trabajo-de-practicante?by=publicationtime"),
    ("Técnico", "https://pe.computrabajo.com/trabajo-de-tecnico?by=publicationtime"),
    ("Ventas", "https://pe.computrabajo.com/trabajo-de-ventas?by=publicationtime"),
    ("Enfermera", "https://pe.computrabajo.com/trabajo-de-enfermera?by=publicationtime"),
    ("Abogado", "https://pe.computrabajo.com/trabajo-de-abogado?by=publicationtime"),
]


def _get_ssl_context():
    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE
    return ctx


def parse_relative_time_to_iso(raw_time, now_utc=None):
    """Convierte 'Hace 15 minutos', 'Hace 2 horas', 'Ayer', '19 de noviembre' a ISO UTC ordenable."""
    if now_utc is None:
        now_utc = datetime.now(timezone.utc)
    txt = re.sub(r'\s+', ' ', (raw_time or '').lower()).strip()

    dt = None
    m_min = re.search(r'hace\s+(\d+)\s+min', txt)
    m_hr = re.search(r'hace\s+(\d+)\s+hor', txt)
    m_day = re.search(r'hace\s+(\d+)\s+d[ií]a', txt)

    if m_min:
        dt = now_utc - timedelta(minutes=int(m_min.group(1)))
    elif m_hr:
        dt = now_utc - timedelta(hours=int(m_hr.group(1)))
    elif 'hace unos min' in txt or 'hace un momento' in txt or txt == 'hoy':
        dt = now_utc
    elif 'ayer' in txt:
        dt = now_utc - timedelta(days=1)
    elif 'más de 30' in txt or 'mas de 30' in txt:
        dt = now_utc - timedelta(days=30)
    elif m_day:
        dt = now_utc - timedelta(days=int(m_day.group(1)))
    else:
        months = {
            'ene': 1, 'enero': 1, 'feb': 2, 'febrero': 2, 'mar': 3, 'marzo': 3,
            'abr': 4, 'abril': 4, 'may': 5, 'mayo': 5, 'jun': 6, 'junio': 6,
            'jul': 7, 'julio': 7, 'ago': 8, 'agosto': 8, 'sep': 9, 'sept': 9,
            'septiembre': 9, 'set': 9, 'setiembre': 9, 'oct': 10, 'octubre': 10,
            'nov': 11, 'noviembre': 11, 'dic': 12, 'diciembre': 12
        }
        m_date = re.search(r'(\d{1,2})\s+(?:de\s+)?([a-záéíóú]{3,12})', txt)
        if m_date:
            m_key = m_date.group(2)
            m_num = months.get(m_key) or months.get(m_key[:3])
            if m_num:
                day = int(m_date.group(1))
                year = now_utc.year
                if m_num > now_utc.month + 1:
                    year -= 1
                try:
                    dt = datetime(year, m_num, day, 12, 0, tzinfo=timezone.utc)
                except Exception:
                    dt = now_utc - timedelta(days=10)

    if dt is None:
        dt = now_utc - timedelta(days=14)

    return dt.strftime("%Y-%m-%dT%H:%M:%SZ")


def infer_sector(title, company):
    t = f"{title} {company}".lower()
    if any(k in t for k in ['ingenier', 'cadista', 'topograf', 'civil', 'residente', 'ssoma', 'obra']):
        return "Ingeniería y Construcción"
    if any(k in t for k in ['minero', 'mina', 'geolog', 'energ']):
        return "Minería y Energía"
    if any(k in t for k in ['banca', 'contab', 'contador', 'finanz', 'caja', 'cajero', 'tesorer', 'auditor']):
        return "Banca y Finanzas"
    if any(k in t for k in ['desarrollador', 'sistemas', 'soporte ti', 'programador', 'software', 'analista de datos', 'redes']):
        return "Tecnología y Telco"
    if any(k in t for k in ['venta', 'asesor comercial', 'promotor', 'tienda', 'retail', 'mercaderista', 'vendedor']):
        return "Retail y Tiendas"
    if any(k in t for k in ['médic', 'enfermer', 'farmac', 'salud', 'clínic', 'tecnólogo']):
        return "Salud y Medicina"
    if any(k in t for k in ['almac', 'logíst', 'logistic', 'chofer', 'repartidor', 'conductor', 'distribu']):
        return "Logística y Transporte"
    if any(k in t for k in ['agro', 'riego', 'fundo']):
        return "Agroindustria"
    if any(k in t for k in ['abogad', 'legal', 'derecho']):
        return "Legal y Sector Público"
    if any(k in t for k in ['restaurante', 'cocin', 'mozo', 'barista', 'mesero']):
        return "Restaurantes"
    return "Empresas Privadas Perú"


def _fetch_single_computrabajo(pair):
    region_label, url = pair
    jobs = []
    ctx = _get_ssl_context()
    html = ""

    for attempt in range(2):
        try:
            req = urllib.request.Request(url, headers=CHROME_HEADERS)
            with urllib.request.urlopen(req, timeout=15, context=ctx) as resp:
                html = resp.read().decode('utf-8', errors='ignore')
                if html:
                    break
        except Exception:
            if attempt == 0:
                time.sleep(1.0)

    if not html:
        return jobs

    soup = BeautifulSoup(html, 'html.parser')
    articles = soup.find_all('article', class_=re.compile(r'box_offer'))
    now_utc = datetime.now(timezone.utc)

    for art in articles:
        link_el = art.find('a', class_='js-o-link')
        if not link_el:
            continue

        title = re.sub(r'\s+', ' ', link_el.get_text(' ', strip=True)).strip()
        href = (link_el.get('href') or '').split('#')[0].strip()
        if not title or not href:
            continue

        apply_url = href if href.startswith('http') else f"https://pe.computrabajo.com{href}"
        offer_id = art.get('data-id') or hashlib.sha256(apply_url.encode('utf-8')).hexdigest()[:16]

        # Empresa
        comp_link = art.find('a', class_=re.compile(r't_ellipsis'))
        if comp_link:
            company = re.sub(r'\s+', ' ', comp_link.get_text(' ', strip=True)).strip()
        else:
            comp_p = art.find('p', class_=re.compile(r'dFlex'))
            company_raw = re.sub(r'\s+', ' ', comp_p.get_text(' ', strip=True)).strip() if comp_p else ""
            company_raw = re.sub(r'^\d[,.]\d\s*', '', company_raw).strip()
            company = company_raw if company_raw else "Empresa Confidencial (Perú)"

        # Ubicación, salario y modalidad
        location = f"{region_label}, Perú" if "P" not in region_label else "Lima, Perú"
        salary = ""
        work_mode = ""

        info_ps = art.find_all('p', class_=re.compile(r'fs16\s+fc_base\s+mt5'))
        # El primer p.fs16.fc_base suele ser empresa (si tiene dFlex) y el segundo tiene ubicación/salario/modalidad
        loc_p = None
        for p in info_ps:
            classes = p.get('class') or []
            if 'dFlex' not in classes:
                loc_p = p
                break

        if loc_p:
            loc_span = loc_p.find('span', class_='mr10')
            if loc_span:
                loc_txt = re.sub(r'\s+', ' ', loc_span.get_text(' ', strip=True)).strip()
                if loc_txt:
                    location = loc_txt

            for sp in loc_p.find_all('span', class_='dIB'):
                sp_txt = re.sub(r'\s+', ' ', sp.get_text(' ', strip=True)).strip()
                if not sp_txt:
                    continue
                if 's/' in sp_txt.lower() or '$' in sp_txt or 'mensual' in sp_txt.lower():
                    salary = sp_txt
                else:
                    work_mode = sp_txt

        # Fecha relativa
        time_p = art.find('p', class_=re.compile(r'fs13\s+fc_aux'))
        rel_time = re.sub(r'\s+', ' ', time_p.get_text(' ', strip=True)).strip() if time_p else "Hoy"
        pub_iso = parse_relative_time_to_iso(rel_time, now_utc=now_utc)

        urgent_el = art.find('span', class_='fc_urgent')
        is_urgent = bool(urgent_el)

        sector = infer_sector(title, company)
        desc_parts = [f"Vacante verificada en Computrabajo Perú ({rel_time})."]
        desc_parts.append(f"Empresa: {company}.")
        desc_parts.append(f"Ubicación: {location}.")
        if salary:
            desc_parts.append(f"Remuneración referencial: {salary}.")
        if work_mode:
            desc_parts.append(f"Modalidad: {work_mode}.")
        if is_urgent:
            desc_parts.append("Proceso de contratación urgente.")

        # Detectar software común en el título
        tools = []
        t_low = title.lower()
        for kw, label in [('autocad', 'AutoCAD'), ('civil 3d', 'Civil 3D'), ('excel', 'Excel Avanzado'), ('sap', 'SAP ERP'), ('s10', 'S10 Presupuestos'), ('concar', 'CONCAR'), ('revit', 'Revit')]:
            if kw in t_low:
                tools.append(label)

        job_id = hashlib.sha256(f"ct_{offer_id}".encode('utf-8')).hexdigest()[:16]
        tags = ["Computrabajo", "Sector Privado", sector, location.split(',')[-1].strip()] + tools
        if work_mode:
            tags.append(work_mode)

        jobs.append({
            "id": job_id,
            "title": title,
            "company": company,
            "company_logo": "",
            "location": location,
            "salary": salary or "A convenir / Según evaluación",
            "contract_type": work_mode or "Planilla / Tiempo Completo",
            "description": " ".join(desc_parts),
            "apply_url": apply_url,
            "source": "Computrabajo Perú",
            "published_at": pub_iso,
            "published_relative": rel_time,
            "expires_at": "",
            "is_active": True,
            "is_directory": False,
            "sector": sector,
            "tags": list(dict.fromkeys([t for t in tags if t])),
            "tools": tools
        })

    return jobs


def _enrich_computrabajo_detail(job):
    """Extrae descripción completa, fecha de cierre (validThrough) y herramientas desde el JSON-LD del detalle."""
    url = job.get("apply_url")
    if not url:
        return job
    ctx = _get_ssl_context()
    try:
        req = urllib.request.Request(url, headers=CHROME_HEADERS)
        with urllib.request.urlopen(req, timeout=6, context=ctx) as resp:
            page_html = resp.read().decode('utf-8', errors='ignore')
        soup = BeautifulSoup(page_html, 'html.parser')
        for sc in soup.find_all('script', type='application/ld+json'):
            txt = sc.get_text() or ''
            if 'JobPosting' not in txt:
                continue
            try:
                data = json.loads(txt)
            except Exception:
                continue
            graph = data.get('@graph', []) if isinstance(data, dict) else []
            for node in graph:
                if not isinstance(node, dict) or node.get('@type') != 'JobPosting':
                    continue
                raw_desc = node.get('description') or ''
                clean_desc = html_lib.unescape(re.sub(r'<[^>]+>', ' ', raw_desc))
                clean_desc = re.sub(r'\s+', ' ', clean_desc).strip()
                if clean_desc:
                    job["description"] = clean_desc[:900] + ("..." if len(clean_desc) > 900 else "")
                    d_low = f"{job.get('title', '')} {clean_desc}".lower()
                    tools = list(job.get("tools", []))
                    for kw, label in [
                        ('civil 3d', 'Civil 3D'), ('civil3d', 'Civil 3D'), ('autocad', 'AutoCAD'),
                        ('revit', 'Revit'), ('bim', 'BIM'), ('s10', 'S10 Presupuestos'),
                        ('excel', 'Excel Avanzado'), ('sap', 'SAP ERP'), ('primavera', 'Primavera P6'),
                        ('concar', 'CONCAR'), ('solidworks', 'SolidWorks'), ('arcgis', 'ArcGIS'), ('power bi', 'Power BI')
                    ]:
                        if kw in d_low and label not in tools:
                            tools.append(label)
                    job["tools"] = tools
                    for t in tools:
                        if t not in job["tags"]:
                            job["tags"].append(t)

                valid_through = (node.get('validThrough') or '')[:10]
                if re.match(r'^\d{4}-\d{2}-\d{2}$', valid_through):
                    job["expires_at"] = valid_through
                return job
    except Exception:
        pass
    return job


def get_computrabajo_jobs():
    """Extrae concurrentemente las vacantes más recientes de Computrabajo Perú."""
    all_jobs = []
    print(f"[Computrabajo] Consultando {len(COMPUTRABAJO_ENDPOINTS)} listados recientes en Perú...")
    with ThreadPoolExecutor(max_workers=6) as executor:
        results = list(executor.map(_fetch_single_computrabajo, COMPUTRABAJO_ENDPOINTS))

    seen = set()
    tech_labels = {"Civil 3D", "AutoCAD", "BIM", "Revit", "Topógrafo", "Costos y Presupuestos", "Cadista", "Producción", "Ingeniero"}
    priority_enrich_ids = set()

    for (label, _), batch in zip(COMPUTRABAJO_ENDPOINTS, results):
        for j in batch:
            if j["id"] not in seen:
                seen.add(j["id"])
                all_jobs.append(j)
            if label in tech_labels and len(priority_enrich_ids) < 65:
                priority_enrich_ids.add(j["id"])

    # Enriquecer descripciones reales de vacantes técnicas/software para búsquedas precisas en descripción
    if priority_enrich_ids:
        targets = [j for j in all_jobs if j["id"] in priority_enrich_ids]
        with ThreadPoolExecutor(max_workers=8) as executor:
            list(executor.map(_enrich_computrabajo_detail, targets))

    all_jobs.sort(key=lambda x: x.get("published_at", ""), reverse=True)
    print(f"[Computrabajo] {len(all_jobs)} vacantes reales recientes extraídas de Perú ({len(priority_enrich_ids)} con detalle completo).")
    return all_jobs


if __name__ == '__main__':
    items = get_computrabajo_jobs()
    for x in items[:5]:
        print(f"- [{x['published_relative']} -> {x['published_at']}] {x['title']} | {x['company']} | {x['location']} | {x['salary']}")
