<div dir="rtl">

# عقد REST API — v1

Base URL للإنتاج: `https://<backend-host>/api/v1` — وفي المعاينة: `/api/v1` (نفس الأصل).

## الاتفاقيات العامة

- **المصادقة**: كوكيز `khayt_session` (HttpOnly, SameSite=Lax) — وكل طلب تعديل (POST/PUT/PATCH/DELETE) يتطلب ترويسة `x-csrf-token` مطابقة لكوكيز `khayt_csrf` (double-submit).
- **تنسيق الخطأ الموحد**:

```json
{ "error": { "code": "NO_MESSAGE_CREDIT", "message": "انتهت الرسائل المخصصة...", "details": null } }
```

- **Idempotency**: إرسال الرسائل يقبل `idempotency_key` — إعادة الإرسال تُعيد الرسالة الأصلية بلا خصم ولا تكرار.

## المصادقة والحسابات — **الهاتف فقط** (لا بريد إلكتروني إطلاقاً)

| الطريقة | المسار | الوصف |
|---|---|---|
| POST | `/auth/register` | إنشاء حساب (WORKER/EMPLOYER/SERVICE_PROVIDER) |
| POST | `/auth/login` | دخول — يضبط كوكيز الجلسة + CSRF |
| POST | `/auth/logout` | خروج |
| POST | `/auth/change-password` | تغيير كلمة المرور (جسم: `current_password` + `new_password`) — يغلق كل الجلسات الأخرى ويبقي الحالية |
| GET | `/auth/me` | المستخدم الحالي + عضوياته |
| POST | `/auth/switch-org` | تبديل المنشأة النشطة (تعدد المنشآت 3.5) |

جسم التسجيل والدخول (`password` + حقل واحد للهوية):

```json
{ "phone": "01012345678", "full_name": "اسم المستخدم", "user_type": "WORKER", "password": "..." }
```

**توحيد صيغ الهاتف** (كلها تنحل لنفس الحساب): `01012345678` · `+201012345678` · `00201012345678` · `201012345678` · مع مسافات/شرطات. القاعدة: موبايل مصري `01[0/1/2/5]` + 8 أرقام — الأرضي والأرقام غير المصرية تُرفض بـ `BAD_PHONE`.

**حماية التخمين**: 5 محاولات فاشلة لنفس الرقم خلال 15 دقيقة ← `429 LOGIN_LOCKED` لمدة 15 دقيقة (النجاح يصفّر الرصد). 20 فشلاً من نفس IP ← قفل الجهاز مؤقتاً.

**نسيت كلمة المرور؟** لا بريد إلكتروني — الإدارة تولد كلمة مؤقتة عبر `POST /admin/users/{id}/reset-password` تُعرض مرة واحدة وتُسلّم للمستخدم هاتفياً (تُصفّر جلساته وقفل رقمه، ثم يغيّرها من `/settings/security`).

## المنشآت

| الطريقة | المسار | الوصف |
|---|---|---|
| POST | `/organizations` | إنشاء منشأة (+ OWNER + باقة Starter تلقائياً) |
| GET | `/organizations` | عضوياتي |
| GET | `/organizations/{id}` | الملف العام |
| GET/POST | `/organizations/{id}/members` | قائمة/إضافة أعضاء (حد الباقة) |
| GET | `/factories` | المصانع والعلامات (عام) |

## العمال والبحث (4.2)

| الطريقة | المسار | الوصف |
|---|---|---|
| GET | `/workers/search` | بحث بدرجة مطابقة حتمية — فلاتر: `q, specialty, governorate, city, skills, machine, min_experience, max_wage, availability, verified, min_rating` |
| GET | `/workers/{id}` | الملف المهني + معرض الأعمال + الخبرات + التقييمات |
| PUT | `/worker/profile` | تحديث الملف المهني (عامل) |
| POST | `/worker/portfolio` | إضافة بند معرض أعمال — `title`, `image_url`, `description?`, `tags?` |
| DELETE | `/worker/portfolio/{id}` | حذف بند (مالكه فقط) |

