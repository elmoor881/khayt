-- 0008: المراسلات (القسم الثامن) — الرسائل وusage مرتبط بالمحرك في 0009
CREATE TABLE conversations (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL REFERENCES organizations(id),
    worker_user_id UUID NOT NULL REFERENCES users(id),
    subject TEXT,
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'ARCHIVED', 'BLOCKED_BY_WORKER', 'BLOCKED_ADMIN')),
    last_message_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (organization_id, worker_user_id)
);
CREATE INDEX idx_conv_worker ON conversations(worker_user_id);
CREATE INDEX idx_conv_org ON conversations(organization_id);

CREATE TABLE messages (
    id UUID PRIMARY KEY,
    conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    sender_type TEXT NOT NULL CHECK (sender_type IN ('EMPLOYER', 'WORKER', 'SYSTEM')),
    sender_user_id UUID REFERENCES users(id),
    body TEXT NOT NULL,
    attachment_url TEXT,
    read_at TIMESTAMPTZ,
    idempotency_key TEXT UNIQUE, -- 6.4: منع الخصم والتكرار عند إعادة الإرسال
    is_free BOOLEAN NOT NULL DEFAULT FALSE, -- ردود العمال وإشعارات النظام مجانية (5.5/5.8)
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_messages_conv ON messages(conversation_id, created_at);

CREATE TABLE message_attachments (
    id UUID PRIMARY KEY,
    message_id UUID NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    file_url TEXT NOT NULL,
    file_type TEXT,
    file_name TEXT,
    file_size INT
);
