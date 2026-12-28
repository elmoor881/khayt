// وحدة المنشآت (3.2/3.5): إنشاء + عضويات + تعدد المنشآت
use axum::extract::{Path, Query, State, Json};
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json as JsonRes, Router};
use serde_json::{json, Value};

use crate::error::{AppError, AppResult};
use crate::modules::auth::{guard, org_context};
use crate::security::require_user;
use crate::state::SharedState;

pub fn router() -> Router<SharedState> {
    Router::new()
        .route("/organizations", post(create).get(mine))
        .route("/organizations/{id}", get(public_profile).put(crate::modules::completion::update_org))
        .route("/organizations/{id}/members", get(members).post(add_member))
        .route("/factories", get(factories))
}

async fn create(State(state): State<SharedState>, headers: HeaderMap, Json(body): Json<Value>) -> AppResult<Response> {
    guard(&axum::http::Method::POST, "/api/v1/organizations", &headers)?;
    let user = require_user(&state.db, &headers).await?;
    if user.user_type != "EMPLOYER" && user.user_type != "SERVICE_PROVIDER" {
        return Err(AppError::Forbidden("إنشاء المنشآت متاح لأصحاب الأعمال ومقدمي الخدمات.".into()));
    }
    let name = body.get("name").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
    let org_type = body.get("org_type").and_then(|v| v.as_str()).unwrap_or("");
    if name.len() < 3 {
        return Err(AppError::Unprocessable("اسم المنشأة مطلوب (3 أحرف على الأقل).".into()));
    }
    if !["FACTORY", "WORKSHOP", "BRAND", "SERVICE_PROVIDER"].contains(&org_type) {
        return Err(AppError::Unprocessable("نوع المنشأة غير صالح.".into()));
    }

    let org_id = uuid::Uuid::new_v4();
    let gov: Option<i32> = body.get("governorate_id").and_then(|v| v.as_i64()).map(|v| v as i32);
    // معاملة واحدة ذرية: لا منشأة ناقصة العضوية/الباقة/المحفظة إن فشل جزء (قاعدة 5.14)
    let mut tx = state.db.begin().await?;
    sqlx::query(
        "INSERT INTO organizations (id, name, org_type, description, governorate_id, city, contact_phone, status, verification_status, profile_level, is_demo, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'ACTIVE', 'PENDING', 'BASIC', false, now(), now())",
    )
    .bind(org_id).bind(&name).bind(org_type)
    .bind(body.get("description").and_then(|v| v.as_str()))
    .bind(gov)
    .bind(body.get("city").and_then(|v| v.as_str()))
    .bind(body.get("contact_phone").and_then(|v| v.as_str()).unwrap_or(&user.phone))
    .execute(&mut *tx).await?;

    // المالك عضو بصلاحية مراسلة
    sqlx::query(
        "INSERT INTO organization_members (id, organization_id, user_id, role, can_message, status, created_at)
         VALUES ($1, $2, $3, 'OWNER', true, 'ACTIVE', now())",
    ).bind(uuid::Uuid::new_v4()).bind(org_id).bind(user.id).execute(&mut *tx).await?;

    if org_type == "WORKSHOP" {
        sqlx::query(
            "INSERT INTO workshops (id, organization_id, governorate_id, city, accepting_orders, is_demo, created_at, updated_at)
             VALUES ($1, $2, $3, $4, true, false, now(), now())",
        ).bind(uuid::Uuid::new_v4()).bind(org_id).bind(gov)
         .bind(body.get("city").and_then(|v| v.as_str()))
         .execute(&mut *tx).await?;
    }

    // Starter (الباقة المجانية) — لا توجد منشأة بلا باقة فعالة (5.14)
    let starter: Option<(uuid::Uuid, i32, i32)> = sqlx::query_as(
        "SELECT id, included_messages, unique_worker_limit FROM message_plans WHERE code = 'STARTER' AND active = true",
    ).fetch_optional(&mut *tx).await?;
    if let Some((plan_id, included, worker_limit)) = starter {
        let sub_id = uuid::Uuid::new_v4();
        sqlx::query(
            "INSERT INTO subscriptions (id, organization_id, plan_id, status, started_at, current_period_start, current_period_end, renewal_mode, created_at, updated_at)
             VALUES ($1, $2, $3, 'ACTIVE', now(), now(), now() + interval '30 days', 'MANUAL', now(), now())",
        ).bind(sub_id).bind(org_id).bind(plan_id).execute(&mut *tx).await?;
        sqlx::query(
            "INSERT INTO message_entitlements (id, subscription_id, organization_id, allocated_messages, used_messages, unique_worker_limit, created_at)
             VALUES ($1, $2, $3, $4, 0, $5, now())",
        ).bind(uuid::Uuid::new_v4()).bind(sub_id).bind(org_id).bind(included).bind(worker_limit)
         .execute(&mut *tx).await?;
    }
    sqlx::query("INSERT INTO reserve_wallets (id, organization_id, balance, updated_at) VALUES ($1, $2, 0, now())")
        .bind(uuid::Uuid::new_v4()).bind(org_id).execute(&mut *tx).await?;
    tx.commit().await?;

    Ok((StatusCode::CREATED, JsonRes(json!({ "organization": { "id": org_id, "name": name, "org_type": org_type } }))).into_response())
}

