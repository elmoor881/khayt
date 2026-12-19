-- 0006: الوظائف والتقديمات والعروض (4.1)
CREATE TABLE jobs (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    specialty_id INT REFERENCES specialties(id),
    skills TEXT,
    employment_type TEXT NOT NULL CHECK (employment_type IN ('FULL_TIME', 'PART_TIME', 'DAILY', 'PIECE', 'TEMPORARY', 'SEASONAL')),
    headcount INT NOT NULL DEFAULT 1 CHECK (headcount >= 1),
    governorate_id INT REFERENCES governorates(id),
    city TEXT,
    experience_required INT NOT NULL DEFAULT 0,
    wage DOUBLE PRECISION,
    wage_type TEXT CHECK (wage_type IN ('FULL_TIME', 'PART_TIME', 'DAILY', 'PIECE', 'TEMPORARY', 'SEASONAL')),
    hours_per_day DOUBLE PRECISION,
    start_date DATE,
    conditions TEXT,
    status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PUBLISHED', 'REVIEWING', 'ACCEPTED', 'CLOSED')),
    views_count INT NOT NULL DEFAULT 0,
    applications_count INT NOT NULL DEFAULT 0,
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    closed_at TIMESTAMPTZ
);
CREATE INDEX idx_jobs_status ON jobs(status);
CREATE INDEX idx_jobs_gov ON jobs(governorate_id);
CREATE INDEX idx_jobs_org ON jobs(organization_id);

CREATE TABLE job_requirements (
    id SERIAL PRIMARY KEY,
    job_id UUID NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
    requirement TEXT NOT NULL
);

CREATE TABLE job_applications (
    id UUID PRIMARY KEY,
    job_id UUID NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
    worker_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'SENT' CHECK (status IN ('SENT', 'VIEWED', 'SHORTLISTED', 'ACCEPTED', 'REJECTED', 'WITHDRAWN')),
    cover_note TEXT,
    expected_wage DOUBLE PRECISION,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (job_id, worker_user_id)
);
CREATE INDEX idx_apps_worker ON job_applications(worker_user_id);

CREATE TABLE job_offers (
    id UUID PRIMARY KEY,
    job_id UUID NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
    worker_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACCEPTED', 'DECLINED', 'EXPIRED')),
    wage DOUBLE PRECISION,
    wage_type TEXT,
    start_date DATE,
    message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    responded_at TIMESTAMPTZ
);
