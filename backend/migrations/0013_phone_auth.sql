-- 0013: الهوية برقم الهاتف فقط — حذف البريد الإلكتروني نهائياً
-- users.phone يصبح المعرّف الفريد الإلزامي، ويُحذف عمود email كلياً.
-- آثار جانبية: organizations.contact_email يُحذف (هاتف المنشأة يكفي — 3.2).

-- 1) تعبئة دفاعية للأرقام الفارغة بأرقام موبايل مولدة فريدة
--    (القاعدة الجديدة فارغة عادة — التهجيرات تسبق زرع حساب الإدارة)
WITH numbered AS (
    SELECT id, ROW_NUMBER() OVER (ORDER BY created_at) AS n
    FROM users
    WHERE phone IS NULL OR trim(phone) = ''
)
UPDATE users
SET phone = '010' || lpad((SELECT n FROM numbered WHERE numbered.id = users.id)::text, 8, '0')
WHERE phone IS NULL OR trim(phone) = '';

-- 2) توحيد القيود: إلزامي + فريد
UPDATE users SET phone = trim(phone);
ALTER TABLE users ALTER COLUMN phone SET NOT NULL;
ALTER TABLE users ADD CONSTRAINT users_phone_key UNIQUE (phone);

-- 3) حذف البريد الإلكتروني نهائياً
ALTER TABLE users DROP COLUMN email;
ALTER TABLE organizations DROP COLUMN contact_email;
