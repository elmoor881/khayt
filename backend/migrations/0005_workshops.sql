-- 0005: الورش — الماكينات والتخصصات والطاقة (4.3 + 3.3)
CREATE TABLE workshops (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL UNIQUE REFERENCES organizations(id) ON DELETE CASCADE,
    about TEXT,
    cover_url TEXT,
    governorate_id INT REFERENCES governorates(id),
    city TEXT,
    address TEXT,
    machines_count INT NOT NULL DEFAULT 0 CHECK (machines_count >= 0),
    workers_count INT NOT NULL DEFAULT 0 CHECK (workers_count >= 0),
    capacity_per_day INT NOT NULL DEFAULT 0 CHECK (capacity_per_day >= 0),
    capacity_unit TEXT NOT NULL DEFAULT 'قطعة/يوم',
    min_order_qty INT NOT NULL DEFAULT 1,
    lead_time_days INT,
    accepting_orders BOOLEAN NOT NULL DEFAULT TRUE,
    rating_avg DOUBLE PRECISION NOT NULL DEFAULT 0,
    rating_count INT NOT NULL DEFAULT 0,
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_workshops_gov ON workshops(governorate_id);

CREATE TABLE workshop_machines (
    id UUID PRIMARY KEY,
    workshop_id UUID NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
    machine_type TEXT NOT NULL,
    brand TEXT,
    count INT NOT NULL DEFAULT 1,
    notes TEXT
);

CREATE TABLE workshop_skills (
    id SERIAL PRIMARY KEY,
    workshop_id UUID NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
    specialty_id INT NOT NULL REFERENCES specialties(id),
    UNIQUE (workshop_id, specialty_id)
);

CREATE TABLE workshop_products (
    id SERIAL PRIMARY KEY,
    workshop_id UUID NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
    product_type TEXT NOT NULL,
    image_url TEXT,
    note TEXT
);

CREATE TABLE workshop_portfolio (
    id UUID PRIMARY KEY,
    workshop_id UUID NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    image_url TEXT,
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE production_capacity (
    id SERIAL PRIMARY KEY,
    workshop_id UUID NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
    product_type TEXT NOT NULL,
    daily_capacity INT NOT NULL CHECK (daily_capacity >= 0),
    unit_price_min DOUBLE PRECISION,
    unit_price_max DOUBLE PRECISION,
    notes TEXT
);

-- خدمات مقدمي الخدمات المستقلين (3.4)
CREATE TABLE services (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    service_type TEXT NOT NULL CHECK (service_type IN ('PATTERN', 'CUTTING', 'EMBROIDERY', 'FINISHING', 'MAINTENANCE', 'SAMPLING', 'TECHNICAL', 'OTHER')),
    title TEXT NOT NULL,
    description TEXT,
    price_from DOUBLE PRECISION,
    unit TEXT,
    delivery_days INT,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_services_type ON services(service_type);
