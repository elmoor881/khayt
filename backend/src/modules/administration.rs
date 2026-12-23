// وحدة الإدارة (القسم التاسع) — الأقسام الأساسية + البيانات الأولية الجوهرية
use axum::extract::{Path, Query, State, Json};
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post, put};
use axum::{Json as JsonRes, Router};
use serde_json::{json, Value};

use crate::error::{AppError, AppResult};
use crate::modules::auth::guard;
use crate::modules::credit_engine;
use crate::security::{hash_password, require_user, random_temp_password};
use crate::state::SharedState;

pub fn router() -> Router<SharedState> {
    Router::new()
        .route("/admin/stats", get(stats))
        .route("/admin/users", get(list_users))
        .route("/admin/users/{id}/status", put(user_status))
        .route("/admin/users/{id}/reset-password", post(reset_user_password))
        .route("/admin/workers/{id}/verify", put(verify_worker))
        .route("/admin/organizations", get(list_orgs))
        .route("/admin/organizations/{id}/status", put(org_status))
        .route("/admin/plans", get(list_plans_admin).post(create_plan))
        .route("/admin/plans/{id}", put(update_plan))
        .route("/admin/plans/{id}/toggle", put(toggle_plan))
        .route("/admin/credits", get(admin_credits))
        .route("/admin/credits/adjust", post(adjust_credits))
        .route("/admin/verification", get(list_verification))
        .route("/admin/verification/{id}", put(decide_verification))
        .route("/admin/audit", get(list_audit))
        .route("/public/tracking", get(public_tracking))
        .route("/admin/settings", get(list_settings))
        .route("/admin/settings/{key}", put(update_setting))
        .route("/admin/notifications", post(broadcast))
        .route("/admin/conversations/{id}/status", put(conversation_status))
}

