-- 0012: رفع الصور (5.6) — مخزن موحد بسياق ومُلكية وصلاحيات
CREATE TABLE uploaded_images (
    id UUID PRIMARY KEY,
    owner_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    owner_org_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    context TEXT NOT NULL CHECK (context IN ('WORKER_PORTFOLIO','WORKSHOP_GALLERY','FACTORY_GALLERY','PRODUCTION_ORDER','GENERAL')),
    ref_id UUID,
    caption TEXT,
    mime TEXT NOT NULL CHECK (mime IN ('image/jpeg','image/png','image/webp')),
    bytes INT NOT NULL CHECK (bytes BETWEEN 1 AND 4194304),
    data BYTEA NOT NULL,
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','HIDDEN','DELETED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_images_owner ON uploaded_images(owner_user_id);
CREATE INDEX idx_images_ctx ON uploaded_images(context, ref_id);
