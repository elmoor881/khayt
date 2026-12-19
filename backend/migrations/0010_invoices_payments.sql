-- 0010: الفواتير والمدفوعات (6.6) — لا إضافة وحدات قبل تأكيد الدفع
CREATE TABLE invoices (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL REFERENCES organizations(id),
    kind TEXT NOT NULL CHECK (kind IN ('SUBSCRIPTION', 'RESERVE_PACK')),
    action TEXT NOT NULL CHECK (action IN ('PLAN_CHANGE', 'RENEWAL', 'RESERVE_PACK')),
    reference_id TEXT, -- plan_id / subscription_id / pack_id
    description TEXT NOT NULL,
    amount DOUBLE PRECISION NOT NULL CHECK (amount >= 0),
    currency TEXT NOT NULL DEFAULT 'EGP',
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PAID', 'CANCELLED', 'REFUNDED')),
    period_start TIMESTAMPTZ,
    period_end TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    paid_at TIMESTAMPTZ,
    due_at TIMESTAMPTZ
);
CREATE INDEX idx_invoices_org ON invoices(organization_id, created_at);

CREATE TABLE payments (
    id UUID PRIMARY KEY,
    invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
    method TEXT NOT NULL DEFAULT 'ADMIN_CONFIRMED' CHECK (method IN ('ADMIN_CONFIRMED', 'PROVIDER')),
    provider_ref TEXT,
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'CONFIRMED', 'FAILED')),
    confirmed_by UUID REFERENCES users(id),
    confirmed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
