// وحدة التقييمات (4.6) — مسموحة فقط بعد تعامل موثق ومكتمل
use axum::extract::{Path, State, Json};
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json as JsonRes, Router};
use serde_json::{json, Value};

use crate::error::{AppError, AppResult};
use crate::modules::auth::guard;
use crate::modules::notifications::notify;
use crate::security::require_user;
use crate::state::SharedState;

pub fn router() -> Router<SharedState> {
    Router::new()
        .route("/reviews", post(create))
        .route("/reviews/worker/{id}", get(worker_reviews))
        .route("/reviews/organization/{id}", get(org_reviews))
}

fn score(body: &Value, key: &str) -> AppResult<i32> {
    let v = body.get(key).and_then(|v| v.as_i64()).unwrap_or(0);
    if (1..=5).contains(&v) {
        Ok(v as i32)
    } else {
        Err(AppError::Unprocessable(format!("درجة {key} يجب أن تكون بين 1 و 5.")))
    }
}

async fn create(State(state): State<SharedState>, headers: HeaderMap, Json(body): Json<Value>) -> AppResult<Response> {
    guard(&axum::http::Method::POST, "/api/v1/reviews", &headers)?;
    let user = require_user(&state.db, &headers).await?;
    let (q, c, cm, s, r) = (
        score(&body, "quality_score")?,
        score(&body, "commitment_score")?,
        score(&body, "communication_score")?,
        score(&body, "skill_score")?,
        score(&body, "respect_score")?,
    );
    let overall = ((q + c + cm + s + r) as f64) / 5.0;

    let agreement_id: Option<uuid::Uuid> = body.get("agreement_id").and_then(|v| v.as_str()).and_then(|s| s.parse().ok());
    let job_id: Option<uuid::Uuid> = body.get("job_id").and_then(|v| v.as_str()).and_then(|s| s.parse().ok());
    if agreement_id.is_none() && job_id.is_none() {
        return Err(AppError::BadRequest("التقييم يتطلب اتفاقية أو وظيفة مكتملة موثقة.".into()));
    }

    if let Some(agr_id) = agreement_id {
        // تقييم مصنع ↔ ورشة بعد اكتمال موثق فقط
        let agr: Option<(uuid::Uuid, uuid::Uuid, String)> = sqlx::query_as(
            "SELECT factory_organization_id, workshop_organization_id, status::text FROM production_agreements WHERE id = $1",
        ).bind(agr_id).fetch_optional(&state.db).await?;
        let (factory_org, workshop_org, status) = agr.ok_or_else(|| AppError::NotFound("الاتفاقية غير موجودة.".into()))?;
        if status != "COMPLETED" {
            return Err(AppError::Forbidden("التقييم متاح فقط بعد تعامل موثق ومكتمل (4.6).".into()));
        }
        let my_orgs: Vec<(uuid::Uuid,)> = sqlx::query_as(
            "SELECT organization_id FROM organization_members WHERE user_id = $1 AND status = 'ACTIVE'",
        ).bind(user.id).fetch_all(&state.db).await?;
        let mine: Vec<uuid::Uuid> = my_orgs.into_iter().map(|r| r.0).collect();
        // منع التقييم الذاتي: حساب عضو في المنشأتين معاً (مصنع وورشة الاتفاقية)
        if mine.contains(&factory_org) && mine.contains(&workshop_org) {
            return Err(AppError::Unprocessable("لا يمكن تقييم تعامل طرفه واحد — حسابك عضو في منشأتي الاتفاقية (تقييم ذاتي).".into()));
        }
        let (direction, reviewee_org) = if mine.contains(&factory_org) {
            ("FACTORY_TO_WORKSHOP", workshop_org)
        } else if mine.contains(&workshop_org) {
            ("WORKSHOP_TO_FACTORY", factory_org)
        } else {
            return Err(AppError::Forbidden("الاتفاقية ليست ضمن منشأتك.".into()));
        };
        let dup: Option<(uuid::Uuid,)> = sqlx::query_as("SELECT id FROM reviews WHERE agreement_id = $1 AND direction = $2")
            .bind(agr_id).bind(direction).fetch_optional(&state.db).await?;
        if dup.is_some() {
            return Err(AppError::Conflict("تم تقييم هذه الاتفاقية من جهتك بالفعل.".into()));
        }
        let id = uuid::Uuid::new_v4();
        sqlx::query(
            "INSERT INTO reviews (id, agreement_id, reviewer_user_id, reviewee_organization_id, direction,
                quality_score, commitment_score, communication_score, skill_score, respect_score, overall, comment, status, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'PUBLISHED', now())",
        )
        .bind(id).bind(agr_id).bind(user.id).bind(reviewee_org).bind(direction)
        .bind(q).bind(c).bind(cm).bind(s).bind(r).bind(overall)
        .bind(body.get("comment").and_then(|v| v.as_str()))
        .execute(&state.db).await?;
        // إعادة حساب متوسط الطرف
        sqlx::query(
            "UPDATE organizations SET rating_avg = COALESCE((SELECT AVG(overall) FROM reviews WHERE reviewee_organization_id = $1 AND status = 'PUBLISHED'), 0),
             rating_count = (SELECT COUNT(*) FROM reviews WHERE reviewee_organization_id = $1 AND status = 'PUBLISHED') WHERE id = $1",
        ).bind(reviewee_org).execute(&state.db).await?;
        notify(&state.db, user.id, "REVIEW_RECEIVED", "تقييم مسجل", "شكراً لتقييمك الموثق.").await;
        return Ok((StatusCode::CREATED, JsonRes(json!({ "review": { "id": id, "overall": overall } }))).into_response());
    }

    // تقييم عامل بعد تعيين مقبول موثق
    let job = job_id.unwrap();
    let job_row: Option<(uuid::Uuid, String)> = sqlx::query_as("SELECT organization_id, status FROM jobs WHERE id = $1")
        .bind(job).fetch_optional(&state.db).await?;
    let (org_id, status) = job_row.ok_or_else(|| AppError::NotFound("الوظيفة غير موجودة.".into()))?;
    if status != "ACCEPTED" && status != "CLOSED" {
        return Err(AppError::Forbidden("تقييم العامل متاح بعد قبول موثق.".into()));
    }
    let my_orgs: Vec<(uuid::Uuid,)> = sqlx::query_as(
        "SELECT organization_id FROM organization_members WHERE user_id = $1 AND status = 'ACTIVE'",
    ).bind(user.id).fetch_all(&state.db).await?;
    if !my_orgs.iter().any(|r| r.0 == org_id) {
        return Err(AppError::Forbidden("الوظيفة ليست ضمن منشأتك.".into()));
    }
    let accepted: Option<(uuid::Uuid,)> = sqlx::query_as(
        "SELECT worker_user_id FROM job_applications WHERE job_id = $1 AND status = 'ACCEPTED'",
    ).bind(job).fetch_optional(&state.db).await?;
    let worker = accepted.map(|r| r.0).ok_or_else(|| AppError::NotFound("لا تعيين مقبول موثق.".into()))?;
    let dup: Option<(uuid::Uuid,)> = sqlx::query_as("SELECT id FROM reviews WHERE job_id = $1 AND direction = 'EMPLOYER_TO_WORKER'")
        .bind(job).fetch_optional(&state.db).await?;
    if dup.is_some() {
        return Err(AppError::Conflict("تم تقييم هذه الوظيفة بالفعل.".into()));
    }
    let id = uuid::Uuid::new_v4();
    sqlx::query(
        "INSERT INTO reviews (id, job_id, reviewer_user_id, reviewee_worker_id, direction,
            quality_score, commitment_score, communication_score, skill_score, respect_score, overall, comment, status, created_at)
         VALUES ($1, $2, $3, $4, 'EMPLOYER_TO_WORKER', $5, $6, $7, $8, $9, $10, $11, 'PUBLISHED', now())",
    )
    .bind(id).bind(job).bind(user.id).bind(worker)
    .bind(q).bind(c).bind(cm).bind(s).bind(r).bind(overall)
    .bind(body.get("comment").and_then(|v| v.as_str()))
    .execute(&state.db).await?;
    sqlx::query(
        "UPDATE worker_profiles SET rating_avg = COALESCE((SELECT AVG(overall) FROM reviews WHERE reviewee_worker_id = $1 AND status = 'PUBLISHED'), 0),
         rating_count = (SELECT COUNT(*) FROM reviews WHERE reviewee_worker_id = $1 AND status = 'PUBLISHED') WHERE user_id = $1",
    ).bind(worker).execute(&state.db).await?;
    notify(&state.db, worker, "REVIEW_RECEIVED", "تقييم جديد", "وصلك تقييم من تعامل مكتمل.").await;
    Ok((StatusCode::CREATED, JsonRes(json!({ "review": { "id": id, "overall": overall } }))).into_response())
}

