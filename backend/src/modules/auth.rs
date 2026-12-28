// وحدة المصادقة والحسابات (REST v1)
use axum::extract::{State, Json};
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::post;
use axum::{Json as JsonRes, Router};
use serde_json::{json, Value};

use crate::error::{AppError, AppResult};
use crate::security::{
    assert_csrf, create_session, destroy_session, hash_password, parse_cookie, rate_limit,
    normalize_egypt_phone, assert_login_allowed, record_login_outcome, sha256_hex,
    require_org_member, require_user, resolve_user, cookie_header, set_cookie_header,
    switch_session_org, verify_password, SESSION_COOKIE, CSRF_COOKIE, client_ip, secure_request,
};
use crate::state::SharedState;

pub fn router() -> Router<SharedState> {
    Router::new()
        .route("/auth/register", post(register))
        .route("/auth/login", post(login))
        .route("/auth/logout", post(logout))
        .route("/auth/me", axum::routing::get(me))
        .route("/auth/switch-org", post(switch_org))
        .route("/auth/change-password", post(change_password))
}

fn json_from_headers_bad() -> AppError {
    AppError::BadRequest("طلب غير صالح.".into())
}

async fn register(State(state): State<SharedState>, headers: HeaderMap, Json(body): Json<Value>) -> AppResult<Response> {
    // Rate limit على IP الحقيقي (قبل أي تنفيذ — يمنع الاستنزاف الجماعي)
    rate_limit(&client_ip(&headers))?;
    assert_csrf(&axum::http::Method::POST, "/api/v1/auth/register", &headers)?;
    let phone = normalize_egypt_phone(body.get("phone").and_then(|v| v.as_str()).unwrap_or(""))
        .ok_or_else(|| AppError::Unprocessable("رقم الهاتف غير صالح — أدخل موبايل مصري مثل 01012345678.".into()))?;
    let full_name = body.get("full_name").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
    let user_type = body.get("user_type").and_then(|v| v.as_str()).unwrap_or("");
    let password = body.get("password").and_then(|v| v.as_str()).unwrap_or("");

    if full_name.len() < 3 {
        return Err(AppError::Unprocessable("الاسم مطلوب (3 أحرف على الأقل).".into()));
    }
    if !["WORKER", "EMPLOYER", "SERVICE_PROVIDER"].contains(&user_type) {
        return Err(AppError::Unprocessable("نوع الحساب يجب أن يكون WORKER أو EMPLOYER أو SERVICE_PROVIDER.".into()));
    }
    if password.len() < 8 {
        return Err(AppError::Unprocessable("كلمة المرور يجب أن تكون 8 أحرف على الأقل.".into()));
    }

    let exists: Option<(uuid::Uuid,)> =
        sqlx::query_as("SELECT id FROM users WHERE phone = $1").bind(&phone).fetch_optional(&state.db).await?;
    if exists.is_some() {
        return Err(AppError::Conflict("هذا الرقم مسجل بالفعل.".into()));
    }

    let hash = hash_password(password)?;
    let id = uuid::Uuid::new_v4();
    sqlx::query(
        "INSERT INTO users (id, phone, password_hash, full_name, user_type, status, is_demo, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, 'ACTIVE', false, now(), now())",
    )
    .bind(id).bind(&phone).bind(&hash).bind(&full_name).bind(user_type)
    .execute(&state.db).await?;
    sqlx::query("INSERT INTO user_profiles (user_id) VALUES ($1)").bind(id).execute(&state.db).await?;

    if user_type == "WORKER" {
        let spec: Option<(i32,)> = sqlx::query_as("SELECT id FROM specialties ORDER BY id LIMIT 1").fetch_optional(&state.db).await?;
        if let Some((spec_id,)) = spec {
            sqlx::query(
                "INSERT INTO worker_profiles (user_id, specialty_id, experience_years, availability, accepting_offers, is_demo, created_at, updated_at)
                 VALUES ($1, $2, 0, 'AVAILABLE', true, false, now(), now())",
            ).bind(id).bind(spec_id).execute(&state.db).await?;
        }
    }

    sqlx::query(
        "INSERT INTO notifications (id, user_id, type, title, body, created_at)
         VALUES ($1, $2, 'SYSTEM', 'مرحباً بك في KHAYT', 'كل مهارة تجد فرصتها — استكمل ملفك ليزيد ظهورك.', now())",
    ).bind(uuid::Uuid::new_v4()).bind(id).execute(&state.db).await?;

    let session = create_session(&state.db, id, None).await?;
    let secure = secure_request(&headers);
    let mut res = (StatusCode::CREATED, JsonRes(json!({
        "user": { "id": id, "phone": phone, "full_name": full_name, "user_type": user_type },
        "csrf_token": session.csrf,
    }))).into_response();
    res.headers_mut().append("set-cookie", set_cookie_header(SESSION_COOKIE, &session.token, 14, secure).parse().unwrap());
    res.headers_mut().append("set-cookie", cookie_header(CSRF_COOKIE, &session.csrf, 14, false, secure).parse().unwrap());
    let _ = json_from_headers_bad; // توازن الاستيراد
    Ok(res)
}

