import urllib.request
import ssl
import json
import hashlib
from datetime import datetime, timezone
import re
from bs4 import BeautifulSoup

USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'

ctx = ssl.create_default_context()
ctx.check_hostname = False
ctx.verify_mode = ssl.CERT_NONE

def fetch_url(url, headers=None, data=None, timeout=12):
    h = {'User-Agent': USER_AGENT}
    if headers:
        h.update(headers)
    try:
        req = urllib.request.Request(url, headers=h, data=data)
        with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
            return resp.read().decode('utf-8', errors='ignore')
    except Exception as e:
        print(f"[peru_private] Error obteniendo {url}: {e}")
        return ""

def clean_title(raw):
    # Elimina números iniciales, extensiones, guiones
    t = re.sub(r'^\d+[\.\-_ ]*', '', raw)
    t = t.replace('.pdf', '').replace('_', ' ').replace('-', ' ')
    t = re.sub(r'\s+', ' ', t).strip()
    return t

def clean_cip_title(raw_text):
    """Limpia el texto de la convocatoria del CIP para dejar únicamente el puesto exacto"""
    t = clean_title(raw_text)
    # Remover prefijos administrativos
    t = re.sub(r'^(?:Ingenier[ií]a:\s*|Convocatoria\s+(?:De\s+Trabajo\s+De|De|Para)\s+|Bases\s+Para\s+(?:El\s+)?Concurso\s+De\s+|Cas\s+\d+[-–\d ]*–\s*)', '', t, flags=re.I)
    # Remover sufijo de fechas (ej. 04/11/2026, 14/11/26, 2026)
    t = re.sub(r'\s+\d{1,2}/\d{1,2}/\d{2,4}$', '', t)
    # Remover sufijos institucionales redundantes al final
    t = re.sub(r'\s+Cip\s+Lima.*$', '', t, flags=re.I)

    # Si hay guión largo '–', buscar la parte que describe el puesto
    if '–' in t or ' - ' in t:
        parts = re.split(r'–|\s+-\s+', t)
        for p in parts:
            p_strip = p.strip()
            if any(k in p_strip.lower() for k in ['ingeniero', 'especialista', 'asistente', 'analista', 'practicante', 'jefe', 'coordinador', 'inspector', 'supervisor', 'docente', 'tecnico', 'secretario']):
                t = p_strip
                break

    t = re.sub(r'\s+', ' ', t).strip(' –-.,')
    return t.title()