async fn mine(State(state): State<SharedState>, headers: HeaderMap) -> AppResult<JsonRes<Value>> {
    let user = require_user(&state.db, &headers).await?;
    let rows: Vec<(uuid::Uuid, String, String, String, bool)> = sqlx::query_as(
        "SELECT m.organization_id, o.name, o.org_type::text, m.role, m.can_message
         FROM organization_members m JOIN organizations o ON o.id = m.organization_id
         WHERE m.user_id = $1 AND m.status = 'ACTIVE'",
    ).bind(user.id).fetch_all(&state.db).await?;
    let ms: Vec<Value> = rows.into_iter().map(|(id, name, t, role, can)| json!({
        "organization_id": id, "org_name": name, "org_type": t, "role": role, "can_message": can,
    })).collect();
    Ok(JsonRes(json!({ "memberships": ms, "active_org_id": user.active_org_id })))
}

async fn public_profile(State(state): State<SharedState>, Path(id): Path<uuid::Uuid>) -> AppResult<JsonRes<Value>> {
    let row: Option<(String, String, Option<String>, Option<String>, String, String, f64, i32)> = sqlx::query_as(
        "SELECT name, org_type::text, description, city, verification_status::text, profile_level::text, rating_avg, rating_count
         FROM organizations WHERE id = $1 AND status = 'ACTIVE'",
    ).bind(id).fetch_optional(&state.db).await?;
    let (name, t, desc, city, verif, level, rating, rating_count) =
        row.ok_or_else(|| AppError::NotFound("المنشأة غير موجودة.".into()))?;
    Ok(JsonRes(json!({ "organization": {
        "id": id, "name": name, "org_type": t, "description": desc, "city": city,
        "verification_status": verif, "profile_level": level,
        "rating_avg": rating, "rating_count": rating_count,
    }})))
}

async fn members(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>) -> AppResult<JsonRes<Value>> {
    let (_u, ctx) = org_context(&state, &headers).await?;
    if ctx.org_id != id {
        return Err(AppError::Forbidden("المنشأة ليست ضمن سياقك.".into()));
    }
    let rows: Vec<(uuid::Uuid, String, String, String, bool)> = sqlx::query_as(
        "SELECT m.user_id, u.full_name, u.phone, m.role, m.can_message
         FROM organization_members m JOIN users u ON u.id = m.user_id
         WHERE m.organization_id = $1 AND m.status = 'ACTIVE'",
    ).bind(id).fetch_all(&state.db).await?;
    let ms: Vec<Value> = rows.into_iter().map(|(uid, name, phone, role, can)| json!({
        "user_id": uid, "full_name": name, "phone": phone, "role": role, "can_message": can,
    })).collect();
    Ok(JsonRes(json!({ "members": ms })))
}