// ====== البيانات الأولية الجوهرية (idempotent) — تشغّل مرة واحدة عند الإقلاع ======
pub async fn seed_core(db: &sqlx::PgPool) -> Result<(), sqlx::Error> {
    // الباقات وفق جدول 5.3 (قابلة للتعديل من اللوحة بعدها)
    for (code, name, price, msgs, workers, jobs, orders, members, is_default) in [
        ("STARTER", "Starter — البداية", 0.0, 20, 10, 2, 1, 1, true),
        ("PROFESSIONAL", "Professional — الاحتراف", 299.0, 150, 75, 15, 10, 3, false),
        ("BUSINESS", "Business — المؤسسات", 699.0, 400, 200, 50, 30, 10, false),
    ] {
        sqlx::query(
            "INSERT INTO message_plans (id, name, code, price, billing_period, included_messages, unique_worker_limit,
                active_jobs_limit, production_orders_limit, member_limit, visibility, active, is_default, created_at, updated_at)
             VALUES ($1, $2, $3, $4, 'MONTHLY', $5, $6, $7, $8, $9, $10, true, $11, now(), now())
             ON CONFLICT (code) DO NOTHING",
        )
        .bind(uuid::Uuid::new_v4()).bind(name).bind(code).bind(price)
        .bind(msgs).bind(workers).bind(jobs).bind(orders).bind(members)
        .bind(if is_default { "BASIC" } else if code == "PROFESSIONAL" { "PROFESSIONAL" } else { "ADVANCED" })
        .bind(is_default)
        .execute(db)
        .await?;
    }

    // حزم الرصيد الاحتياطي (5.10)
    for (code, name, units, price) in [("SMALL", "حزمة صغيرة", 50, 99.0), ("MEDIUM", "حزمة متوسطة", 150, 249.0), ("LARGE", "حزمة كبيرة", 500, 699.0)] {
        sqlx::query(
            "INSERT INTO reserve_packs (id, code, name, units, price, currency, active, created_at)
             VALUES ($1, $2, $3, $4, $5, 'EGP', true, now())
             ON CONFLICT (code) DO NOTHING",
        )
        .bind(uuid::Uuid::new_v4()).bind(code).bind(name).bind(units).bind(price)
        .execute(db)
        .await?;
    }

    // محافظات مصر (27)
    for (i, name) in ["القاهرة", "الجيزة", "الإسكندرية", "الدقهلية", "الشرقية", "القليوبية", "كفر الشيخ", "الغربية",
        "المنوفية", "البحيرة", "الفيوم", "بني سويف", "المنيا", "أسيوط", "سوهاج", "قنا", "الأقصر", "أسوان",
        "البحر الأحمر", "الداخلية", "الوادي الجديد", "مطروح", "شمال سيناء", "جنوب سيناء", "بورسعيد", "الإسماعيلية", "السويس"]
        .iter().enumerate() {
        sqlx::query("INSERT INTO governorates (id, name_ar, name_en) VALUES ($1, $2, $2) ON CONFLICT (name_ar) DO NOTHING")
            .bind((i + 1) as i32).bind(name).execute(db).await?;
    }

    // التخصصات
    for (ar, en) in [("خياطة ماكينة", "Machine Sewing"), ("خياطة يدوي", "Hand Sewing"), ("باترون", "Pattern Making"),
        ("قص", "Cutting"), ("تطريز", "Embroidery"), ("تشطيب", "Finishing"), ("كبس وكوي", "Pressing"),
        ("تجميع خط الإنتاج", "Assembly Line"), ("فحص جودة", "Quality Control"), ("صيانة ماكينات", "Machine Maintenance"),
        ("مشغل خط", "Line Supervisor"), ("تعبئة وتغليف", "Packaging"), ("تريكو", "Knitting"),
        ("فني تفصيل", "Tailoring Technician"), ("تصنيع عينات", "Sample Making")] {
        sqlx::query("INSERT INTO specialties (name_ar, name_en) VALUES ($1, $2) ON CONFLICT (name_ar) DO NOTHING")
            .bind(ar).bind(en).execute(db).await?;
    }

    // حساب إدارة أولي — كلمة المرور من متغير البيئة (أو الإعداد الأول) — الهاتف هو المعرّف
    let admin_phone = std::env::var("ADMIN_PHONE")
        .ok()
        .and_then(|v| crate::security::normalize_egypt_phone(&v))
        .unwrap_or_else(|| "01000000000".to_string());
    // كلمة المرور من البيئة عند الضبط الصريح — وإلا تُولّد مرة واحدة ولا تُسجّل في السجلات
    let admin_env_password = std::env::var("ADMIN_PASSWORD").ok().filter(|p| !p.is_empty());
    let admin_password = admin_env_password.clone().unwrap_or_else(|| crate::security::random_hex(8));
    let exists: Option<(uuid::Uuid,)> = sqlx::query_as("SELECT id FROM users WHERE phone = $1")
        .bind(&admin_phone).fetch_optional(db).await?;
    // إن ضُبطت كلمة مرور بيئية: حدّثها دائماً (إعادة تشغيل الخدمة تعيد الوصول الحتمي للإدارة)
    if let (Some(_), Some((_,))) = (&admin_env_password, &exists) {
        let hash = hash_password(&admin_password).expect("argon2");
        sqlx::query("UPDATE users SET password_hash = $1, updated_at = now() WHERE phone = $2")
            .bind(&hash).bind(&admin_phone).execute(db).await?;
    }
    if exists.is_none() {
        let hash = hash_password(&admin_password).expect("argon2");
        let id = uuid::Uuid::new_v4();
        sqlx::query(
            "INSERT INTO users (id, phone, password_hash, full_name, user_type, status, is_demo, created_at, updated_at)
             VALUES ($1, $2, $3, 'إدارة KHAYT', 'ADMIN', 'ACTIVE', false, now(), now())",
        ).bind(id).bind(&admin_phone).bind(&hash).execute(db).await?;
        sqlx::query("INSERT INTO admin_permissions (user_id, permission) VALUES ($1, 'SUPER')")
            .bind(id).execute(db).await?;
        tracing::info!(phone = %admin_phone, "initial admin created; retrieve the configured ADMIN_PASSWORD from the hosting secret settings and rotate it after first login");
    }

    // إعدادات النظام الجوهرية — سياسة العمولات مقفلة (القسم السابع)
    for (key, value, desc) in [
        ("search_weights", r#"{"specialty":40,"governorate":20,"city":10,"experience":10,"skills":15,"availability":5,"rating_factor":4,"verified":6,"machine":8,"wage":5}"#, "أوزان درجة المطابقة — قابلة للضبط (4.2)"),
        ("reserve_expiry_months", "12", "صلاحية الرصيد الاحتياطي بالأشهر (5.10)"),
        ("renewal_policy", "MANUAL_FIRST", "التجديد الافتراضي"),
        ("plan_change_policy", "IMMEDIATE_NEW_ENTITLEMENT", "سياسة تغيير الباقة (5.12)"),
        ("commission_policy", "NEVER", "لا عمولات على أي تعامل — سياسة ثابتة في منطق الأعمال (القسم السابع)"),
        ("analytics_google_enabled", "false", "تفعيل Google Analytics 4"),
        ("analytics_google_measurement_id", "", "معرّف قياس Google Analytics 4 — يبدأ بـ G-"),
        ("analytics_meta_enabled", "false", "تفعيل Meta Pixel"),
        ("analytics_meta_pixel_id", "", "معرّف Meta Pixel الرقمي"),
        ("analytics_consent_required", "true", "طلب موافقة الزائر قبل تشغيل أدوات التتبع"),
        ("analytics_track_page_views", "true", "تسجيل مشاهدات الصفحات"),
    ] {
        sqlx::query("INSERT INTO system_settings (key, value, description, updated_at) VALUES ($1, $2, $3, now()) ON CONFLICT (key) DO NOTHING")
            .bind(key).bind(value).bind(desc).execute(db).await?;
    }
    Ok(())
}

