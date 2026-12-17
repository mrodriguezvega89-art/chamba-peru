import os
import sys
import json
import hashlib
from datetime import datetime, timezone, timedelta
import subprocess
import shutil
from contact_masker import mask_direct_contact_info

def get_git_cmd():
    # 1. Verificar comando en PATH
    if shutil.which("git"):
        return "git"
    # 2. Rutas conocidas de Git en Windows
    candidates = [
        r"C:\Program Files\Git\cmd\git.exe",
        r"C:\Program Files (x86)\Git\cmd\git.exe",
        os.path.expanduser(r"~\AppData\Local\Programs\Git\cmd\git.exe")
    ]
    for c in candidates:
        if os.path.exists(c):
            return c
    return "git"

PLAN_SPECS = {
    "free": {"duration_days": 7, "priority_hours": 0, "featured": False, "label": "Primera publicación gratis (7 días)"},
    "basic": {"duration_days": 15, "priority_hours": 0, "featured": False, "label": "Básica S/5 (15 días)"},
    "priority": {"duration_days": 30, "priority_hours": 48, "featured": False, "label": "Prioritaria S/10 (30 días · prioridad 48h)"},
    "featured": {"duration_days": 30, "priority_hours": 24 * 7, "featured": True, "label": "Destacada S/20 (30 días · prioridad 7d)"},
    "recruiter": {"duration_days": 15, "priority_hours": 0, "featured": False, "label": "Pack reclutador S/25 (3 vacantes · 15 días)"},
}