الترتيب: `score DESC` بأوزان قابلة للضبط من `system_settings.search_weights` — **بلا ذكاء اصطناعي**.

## الوظائف (4.1)

| الطريقة | المسار | الوصف |
|---|---|---|
| POST | `/jobs` | إنشاء وظيفة (حد الباقة) — `status: DRAFT/PUBLISHED` |
| GET | `/jobs` | الوظائف المنشورة |
| GET | `/jobs/{id}` | التفاصيل + حالة تقديمي |
| POST | `/jobs/{id}/publish` · `/close` | دورة الحالة |
| POST | `/jobs/{id}/applications` | تقديم عامل |
| GET | `/jobs/{id}/applications` | التقديمات (يحوّل الوظيفة إلى REVIEWING) |
| PUT | `/jobs/{id}/applications/{appId}` | قرار: VIEWED/SHORTLISTED/ACCEPTED/REJECTED |
| GET | `/worker/applications` | تقديماتي |

## طلبيات الإنتاج (4.4 + 4.5)

| الطريقة | المسار | الوصف |
|---|---|---|
| POST | `/production-orders` | إنشاء طلبية (حد الباقة) — يقبل `image_ids[]`: صور التصميم المرفوعة مسبقاً تُربط بالطلبية وأولها يصبح `design_url` |
| GET | `/production-orders` · `/production-orders/{id}` | القائمة/التفاصيل |
| POST | `/production-orders/{id}/publish` · `/review-offers` | استقبال/مراجعة العروض |
| POST | `/production-orders/{id}/bids` | عرض ورشة (سعر وحدة/إجمالي/مدة/طاقة) |
| POST | `/production-orders/{id}/award` | ترسية → اتفاقية + مراحل تنفيذ |
| POST | `/production-orders/{id}/start-production` · `/complete` · `/cancel` · `/dispute` | إدارة الحالات (11 حالة) |
| GET | `/agreements/{id}` · `/agreements/mine` · `/agreements/of-order/{orderId}` | الاتفاقية + المراحل + التسليمات |
| PUT | `/agreements/{id}/milestones/{mid}` | تحديث مرحلة (الورشة) |
| POST | `/agreements/{id}/deliveries` | تسجيل تسليم (الورشة) |

## رفع الصور (5.6)

مخزن صور موحّد بسياقات وصلاحيات — التخزين داخل قاعدة البيانات (bytea/BLOB) فلا يعتمد على قرص مؤقت.

| الطريقة | المسار | الوصف |
|---|---|---|
| POST | `/uploads` | رفع صورة (multipart: `file` + `context` + `ref_id?` + `caption?`) — يرجع `{image:{id,url,...}}` |
| GET | `/images/{id}` | عرض الصورة (عام) — `Cache-Control: immutable` سنة كاملة |
| GET | `/images?context=&ref_id=&owner_user_id=` | قائمة صور سياق (عام للمعارض) |
| DELETE | `/images/{id}` | حذف — المالك أو مدير المنشأة أو الإدارة |

**السياقات**: `WORKER_PORTFOLIO` (عامل — معرضه) · `WORKSHOP_GALLERY` (ورشة بنطاق `ref_id`) · `FACTORY_GALLERY` (منشأة) · `PRODUCTION_ORDER` (طلبيات المنشأة — يقبل `ref_id` فارغاً عند الإنشاء ثم يُربط عبر `image_ids`) · `GENERAL`.

**الحدود والتحقق**: JPEG/PNG/WebP فقط — يُتحقق ببصمة الملف (magic bytes) لا بالترويسة — 4MB للصورة (يُضغط في المتصفح إلى 1600px عادةً) — 24 صورة لكل معرض — رفض أي ملف ليس صورة (422 `UNSUPPORTED_IMAGE`).