async fn admin(headers: &HeaderMap, db: &sqlx::PgPool) -> AppResult<crate::security::SessionUser> {
    let user = require_user(db, headers).await?;
    if user.user_type != "ADMIN" {
        return Err(AppError::Forbidden("هذه الواجهة مخصصة للإدارة فقط.".into()));
    }
    Ok(user)
}

async fn stats(State(state): State<SharedState>, headers: HeaderMap) -> AppResult<JsonRes<Value>> {
    admin(&headers, &state.db).await?;
    let c: (i64, i64, i64, i64, i64) = sqlx::query_as(
        "SELECT
            (SELECT COUNT(*) FROM users WHERE user_type = 'WORKER'),
            (SELECT COUNT(*) FROM users WHERE user_type IN ('EMPLOYER','SERVICE_PROVIDER')),
            (SELECT COUNT(*) FROM organizations WHERE org_type = 'FACTORY'),
            (SELECT COUNT(*) FROM organizations WHERE org_type = 'WORKSHOP'),
            (SELECT COUNT(*) FROM jobs WHERE status IN ('PUBLISHED','REVIEWING'))",
    ).fetch_one(&state.db).await?;
    let m: (i64, i64, i64, i64) = sqlx::query_as(
        "SELECT
            (SELECT COUNT(*) FROM message_usage WHERE credit_source = 'PACKAGE'),
            (SELECT COUNT(*) FROM message_usage WHERE credit_source = 'RESERVE'),
            (SELECT COALESCE(SUM(balance), 0) FROM reserve_wallets),
            (SELECT COUNT(*) FROM subscriptions WHERE status = 'ACTIVE')",
    ).fetch_one(&state.db).await?;
    Ok(JsonRes(json!({
        "counts": {
            "workers": c.0, "employers": c.1, "factories": c.2, "workshops": c.3, "active_jobs": c.4,
        },
        "message_stats": {
            "from_package": m.0, "from_reserve": m.1, "total_reserve_balance": m.2, "active_subscriptions": m.3,
        },
    })))
}

async fn list_users(State(state): State<SharedState>, headers: HeaderMap, Query(q): Query<Value>) -> AppResult<JsonRes<Value>> {
    admin(&headers, &state.db).await?;
    let text = q.get("q").and_then(|v| v.as_str()).map(|s| format!("%{s}%"));
    let rows: Vec<(uuid::Uuid, String, String, String, String)> = sqlx::query_as(
        "SELECT id, phone, full_name, user_type::text, status::text FROM users
         WHERE ($1::text IS NULL OR full_name ILIKE $1 OR phone LIKE $1)
         ORDER BY created_at DESC LIMIT 100",
    ).bind(text).fetch_all(&state.db).await?;
    let users: Vec<Value> = rows.into_iter().map(|(id, phone, name, t, s)| json!({
        "id": id, "phone": phone, "full_name": name, "user_type": t, "status": s,
    })).collect();
    Ok(JsonRes(json!({ "users": users })))
}

async fn user_status(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>, Json(body): Json<Value>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::PUT, "/api/v1/admin/users", &headers)?;
    let _a = admin(&headers, &state.db).await?;
    let status = body.get("status").and_then(|v| v.as_str()).unwrap_or("");
    if !["ACTIVE", "SUSPENDED"].contains(&status) {
        return Err(AppError::Unprocessable("الحالة ACTIVE أو SUSPENDED.".into()));
    }
    sqlx::query("UPDATE users SET status = $1, updated_at = now() WHERE id = $2").bind(status).bind(id).execute(&state.db).await?;
    Ok(JsonRes(json!({ "status": status })))
}

