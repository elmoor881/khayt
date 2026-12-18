-- 0003: المنشآت والعضويات والفروع والتوثيق (3.5 — تعدد المنشآت مع فصل الصلاحيات)
ALTER TABLE user_profiles ADD CONSTRAINT fk_profiles_gov
    FOREIGN KEY (governorate_id) REFERENCES governorates(id);

CREATE TABLE organizations (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL,
    org_type TEXT NOT NULL CHECK (org_type IN ('FACTORY', 'WORKSHOP', 'BRAND', 'SERVICE_PROVIDER')),
    description TEXT,
    logo_url TEXT,
    governorate_id INT REFERENCES governorates(id),
    city TEXT,
    address TEXT,
    contact_phone TEXT,
    contact_email TEXT,
    website TEXT,
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED')),
    verification_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (verification_status IN ('PENDING', 'APPROVED', 'REJECTED')),
    profile_level TEXT NOT NULL DEFAULT 'BASIC' CHECK (profile_level IN ('BASIC', 'PROFESSIONAL', 'ADVANCED')),
    rating_avg REAL NOT NULL DEFAULT 0,
    rating_count INT NOT NULL DEFAULT 0,
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_orgs_type ON organizations(org_type);

CREATE TABLE organization_members (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL DEFAULT 'MEMBER' CHECK (role IN ('OWNER', 'ADMIN', 'MANAGER', 'MEMBER')),
    can_message BOOLEAN NOT NULL DEFAULT FALSE,
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'REMOVED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (organization_id, user_id)
);
CREATE INDEX idx_org_members_user ON organization_members(user_id);

ALTER TABLE user_sessions ADD CONSTRAINT fk_sessions_org
    FOREIGN KEY (active_org_id) REFERENCES organizations(id) ON DELETE SET NULL;

CREATE TABLE organization_branches (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    governorate_id INT REFERENCES governorates(id),
    city TEXT,
    address TEXT,
    is_main BOOLEAN NOT NULL DEFAULT FALSE,
    phone TEXT
);

CREATE TABLE organization_verifications (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    submitted_by UUID NOT NULL REFERENCES users(id),
    doc_type TEXT NOT NULL,
    doc_url TEXT,
    notes TEXT,
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
    reviewed_by UUID REFERENCES users(id),
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