## المراسلات والمحرك المحاسبي

| الطريقة | المسار | الوصف |
|---|---|---|
| POST | `/conversations` | بدء محادثة (خاضع لحد العمال المستهدفين) |
| GET | `/conversations` | محادثاتي (`?role=worker|employer`) |
| GET | `/conversations/{id}/messages` | الرسائل (+ `?after=` للاسترجاع الفائت) |
| POST | `/messages` | **إرسال عبر المحرك** — رد العامل مجاني؛ صاحب العمل: PACKAGE ثم RESERVE. الحقل `idempotency_key` مدعوم |
| POST | `/conversations/{id}/archive` · `/block` · `/report` | إدارة/حظر/إبلاغ |
| GET | `/employer/message-balance` | لقطة الرصيد (5.13) |
| GET | `/employer/message-usage` | سجل الاستهلاك وحركات الاحتياطي |

**أخطاء المنع المميزة (5.14)**: `NO_ACTIVE_SUBSCRIPTION` (403), `WORKER_REACH_LIMIT_EXCEEDED` (403), `NO_MESSAGE_CREDIT` / `INSUFFICIENT_RESERVE` (402), `ACCOUNT_SUSPENDED` / `NO_MESSAGING_PERMISSION` / `BLOCKED_BY_WORKER` / `CONVERSATION_BLOCKED` (403).

## الاشتراكات والرصيد (القسم الخامس)

| الطريقة | المسار | الوصف |
|---|---|---|
| GET | `/plans` · `/reserve-packs` | الباقات والحزم (عام) |
| POST | `/subscriptions` | اشتراك/ترقية — المدفوعة: فاتورة PENDING تُفعَّل بعد الدفع |
| POST | `/subscriptions/renew` | تجديد (0 المخصصة الجديدة، الاحتياطي محفوظ) |
| POST | `/reserve-credit/purchases` | شراء حزمة احتياطية — تضاف بعد تأكيد الدفع فقط |
| GET | `/invoices` · `/employer/billing` | الفواتير |

## الإدارة (القسم التاسع — عينة الأقسام)

| الطريقة | المسار | الوصف |
|---|---|---|
| GET | `/admin/stats` | لوحة المؤشرات |
| GET/PUT | `/admin/users` · `/admin/users/{id}/status` | المستخدمون/الإيقاف |
| PUT | `/admin/workers/{id}/verify` | توثيق عامل |
| GET/PUT | `/admin/organizations` · `/{id}/status` | المنشآت |
| GET/POST/PUT | `/admin/plans` (+`/{id}`, `/toggle`) | إدارة الباقات الكاملة 9.1 |
| GET/POST | `/admin/credits` · `/admin/credits/adjust` | أرصدة + تعديض موثق بسبب إلزامي 9.2 |
| GET/POST | `/admin/payments` · `/{id}/confirm` · `/{id}/reject` | تأكيد الدفع الإداري (Idempotent) |
| GET/PUT | `/admin/verification` · `/admin/reviews` · `/admin/conversations/{id}/status` | التوثيق/التقييمات/المحادثات |
| GET/PUT | `/admin/audit` · `/admin/settings/{key}` | التدقيق والإعدادات (`commission_policy` محمي) |
| POST | `/admin/notifications` | بث إشعار (مجاني — نظام) |
| POST | `/payments/webhooks/provider` | نقطة مزود الدفع (501 إن لم يُفعَّل) |

## الفهارس العامة

`GET /governorates` · `GET /governorates/{id}/cities` · `GET /specialties` · `GET /services`

## توثيق OpenAPI

المسارات والمدخلات والمخرجات وأكواد الأخطاء أعلاه هي المصدر — تُحوَّل آلياً إلى مواصفة OpenAPI 3 عند تفعيل بوابة التوليد (انظر `docs/ARCHITECTURE.md` § خطوات الإكمال).

</div>