// استعادة كلمة المرور (نسيت كلمة المرور؟ — بلا بريد): كلمة مؤقتة تُعرض مرة واحدة وتُسلّم هاتفياً
async fn reset_user_password(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::POST, "/api/v1/admin/users", &headers)?;
    let _a = admin(&headers, &state.db).await?;
    let row: Option<(String, String, String)> = sqlx::query_as(
        "SELECT phone, full_name, user_type::text FROM users WHERE id = $1",
    ).bind(id).fetch_optional(&state.db).await?;
    let (phone, full_name, user_type) = row.ok_or_else(|| AppError::NotFound("المستخدم غير موجود.".into()))?;
    if user_type == "ADMIN" {
        return Err(AppError::Forbidden("لا يمكن إعادة تعيين كلمة مرور حساب إدارة.".into()));
    }
    let temp = random_temp_password();
    let hash = hash_password(&temp)?;
    sqlx::query("UPDATE users SET password_hash = $1, updated_at = now() WHERE id = $2")
        .bind(&hash).bind(id).execute(&state.db).await?;
    // قوة إعادة الدخول: كل جلساته تُغلق، وقفل التخمين على رقمه يُصفّر (الهوية أثبتها المشرف)
    sqlx::query("DELETE FROM user_sessions WHERE user_id = $1").bind(id).execute(&state.db).await?;
    sqlx::query("DELETE FROM login_attempts WHERE phone = $1").bind(&phone).execute(&state.db).await?;
    sqlx::query(
        "INSERT INTO notifications (id, user_id, type, title, body, created_at)
         VALUES ($1, $2, 'SYSTEM', 'كلمة مرور مؤقتة من الإدارة', 'أعادت الإدارة تعيين كلمة مرورك — سيتواصل معك المشرف لتسليمها، ثم غيّرها فوراً من «الأمان».', now())",
    )
    .bind(uuid::Uuid::new_v4()).bind(id).execute(&state.db).await?;
    sqlx::query(
        "INSERT INTO audit_logs (id, actor_user_id, organization_id, action, entity_type, entity_id, reason, created_at)
         VALUES ($1, $2, NULL, 'USER_PASSWORD_RESET', 'user', $3, $4, now())",
    )
    .bind(uuid::Uuid::new_v4())
    .bind(_a.id)
    .bind(id.to_string())
    .bind(format!("إعادة تعيين كلمة مرور — {full_name} ({phone})"))
    .execute(&state.db)
    .await?;
    Ok(JsonRes(json!({
        "temp_password": temp,
        "phone": phone,
        "note": "تُعرض مرة واحدة — تواصل مع المستخدم عبر هاتفه ثم اطلب منه تغييرها فوراً من صفحة الأمان.",
    })))
}

async fn verify_worker(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>, Json(body): Json<Value>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::PUT, "/api/v1/admin/workers", &headers)?;
    let _a = admin(&headers, &state.db).await?;
    let verified = body.get("verified").and_then(|v| v.as_bool()).unwrap_or(false);
    sqlx::query("UPDATE worker_profiles SET verified = $1, updated_at = now() WHERE user_id = $2")
        .bind(verified).bind(id).execute(&state.db).await?;
    Ok(JsonRes(json!({ "verified": verified })))
}

async fn list_orgs(State(state): State<SharedState>, headers: HeaderMap, Query(q): Query<Value>) -> AppResult<JsonRes<Value>> {
    admin(&headers, &state.db).await?;
    let org_type = q.get("type").and_then(|v| v.as_str()).map(|s| s.to_string());
    let rows: Vec<(uuid::Uuid, String, String, String, i32)> = sqlx::query_as(
        "SELECT o.id, o.name, o.org_type::text, o.status::text,
            COALESCE((SELECT balance FROM reserve_wallets WHERE organization_id = o.id), 0)
         FROM organizations o
         WHERE ($1::text IS NULL OR o.org_type::text = $1)
         ORDER BY o.created_at DESC LIMIT 100",
    ).bind(org_type).fetch_all(&state.db).await?;
    let orgs: Vec<Value> = rows.into_iter().map(|(id, name, t, s, balance)| json!({
        "id": id, "name": name, "org_type": t, "status": s, "reserve_balance": balance,
    })).collect();
    Ok(JsonRes(json!({ "organizations": orgs })))
}

async fn org_status(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>, Json(body): Json<Value>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::PUT, "/api/v1/admin/organizations", &headers)?;
    let _a = admin(&headers, &state.db).await?;
    let status = body.get("status").and_then(|v| v.as_str()).unwrap_or("");
    if !["ACTIVE", "SUSPENDED"].contains(&status) {
        return Err(AppError::Unprocessable("الحالة ACTIVE أو SUSPENDED.".into()));
    }
    sqlx::query("UPDATE organizations SET status = $1, updated_at = now() WHERE id = $2").bind(status).bind(id).execute(&state.db).await?;
    Ok(JsonRes(json!({ "status": status })))
}

