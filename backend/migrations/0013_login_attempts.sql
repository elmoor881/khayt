-- 0013: محاولات الدخول — أساس تحديد التخمين (قفل مؤقت بعد 5 محاولات فاشلة / 15 دقيقة للرقم، و20 للـIP)
CREATE TABLE IF NOT EXISTS login_attempts (
    id BIGSERIAL PRIMARY KEY,
    phone TEXT NOT NULL,
    ip TEXT NOT NULL DEFAULT '',
    success BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_login_attempts_phone ON login_attempts(phone, created_at);
CREATE INDEX IF NOT EXISTS idx_login_attempts_ip ON login_attempts(ip, created_at);