async fn add_member(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>, Json(body): Json<Value>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::POST, &format!("/api/v1/organizations/{id}/members"), &headers)?;
    let user = require_user(&state.db, &headers).await?;
    let (_u, ctx) = org_context(&state, &headers).await?;
    if ctx.org_id != id || !["OWNER", "ADMIN"].contains(&ctx.role.as_str()) {
        return Err(AppError::Forbidden("إضافة الأعضاء تتطلب صلاحية مالك أو مدير.".into()));
    }
    // حد أعضاء الباقة (5.2)
    let limit: Option<(i32,)> = sqlx::query_as(
        "SELECT p.member_limit FROM subscriptions s JOIN message_plans p ON p.id = s.plan_id
         WHERE s.organization_id = $1 AND s.status IN ('ACTIVE','TRIAL') ORDER BY s.created_at DESC LIMIT 1",
    ).bind(id).fetch_optional(&state.db).await?;
    let member_limit = limit.map(|r| r.0).unwrap_or(1);
    let count: (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM organization_members WHERE organization_id = $1 AND status = 'ACTIVE'",
    ).bind(id).fetch_one(&state.db).await?;
    if count.0 >= member_limit as i64 {
        return Err(AppError::Forbidden(format!("حد أعضاء المنشأة في باقتك ({member_limit}) مستنفد — رقّ الباقة.")));
    }
    let phone = crate::security::normalize_egypt_phone(body.get("phone").and_then(|v| v.as_str()).unwrap_or(""))
        .ok_or_else(|| AppError::Unprocessable("رقم الهاتف غير صالح — أدخل موبايل مصري مثل 01012345678.".into()))?;
    let role = body.get("role").and_then(|v| v.as_str()).unwrap_or("MEMBER");
    if !["ADMIN", "MANAGER", "MEMBER"].contains(&role) {
        return Err(AppError::Unprocessable("الدور غير صالح.".into()));
    }
    let target: Option<(uuid::Uuid,)> = sqlx::query_as("SELECT id FROM users WHERE phone = $1")
        .bind(&phone).fetch_optional(&state.db).await?;
    let target_id = target.map(|r| r.0).ok_or_else(|| AppError::NotFound("لا يوجد مستخدم بهذا الرقم.".into()))?;
    let can_message = role != "MEMBER";
    sqlx::query(
        "INSERT INTO organization_members (id, organization_id, user_id, role, can_message, status, created_at)
         VALUES ($1, $2, $3, $4, $5, 'ACTIVE', now())
         ON CONFLICT (organization_id, user_id) DO UPDATE SET status = 'ACTIVE', role = EXCLUDED.role, can_message = EXCLUDED.can_message",
    ).bind(uuid::Uuid::new_v4()).bind(id).bind(target_id).bind(role).bind(can_message)
     .execute(&state.db).await?;
    let _ = user;
    Ok(JsonRes(json!({ "added": true, "role": role, "can_message": can_message })))
}

async fn factories(State(state): State<SharedState>, Query(q): Query<Value>) -> AppResult<JsonRes<Value>> {
    let (page, limit, offset) = crate::modules::completion::page_params(&q, 20, 100);
    let rows: Vec<(uuid::Uuid, String, String, Option<String>, Option<String>, String, String, f64, i32, Option<String>, bool)> = sqlx::query_as(
        "SELECT o.id, o.name, o.org_type::text, o.description, o.city, o.profile_level::text, o.verification_status::text,
                o.rating_avg, o.rating_count, g.name_ar AS governorate, o.is_demo
         FROM organizations o LEFT JOIN governorates g ON g.id = o.governorate_id
         WHERE o.org_type IN ('FACTORY','BRAND') AND o.status = 'ACTIVE'
         ORDER BY o.verification_status = 'APPROVED' DESC, o.rating_avg DESC
         LIMIT $1 OFFSET $2",
    ).bind(limit).bind(offset).fetch_all(&state.db).await?;
    let total: (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM organizations WHERE org_type IN ('FACTORY','BRAND') AND status = 'ACTIVE'",
    ).fetch_one(&state.db).await?;
    let orgs: Vec<Value> = rows.into_iter().map(|(id, name, t, desc, city, level, verif, rating, rc, gov, is_demo)| json!({
        "id": id, "name": name, "org_type": t, "description": desc, "city": city,
        "profile_level": level, "verification_status": verif,
        "rating_avg": rating, "rating_count": rc, "governorate": gov, "is_demo": is_demo,
    })).collect();
    Ok(JsonRes(json!({ "organizations": orgs, "page": page, "limit": limit, "total": total.0 })))
}
