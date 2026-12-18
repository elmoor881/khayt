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
    require_org_member, require_user, resolve_user, cookie_header, set_cookie_header,
    switch_session_org,
    verify_password, SESSION_COOKIE, CSRF_COOKIE,
};
use crate::state::SharedState;

pub fn router() -> Router<SharedState> {
    Router::new()
        .route("/auth/register", post(register))
        .route("/auth/login", post(login))
        .route("/auth/logout", post(logout))
        .route("/auth/me", axum::routing::get(me))
        .route("/auth/switch-org", post(switch_org))
}

fn json_from_headers_bad() -> AppError {
    AppError::BadRequest("طلب غير صالح.".into())
}

async fn register(State(state): State<SharedState>, headers: HeaderMap, Json(body): Json<Value>) -> AppResult<Response> {
    // Rate limit بسيط على التسجيل
    rate_limit("register").map_err(|e| e)?;
    assert_csrf(&axum::http::Method::POST, "/api/v1/auth/register", &headers)?;
    let email = body.get("email").and_then(|v| v.as_str()).unwrap_or("").trim().to_lowercase();
    let full_name = body.get("full_name").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
    let user_type = body.get("user_type").and_then(|v| v.as_str()).unwrap_or("");
    let password = body.get("password").and_then(|v| v.as_str()).unwrap_or("");
    let phone = body.get("phone").and_then(|v| v.as_str()).map(|s| s.trim().to_string());

    if !email.contains('@') || email.len() < 5 {
        return Err(AppError::Unprocessable("البريد الإلكتروني غير صالح.".into()));
    }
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
        sqlx::query_as("SELECT id FROM users WHERE email = $1").bind(&email).fetch_optional(&state.db).await?;
    if exists.is_some() {
        return Err(AppError::Conflict("هذا البريد مسجل بالفعل.".into()));
    }

    let hash = hash_password(password)?;
    let id = uuid::Uuid::new_v4();
    sqlx::query(
        "INSERT INTO users (id, email, phone, password_hash, full_name, user_type, status, is_demo, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, 'ACTIVE', false, now(), now())",
    )
    .bind(id).bind(&email).bind(phone).bind(&hash).bind(&full_name).bind(user_type)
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
    let mut res = (StatusCode::CREATED, JsonRes(json!({
        "user": { "id": id, "email": email, "full_name": full_name, "user_type": user_type },
        "csrf_token": session.csrf,
    }))).into_response();
    res.headers_mut().append("set-cookie", set_cookie_header(SESSION_COOKIE, &session.token, 14).parse().unwrap());
    res.headers_mut().append("set-cookie", cookie_header(CSRF_COOKIE, &session.csrf, 14, false).parse().unwrap());
    let _ = json_from_headers_bad; // توازن الاستيراد
    Ok(res)
}

async fn login(State(state): State<SharedState>, headers: HeaderMap, Json(body): Json<Value>) -> AppResult<Response> {
    rate_limit("login")?;
    assert_csrf(&axum::http::Method::POST, "/api/v1/auth/login", &headers)?;
    let email = body.get("email").and_then(|v| v.as_str()).unwrap_or("").trim().to_lowercase();
    let password = body.get("password").and_then(|v| v.as_str()).unwrap_or("");
    if email.is_empty() || password.is_empty() {
        return Err(AppError::BadRequest("البريد وكلمة المرور مطلوبان.".into()));
    }
    let row: Option<(uuid::Uuid, String, String, String, String)> = sqlx::query_as(
        "SELECT id, password_hash, full_name, user_type::text, status::text FROM users WHERE email = $1",
    ).bind(&email).fetch_optional(&state.db).await?;
    let (id, hash, full_name, user_type, status) = match row {
        Some(r) => r,
        None => return Err(AppError::Unauthorized("بيانات الدخول غير صحيحة.".into())),
    };
    if status == "SUSPENDED" {
        return Err(crate::error::account_suspended());
    }
    if !verify_password(password, &hash) {
        return Err(AppError::Unauthorized("بيانات الدخول غير صحيحة.".into()));
    }
    let org: Option<(uuid::Uuid,)> = sqlx::query_as(
        "SELECT organization_id FROM organization_members WHERE user_id = $1 AND status = 'ACTIVE' ORDER BY created_at ASC LIMIT 1",
    ).bind(id).fetch_optional(&state.db).await?;

    let session = create_session(&state.db, id, org.map(|r| r.0)).await?;
    let mut res = (StatusCode::OK, JsonRes(json!({
        "user": { "id": id, "email": email, "full_name": full_name, "user_type": user_type },
        "csrf_token": session.csrf,
    }))).into_response();
    res.headers_mut().append("set-cookie", set_cookie_header(SESSION_COOKIE, &session.token, 14).parse().unwrap());
    res.headers_mut().append("set-cookie", cookie_header(CSRF_COOKIE, &session.csrf, 14, false).parse().unwrap());
    Ok(res)
}

async fn logout(State(state): State<SharedState>, headers: HeaderMap) -> AppResult<Response> {
    destroy_session(&state.db, &headers).await?;
    let mut res = (StatusCode::OK, JsonRes(json!({ "ok": true }))).into_response();
    res.headers_mut().append("set-cookie", format!("{SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0").parse().unwrap());
    res.headers_mut().append("set-cookie", format!("{CSRF_COOKIE}=; Path=/; SameSite=Lax; Max-Age=0").parse().unwrap());
    Ok(res)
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
                "id": u.id, "email": u.email, "full_name": u.full_name,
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

// تحقق CSRF عام للطلبات المحمية
pub(crate) fn guard(method: &axum::http::Method, path: &str, headers: &HeaderMap) -> AppResult<()> {
    assert_csrf(method, path, headers)
}

// منع التحذير عن استيراد غير مستخدم
pub(crate) fn _unused_parse_cookie(h: &HeaderMap) -> Option<String> {
    parse_cookie(h, SESSION_COOKIE)
}
