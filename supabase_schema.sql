-- ========================================================
-- Esquema de Base de Datos para Chamba Perú (Supabase)
-- 100% Gratuito y Compatible con PostgreSQL
-- ========================================================

CREATE TABLE IF NOT EXISTS jobs (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    company TEXT NOT NULL,
    company_logo TEXT,
    location TEXT NOT NULL,
    salary TEXT,
    contract_type TEXT,
    description TEXT,
    apply_url TEXT NOT NULL,
    source TEXT NOT NULL,
    published_at DATE,
    expires_at TEXT,
    is_active BOOLEAN DEFAULT TRUE,
    tags JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Índices para búsqueda rápida
CREATE INDEX IF NOT EXISTS idx_jobs_location ON jobs (location);
CREATE INDEX IF NOT EXISTS idx_jobs_active ON jobs (is_active);
CREATE INDEX IF NOT EXISTS idx_jobs_published ON jobs (published_at DESC);
CREATE INDEX IF NOT EXISTS idx_jobs_search ON jobs USING gin(to_tsvector('spanish', title || ' ' || company || ' ' || COALESCE(description, '')));

-- Habilitar permisos de lectura pública (Row Level Security)
ALTER TABLE jobs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Lectura pública de empleos"
ON jobs FOR SELECT
TO anon
USING (is_active = TRUE);

-- ========================================================
-- Tabla de Publicaciones Directas de Empresas y Planes
-- ========================================================
CREATE TABLE IF NOT EXISTS direct_publications (
    id TEXT PRIMARY KEY,
    source_type TEXT NOT NULL DEFAULT 'direct' CHECK (source_type IN ('api', 'direct')),
    source_name TEXT NOT NULL DEFAULT 'Publicada directamente en Vakania',
    company_name TEXT NOT NULL,
    ruc TEXT,
    company_email TEXT NOT NULL,
    contact_name TEXT NOT NULL,
    contact_phone TEXT,
    title TEXT NOT NULL,
    location TEXT NOT NULL,
    category TEXT NOT NULL,
    modality TEXT NOT NULL,
    salary TEXT,
    application_url TEXT NOT NULL,
    description TEXT NOT NULL,
    requirements TEXT NOT NULL,
    closing_date TIMESTAMP WITH TIME ZONE,

    plan TEXT NOT NULL CHECK (plan IN ('free', 'basic', 'priority', 'featured', 'recruiter')),
    status TEXT NOT NULL DEFAULT 'pending_review' CHECK (status IN ('draft', 'pending_review', 'pending_payment', 'active', 'expired', 'rejected')),

    published_at TIMESTAMP WITH TIME ZONE,
    expires_at TIMESTAMP WITH TIME ZONE,
    priority_until TIMESTAMP WITH TIME ZONE,
    is_featured BOOLEAN NOT NULL DEFAULT FALSE,
    is_verified BOOLEAN NOT NULL DEFAULT FALSE,
    clicks_to_apply INTEGER NOT NULL DEFAULT 0,

    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_direct_pub_status_exp ON direct_publications (status, expires_at);
CREATE INDEX IF NOT EXISTS idx_direct_pub_free_ruc ON direct_publications (ruc, plan);
CREATE INDEX IF NOT EXISTS idx_direct_pub_category_loc ON direct_publications (category, location);

-- ========================================================
-- Eventos anónimos de clics al botón de postulación (sin PII)
-- ========================================================
CREATE TABLE IF NOT EXISTS job_click_events (
    id BIGSERIAL PRIMARY KEY,
    job_id TEXT NOT NULL,
    source_type TEXT NOT NULL DEFAULT 'api',
    plan TEXT,
    clicked_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_click_events_job_id ON job_click_events (job_id);

CREATE OR REPLACE FUNCTION increment_job_clicks(target_job_id TEXT, click_source_type TEXT DEFAULT 'api', click_plan TEXT DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    INSERT INTO job_click_events (job_id, source_type, plan)
    VALUES (target_job_id, click_source_type, click_plan);

    UPDATE direct_publications
    SET clicks_to_apply = clicks_to_apply + 1,
        updated_at = NOW()
    WHERE id = target_job_id;
END;
$$;