def add_job(
    company, 
    title, 
    location="Lima", 
    salary="A convenir", 
    description="", 
    requirements="", 
    contact="", 
    sector="Empresas Privadas Perú", 
    plan="basic",
    is_verified=False,
    auto_push=True
):
    base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    featured_file = os.path.join(base_dir, "backend", "data", "featured_jobs.json")
    public_jobs_file = os.path.join(base_dir, "web", "public", "data", "jobs.json")
    dist_jobs_file = os.path.join(base_dir, "web", "dist", "data", "jobs.json")

    plan_key = (plan or "basic").strip().lower()
    spec = PLAN_SPECS.get(plan_key, PLAN_SPECS["basic"])

    # Generar ID único
    raw_id = f"direct_{company}_{title}_{datetime.now(timezone.utc).timestamp()}"
    job_id = hashlib.sha256(raw_id.encode('utf-8')).hexdigest()[:16]

    now = datetime.now(timezone.utc)
    duration_days = spec["duration_days"]
    expires = now + timedelta(days=duration_days)
    expires_str = expires.strftime("%Y-%m-%d")
    priority_until = (now + timedelta(hours=spec["priority_hours"])).strftime("%Y-%m-%dT%H:%M:%SZ") if spec["priority_hours"] > 0 else None

    # Formatear apply_url y contacto directo
    contact_clean = contact.strip()
    apply_url = contact_clean
    employer_email = ""
    employer_phone = ""
    if "@" in contact_clean and not contact_clean.startswith("http") and not contact_clean.startswith("mailto:"):
        employer_email = contact_clean
        apply_url = f"mailto:{contact_clean}?subject=Postulaci%C3%B3n%20para%20{urllib_quote(title)}"
    elif contact_clean.startswith("mailto:"):
        employer_email = contact_clean.replace("mailto:", "").split("?")[0]
    elif contact_clean.replace(" ", "").isdigit():
        phone_num = contact_clean.replace(" ", "")
        if not phone_num.startswith("51") and len(phone_num) == 9:
            phone_num = "51" + phone_num
        employer_phone = phone_num
        apply_url = f"https://api.whatsapp.com/send?phone={phone_num}&text=Hola,%20deseo%20postular%20a%20la%20vacante%20de%20{urllib_quote(title)}"

    plan_tag = spec["label"]

    clean_desc_only = mask_direct_contact_info(description.strip())
    clean_req_only = mask_direct_contact_info(requirements.strip()) if requirements and requirements.strip() else ""
    full_desc = clean_desc_only
    if clean_req_only:
        full_desc = f"{full_desc}\n\nRequisitos:\n{clean_req_only}"

    new_job = {
        "id": job_id,
        "sourceType": "direct",
        "sourceName": "Publicada directamente en Vakania",
        "companyName": company.strip(),
        "title": title.strip(),
        "company": company.strip(),
        "location": location.strip() if location else "Lima",
        "category": sector.strip() if sector else "Empresas Privadas Perú",
        "modality": "Tiempo Completo",
        "salary": salary.strip() if salary else None,
        "contract_type": "Tiempo Completo",
        "sector": sector.strip() if sector else "Empresas Privadas Perú",
        "description": full_desc,
        "requirements": clean_req_only,
        "responsibilities": clean_desc_only if description else "",
        "applicationUrl": apply_url,
        "apply_url": apply_url,
        "employer_email": employer_email,
        "employer_phone": employer_phone,
        "is_direct_apply": bool(employer_email),
        "source": "Publicada directamente en Vakania",
        "plan": plan_key,
        "status": "active",
        "publishedAt": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "published_at": now.strftime("%Y-%m-%d"),
        "expiresAt": expires.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "expires_at": expires_str,
        "priorityUntil": priority_until,
        "is_active": True,
        "isFeatured": spec["featured"],
        "is_featured": spec["featured"],
        "isVerified": bool(is_verified),
        "clicksToApply": 0,
        "createdAt": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "updatedAt": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "tags": [t for t in ["Destacada" if plan_key == "featured" else ("Prioritaria" if plan_key == "priority" else None), "Verificada" if is_verified else None, sector.strip() if sector else "Empresas Privadas Perú"] if t]
    }

    # 1. Guardar en featured_jobs.json
    os.makedirs(os.path.dirname(featured_file), exist_ok=True)
    featured = []
    if os.path.exists(featured_file):
        try:
            with open(featured_file, "r", encoding="utf-8") as f:
                featured = json.load(f)
        except Exception:
            featured = []

    # Insertar al inicio de la lista
    featured.insert(0, new_job)
    with open(featured_file, "w", encoding="utf-8") as f:
        json.dump(featured, f, ensure_ascii=False, indent=2)

    # 2. Insertar de inmediato en los JSON públicos para la web
    for target_file in [public_jobs_file, dist_jobs_file]:
        if os.path.exists(target_file):
            try:
                with open(target_file, "r", encoding="utf-8") as f:
                    data = json.load(f)
                jobs = data.get("jobs", [])
                jobs.insert(0, new_job)
                data["jobs"] = jobs
                if "metadata" in data:
                    data["metadata"]["total_active"] = len(jobs)
                    data["metadata"]["last_updated"] = now.isoformat()
                with open(target_file, "w", encoding="utf-8") as f:
                    json.dump(data, f, ensure_ascii=False, indent=2)
            except Exception as e:
                print(f"[Aviso] No se pudo actualizar {target_file}: {e}")

    print("\n" + "="*60)
    print("  ✅ VACANTE DIRECTA REGISTRADA EN VAKANIA")
    print("="*60)
    print(f"  • ID: {job_id}")
    print(f"  • Empresa / RUC: {new_job['company']}")
    print(f"  • Puesto: {new_job['title']}")
    print(f"  • Ubicación: {new_job['location']}")
    print(f"  • Sueldo: {new_job['salary']}")
    print(f"  • Plan: {plan_tag}")
    print(f"  • Fecha Publicación: {new_job['published_at']}")
    print(f"  • Fecha Expiración Automática: {new_job['expires_at']} ({duration_days} días)")
    print(f"  • Contacto directo: {apply_url}")
    print("="*60)

    # 3. Publicar automáticamente a GitHub / Vercel
    if auto_push:
        print("\n🚀 Desplegando automáticamente a GitHub y Vercel...")
        try:
            git_cmd = get_git_cmd()
            subprocess.run([git_cmd, "add", "."], cwd=base_dir, check=True)
            subprocess.run([git_cmd, "commit", "-m", f"feat(vacante): publicar vacante directa {new_job['company']} - {new_job['title']} (vigente hasta {new_job['expires_at']})"], cwd=base_dir, check=True)
            subprocess.run([git_cmd, "pull", "--rebase", "origin", "main"], cwd=base_dir, check=True)
            subprocess.run([git_cmd, "push", "origin", "main"], cwd=base_dir, check=True)
            print("\n🎉 ¡Listo! La vacante ya está en vivo en:")
            print("👉 https://vakania.com")
        except Exception as e:
            print(f"[Aviso al hacer push]: {e}")
            print("Los archivos locales han sido actualizados correctamente.")

    return new_job

