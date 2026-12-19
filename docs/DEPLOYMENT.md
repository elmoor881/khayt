<div dir="rtl">

# دليل النشر على Render — خطوة بخطوة

> **أمان أولاً**: التوكنات التي شاركتها سابقاً في المحادثة اعتُبرت مكشوفة ويجب إبطالها وتدويرها فوراً (GitHub: Personal access tokens → Revoke؛ Render: API Keys → Rotate). **لا تشارك أي توكن في أي محادثة مستقبلاً** — كل ما يلي ينفَّذ من واجهات Render نفسها دون مشاركة أسرار.

## النشر الحي الحالي (2026-12-19)

- **الواجهة**: <https://khayt-frontend.onrender.com> — خدمة free (frankfurt) بالمحرك المدمج SQLite، تُبذر ببيانات العرض تلقائياً.
- **نظام رفع الصور v1.1 حي في الإنتاج** منذ دفع `a180cef` (2026-12-19): نُفّذ تحقق قبول كامل عبر API على الموقع الحي — تسجيل عامل ← رفع صورة PNG ← عرضها (200 image/png) ← رفض ملف غير صورة (UNSUPPORTED_IMAGE) ← `/api/v1/plans` (200).
- **المستودع**: <https://github.com/elmoor881/khayt> — النشر التلقائي مفعّل لكل push (آخر: `a180cef`).
- **خادم Rust + PostgreSQL** (render.yaml جاهز): يُفعّل فور توفر خانة قاعدة البيانات الحرة الوحيدة في الحساب — مُشغلة حالياً بمشروع آخر (`socialboost-db`، تنتهي 2026-12-28) — راجع القسم 6 أدناه.

## المتطلبات (لإعداد كامل جديد)

- مستودع GitHub يحتوي هذا المشروع (رفع الكود: `git remote add origin <url>` ثم `git push`).
- حساب Render.

## 1) إنشاء قاعدة البيانات

1. Render Dashboard → **New → PostgreSQL**.
2. الاسم: `khayt-db`، الخطة: **Free** (تكفي للتجربة — تُحذف بعد 90 يوماً دون استخدام مدفوع) أو Starter للإنتاج المستمر.
3. بعد الإنشاء: انسخ **Internal Database URL** (يبدأ بـ `postgres://`).

## 2) نشر الخادم (Rust)

### الطريقة (أ) — من render.yaml (الأسرع)

أ. ارفع المستودع إلى GitHub.
ب. Render → **New → Blueprint** → اختر المستودع → سيقرأ `render.yaml` وينشئ قاعدة البيانات + الخادم معاً.
ج. عند سؤال `ADMIN_PHONE`: أدخل هاتف المدير (افتراضياً 01000000000)؛ و`ADMIN_PASSWORD` يولد قيمة (تُعرض مرة واحدة — سجلها ثم غيّرها بعد أول دخول).

### الطريقة (ب) — يدوياً

1. **New → Web Service** → اربط المستودع.
2. Settings:
   - Runtime: **Docker** (سيقرأ `backend/Dockerfile` إذا ضبط Root Directory = `backend`).
   - Health Check Path: `/health`.
3. Environment Variables:
   - `DATABASE_URL` = رابط قاعدة البيانات الداخلي.
   - الخادم يحترم `PORT` الذي يمرره Render تلقائياً (لا حاجة لضبط يدوي).
   - `ADMIN_PHONE` = 01000000000 (أو هاتفك) / `ADMIN_PASSWORD` (كلمة مرور قوية).
   - `RUST_LOG` = `info`.

عند أول إقلاع يشغّل الخادم التهجيرات (11 ملفاً) ويزرع: الباقات الثلاث + حزم الرسائل + محافظات مصر + التخصصات + حساب إدارة أولي.

## 3) نشر الواجهة (على Render أو أي مزول)

1. **New → Web Service** → نفس المستودع → Root Directory: `frontend` → Docker.
2. متغيرات البيئة:
   - `KHAYT_BACKEND_URL` = `https://<khayt-backend>.onrender.com`
   تعمل واجهة `/api/v1` حينها **وكيلًا عكسيًا شفافًا** إلى خادم Rust — نفس الأصل من جهة المتصفح، فتعمل كوكيز الجلسة/CSRF مباشرة بلا أي إعداد CORS.
   - (إن تركته فارغاً، تعمل الواجهة بالخادم المدمج للمعاينة SQLite — مفيد للتطوير فقط.)

