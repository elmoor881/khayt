-- 0009: محرك الرسائل المحاسبي (6.2) — الباقات والاشتراكات والاستحقاقات والمحفظة والقيود الفريدة
-- لا يجوز تعديل هذه الجداول يدوياً — التصحيح بمعاملات موثقة فقط (6.5)

CREATE TABLE message_plans (
    id UUID PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    price DOUBLE PRECISION NOT NULL CHECK (price >= 0),
    currency TEXT NOT NULL DEFAULT 'EGP',
    billing_period TEXT NOT NULL DEFAULT 'MONTHLY' CHECK (billing_period IN ('MONTHLY', 'QUARTERLY', 'YEARLY')),
    included_messages INT NOT NULL CHECK (included_messages >= 0),
    unique_worker_limit INT NOT NULL CHECK (unique_worker_limit >= 0),
    active_jobs_limit INT NOT NULL CHECK (active_jobs_limit >= 0),
    production_orders_limit INT NOT NULL CHECK (production_orders_limit >= 0),
    member_limit INT NOT NULL DEFAULT 1 CHECK (member_limit >= 1),
    search_features TEXT,
    visibility TEXT NOT NULL DEFAULT 'BASIC' CHECK (visibility IN ('BASIC', 'PROFESSIONAL', 'ADVANCED')),
    reserve_pack_allowed BOOLEAN NOT NULL DEFAULT TRUE,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    promo_price DOUBLE PRECISION,
    promo_until DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE subscriptions (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    plan_id UUID NOT NULL REFERENCES message_plans(id),
    status TEXT NOT NULL CHECK (status IN ('TRIAL', 'ACTIVE', 'PAST_DUE', 'EXPIRED', 'CANCELLED')),
    started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    current_period_start TIMESTAMPTZ NOT NULL DEFAULT now(),
    current_period_end TIMESTAMPTZ NOT NULL DEFAULT now() + interval '30 days',
    renewal_mode TEXT NOT NULL DEFAULT 'MANUAL' CHECK (renewal_mode IN ('AUTO', 'MANUAL')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_subs_org ON subscriptions(organization_id);

-- الرصيد الأول: الرسائل المخصصة من الباقة (لا تنتقل بين الدورات — 5.11)
CREATE TABLE message_entitlements (
    id UUID PRIMARY KEY,
    subscription_id UUID NOT NULL UNIQUE REFERENCES subscriptions(id) ON DELETE CASCADE,
    organization_id UUID NOT NULL REFERENCES organizations(id),
    allocated_messages INT NOT NULL CHECK (allocated_messages >= 0),
    used_messages INT NOT NULL DEFAULT 0 CHECK (used_messages >= 0 AND used_messages <= allocated_messages), -- منع السالب
    unique_worker_limit INT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- الرصيد الثاني: الاحتياطي المدفوع مسبقاً (5.10)
CREATE TABLE reserve_wallets (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL UNIQUE REFERENCES organizations(id) ON DELETE CASCADE,
    balance INT NOT NULL DEFAULT 0 CHECK (balance >= 0), -- لا رصيد سالب أبداً
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE reserve_transactions (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL REFERENCES organizations(id),
    transaction_type TEXT NOT NULL CHECK (transaction_type IN ('PURCHASE', 'DEDUCTION', 'REFUND', 'ADJUSTMENT_ADD', 'ADJUSTMENT_SUB', 'EXPIRY', 'GRANT')),
    quantity INT NOT NULL,
    balance_before INT NOT NULL CHECK (balance_before >= 0),
    balance_after INT NOT NULL CHECK (balance_after >= 0),
    source TEXT,
    reference_id TEXT,
    idempotency_key TEXT UNIQUE,
    reason TEXT,
    performed_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_reserve_tx_org ON reserve_transactions(organization_id, created_at);

-- سجل استهلاك الرسائل — مصدر واحد لكل رسالة (5.7)
CREATE TABLE message_usage (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL REFERENCES organizations(id),
    conversation_id UUID NOT NULL REFERENCES conversations(id),
    message_id UUID NOT NULL UNIQUE REFERENCES messages(id) ON DELETE CASCADE,
    recipient_worker_id UUID NOT NULL REFERENCES users(id),
    credit_source TEXT NOT NULL CHECK (credit_source IN ('PACKAGE', 'RESERVE')),
    quantity INT NOT NULL DEFAULT 1,
    subscription_id UUID REFERENCES subscriptions(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_usage_org ON message_usage(organization_id, created_at);

-- حد العمال المستهدفين خلال دورة الاشتراك — القيد الفريد الجوهري (6.2)
CREATE TABLE subscription_worker_reach (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL REFERENCES organizations(id),
    subscription_id UUID NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
    worker_id UUID NOT NULL REFERENCES users(id),
    first_contact_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (organization_id, subscription_id, worker_id)
);

CREATE TABLE reserve_packs (
    id UUID PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    units INT NOT NULL CHECK (units > 0),
    price DOUBLE PRECISION NOT NULL CHECK (price > 0),
    currency TEXT NOT NULL DEFAULT 'EGP',
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