async fn login(State(state): State<SharedState>, headers: HeaderMap, Json(body): Json<Value>) -> AppResult<Response> {
    rate_limit(&client_ip(&headers))?;
    assert_csrf(&axum::http::Method::POST, "/api/v1/auth/login", &headers)?;
    let phone = normalize_egypt_phone(body.get("phone").and_then(|v| v.as_str()).unwrap_or(""))
        .ok_or_else(|| AppError::BadRequest("رقم الهاتف غير صالح — أدخل موبايل مصري مثل 01012345678.".into()))?;
    let password = body.get("password").and_then(|v| v.as_str()).unwrap_or("");
    if password.is_empty() {
        return Err(AppError::BadRequest("رقم الهاتف وكلمة المرور مطلوبان.".into()));
    }
    // حماية التخمين: تحقق الحدود قبل أي تنفيذ للتحقق (لا يكشف وجود الحساب)
    // IP الحقيقي = آخر مدخل في X-Forwarded-For (يضيفه الوكيل الموثوق — لا يُنتحل)
    let ip = client_ip(&headers);
    assert_login_allowed(&state.db, &phone, &ip).await?;
    let row: Option<(uuid::Uuid, String, String, String, String)> = sqlx::query_as(
        "SELECT id, password_hash, full_name, user_type::text, status::text FROM users WHERE phone = $1",
    ).bind(&phone).fetch_optional(&state.db).await?;
    let (id, hash, full_name, user_type, status) = match row {
        Some(r) => r,
        None => {
            let _ = record_login_outcome(&state.db, &phone, &ip, false).await;
            return Err(AppError::Unauthorized("بيانات الدخول غير صحيحة.".into()));
        }
    };
    if status == "SUSPENDED" {
        return Err(crate::error::account_suspended());
    }
    if !verify_password(password, &hash) {
        let _ = record_login_outcome(&state.db, &phone, &ip, false).await;
        return Err(AppError::Unauthorized("بيانات الدخول غير صحيحة.".into()));
    }
    let _ = record_login_outcome(&state.db, &phone, &ip, true).await;
    let org: Option<(uuid::Uuid,)> = sqlx::query_as(
        "SELECT organization_id FROM organization_members WHERE user_id = $1 AND status = 'ACTIVE' ORDER BY created_at ASC LIMIT 1",
    ).bind(id).fetch_optional(&state.db).await?;

    let session = create_session(&state.db, id, org.map(|r| r.0)).await?;
    let secure = secure_request(&headers);
    let mut res = (StatusCode::OK, JsonRes(json!({
        "user": { "id": id, "phone": phone, "full_name": full_name, "user_type": user_type },
        "csrf_token": session.csrf,
    }))).into_response();
    res.headers_mut().append("set-cookie", set_cookie_header(SESSION_COOKIE, &session.token, 14, secure).parse().unwrap());
    res.headers_mut().append("set-cookie", cookie_header(CSRF_COOKIE, &session.csrf, 14, false, secure).parse().unwrap());
    Ok(res)
}

async fn logout(State(state): State<SharedState>, headers: HeaderMap) -> AppResult<Response> {
    destroy_session(&state.db, &headers).await?;
    let mut res = (StatusCode::OK, JsonRes(json!({ "ok": true }))).into_response();
    res.headers_mut().append("set-cookie", format!("{SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0").parse().unwrap());
    res.headers_mut().append("set-cookie", format!("{CSRF_COOKIE}=; Path=/; SameSite=Lax; Max-Age=0").parse().unwrap());
    Ok(res)
}