> لا تستخدم `NEXT_PUBLIC_API_URL` عبر النطاقات: كوكيز الجلسة لن تُرسَل مع `credentials: same-origin` — الوكيل أعلاه هو المسار المعتمد.

## 4) الإعدادات التشغيلية المطلوبة

- **Backups**: Render PostgreSQL يوفر نسخاً يومية على الخطط المدفوعة — فعّلها، واختبر الاستعادة شهرياً (المواصفة 13).
- **Monitoring**: اقرأ سجلات الخادم (RUST_LOG=info يشغّل كل العمليات المالية في السجل مع audit_logs).
- **Health Check**: `/health` مضبوط في render.yaml وDockerfile.
- لا تخزّن بيانات في نظام ملفات الحاوية — كل شيء في PostgreSQL (المواصفة 15).

## 5) أول تشغيل — التحقق

1. افتح `https://<backend>.onrender.com/health` → `KHAYT OK`.
2. سجّل الدخول بحساب الإدارة (هاتف `ADMIN_PHONE` + كلمة المرور الأولية) وغيّر كلمة المرور فوراً.
3. من `/admin/plans`: راجع الباقات الثلاث (Starter/Professional/Business) وأنشئ حزماً إضافية إن أردت.
4. جرّب التدفق الكامل: سجّل منشأة → باقة Starter مجانية → راسل عاملاً → تحقق من `message_usage`.

## رفع v1.1 (نظام رفع الصور) — مُنجز (2026-12-19)

- دُفع `a180cef` إلى <https://github.com/elmoor881/khayt> وتولّى Render النشر التلقائي للواجهة الحية.
- تحقق القبول الحي أعلاه: التسجيل ← الرفع ← العرض ← الرفض ← الخطط — كلها على الموقع المنشور.
- نسخة محلية كاملة في `download/khayt-repo-v1.2.zip`.

## رفع v1.2 (الهوية بالهاتف فقط) — مُنجز (2026-12-19)

- دُفع `cde9f25` (الهاتف فقط من كل الطبقات) ونشره Render — **الموقع الحي يعمل بالهاتف فقط الآن**: اختبار `scripts/live-phone-acceptance.sh` ناجح بالكامل (دخول/تسجيل/توحيد صيغ دولية/رفض أرضي/رفض بريد قديم/رفع صورة).
- **تنظيف لاحق محلي (بانتظار الدفع)**: هجرات Rust أصبحت هاتفية منذ `0001` (بلا عمود بريد في أي هجرة) وحُذفت `0013`، تحقق فوري من الهاتف في المتصفح بنموذجي الدخول والتسجيل، وتوثيق الهاتف في `docs/API.md` — نفّذ `scripts/push-github.sh` لإرسالها.
- ملاحظة اختبار محلي: وضع standalone لا يضم `_next/static` و`public` تلقائياً — `scripts/phone-smoke.sh` ينسخهما (كما في Dockerfile) وإلا فشلت هيدرة الصفحات الديناميكية (الدخول) بلا JS.

## رفع v1.3 (أمن الدخول + إدارة كلمة المرور + PWA) — محلي جاهز (2026-12-19)

- **تحديد التخمين**: 5 محاولات فاشلة/15 دقيقة لرقم واحد (أو 20 لجهاز واحد) ← `429 LOGIN_LOCKED` — مثبت في قاعدة البيانات (`login_attempts`، هجرة Rust `0013` وجدول SQLite في المحرك المدمج) فيستمر عبر إعادة التشغيل. النجاح يصفّر الرصد.
- **تغيير كلمة المرور**: `POST /auth/change-password` (أيقونة الدرع في الشريط العلوي → `/settings/security`) — يتحقق من الحالية، يرفض نفسها/الضعيفة، يغلق كل الجلسات الأخرى، ويشعر المستخدم. مؤشر قوة كلمة المرور بالواجهة.
- **نسيت كلمة المرور؟** (بلا بريد إطلاقاً): صفحة توضح التدفق (تواصل الإدارة ← كلمة مؤقتة `Khayt-XXXXXX` عبر الهاتف ← غيّرها فوراً)؛ الإدارة تولدها من صفحة المستخدمين (`POST /admin/users/{id}/reset-password`) — تُعرض مرة واحدة، تُغلق جلساته وتصفّر قفل رقمه، مع إشعار له وسجل تدقيق.
- **PWA**: `manifest.webmanifest` (RTL عربي بألوان الهوية وأيقونات 256/512) — المنصة قابلة للتثبيت كتطبيق على موبايل.
- **إصلاحان في الخلفية Rust** اكتشفهما `cargo check` بعد تثبيت سلسلة الأدوات محلياً: ترويستا `Cache-Control`/`nosniff` في عرض الصور (uploads.rs) كانت `&str` بدل `String`.
- الخلفية Rust تُجمَّع الآن بنجاح محلياً (`cargo check`) — العقد مطابق بين المحرك المدمج وRust.
- **بانتظار الدفع**: هذا الجزء محلي جاهز — نفّذ `scripts/push-github.sh "..."` ثم أعد `scripts/security-smoke.sh` و`live-phone-acceptance.sh` على الحي.