async fn list_plans_admin(State(state): State<SharedState>, headers: HeaderMap) -> AppResult<JsonRes<Value>> {
    admin(&headers, &state.db).await?;
    let rows: Vec<(uuid::Uuid, String, f64, i32, i32, i32, i32, i32, bool)> = sqlx::query_as(
        "SELECT id, name, price, included_messages, unique_worker_limit, active_jobs_limit, production_orders_limit, member_limit, active
         FROM message_plans ORDER BY price ASC",
    ).fetch_all(&state.db).await?;
    let plans: Vec<Value> = rows.into_iter().map(|(id, name, price, m, w, j, o, mem, active)| json!({
        "id": id, "name": name, "price": price, "included_messages": m, "unique_worker_limit": w,
        "active_jobs_limit": j, "production_orders_limit": o, "member_limit": mem, "active": active,
    })).collect();
    let packs: Vec<(uuid::Uuid, String, i32, f64)> = sqlx::query_as("SELECT id, name, units, price FROM reserve_packs ORDER BY units ASC")
        .fetch_all(&state.db).await?;
    let packs_json: Vec<Value> = packs.into_iter().map(|(id, name, units, price)| json!({
        "id": id, "name": name, "units": units, "price": price,
    })).collect();
    Ok(JsonRes(json!({ "plans": plans, "reserve_packs": packs_json })))
}

async fn create_plan(State(state): State<SharedState>, headers: HeaderMap, Json(b): Json<Value>) -> AppResult<Response> {
    guard(&axum::http::Method::POST, "/api/v1/admin/plans", &headers)?;
    let _a = admin(&headers, &state.db).await?;
    let name = b.get("name").and_then(|v| v.as_str()).unwrap_or("");
    if name.is_empty() {
        return Err(AppError::Unprocessable("اسم الباقة مطلوب.".into()));
    }
    let id = uuid::Uuid::new_v4();
    sqlx::query(
        "INSERT INTO message_plans (id, code, name, price, billing_period, included_messages, unique_worker_limit,
            active_jobs_limit, production_orders_limit, member_limit, visibility, active, is_default, created_at, updated_at)
         VALUES ($1, $2, $3, $4, 'MONTHLY', $5, $6, $7, $8, $9, $10, true, false, now(), now())",
    )
    .bind(id).bind(format!("CUSTOM-{}", &uuid::Uuid::new_v4().to_string()[..8])).bind(name)
    .bind(b.get("price").and_then(|v| v.as_f64()).unwrap_or(0.0))
    .bind(b.get("included_messages").and_then(|v| v.as_i64()).unwrap_or(0) as i32)
    .bind(b.get("unique_worker_limit").and_then(|v| v.as_i64()).unwrap_or(0) as i32)
    .bind(b.get("active_jobs_limit").and_then(|v| v.as_i64()).unwrap_or(0) as i32)
    .bind(b.get("production_orders_limit").and_then(|v| v.as_i64()).unwrap_or(0) as i32)
    .bind(b.get("member_limit").and_then(|v| v.as_i64()).unwrap_or(1) as i32)
    .bind(b.get("visibility").and_then(|v| v.as_str()).unwrap_or("PROFESSIONAL"))
    .execute(&state.db).await?;
    Ok((StatusCode::CREATED, JsonRes(json!({ "plan_id": id }))).into_response())
}

async fn update_plan(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>, Json(b): Json<Value>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::PUT, "/api/v1/admin/plans", &headers)?;
    let _a = admin(&headers, &state.db).await?;
    // تعديل جزئي بالقيم الجديدة أو القائمة — تسري على المشتركين الجدد وفق سياسة 9.1
    sqlx::query(
        "UPDATE message_plans SET
            name = COALESCE($1, name), price = COALESCE($2, price),
            included_messages = COALESCE($3, included_messages),
            unique_worker_limit = COALESCE($4, unique_worker_limit),
            active_jobs_limit = COALESCE($5, active_jobs_limit),
            production_orders_limit = COALESCE($6, production_orders_limit),
            member_limit = COALESCE($7, member_limit),
            promo_price = COALESCE($8, promo_price), updated_at = now()
         WHERE id = $9",
    )
    .bind(b.get("name").and_then(|v| v.as_str()))
    .bind(b.get("price").and_then(|v| v.as_f64()))
    .bind(b.get("included_messages").and_then(|v| v.as_i64()).map(|v| v as i32))
    .bind(b.get("unique_worker_limit").and_then(|v| v.as_i64()).map(|v| v as i32))
    .bind(b.get("active_jobs_limit").and_then(|v| v.as_i64()).map(|v| v as i32))
    .bind(b.get("production_orders_limit").and_then(|v| v.as_i64()).map(|v| v as i32))
    .bind(b.get("member_limit").and_then(|v| v.as_i64()).map(|v| v as i32))
    .bind(b.get("promo_price").and_then(|v| v.as_f64()))
    .bind(id)
    .execute(&state.db).await?;
    Ok(JsonRes(json!({ "updated": true })))
}