// تغيير كلمة المرور للمستخدم المسجّل — يُبقي الجلسة الحالية ويغلق كل الجلسات الأخرى
async fn change_password(State(state): State<SharedState>, headers: HeaderMap, Json(body): Json<Value>) -> AppResult<JsonRes<Value>> {
    let user = require_user(&state.db, &headers).await?;
    guard(&axum::http::Method::POST, "/api/v1/auth/change-password", &headers)?;
    let current = body.get("current_password").and_then(|v| v.as_str()).unwrap_or("");
    let new_pass = body.get("new_password").and_then(|v| v.as_str()).unwrap_or("");
    if new_pass.len() < 8 {
        return Err(AppError::Unprocessable("كلمة المرور يجب أن تكون 8 أحرف على الأقل.".into()));
    }
    let row: Option<(String,)> = sqlx::query_as("SELECT password_hash FROM users WHERE id = $1")
        .bind(user.id).fetch_optional(&state.db).await?;
    let hash = row.map(|r| r.0).ok_or_else(|| AppError::NotFound("المستخدم غير موجود.".into()))?;
    if !verify_password(current, &hash) {
        return Err(AppError::Forbidden("كلمة المرور الحالية غير صحيحة.".into()));
    }
    if current == new_pass {
        return Err(AppError::Unprocessable("كلمة المرور الجديدة مطابقة للحالية — اختر كلمة مرور مختلفة.".into()));
    }
    let new_hash = hash_password(new_pass)?;
    sqlx::query("UPDATE users SET password_hash = $1, updated_at = now() WHERE id = $2")
        .bind(&new_hash).bind(user.id).execute(&state.db).await?;
    // إغلاق كل جلساته عدا الجارية (توكنها في الكوكيز) — نفس سلوك طبقة المعاينة
    if let Some(token) = parse_cookie(&headers, SESSION_COOKIE) {
        sqlx::query("DELETE FROM user_sessions WHERE user_id = $1 AND token_hash != $2")
            .bind(user.id).bind(sha256_hex(&token))
            .execute(&state.db).await?;
    }
    sqlx::query(
        "INSERT INTO notifications (id, user_id, type, title, body, created_at)
         VALUES ($1, $2, 'SYSTEM', 'تم تغيير كلمة المرور', 'تم تحديث كلمة مرورك بنجاح — إن لم تقم بذلك بنفسك فتواصل مع الإدارة فوراً.', now())",
    )
    .bind(uuid::Uuid::new_v4()).bind(user.id).execute(&state.db).await?;
    Ok(JsonRes(json!({ "changed": true })))
}

async fn me(State(state): State<SharedState>, headers: HeaderMap) -> AppResult<JsonRes<Value>> {
    let user = resolve_user(&state.db, &headers).await;
    match user {
        Some(u) => {
            let memberships: Vec<(uuid::Uuid, String, String, String, bool)> = sqlx::query_as(
                "SELECT m.organization_id, o.name, o.org_type::text, m.role, m.can_message
                 FROM organization_members m JOIN organizations o ON o.id = m.organization_id
                 WHERE m.user_id = $1 AND m.status = 'ACTIVE' ORDER BY m.created_at ASC",
            ).bind(u.id).fetch_all(&state.db).await?;
            let ms: Vec<Value> = memberships.into_iter().map(|(org_id, name, t, role, can_msg)| json!({
                "organization_id": org_id, "org_name": name, "org_type": t, "role": role, "can_message": can_msg,
            })).collect();
            Ok(JsonRes(json!({ "user": {
                "id": u.id, "phone": u.phone, "full_name": u.full_name,
                "user_type": u.user_type, "status": u.status, "active_org_id": u.active_org_id,
            }, "memberships": ms })))
        }
        None => Ok(JsonRes(json!({ "user": null, "memberships": [] }))),
    }
}

async fn switch_org(State(state): State<SharedState>, headers: HeaderMap, Json(body): Json<Value>) -> AppResult<JsonRes<Value>> {
    let user = require_user(&state.db, &headers).await?;
    assert_csrf(&axum::http::Method::POST, "/api/v1/auth/switch-org", &headers)?;
    let org_id: uuid::Uuid = body.get("organization_id").and_then(|v| v.as_str())
        .and_then(|s| s.parse().ok())
        .ok_or_else(|| AppError::Unprocessable("organization_id مطلوب.".into()))?;
    let member: Option<(uuid::Uuid,)> = sqlx::query_as(
        "SELECT id FROM organization_members WHERE organization_id = $1 AND user_id = $2 AND status = 'ACTIVE'",
    ).bind(org_id).bind(user.id).fetch_optional(&state.db).await?;
    if member.is_none() {
        return Err(AppError::Forbidden("أنت لست عضواً في هذه المنشأة.".into()));
    }
    switch_session_org(&state.db, &headers, org_id).await?;
    Ok(JsonRes(json!({ "organization_id": org_id })))
}

// استخدام عضوية المنشأة الحالية (يُستدعى من وحدات أخرى)
pub(crate) async fn org_context(state: &SharedState, headers: &HeaderMap) -> AppResult<(crate::security::SessionUser, crate::security::OrgContext)> {
    let user = require_user(&state.db, headers).await?;
    let ctx = require_org_member(&state.db, &user, headers).await?;
    Ok((user, ctx))
}

// سياق محرر المنشأة (OWNER/ADMIN/MANAGER) — لوظائف وطلبيات التعديلات الإدارية
pub(crate) async fn org_editor_context(state: &SharedState, headers: &HeaderMap) -> AppResult<(crate::security::SessionUser, crate::security::OrgContext)> {
    let user = require_user(&state.db, headers).await?;
    let ctx = crate::security::require_org_editor(&state.db, &user, headers).await?;
    Ok((user, ctx))
}

// تحقق CSRF عام للطلبات المحمية
pub(crate) fn guard(method: &axum::http::Method, path: &str, headers: &HeaderMap) -> AppResult<()> {
    assert_csrf(method, path, headers)
}

// منع التحذير عن استيراد غير مستخدم
pub(crate) fn _unused_parse_cookie(h: &HeaderMap) -> Option<String> {
    parse_cookie(h, SESSION_COOKIE)
}
