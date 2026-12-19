-- 0011: التقييمات والإدارة والتدقيق والإشعارات والإعدادات
-- التقييم فقط بعد تعامل موثق مكتمل (4.6)
CREATE TABLE reviews (
    id UUID PRIMARY KEY,
    agreement_id UUID REFERENCES production_agreements(id) ON DELETE SET NULL,
    job_id UUID REFERENCES jobs(id) ON DELETE SET NULL,
    reviewer_user_id UUID NOT NULL REFERENCES users(id),
    reviewee_user_id UUID REFERENCES users(id),
    reviewee_organization_id UUID REFERENCES organizations(id),
    reviewee_worker_id UUID REFERENCES users(id),
    direction TEXT NOT NULL CHECK (direction IN ('FACTORY_TO_WORKSHOP', 'WORKSHOP_TO_FACTORY', 'EMPLOYER_TO_WORKER', 'WORKER_TO_EMPLOYER')),
    quality_score INT NOT NULL CHECK (quality_score BETWEEN 1 AND 5),
    commitment_score INT NOT NULL CHECK (commitment_score BETWEEN 1 AND 5),
    communication_score INT NOT NULL CHECK (communication_score BETWEEN 1 AND 5),
    skill_score INT NOT NULL CHECK (skill_score BETWEEN 1 AND 5),
    respect_score INT NOT NULL CHECK (respect_score BETWEEN 1 AND 5),
    overall DOUBLE PRECISION NOT NULL,
    comment TEXT,
    status TEXT NOT NULL DEFAULT 'PUBLISHED' CHECK (status IN ('PUBLISHED', 'HIDDEN')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_reviews_worker ON reviews(reviewee_worker_id) WHERE status = 'PUBLISHED';
CREATE INDEX idx_reviews_org ON reviews(reviewee_organization_id) WHERE status = 'PUBLISHED';

CREATE TABLE admin_permissions (
    id SERIAL PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    permission TEXT NOT NULL,
    granted_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, permission)
);

-- سجل التدقيق (6.5) — لا تعديل يدوي؛ التصحيح بمعاملة معكوسة
CREATE TABLE audit_logs (
    id UUID PRIMARY KEY,
    actor_user_id UUID REFERENCES users(id),
    organization_id UUID REFERENCES organizations(id),
    action TEXT NOT NULL,
    entity_type TEXT,
    entity_id TEXT,
    quantity INT,
    balance_before INT,
    balance_after INT,
    reason TEXT,
    reference_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_created ON audit_logs(created_at DESC);
CREATE INDEX idx_audit_org ON audit_logs(organization_id);

CREATE TABLE moderation_reports (
    id UUID PRIMARY KEY,
    reporter_user_id UUID NOT NULL REFERENCES users(id),
    target_type TEXT NOT NULL CHECK (target_type IN ('USER', 'MESSAGE', 'CONVERSATION', 'JOB', 'ORDER', 'ORGANIZATION', 'REVIEW')),
    target_id TEXT NOT NULL,
    conversation_id UUID REFERENCES conversations(id),
    reason TEXT NOT NULL,
    details TEXT,
    status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'REVIEWING', 'RESOLVED', 'DISMISSED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    resolved_at TIMESTAMPTZ,
    resolved_by UUID REFERENCES users(id)
);

CREATE TABLE notifications (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT,
    link TEXT,
    read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_notif_user ON notifications(user_id, created_at DESC);

CREATE TABLE system_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    description TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