async fn toggle_plan(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::PUT, "/api/v1/admin/plans", &headers)?;
    let _a = admin(&headers, &state.db).await?;
    sqlx::query("UPDATE message_plans SET active = NOT active, updated_at = now() WHERE id = $1")
        .bind(id).execute(&state.db).await?;
    Ok(JsonRes(json!({ "toggled": true })))
}

async fn admin_credits(State(state): State<SharedState>, headers: HeaderMap) -> AppResult<JsonRes<Value>> {
    admin(&headers, &state.db).await?;
    let wallets: Vec<(uuid::Uuid, String, i32)> = sqlx::query_as(
        "SELECT w.organization_id, o.name, w.balance FROM reserve_wallets w
         JOIN organizations o ON o.id = w.organization_id ORDER BY w.balance DESC LIMIT 100",
    ).fetch_all(&state.db).await?;
    let txs: Vec<(String, i32, i32, i32, Option<String>, chrono::DateTime<chrono::Utc>)> = sqlx::query_as(
        "SELECT transaction_type::text, quantity, balance_before, balance_after, reason, created_at
         FROM reserve_transactions ORDER BY created_at DESC LIMIT 100",
    ).fetch_all(&state.db).await?;
    Ok(JsonRes(json!({
        "wallets": wallets.into_iter().map(|(id, name, bal)| json!({"organization_id": id, "org_name": name, "balance": bal})).collect::<Vec<_>>(),
        "transactions": txs.into_iter().map(|(t, q, b, a, r, c)| json!({
            "transaction_type": t, "quantity": q, "balance_before": b, "balance_after": a, "reason": r,
            "created_at": c.to_rfc3339(),
        })).collect::<Vec<_>>(),
    })))
}

async fn adjust_credits(State(state): State<SharedState>, headers: HeaderMap, Json(body): Json<Value>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::POST, "/api/v1/admin/credits/adjust", &headers)?;
    let a = admin(&headers, &state.db).await?;
    let org_id: uuid::Uuid = body.get("organization_id").and_then(|v| v.as_str()).and_then(|s| s.parse().ok())
        .ok_or_else(|| AppError::Unprocessable("organization_id مطلوب.".into()))?;
    let units = body.get("units").and_then(|v| v.as_i64()).unwrap_or(0) as i32;
    let direction = body.get("direction").and_then(|v| v.as_str()).unwrap_or("ADD");
    let reason = body.get("reason").and_then(|v| v.as_str()).unwrap_or("");
    if units <= 0 {
        return Err(AppError::Unprocessable("الوحدات مطلوبة.".into()));
    }
    if reason.trim().len() < 10 {
        return Err(AppError::Unprocessable("سبب التصحيح إلزامي (10 أحرف على الأقل) — (9.2).".into()));
    }
    let result = match direction {
        "ADD" => credit_engine::grant_reserve(&state.db, org_id, units, "ADJUSTMENT_ADD", "ADMIN_ADJUSTMENT", None, reason, Some(a.id), None).await?,
        "SUB" => credit_engine::deduct_reserve_adjustment(&state.db, org_id, units, reason, a.id).await?,
        _ => return Err(AppError::Unprocessable("الاتجاه ADD أو SUB.".into())),
    };
    Ok(JsonRes(json!({ "balance_before": result.0, "balance_after": result.1, "direction": direction })))
}

async fn list_verification(State(state): State<SharedState>, headers: HeaderMap) -> AppResult<JsonRes<Value>> {
    admin(&headers, &state.db).await?;
    let rows: Vec<(uuid::Uuid, String, String, String)> = sqlx::query_as(
        "SELECT v.id, o.name, v.doc_type, v.status::text
         FROM organization_verifications v JOIN organizations o ON o.id = v.organization_id
         ORDER BY v.created_at DESC LIMIT 100",
    ).fetch_all(&state.db).await?;
    let reqs: Vec<Value> = rows.into_iter().map(|(id, name, doc, status)| json!({
        "id": id, "org_name": name, "doc_type": doc, "status": status,
    })).collect();
    Ok(JsonRes(json!({ "requests": reqs })))
}