## 6) تفعيل البنية الكاملة (PostgreSQL + خادم Rust + الوكيل) عبر API

قيود الحساب: خانة قاعدة بيانات **حرة واحدة** نشطة فقط — مُشغلة بمشروع آخر (`socialboost-db`، تنتهي 2026-12-28). فور توفرها (بعد انتهاء ذلك المثيل أو ترقيته أو حذفته بمعرفة صاحبه) نفّذ بالترتيب (توكن API في `Authorization: Bearer`):

1. **إنشاء القاعدة** — المسار الصحيح `POST /v1/postgres` (وليس `/v1/databases`) وحقل `version` إلزامي:
   ```bash
   curl -X POST https://api.render.com/v1/postgres \
     -H "Authorization: Bearer $RENDER_TOKEN" -H "Content-Type: application/json" \
     -d '{"ownerId":"<owner-id>","name":"khayt-db","databaseName":"khayt","user":"khayt","plan":"free","region":"frankfurt","version":"16"}'
   ```
2. **رابط الاتصال الداخلي**: `GET /v1/postgres/{id}` ← `connection_info` الداخلي — يوضع في `DATABASE_URL`.
3. **خدمة الخلفية (Rust عبر Docker)**: `POST /v1/services` بمستودع `github.com/elmoor881/khayt` فرع `main`، `env=docker`، `dockerfilePath=./backend/Dockerfile`، `dockerContext=./backend`، `healthCheckPath=/health`، `plan=free`، `region=frankfurt`، و`envVars`: `DATABASE_URL` + `RUST_LOG=info` + `ADMIN_PHONE`/`ADMIN_PASSWORD` (اتركها فارغة لتوليد كلمة مرور تُطبع في السجل مرة).
4. **تحويل الواجهة الحية إلى وكيل**: `PATCH /v1/services/srv-dciohcs9v7es73c0peb0` بضبط `KHAYT_BACKEND_URL=https://<khayt-backend>.onrender.com` (أدرج envVars القائمة كاملة في الـPATCH) ثم إطلاق deploy.
5. **التحقق**: `/health` على الخلفية ← `KHAYT OK`، ثم `/api/v1/plans` عبر الواجهة (يعني: متصفح ← وكيل ← Rust ← PostgreSQL).

بديل بلا API: Render ← **New ← Blueprint** ← مستودع `khayt` — سيقرأ `render.yaml` وينشئ القاعدة + الخدمة معاً (ADMIN_PHONE مضبوط افتراضياً في render.yaml).

**زر النشر المباشر**: `https://render.com/deploy?repo=https://github.com/elmoor881/khayt`.

**بعد النشر — تحقق سريع**: افتح `/api/v1/plans` (200) ثم سجّل دخول حساب عرض عامل وارفع صورة في «ملفي المهني» — ستظهر في ملفه العام فوراً (سيناريو القبول س11 في ACCEPTANCE.md).

## استكشاف الأخطاء

| المشكلة | الحل |
|---|---|
| الخادم لا يقلع | راجع Logs — عادة `DATABASE_URL` مفقود أو قاعدة البيانات لم تجهز بعد (انتظر ثم Retry) |
| التهجيرات فشلت | تأكد أن قاعدة البيانات فارغة جديدة (لا تهجيرات على قاعدة فيها بيانات يدوية) |
| الواجهة لا تصل للخادم | تأكد `KHAYT_BACKEND_URL` صحيحاً ويسمى الخادم — الوكيل نفس الأصل فلا CORS مطلوب. أول إقلاع لخدمة free قد يستغرق دقيقة (إيقاظ من الخمول) |

</div>
