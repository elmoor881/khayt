// وحدة الوظائف (4.1) + التقديمات: دورة Draft→Published→Applications→Reviewing→Accepted→Closed
use axum::extract::{Path, State, Json};
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json as JsonRes, Router};
use serde_json::{json, Value};

use crate::error::{AppError, AppResult};
use crate::modules::auth::{guard, org_context};
use crate::modules::credit_engine::assert_plan_limit;
use crate::security::require_user;
use crate::state::SharedState;

pub fn router() -> Router<SharedState> {
    Router::new()
        .route("/jobs", get(list_public).post(create))
        .route("/jobs/{id}", get(detail))
        .route("/jobs/{id}/publish", post(publish))
        .route("/jobs/{id}/close", post(close))
        .route("/jobs/{id}/applications", get(applications).post(apply))
        .route("/jobs/{id}/applications/{app_id}", axum::routing::put(decide_application))
        .route("/worker/applications", get(my_applications))
}

async fn list_public(State(state): State<SharedState>) -> AppResult<JsonRes<Value>> {
    let rows: Vec<(uuid::Uuid, String, String, i32, Option<f64>, Option<String>, Option<String>, String)> = sqlx::query_as(
        "SELECT j.id, j.title, o.name, j.headcount, j.wage, j.employment_type::text, g.name_ar, j.status::text
         FROM jobs j JOIN organizations o ON o.id = j.organization_id
         LEFT JOIN governorates g ON g.id = j.governorate_id
         WHERE j.status IN ('PUBLISHED','REVIEWING','ACCEPTED')
         ORDER BY j.created_at DESC LIMIT 100",
    ).fetch_all(&state.db).await?;
    let jobs: Vec<Value> = rows.into_iter().map(|(id, title, org, hc, wage, etype, gov, status)| json!({
        "id": id, "title": title, "organization": { "name": org }, "headcount": hc,
        "wage": wage, "employment_type": etype, "governorate": gov, "status": status,
    })).collect();
    Ok(JsonRes(json!({ "jobs": jobs })))
}

async fn create(State(state): State<SharedState>, headers: HeaderMap, Json(body): Json<Value>) -> AppResult<Response> {
    guard(&axum::http::Method::POST, "/api/v1/jobs", &headers)?;
    let (user, ctx) = org_context(&state, &headers).await?;
    if !["OWNER", "ADMIN", "MANAGER"].contains(&ctx.role.as_str()) {
        return Err(AppError::Forbidden("نشر الوظائف يتطلب صلاحية إدارية.".into()));
    }
    assert_plan_limit(&state.db, ctx.org_id, "active_jobs").await?;
    let title = body.get("title").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
    let employment_type = body.get("employment_type").and_then(|v| v.as_str()).unwrap_or("");
    if title.len() < 5 {
        return Err(AppError::Unprocessable("المسمى الوظيفي مطلوب (5 أحرف على الأقل).".into()));
    }
    if !["FULL_TIME", "PART_TIME", "DAILY", "PIECE", "TEMPORARY", "SEASONAL"].contains(&employment_type) {
        return Err(AppError::Unprocessable("نوع الدوام غير صالح.".into()));
    }
    let id = uuid::Uuid::new_v4();
    let status = if body.get("status").and_then(|v| v.as_str()) == Some("PUBLISHED") { "PUBLISHED" } else { "DRAFT" };
    let skills = body.get("skills").map(|s| match s.as_str() {
        Some(t) => Some(t.to_string()),
        None => serde_json::to_string(s).ok(),
    }).flatten();
    let headcount = body.get("headcount").and_then(|v| v.as_i64()).unwrap_or(1) as i32;
    let specialty_id = body.get("specialty_id").and_then(|v| v.as_i64()).map(|v| v as i32);
    let governorate_id = body.get("governorate_id").and_then(|v| v.as_i64()).map(|v| v as i32);
    let experience_required = body.get("experience_required").and_then(|v| v.as_i64()).unwrap_or(0) as i32;
    let wage = body.get("wage").and_then(|v| v.as_f64());
    let wage_type = body.get("wage_type").and_then(|v| v.as_str());
    let hours_per_day = body.get("hours_per_day").and_then(|v| v.as_f64());
    let start_date = body.get("start_date").and_then(|v| v.as_str());
    let conditions = body.get("conditions").and_then(|v| v.as_str());

    sqlx::query(
        "INSERT INTO jobs (id, organization_id, title, specialty_id, skills, employment_type, headcount, governorate_id, city,
            experience_required, wage, wage_type, hours_per_day, start_date, conditions, status, views_count, applications_count, is_demo, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::text::date, $15, $16, 0, 0, false, now(), now())",
    )
    .bind(id).bind(ctx.org_id).bind(&title)
    .bind(specialty_id).bind(skills).bind(employment_type).bind(headcount)
    .bind(governorate_id)
    .bind(body.get("city").and_then(|v| v.as_str()))
    .bind(experience_required).bind(wage).bind(wage_type)
    .bind(hours_per_day).bind(start_date).bind(conditions)
    .bind(status)
    .execute(&state.db).await?;
    let _ = user;
    Ok((StatusCode::CREATED, JsonRes(json!({ "job": { "id": id, "status": status } }))).into_response())
}