async fn decide_verification(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>, Json(body): Json<Value>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::PUT, "/api/v1/admin/verification", &headers)?;
    let _a = admin(&headers, &state.db).await?;
    let status = body.get("status").and_then(|v| v.as_str()).unwrap_or("");
    if !["APPROVED", "REJECTED"].contains(&status) {
        return Err(AppError::Unprocessable("القرار APPROVED أو REJECTED.".into()));
    }
    let n = sqlx::query("UPDATE organization_verifications SET status = $1, reviewed_at = now() WHERE id = $2 AND status = 'PENDING'")
        .bind(status).bind(id).execute(&state.db).await?;
    if n.rows_affected() == 0 {
        return Err(AppError::Conflict("الطلب غير موجود أو محسوم.".into()));
    }
    sqlx::query("UPDATE organizations SET verification_status = $1, updated_at = now() WHERE id = (SELECT organization_id FROM organization_verifications WHERE id = $2)")
        .bind(status).bind(id).execute(&state.db).await?;
    Ok(JsonRes(json!({ "status": status })))
}

async fn list_audit(State(state): State<SharedState>, headers: HeaderMap) -> AppResult<JsonRes<Value>> {
    admin(&headers, &state.db).await?;
    let rows: Vec<(String, Option<String>, Option<i32>, Option<i32>, Option<i32>, Option<String>, chrono::DateTime<chrono::Utc>)> = sqlx::query_as(
        "SELECT action, reason, quantity, balance_before, balance_after, entity_id::text, created_at
         FROM audit_logs ORDER BY created_at DESC LIMIT 200",
    ).fetch_all(&state.db).await?;
    let logs: Vec<Value> = rows.into_iter().map(|(action, reason, q, b1, b2, ent, t)| json!({
        "action": action, "reason": reason, "quantity": q,
        "balance_before": b1, "balance_after": b2, "entity_id": ent, "created_at": t.to_rfc3339(),
    })).collect();
    Ok(JsonRes(json!({ "audit_logs": logs })))
}

async fn public_tracking(State(state): State<SharedState>) -> AppResult<JsonRes<Value>> {
    let rows: Vec<(String, String)> = sqlx::query_as("SELECT key, value FROM system_settings").fetch_all(&state.db).await?;
    let value = |key: &str| rows.iter().find(|(k, _)| k == key).map(|(_, v)| v.clone()).unwrap_or_default();
    let enabled = |key: &str| value(key) == "true";
    Ok(JsonRes(json!({
        "google_enabled": enabled("analytics_google_enabled"),
        "google_measurement_id": value("analytics_google_measurement_id"),
        "meta_enabled": enabled("analytics_meta_enabled"),
        "meta_pixel_id": value("analytics_meta_pixel_id"),
        "consent_required": enabled("analytics_consent_required"),
        "track_page_views": enabled("analytics_track_page_views"),
    })))
}

async fn list_settings(State(state): State<SharedState>, headers: HeaderMap) -> AppResult<JsonRes<Value>> {
    admin(&headers, &state.db).await?;
    let rows: Vec<(String, String, String, String)> = sqlx::query_as("SELECT key, value, description, updated_at::text FROM system_settings ORDER BY key")
        .fetch_all(&state.db).await?;
    let settings: Vec<Value> = rows.into_iter().map(|(k, v, d, updated_at)| json!({ "key": k, "value": v, "description": d, "updated_at": updated_at })).collect();
    Ok(JsonRes(json!({ "settings": settings })))
}

