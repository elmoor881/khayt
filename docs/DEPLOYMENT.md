<div dir="rtl">

# دليل النشر على Render — خطوة بخطوة

> **أمان أولاً**: التوكنات التي شاركتها سابقاً في المحادثة اعتُبرت مكشوفة ويجب إبطالها وتدويرها فوراً (GitHub: Personal access tokens → Revoke؛ Render: API Keys → Rotate). **لا تشارك أي توكن في أي محادثة مستقبلاً** — كل ما يلي ينفَّذ من واجهات Render نفسها دون مشاركة أسرار.

## المتطلبات

- مستودع GitHub يحتوي هذا المشروع (رفع الكود: `git remote add origin <url>` ثم `git push`).
- حساب Render.

## 1) إنشاء قاعدة البيانات

1. Render Dashboard → **New → PostgreSQL**.
2. الاسم: `khayt-db`، Plan: Starter.
3. بعد الإنشاء: انسخ **Internal Database URL** (يبدأ بـ `postgres://`).

## 2) نشر الخادم (Rust)

### الطريقة (أ) — من render.yaml (الأسرع)

أ. ارفع المستودع إلى GitHub.
ب. Render → **New → Blueprint** → اختر المستودع → سيقرأ `render.yaml` وينشئ قاعدة البيانات + الخادم معاً.
ج. عند سؤال `ADMIN_EMAIL`: أدخل بريد المدير؛ و`ADMIN_PASSWORD` يولد قيمة (تُعرض مرة واحدة — سجلها ثم غيّرها بعد أول دخول).

### الطريقة (ب) — يدوياً

1. **New → Web Service** → اربط المستودع.
2. Settings:
   - Runtime: **Docker** (سيقرأ `backend/Dockerfile` إذا ضبط Root Directory = `backend`).
   - Health Check Path: `/health`.
3. Environment Variables:
   - `DATABASE_URL` = رابط قاعدة البيانات الداخلي.
   - `BIND_ADDR` = `0.0.0.0:3000`.
   - `ADMIN_EMAIL` / `ADMIN_PASSWORD` (كلمة مرور قوية).
   - `RUST_LOG` = `info`.

عند أول إقلاع يشغّل الخادم التهجيرات (11 ملفاً) ويزرع: الباقات الثلاث + حزم الرسائل + محافظات مصر + التخصصات + حساب إدارة أولي.

## 3) نشر الواجهة (اختياري على Render أو أي مزول)

1. **New → Web Service** → نفس المستودع → Root Directory: `frontend` → Docker.
2. متغيرات البيئة:
   - `NEXT_PUBLIC_API_URL` = `https://<khayt-backend>.onrender.com/api/v1`
   (إن كان الخادم سيخدم الواجهة نفسها عبر ملفات ثابتة فاتركه فارغاً واستخدم الخادم المدمج للمعاينة).

## 4) الإعدادات التشغيلية المطلوبة

- **Backups**: Render PostgreSQL يوفر نسخاً يومية على الخطط المدفوعة — فعّلها، واختبر الاستعادة شهرياً (المواصفة 13).
- **Monitoring**: اقرأ سجلات الخادم (RUST_LOG=info يشغّل كل العمليات المالية في السجل مع audit_logs).
- **Health Check**: `/health` مضبوط في render.yaml وDockerfile.
- لا تخزّن بيانات في نظام ملفات الحاوية — كل شيء في PostgreSQL (المواصفة 15).

## 5) أول تشغيل — التحقق

1. افتح `https://<backend>.onrender.com/health` → `KHAYT OK`.
2. سجّل الدخول بحساب الإدارة (بريدك + كلمة المرور الأولية) وغيّر كلمة المرور فوراً.
3. من `/admin/plans`: راجع الباقات الثلاث (Starter/Professional/Business) وأنشئ حزماً إضافية إن أردت.
4. جرّب التدفق الكامل: سجّل منشأة → باقة Starter مجانية → راسل عاملاً → تحقق من `message_usage`.

## استكشاف الأخطاء

| المشكلة | الحل |
|---|---|
| الخادم لا يقلع | راجع Logs — عادة `DATABASE_URL` مفقود أو قاعدة البيانات لم تجهز بعد (انتظر ثم Retry) |
| التهجيرات فشلت | تأكد أن قاعدة البيانات فارغة جديدة (لا تهجيرات على قاعدة فيها بيانات يدوية) |
| الواجهة لا تصل للخادم | تأكد `NEXT_PUBLIC_API_URL` صحيح ويسمح CORS (الخادم يسمح بالكل افتراضياً) |

</div>
