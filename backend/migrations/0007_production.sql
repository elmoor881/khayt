-- 0007: طلبيات الإنتاج — 11 حالة (4.4 + 4.5) + العروض + الاتفاقيات + المراحل + التسليمات
CREATE TABLE production_orders (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    product_type TEXT NOT NULL,
    quantity INT NOT NULL CHECK (quantity > 0),
    design_url TEXT,
    specs TEXT,
    materials TEXT,
    target_price DOUBLE PRECISION CHECK (target_price IS NULL OR target_price >= 0),
    currency TEXT NOT NULL DEFAULT 'EGP',
    deadline DATE,
    quality_terms TEXT,
    delivery_location TEXT,
    status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN (
        'DRAFT', 'PUBLISHED', 'RECEIVING_OFFERS', 'REVIEWING_OFFERS', 'AWARDED',
        'IN_PRODUCTION', 'QUALITY_REVIEW', 'DELIVERED', 'COMPLETED', 'CANCELLED', 'DISPUTED')),
    awarded_bid_id UUID,
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_porders_status ON production_orders(status);
CREATE INDEX idx_porders_org ON production_orders(organization_id);

CREATE TABLE production_specs (
    id SERIAL PRIMARY KEY,
    order_id UUID NOT NULL REFERENCES production_orders(id) ON DELETE CASCADE,
    spec_key TEXT NOT NULL,
    spec_value TEXT NOT NULL
);

CREATE TABLE production_bids (
    id UUID PRIMARY KEY,
    order_id UUID NOT NULL REFERENCES production_orders(id) ON DELETE CASCADE,
    bidder_organization_id UUID NOT NULL REFERENCES organizations(id),
    unit_price DOUBLE PRECISION NOT NULL CHECK (unit_price > 0),
    total_price DOUBLE PRECISION NOT NULL CHECK (total_price > 0),
    duration_days INT NOT NULL CHECK (duration_days > 0),
    monthly_capacity INT,
    conditions TEXT,
    notes TEXT,
    status TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN ('SUBMITTED', 'UNDER_REVIEW', 'ACCEPTED', 'REJECTED', 'WITHDRAWN')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (order_id, bidder_organization_id)
);
CREATE INDEX idx_bids_order ON production_bids(order_id);

CREATE TABLE production_bid_items (
    id SERIAL PRIMARY KEY,
    bid_id UUID NOT NULL REFERENCES production_bids(id) ON DELETE CASCADE,
    item_desc TEXT NOT NULL,
    quantity INT NOT NULL DEFAULT 1,
    unit_price DOUBLE PRECISION NOT NULL DEFAULT 0,
    total_price DOUBLE PRECISION NOT NULL DEFAULT 0
);

CREATE TABLE production_agreements (
    id UUID PRIMARY KEY,
    order_id UUID NOT NULL UNIQUE REFERENCES production_orders(id) ON DELETE CASCADE,
    bid_id UUID NOT NULL REFERENCES production_bids(id),
    factory_organization_id UUID NOT NULL REFERENCES organizations(id),
    workshop_organization_id UUID NOT NULL REFERENCES organizations(id),
    unit_price DOUBLE PRECISION NOT NULL,
    total_price DOUBLE PRECISION NOT NULL,
    duration_days INT NOT NULL,
    deadline DATE,
    terms_snapshot TEXT NOT NULL, -- لقطة الشروط عند الاتفاق: كل تعديل بموافقة الأطراف (4.5)
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'COMPLETED', 'CANCELLED', 'DISPUTED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    signed_factory_at TIMESTAMPTZ,
    signed_workshop_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ
);

CREATE TABLE production_milestones (
    id UUID PRIMARY KEY,
    agreement_id UUID NOT NULL REFERENCES production_agreements(id) ON DELETE CASCADE,
    seq INT NOT NULL DEFAULT 1,
    title TEXT NOT NULL,
    description TEXT,
    due_date DATE,
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'IN_PROGRESS', 'DONE', 'LATE', 'CANCELLED')),
    done_at TIMESTAMPTZ
);

CREATE TABLE production_deliveries (
    id UUID PRIMARY KEY,
    agreement_id UUID NOT NULL REFERENCES production_agreements(id) ON DELETE CASCADE,
    milestone_id UUID REFERENCES production_milestones(id) ON DELETE SET NULL,
    quantity INT NOT NULL CHECK (quantity > 0),
    notes TEXT,
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
    delivered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    reviewed_at TIMESTAMPTZ
);