async fn update_setting(State(state): State<SharedState>, headers: HeaderMap, Path(key): Path<String>, Json(body): Json<Value>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::PUT, "/api/v1/admin/settings", &headers)?;
    let _a = admin(&headers, &state.db).await?;
    // حماية سياسة العمولات: ممنوع التغيير — ثابتة في منطق الأعمال (القسم السابع)
    if key == "commission_policy" {
        return Err(AppError::Forbidden("سياسة العمولات ثابتة (لا عمولات أبداً) — غير قابلة للتعديل.".into()));
    }
    let value = body.get("value").and_then(|v| v.as_str()).unwrap_or("");
    if value.is_empty() && !matches!(key.as_str(), "analytics_google_measurement_id" | "analytics_meta_pixel_id") {
        return Err(AppError::Unprocessable("القيمة مطلوبة.".into()));
    }
    if key == "search_weights" {
        if serde_json::from_str::<Value>(value).is_err() {
            return Err(AppError::Unprocessable("أوزان البحث يجب أن تكون JSON صالحاً.".into()));
        }
    }
    if key == "analytics_google_enabled" && value == "true" {
        let id: Option<(String,)> = sqlx::query_as("SELECT value FROM system_settings WHERE key = $1").bind("analytics_google_measurement_id").fetch_optional(&state.db).await?;
        if id.map(|row| !row.0.is_empty()) != Some(true) { return Err(AppError::Unprocessable("أدخل Measurement ID قبل تفعيل Google Analytics.".into())); }
    }
    if key == "analytics_meta_enabled" && value == "true" {
        let id: Option<(String,)> = sqlx::query_as("SELECT value FROM system_settings WHERE key = $1").bind("analytics_meta_pixel_id").fetch_optional(&state.db).await?;
        if id.map(|row| !row.0.is_empty()) != Some(true) { return Err(AppError::Unprocessable("أدخل Pixel ID قبل تفعيل Meta Pixel.".into())); }
    }
    match key.as_str() {
        "analytics_google_enabled" | "analytics_meta_enabled" | "analytics_consent_required" | "analytics_track_page_views" if value != "true" && value != "false" => {
            return Err(AppError::Unprocessable("قيمة إعداد التتبع يجب أن تكون true أو false.".into()));
        }
        "analytics_google_measurement_id" if !value.is_empty() && !(value.starts_with("G-") && value.len() <= 32 && value[2..].chars().all(|c| c.is_ascii_alphanumeric() || (c as u32) == 45)) => {
            return Err(AppError::Unprocessable("معرّف Google Analytics غير صالح؛ يجب أن يبدأ بـ G-.".into()));
        }
        "analytics_meta_pixel_id" if !value.is_empty() && !(value.len() >= 5 && value.len() <= 24 && value.chars().all(|c| c.is_ascii_digit())) => {
            return Err(AppError::Unprocessable("معرّف Meta Pixel يجب أن يتكون من 5 إلى 24 رقماً.".into()));
        }
        _ => {}
    }
    sqlx::query("UPDATE system_settings SET value = $1, updated_at = now() WHERE key = $2")
        .bind(value).bind(&key).execute(&state.db).await?;
    Ok(JsonRes(json!({ "key": key, "value": value })))
}

async fn broadcast(State(state): State<SharedState>, headers: HeaderMap, Json(body): Json<Value>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::POST, "/api/v1/admin/notifications", &headers)?;
    let _a = admin(&headers, &state.db).await?;
    let title = body.get("title").and_then(|v| v.as_str()).unwrap_or("");
    let text = body.get("body").and_then(|v| v.as_str()).unwrap_or("");
    let audience = body.get("audience").and_then(|v| v.as_str()).unwrap_or("ALL");
    if title.is_empty() || text.is_empty() {
        return Err(AppError::Unprocessable("العنوان والنص مطلوبان.".into()));
    }
    let users: Vec<(uuid::Uuid,)> = match audience {
        "WORKERS" => sqlx::query_as("SELECT id FROM users WHERE user_type = 'WORKER' AND status = 'ACTIVE'").fetch_all(&state.db).await?,
        "EMPLOYERS" => sqlx::query_as("SELECT id FROM users WHERE user_type IN ('EMPLOYER','SERVICE_PROVIDER') AND status = 'ACTIVE'").fetch_all(&state.db).await?,
        _ => sqlx::query_as("SELECT id FROM users WHERE status = 'ACTIVE'").fetch_all(&state.db).await?,
    };
    for (uid,) in &users {
        let _ = sqlx::query(
            "INSERT INTO notifications (id, user_id, type, title, body, created_at)
             VALUES ($1, $2, 'ADMIN_BROADCAST', $3, $4, now())",
        ).bind(uuid::Uuid::new_v4()).bind(*uid).bind(title).bind(text).execute(&state.db).await;
    }
    Ok(JsonRes(json!({ "sent": users.len() })))
}

async fn conversation_status(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>, Json(body): Json<Value>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::PUT, "/api/v1/admin/conversations", &headers)?;
    let _a = admin(&headers, &state.db).await?;
    let status = body.get("status").and_then(|v| v.as_str()).unwrap_or("");
    if !["ACTIVE", "BLOCKED_ADMIN", "ARCHIVED"].contains(&status) {
        return Err(AppError::Unprocessable("الحالة غير صالحة.".into()));
    }
    sqlx::query("UPDATE conversations SET status = $1 WHERE id = $2").bind(status).bind(id).execute(&state.db).await?;
    Ok(JsonRes(json!({ "status": status })))
}