async fn detail(State(state): State<SharedState>, Path(id): Path<uuid::Uuid>) -> AppResult<JsonRes<Value>> {
    let r: Option<(uuid::Uuid, String, uuid::Uuid, String, i32, Option<f64>, Option<String>, Option<String>, Option<String>, Option<String>, i32, i32, String)> =
        sqlx::query_as(
            "SELECT j.id, j.title, j.organization_id, o.name, j.headcount, j.wage, j.employment_type::text, g.name_ar, j.city, j.conditions, j.applications_count, j.views_count, j.status::text
             FROM jobs j JOIN organizations o ON o.id = j.organization_id
             LEFT JOIN governorates g ON g.id = j.governorate_id WHERE j.id = $1",
        ).bind(id).fetch_optional(&state.db).await?;
    let (jid, title, org_id, org_name, hc, wage, etype, gov, city, conditions, apps, views, status) =
        r.ok_or_else(|| AppError::NotFound("الوظيفة غير موجودة.".into()))?;
    sqlx::query("UPDATE jobs SET views_count = views_count + 1 WHERE id = $1").bind(jid).execute(&state.db).await?;
    Ok(JsonRes(json!({ "job": {
        "id": jid, "title": title, "organization": { "id": org_id, "name": org_name },
        "headcount": hc, "wage": wage, "employment_type": etype, "governorate": gov, "city": city,
        "conditions": conditions, "applications_count": apps, "views_count": views, "status": status,
    }})))
}

async fn publish(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::POST, &format!("/api/v1/jobs/{id}/publish"), &headers)?;
    let (_u, ctx) = org_context(&state, &headers).await?;
    let n = sqlx::query("UPDATE jobs SET status = 'PUBLISHED', updated_at = now() WHERE id = $1 AND organization_id = $2 AND status = 'DRAFT'")
        .bind(id).bind(ctx.org_id).execute(&state.db).await?;
    if n.rows_affected() == 0 {
        return Err(AppError::Forbidden("النشر متاح من المسودة فقط وضمن منشأتك.".into()));
    }
    Ok(JsonRes(json!({ "status": "PUBLISHED" })))
}

async fn close(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::POST, &format!("/api/v1/jobs/{id}/close"), &headers)?;
    let (_u, ctx) = org_context(&state, &headers).await?;
    let n = sqlx::query("UPDATE jobs SET status = 'CLOSED', closed_at = now(), updated_at = now() WHERE id = $1 AND organization_id = $2")
        .bind(id).bind(ctx.org_id).execute(&state.db).await?;
    if n.rows_affected() == 0 {
        return Err(AppError::NotFound("الوظيفة غير موجودة ضمن منشأتك.".into()));
    }
    Ok(JsonRes(json!({ "status": "CLOSED" })))
}

async fn apply(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>, Json(body): Json<Value>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::POST, &format!("/api/v1/jobs/{id}/applications"), &headers)?;
    let user = require_user(&state.db, &headers).await?;
    if user.user_type != "WORKER" {
        return Err(AppError::Forbidden("التقديم متاح لحسابات العمال.".into()));
    }
    let job: Option<(uuid::Uuid, String)> = sqlx::query_as("SELECT organization_id, status FROM jobs WHERE id = $1")
        .bind(id).fetch_optional(&state.db).await?;
    let (_org, status) = job.ok_or_else(|| AppError::NotFound("الوظيفة غير موجودة.".into()))?;
    if status != "PUBLISHED" {
        return Err(AppError::Forbidden("التقديم متاح للوظائف المنشورة فقط.".into()));
    }
    let app_id = uuid::Uuid::new_v4();
    sqlx::query(
        "INSERT INTO job_applications (id, job_id, worker_user_id, status, cover_note, expected_wage, created_at, updated_at)
         VALUES ($1, $2, $3, 'SENT', $4, $5, now(), now())
         ON CONFLICT (job_id, worker_user_id) DO NOTHING",
    ).bind(app_id).bind(id).bind(user.id)
     .bind(body.get("cover_note").and_then(|v| v.as_str()))
     .bind(body.get("expected_wage").and_then(|v| v.as_f64()))
     .execute(&state.db).await?;
    sqlx::query("UPDATE jobs SET applications_count = applications_count + 1 WHERE id = $1").bind(id).execute(&state.db).await?;
    Ok(JsonRes(json!({ "application": { "id": app_id, "status": "SENT" } })))
}