def urllib_quote(text):
    import urllib.parse
    return urllib.parse.quote(str(text))

def interactive_mode():
    print("==========================================================")
    print("    PUBLICADOR DE VACANTES DIRECTAS - VAKANIA PERÚ        ")
    print("==========================================================")
    print("Copia y pega los datos recibidos tras revisión editorial a TodoVentasPeru@outlook.com.pe\n")

    print("Plan de Publicación:")
    print("  [1] Primera publicación gratis — S/0 (7 días · listado normal)")
    print("  [2] Básica — S/5 (15 días · listado normal)")
    print("  [3] Prioritaria — S/10 (30 días · prioridad 48 horas)")
    print("  [4] Destacada — S/20 (30 días · prioridad 7 días)")
    print("  [5] Pack reclutador — S/25 (3 vacantes · 15 días c/u)")
    choice = input("Elige una opción (1-5) [1]: ").strip() or "1"

    plan_map = {"1": "free", "2": "basic", "3": "priority", "4": "featured", "5": "recruiter"}
    plan_key = plan_map.get(choice, "free")
    spec = PLAN_SPECS[plan_key]

    print(f"\nPlan configurado: {spec['label']}.")
    print("-" * 50)

    company = input("1. Empresa o RUC: ").strip()
    title = input("2. Título de la Vacante: ").strip()
    location = input("3. Ubicación (ej. Lima, Arequipa, Trujillo, Remoto) [Lima]: ").strip() or "Lima"
    salary = input("4. Sueldo ofrecido (ej. S/ 2,500 o vacío para 'Sueldo a convenir') []: ").strip() or None
    description = input("5. Descripción del Puesto: ").strip()
    requirements = input("6. Requisitos indispensables: ").strip()
    contact = input("7. URL oficial o correo corporativo para postular: ").strip()
    sector = input("8. Categoría / Sector [Empresas Privadas Perú]: ").strip() or "Empresas Privadas Perú"
    verified_ans = (input("9. ¿Revisión editorial y fuente verificadas? (s/n) [n]: ").strip().lower() == "s")

    if not company or not title or not contact:
        print("\n❌ Error: Empresa, Título de la Vacante y Contacto son obligatorios.")
        return

    add_job(
        company=company, 
        title=title, 
        location=location, 
        salary=salary, 
        description=description, 
        requirements=requirements, 
        contact=contact, 
        sector=sector, 
        plan=plan_key,
        is_verified=verified_ans,
        auto_push=True
    )

if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description="Publicar vacante directa en Vakania Perú")
    parser.add_argument("--interactive", action="store_true", help="Modo interactivo paso a paso")
    parser.add_argument("--company", type=str, help="Nombre de la empresa o RUC")
    parser.add_argument("--title", type=str, help="Título del puesto")
    parser.add_argument("--location", type=str, default="Lima", help="Ubicación")
    parser.add_argument("--salary", type=str, default="", help="Sueldo ofrecido")
    parser.add_argument("--description", type=str, default="", help="Descripción del puesto")
    parser.add_argument("--requirements", type=str, default="", help="Requisitos")
    parser.add_argument("--contact", type=str, help="URL oficial o correo corporativo")
    parser.add_argument("--sector", type=str, default="Empresas Privadas Perú", help="Categoría")
    parser.add_argument("--plan", type=str, default="basic", choices=list(PLAN_SPECS.keys()), help="Plan")
    parser.add_argument("--verified", action="store_true", help="Marcar como verificada tras revisión editorial")
    parser.add_argument("--no-push", action="store_true", help="No ejecutar git push")

    args = parser.parse_args()

    if args.company and args.title and args.contact:
        add_job(
            company=args.company,
            title=args.title,
            location=args.location,
            salary=args.salary or None,
            description=args.description,
            requirements=args.requirements,
            contact=args.contact,
            sector=args.sector,
            plan=args.plan,
            is_verified=args.verified,
            auto_push=not args.no_push
        )
    else:
        interactive_mode()
