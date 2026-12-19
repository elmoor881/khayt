-- 0004: العمال — الملفات والمهارات والخبرات والأعمال (3.1)
CREATE TABLE worker_profiles (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    headline TEXT,
    specialty_id INT NOT NULL REFERENCES specialties(id),
    bio TEXT,
    experience_years INT NOT NULL DEFAULT 0 CHECK (experience_years >= 0),
    expected_wage DOUBLE PRECISION CHECK (expected_wage IS NULL OR expected_wage >= 0),
    wage_type TEXT CHECK (wage_type IN ('FULL_TIME', 'PART_TIME', 'DAILY', 'PIECE', 'TEMPORARY', 'SEASONAL')),
    governorate_id INT REFERENCES governorates(id),
    city TEXT,
    machine_types TEXT,
    availability TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK (availability IN ('AVAILABLE', 'BUSY', 'SOON')),
    portfolio_url TEXT,
    rating_avg DOUBLE PRECISION NOT NULL DEFAULT 0,
    rating_count INT NOT NULL DEFAULT 0,
    verified BOOLEAN NOT NULL DEFAULT FALSE,
    accepting_offers BOOLEAN NOT NULL DEFAULT TRUE,
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_worker_specialty ON worker_profiles(specialty_id);
CREATE INDEX idx_worker_gov ON worker_profiles(governorate_id);
CREATE INDEX idx_worker_availability ON worker_profiles(availability);

CREATE TABLE worker_skills (
    id SERIAL PRIMARY KEY,
    worker_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    skill TEXT NOT NULL,
    level INT NOT NULL DEFAULT 3 CHECK (level BETWEEN 1 AND 5),
    UNIQUE (worker_user_id, skill)
);

CREATE TABLE worker_experience (
    id SERIAL PRIMARY KEY,
    worker_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    org_name TEXT NOT NULL,
    position TEXT,
    years DOUBLE PRECISION NOT NULL DEFAULT 0,
    description TEXT,
    started_at TEXT,
    ended_at TEXT
);

CREATE TABLE worker_portfolio (
    id UUID PRIMARY KEY,
    worker_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    image_url TEXT NOT NULL,
    description TEXT,
    tags TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE worker_availability (
    id SERIAL PRIMARY KEY,
    worker_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    day_of_week INT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
    from_hour TEXT,
    to_hour TEXT
);