# -------------------------------------------------------------
# 1. BOLSA DE TRABAJO DEL CIP (Colegio de Ingenieros del Perú)
# -------------------------------------------------------------
def get_cip_lima_jobs():
    jobs = []
    url = "https://ciplima.org.pe/bolsa-de-trabajo/"
    html = fetch_url(url)
    if not html:
        return jobs

    soup = BeautifulSoup(html, 'html.parser')
    pdf_links = soup.find_all('a', href=re.compile(r'\.pdf$', re.I))

    # Palabras clave que indican que NO es un empleo sino un acta/comunicado/bases administrativas
    ignore_keywords = ['licitacion', 'comunicado', 'resolucion', 'cronograma', 'modificacion', 'consultas', 'bases_concurso']

    seen_urls = set()
    for a in pdf_links:
        href = a.get('href')
        if not href or href in seen_urls:
            continue
        seen_urls.add(href)

        filename = href.split('/')[-1]
        if any(k in filename.lower() for k in ignore_keywords):
            continue

        # Extraer texto de la fila o contenedor
        row = a.find_parent('div', class_=re.compile(r'vc_row', re.I))
        row_text = ""
        if row:
            row_text = " ".join(row.stripped_strings).replace("Descargar convocatoria", "").strip()

        # Determinar título limpio
        if row_text and len(row_text) > 8 and len(row_text) < 140 and not "CONVOCATORIAS DE TRABAJO" in row_text:
            raw_target = row_text
        else:
            raw_target = filename

        # Detectar fecha real de publicación desde la ruta WordPress (/YYYY/MM/) y fecha límite desde el texto
        today_utc = datetime.now(timezone.utc)
        today_str = today_utc.strftime("%Y-%m-%d")
        wp_date = None
        m_wp_date = re.search(r'/uploads/(\d{4})/(\d{2})/', href)
        if m_wp_date:
            wp_y, wp_m = int(m_wp_date.group(1)), int(m_wp_date.group(2))
            candidate = f"{wp_y:04d}-{wp_m:02d}-01"
            if candidate <= today_str:
                wp_date = candidate
            else:
                wp_date = today_str

        expires_val = "Ver bases en PDF"
        m_full_date = re.search(r'(\d{1,2})/(\d{1,2})/(\d{2,4})', raw_target)
        parsed_text_date = None
        if m_full_date:
            d, m, y = int(m_full_date.group(1)), int(m_full_date.group(2)), int(m_full_date.group(3))
            if y < 100:
                y += 2000
            try:
                dt_txt = datetime(y, m, d)
                if 2025 <= dt_txt.year <= today_utc.year + 1:
                    parsed_text_date = dt_txt.strftime("%Y-%m-%d")
                    expires_val = parsed_text_date
            except Exception:
                pass

        if wp_date:
            pub_date = wp_date
        elif parsed_text_date and parsed_text_date <= today_str:
            pub_date = parsed_text_date
        else:
            pub_date = today_str

        # Limpiar fecha del título antes de buscar nombre de empresa
        raw_clean_target = re.sub(r'\b\d{1,2}/\d{1,2}/\d{2,4}\b', '', raw_target).strip(' –-/')

        # Detectar si hay una empresa específica en el título (ej. "S.A.C.", "S.A.")
        company_name = "Colegio de Ingenieros del Perú (CIP Lima) / Empresa Afiliada"
        sac_match = re.search(r'([A-Za-z0-9áéíóúÁÉÍÓÚñÑ&.\- ]+(?:S\.A\.C\.|S\.A\.|E\.I\.R\.L\.|S\.R\.L\.))', raw_clean_target, re.I)
        if sac_match:
            comp_candidate = sac_match.group(1).strip(' –-')
            remaining = raw_clean_target.replace(sac_match.group(1), '').strip(' –-/')
            # Solo reemplazar empresa si queda un título de puesto real
            if len(comp_candidate) > 4 and len(clean_cip_title(remaining)) >= 5:
                company_name = comp_candidate
                raw_clean_target = remaining

        exact_title = clean_cip_title(raw_clean_target)
        if len(exact_title) < 4 or exact_title.startswith('/') or any(k in exact_title.lower() for k in ['cronograma', 'documentos', 'modificacion', 'bases']):
            continue

        job_id = hashlib.sha256(f"cip_lima_{href}".encode()).hexdigest()[:16]

        jobs.append({
            "id": job_id,
            "title": exact_title,
            "code": "",
            "company": company_name,
            "company_logo": "https://ciplima.org.pe/wp-content/uploads/2021/04/logo-cip-cdlima.png",
            "location": "Lima, Perú",
            "salary": "Según convocatoria oficial",
            "contract_type": "Ingeniería / Especialista",
            "description": f"Convocatoria oficial para ingenieros colegiados y profesionales técnicos ({exact_title}). Descarga las bases y perfil requerido en el enlace oficial de postulación.",
            "apply_url": href,
            "source": "Bolsa de Trabajo CIP Lima",
            "published_at": pub_date,
            "expires_at": expires_val,
            "is_active": True,
            "is_directory": False,
            "sector": "Ingeniería y Construcción",
            "tags": ["CIP Lima", "Ingeniería", "Lima", "Colegiados", "Construcción"]
        })

    print(f"[peru_private] CIP Lima: {len(jobs)} ofertas de ingeniería extraídas con títulos exactos.")
    return jobs

# -------------------------------------------------------------
# 2. TYPSA (Portal de Empleo Corporativo - API Oficial)
# -------------------------------------------------------------
def get_typsa_jobs():
    jobs = []
    url = "https://typsa.net/anunciosempleo/api/v1/data/query"
    payload = 'body={"documentname":"AnunciosOfertasPorArea", "filter":"generico=0"}'.encode('utf-8')

    try:
        req = urllib.request.Request(url, data=payload, headers={'User-Agent': USER_AGENT, 'Content-Type': 'application/json'}, method="POST")
        with urllib.request.urlopen(req, timeout=10, context=ctx) as resp:
            data = json.loads(resp.read().decode('utf-8'))
            items = data.get('data', [])
            for item in items:
                title = item.get('titulo') or item.get('descripcion') or item.get('puesto')
                lugar = item.get('lugar') or "Internacional"
                iden = item.get('iden')
                id_pais = str(item.get('idPais', ''))

                # Incluir solo vacantes de Perú
                is_peru = 'peru' in str(item).lower() or 'perú' in str(item).lower() or id_pais in ['173', 'PE', 'PER']
                if not is_peru:
                    continue

                raw_full = clean_title(title)
                first_sent = raw_full.split('.')[0].strip()
                exact_puesto = first_sent.capitalize()

                job_id = hashlib.sha256(f"typsa_{iden}_{exact_puesto}".encode()).hexdigest()[:16]
                jobs.append({
                    "id": job_id,
                    "title": exact_puesto,
                    "company": "TYPSA Perú",
                    "company_logo": "https://typsa.net/Typsa.jpg",
                    "location": lugar,
                    "salary": "A convenir / Planilla corporativa",
                    "contract_type": "Ingeniería / Consultoría",
                    "description": f"Vacante técnica en Grupo TYPSA Perú. Puesto: {exact_puesto}. Requisitos y funciones: {raw_full}. Lugar: {lugar}.",
                    "apply_url": "https://typsa.net/OfertasEmpleo/?lang=es",
                    "source": "TYPSA Portal de Empleo",
                    "published_at": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
                    "expires_at": "",
                    "is_active": True,
                    "is_directory": False,
                    "sector": "Ingeniería y Construcción",
                    "tags": ["TYPSA", "Ingeniería", "Infraestructura", "Construcción"]
                })
        print(f"[peru_private] TYPSA: {len(jobs)} ofertas en Perú cargadas.")
    except Exception as e:
        print(f"[peru_private] Error en TYPSA API: {e}")
    return jobs