async fn applications(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>) -> AppResult<JsonRes<Value>> {
    let (_u, ctx) = org_context(&state, &headers).await?;
    let owner: Option<(uuid::Uuid, String)> = sqlx::query_as("SELECT organization_id, status FROM jobs WHERE id = $1")
        .bind(id).fetch_optional(&state.db).await?;
    let (org_id, status) = owner.ok_or_else(|| AppError::NotFound("الوظيفة غير موجودة.".into()))?;
    if org_id != ctx.org_id {
        return Err(AppError::Forbidden("الوظيفة ليست ضمن منشأتك.".into()));
    }
    if status == "PUBLISHED" {
        sqlx::query("UPDATE jobs SET status = 'REVIEWING', updated_at = now() WHERE id = $1").bind(id).execute(&state.db).await?;
    }
    let rows: Vec<(uuid::Uuid, uuid::Uuid, String, Option<String>, String)> = sqlx::query_as(
        "SELECT a.id, a.worker_user_id, u.full_name, a.cover_note, a.status::text
         FROM job_applications a JOIN users u ON u.id = a.worker_user_id WHERE a.job_id = $1",
    ).bind(id).fetch_all(&state.db).await?;
    let apps: Vec<Value> = rows.into_iter().map(|(aid, w, name, note, st)| json!({
        "id": aid, "worker_user_id": w, "full_name": name, "cover_note": note, "status": st,
    })).collect();
    Ok(JsonRes(json!({ "applications": apps })))
}

async fn decide_application(State(state): State<SharedState>, headers: HeaderMap, Path((_job_id, app_id)): Path<(uuid::Uuid, uuid::Uuid)>, Json(body): Json<Value>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::PUT, "/api/v1/jobs", &headers)?;
    let (_u, ctx) = org_context(&state, &headers).await?;
    let status = body.get("status").and_then(|v| v.as_str()).unwrap_or("");
    if !["VIEWED", "SHORTLISTED", "ACCEPTED", "REJECTED"].contains(&status) {
        return Err(AppError::Unprocessable("حالة التقديم غير صالحة.".into()));
    }
    let n = sqlx::query(
        "UPDATE job_applications a SET status = $1, updated_at = now()
         FROM jobs j WHERE a.id = $2 AND j.id = a.job_id AND j.organization_id = $3",
    ).bind(status).bind(app_id).bind(ctx.org_id).execute(&state.db).await?;
    if n.rows_affected() == 0 {
        return Err(AppError::NotFound("التقديم غير موجود ضمن منشأتك.".into()));
    }
    if status == "ACCEPTED" {
        sqlx::query("UPDATE jobs SET status = 'ACCEPTED', updated_at = now() WHERE id = (SELECT job_id FROM job_applications WHERE id = $1)")
            .bind(app_id).execute(&state.db).await?;
    }
    Ok(JsonRes(json!({ "status": status })))
}

async fn my_applications(State(state): State<SharedState>, headers: HeaderMap) -> AppResult<JsonRes<Value>> {
    let user = require_user(&state.db, &headers).await?;
    let rows: Vec<(uuid::Uuid, String, String)> = sqlx::query_as(
        "SELECT a.id, j.title, a.status::text
         FROM job_applications a JOIN jobs j ON j.id = a.job_id
         WHERE a.worker_user_id = $1 ORDER BY a.created_at DESC",
    ).bind(user.id).fetch_all(&state.db).await?;
    let apps: Vec<Value> = rows.into_iter().map(|(id, title, status)| json!({
        "id": id, "title": title, "status": status,
    })).collect();
    Ok(JsonRes(json!({ "applications": apps })))
}