async fn worker_reviews(State(state): State<SharedState>, Path(id): Path<uuid::Uuid>) -> AppResult<JsonRes<Value>> {
    let rows: Vec<(f64, Option<String>, chrono::DateTime<chrono::Utc>)> = sqlx::query_as(
        "SELECT overall, comment, created_at FROM reviews WHERE reviewee_worker_id = $1 AND status = 'PUBLISHED' ORDER BY created_at DESC LIMIT 50",
    ).bind(id).fetch_all(&state.db).await?;
    let reviews: Vec<Value> = rows.into_iter().map(|(o, c, t)| json!({
        "overall": o, "comment": c, "created_at": t.to_rfc3339(),
    })).collect();
    Ok(JsonRes(json!({ "reviews": reviews })))
}

async fn org_reviews(State(state): State<SharedState>, Path(id): Path<uuid::Uuid>) -> AppResult<JsonRes<Value>> {
    let rows: Vec<(f64, Option<String>, chrono::DateTime<chrono::Utc>)> = sqlx::query_as(
        "SELECT overall, comment, created_at FROM reviews WHERE reviewee_organization_id = $1 AND status = 'PUBLISHED' ORDER BY created_at DESC LIMIT 50",
    ).bind(id).fetch_all(&state.db).await?;
    let reviews: Vec<Value> = rows.into_iter().map(|(o, c, t)| json!({
        "overall": o, "comment": c, "created_at": t.to_rfc3339(),
    })).collect();
    Ok(JsonRes(json!({ "reviews": reviews })))
}