# -------------------------------------------------------------
# 3. AENZA (Ex Graña y Montero) - Vacantes reales en vivo (HiringRoom)
# -------------------------------------------------------------
def get_aenza_live_jobs():
    jobs = []
    url = "https://aenza.hiringroom.com/jobs"
    html = fetch_url(url)
    if not html:
        return jobs

    soup = BeautifulSoup(html, 'html.parser')
    today_iso = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    seen_hrefs = set()

    for a in soup.find_all('a', href=re.compile(r'/jobs/get_vacancy/[a-f0-9]+$', re.I)):
        href = a.get('href', '').strip()
        if not href or href in seen_hrefs or '/candidates/new' in href:
            continue
        seen_hrefs.add(href)

        title_el = a.find('h4', class_=re.compile(r'name__vacancy'))
        title = re.sub(r'\s+', ' ', title_el.get_text(' ', strip=True)).strip() if title_el else ""
        if not title or 'base general' in title.lower():
            continue

        loc_pin = a.find('i', class_=re.compile(r'hr-Location-pin'))
        location = re.sub(r'\s+', ' ', loc_pin.parent.get_text(' ', strip=True)).strip() if loc_pin and loc_pin.parent else "Lima, Perú"

        area_el = a.find('i', class_=re.compile(r'hr-Work-area'))
        area = re.sub(r'\s+', ' ', area_el.parent.get_text(' ', strip=True)).strip() if area_el and area_el.parent else "Ingeniería y Construcción"

        apply_url = href if href.startswith('http') else f"https://aenza.hiringroom.com{href}"
        job_id = hashlib.sha256(f"aenza_hr_{href}".encode('utf-8')).hexdigest()[:16]

        jobs.append({
            "id": job_id,
            "title": title,
            "company": "Aenza (Ex Graña y Montero)",
            "company_logo": "",
            "location": location,
            "salary": "Según evaluación / Planilla Corporativa",
            "contract_type": "Planilla Corporativa",
            "description": f"Vacante activa oficial en Aenza ({area}). Ubicación: {location}. Postulación directa a este puesto específico en el portal oficial HiringRoom de Aenza.",
            "apply_url": apply_url,
            "source": "Portal Oficial Aenza (HiringRoom)",
            "published_at": today_iso,
            "expires_at": "",
            "is_active": True,
            "is_directory": False,
            "sector": "Ingeniería y Construcción",
            "tags": ["Aenza", "Construcción", "Ingeniería", area, location.split(',')[0].strip()]
        })

    print(f"[peru_private] Aenza (HiringRoom): {len(jobs)} vacantes reales activas extraídas.")
    return jobs


# -------------------------------------------------------------
# FUNCIÓN PRINCIPAL (Solo vacantes reales verificadas con enlace directo)
# -------------------------------------------------------------
def get_peru_private_jobs():
    """Descarga e integra todas las fuentes reales de empresas privadas de Perú"""
    all_jobs = []
    print("\n[peru_private] Obteniendo empleos reales de empresas privadas...")

    for fn_name, fn in [("CIP Lima", get_cip_lima_jobs), ("TYPSA", get_typsa_jobs), ("Aenza", get_aenza_live_jobs)]:
        try:
            all_jobs.extend(fn())
        except Exception as e:
            print(f"[peru_private] Falló {fn_name}: {e}")

    print(f"[peru_private] Total de empleos reales privados procesados: {len(all_jobs)}")
    return all_jobs


if __name__ == '__main__':
    res = get_peru_private_jobs()
    print("Muestra 1:", res[0] if res else "None")
