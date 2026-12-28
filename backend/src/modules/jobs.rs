// وحدة الوظائف (4.1) + التقديمات: دورة Draft→Published→Applications→Reviewing→Accepted→Closed
use axum::extract::{Path, Query, State, Json};
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json as JsonRes, Router};
use serde_json::{json, Value};

use crate::error::{AppError, AppResult};
use crate::modules::auth::{guard, org_context, org_editor_context};
use crate::modules::credit_engine::assert_plan_limit;
use crate::security::require_user;
use crate::state::SharedState;

pub fn router() -> Router<SharedState> {
    Router::new()
        .route("/jobs", get(list_public).post(create))
        .route("/jobs/{id}", get(detail).put(crate::modules::completion::update_job))
        .route("/jobs/{id}/publish", post(publish))
        .route("/jobs/{id}/close", post(close))
        .route("/jobs/{id}/applications", get(applications).post(apply))
        .route("/jobs/{id}/applications/{app_id}", axum::routing::put(decide_application))
        .route("/worker/applications", get(my_applications))
}

async fn list_public(State(state): State<SharedState>, Query(q): Query<Value>) -> AppResult<JsonRes<Value>> {
    // فلاتر + تصفيح + بطاقة مطابقة لطبقة المعاينة — ترقيم معاملات ديناميكي متجاور دائماً
    let (page, limit, offset) = crate::modules::completion::page_params(&q, 20, 100);
    let status = q.get("status").and_then(|v| v.as_str()).unwrap_or("PUBLISHED").to_string();
    // حالات العرض للعامة — المسودات تظهر ضمن وظائف المنشأة فقط
    const PUBLIC_JOB_STATUSES: &[&str] = &["PUBLISHED", "REVIEWING", "ACCEPTED"];
    if status != "ALL" && !PUBLIC_JOB_STATUSES.contains(&status.as_str()) {
        return Err(AppError::Unprocessable("حالة الوظيفة غير متاحة للعرض العام — استخدم قائمة وظائف منشأتك.".into()));
    }
    let gov: Option<i32> = crate::modules::completion::qnum(&q, "governorate").map(|v| v as i32);
    let etype = q.get("employment_type").and_then(|v| v.as_str()).map(|s| s.to_string());
    let text = q.get("q").and_then(|v| v.as_str()).map(|s| format!("%{s}%"));
    let specialty: Option<i32> = crate::modules::completion::qnum(&q, "specialty").map(|v| v as i32);
    let all = status == "ALL";

    let mut conds: Vec<String> = Vec::new();
    let mut bind_status: Option<String> = None;
    let mut next = 1usize;
    if all {
        conds.push("j.status::text IN ('PUBLISHED','REVIEWING','ACCEPTED')".to_string());
    } else {
        bind_status = Some(status.clone());
        conds.push(format!("j.status::text = ${next}"));
        next += 1;
    }
    conds.push(format!("(${next}::int IS NULL OR j.governorate_id = ${next})"));
    let gov_ph = next; next += 1;
    conds.push(format!("(${next}::text IS NULL OR j.employment_type::text = ${next})"));
    let etype_ph = next; next += 1;
    conds.push(format!("(${next}::int IS NULL OR j.specialty_id = ${next})"));
    let spec_ph = next; next += 1;
    conds.push(format!("(${next}::text IS NULL OR j.title ILIKE ${next} OR j.skills ILIKE ${next})"));
    let text_ph = next; next += 1;

    let base = "SELECT j.id, j.organization_id, j.title, j.employment_type::text, j.headcount, j.wage, j.wage_type,
                j.hours_per_day, j.start_date, j.experience_required, j.skills, j.status::text, j.views_count,
                j.applications_count, j.is_demo,
                o.name AS org_name, o.verification_status::text AS org_verification, o.profile_level::text AS org_level,
                g.name_ar AS governorate, j.city
         FROM jobs j JOIN organizations o ON o.id = j.organization_id
         LEFT JOIN governorates g ON g.id = j.governorate_id";
    let rows_sql = format!(
        "{base} WHERE {} ORDER BY o.profile_level DESC, j.created_at DESC LIMIT ${next} OFFSET ${}",
        conds.join(" AND "), next + 1
    );
    let mut qb = sqlx::query_as::<_, crate::modules::completion::JobListRow>(&rows_sql);
    if bind_status.is_some() { qb = qb.bind(bind_status.clone()); }
    qb = qb.bind(gov).bind(etype.as_deref()).bind(specialty).bind(text.as_deref());
    let rows = qb.bind(limit).bind(offset).fetch_all(&state.db).await?;

    let count_sql = format!("SELECT COUNT(*) FROM jobs j WHERE {}", conds.join(" AND "));
    let mut cb = sqlx::query_as::<_, (i64,)>(&count_sql);
    if bind_status.is_some() { cb = cb.bind(bind_status); }
    cb = cb.bind(gov).bind(etype.as_deref()).bind(specialty).bind(text.as_deref());
    let total = cb.fetch_one(&state.db).await?.0;
    let _ = (gov_ph, etype_ph, spec_ph, text_ph);

    let jobs: Vec<Value> = rows.into_iter().map(|r| json!({
        "id": r.id, "title": r.title,
        "employment_type": r.employment_type,
        "employment_type_ar": crate::modules::completion::employment_ar(&r.employment_type),
        "headcount": r.headcount, "wage": r.wage, "wage_type": r.wage_type,
        "hours_per_day": r.hours_per_day,
        "start_date": r.start_date.map(|d| d.to_string()),
        "experience_required": r.experience_required,
        "skills": crate::modules::completion::csv_list(&r.skills),
        "status": r.status, "views_count": r.views_count,
        "applications_count": r.applications_count, "is_demo": r.is_demo,
        "created_at": Value::Null,
        "organization": { "id": r.organization_id, "name": r.org_name, "verification_status": r.org_verification, "profile_level": r.org_level },
        "location": { "governorate": r.governorate, "city": r.city },
    })).collect();
    Ok(JsonRes(json!({ "jobs": jobs, "page": page, "limit": limit, "total": total })))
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

async fn detail(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>) -> AppResult<JsonRes<Value>> {
    let r: Option<crate::modules::completion::JobDetailRow> = sqlx::query_as(
        "SELECT j.id, j.organization_id, j.title, j.employment_type::text, j.headcount, j.wage, j.wage_type,
                j.hours_per_day, j.start_date, j.experience_required, j.skills, j.status::text, j.views_count,
                j.applications_count, j.is_demo, j.conditions, j.created_at, j.city,
                o.name AS org_name, o.description AS org_description,
                o.verification_status::text AS org_verification, o.profile_level::text AS org_level,
                g.name_ar AS governorate, sp.name_ar AS specialty_name
         FROM jobs j JOIN organizations o ON o.id = j.organization_id
         LEFT JOIN governorates g ON g.id = j.governorate_id
         LEFT JOIN specialties sp ON sp.id = j.specialty_id
         WHERE j.id = $1",
    ).bind(id).fetch_optional(&state.db).await?;
    let r = r.ok_or_else(|| AppError::NotFound("الوظيفة غير موجودة.".into()))?;
    // المسودات: أصحاب المنشأة فقط — لا تُكشف للزوار
    if r.status == "DRAFT" {
        let me = crate::security::resolve_user(&state.db, &headers).await;
        let allowed = match me {
            Some(u) => {
                if u.user_type == "ADMIN" {
                    true
                } else {
                    let m: Option<(uuid::Uuid,)> = sqlx::query_as(
                        "SELECT id FROM organization_members WHERE user_id = $1 AND organization_id = $2 AND status = 'ACTIVE'",
                    ).bind(u.id).bind(r.organization_id).fetch_optional(&state.db).await?;
                    m.is_some()
                }
            }
            None => false,
        };
        if !allowed {
            return Err(AppError::NotFound("الوظيفة غير موجودة.".into()));
        }
    } else {
        sqlx::query("UPDATE jobs SET views_count = views_count + 1 WHERE id = $1 AND status::text IN ('PUBLISHED','REVIEWING','ACCEPTED')")
            .bind(id).execute(&state.db).await?;
    }
    let requirements: Vec<(String,)> = sqlx::query_as("SELECT requirement FROM job_requirements WHERE job_id = $1")
        .bind(id).fetch_all(&state.db).await?;
    // تقديمي أنا (إن وُجدت جلسة)
    let me = crate::security::resolve_user(&state.db, &headers).await;
    let my_application: Value = match me {
        Some(u) => {
            let app: Option<(uuid::Uuid, String, chrono::DateTime<chrono::Utc>)> = sqlx::query_as(
                "SELECT id, status::text, created_at FROM job_applications WHERE job_id = $1 AND worker_user_id = $2",
            ).bind(id).bind(u.id).fetch_optional(&state.db).await?;
            match app {
                Some((aid, st, created)) => json!({ "id": aid, "status": st, "created_at": created.to_rfc3339() }),
                None => Value::Null,
            }
        }
        None => Value::Null,
    };
    Ok(JsonRes(json!({ "job": {
        "id": r.id, "title": r.title,
        "employment_type": r.employment_type,
        "employment_type_ar": crate::modules::completion::employment_ar(&r.employment_type),
        "headcount": r.headcount, "wage": r.wage, "wage_type": r.wage_type,
        "hours_per_day": r.hours_per_day,
        "start_date": r.start_date.map(|d| d.to_string()),
        "experience_required": r.experience_required,
        "skills": crate::modules::completion::csv_list(&r.skills),
        "status": r.status, "views_count": r.views_count,
        "applications_count": r.applications_count, "is_demo": r.is_demo,
        "created_at": r.created_at.to_rfc3339(), "conditions": r.conditions,
        "specialty": r.specialty_name, "org_description": r.org_description,
        "requirements": requirements.into_iter().map(|(x,)| x).collect::<Vec<_>>(),
        "my_application": my_application,
        "organization": { "id": r.organization_id, "name": r.org_name, "verification_status": r.org_verification, "profile_level": r.org_level },
        "location": { "governorate": r.governorate, "city": r.city },
    }})))
}

async fn publish(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::POST, &format!("/api/v1/jobs/{id}/publish"), &headers)?;
    let (_u, ctx) = org_editor_context(&state, &headers).await?;
    let n = sqlx::query("UPDATE jobs SET status = 'PUBLISHED', updated_at = now() WHERE id = $1 AND organization_id = $2 AND status = 'DRAFT'")
        .bind(id).bind(ctx.org_id).execute(&state.db).await?;
    if n.rows_affected() == 0 {
        return Err(AppError::Forbidden("النشر متاح من المسودة فقط وضمن منشأتك.".into()));
    }
    Ok(JsonRes(json!({ "status": "PUBLISHED" })))
}

async fn close(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::POST, &format!("/api/v1/jobs/{id}/close"), &headers)?;
    let (_u, ctx) = org_editor_context(&state, &headers).await?;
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
    let ins = sqlx::query(
        "INSERT INTO job_applications (id, job_id, worker_user_id, status, cover_note, expected_wage, created_at, updated_at)
         VALUES ($1, $2, $3, 'SENT', $4, $5, now(), now())
         ON CONFLICT (job_id, worker_user_id) DO NOTHING",
    ).bind(app_id).bind(id).bind(user.id)
     .bind(body.get("cover_note").and_then(|v| v.as_str()))
     .bind(body.get("expected_wage").and_then(|v| v.as_f64()))
     .execute(&state.db).await?;
    if ins.rows_affected() == 0 {
        // لا تكرار ولا تضخيم للعدّاد — الطلب المكرر يُرفض بوضوح
        return Err(AppError::Conflict("سبق أن تقدمت لهذه الوظيفة.".into()));
    }
    sqlx::query("UPDATE jobs SET applications_count = applications_count + 1 WHERE id = $1").bind(id).execute(&state.db).await?;
    Ok(JsonRes(json!({ "application": { "id": app_id, "status": "SENT" } })))
}

async fn applications(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>) -> AppResult<JsonRes<Value>> {
    let (_u, ctx) = org_editor_context(&state, &headers).await?;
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
         FROM job_applications a JOIN users u ON u.id = a.worker_user_id WHERE a.job_id = $1
         ORDER BY a.created_at DESC LIMIT 500",
    ).bind(id).fetch_all(&state.db).await?;
    let apps: Vec<Value> = rows.into_iter().map(|(aid, w, name, note, st)| json!({
        "id": aid, "worker_user_id": w, "full_name": name, "cover_note": note, "status": st,
    })).collect();
    Ok(JsonRes(json!({ "applications": apps })))
}

async fn decide_application(State(state): State<SharedState>, headers: HeaderMap, Path((_job_id, app_id)): Path<(uuid::Uuid, uuid::Uuid)>, Json(body): Json<Value>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::PUT, "/api/v1/jobs", &headers)?;
    let (_u, ctx) = org_editor_context(&state, &headers).await?;
    let status = body.get("status").and_then(|v| v.as_str()).unwrap_or("");
    if !["VIEWED", "SHORTLISTED", "ACCEPTED", "REJECTED"].contains(&status) {
        return Err(AppError::Unprocessable("حالة التقديم غير صالحة.".into()));
    }
    // حد القبول = العدد المطلوب (headcount) — لا قبول يتجاوز المطلوب
    if status == "ACCEPTED" {
        let cur: Option<(i32,)> = sqlx::query_as(
            "SELECT j.headcount FROM jobs j JOIN job_applications a ON a.job_id = j.id 
             WHERE a.id = $1 AND j.organization_id = $2",
        ).bind(app_id).bind(ctx.org_id).fetch_optional(&state.db).await?;
        if let Some((headcount,)) = cur {
            let accepted: (i64,) = sqlx::query_as(
                "SELECT COUNT(*) FROM job_applications x JOIN jobs j ON j.id = x.job_id 
                 WHERE j.organization_id = $1 AND x.job_id = (SELECT job_id FROM job_applications WHERE id = $2) AND x.status = 'ACCEPTED' AND x.id != $2",
            ).bind(ctx.org_id).bind(app_id).fetch_one(&state.db).await?;
            if accepted.0 >= headcount as i64 {
                return Err(AppError::Conflict(format!("استُكمل العدد المطلوب من القبولات ({headcount}) — لا يمكن قبول المزيد.")));
            }
        }
    }
    let n = sqlx::query(
        "UPDATE job_applications a SET status = $1, updated_at = now()
         FROM jobs j WHERE a.id = $2 AND j.id = a.job_id AND j.organization_id = $3",
    ).bind(status).bind(app_id).bind(ctx.org_id).execute(&state.db).await?;
    if n.rows_affected() == 0 {
        return Err(AppError::NotFound("التقديم غير موجود ضمن منشأتك.".into()));
    }
    if status == "ACCEPTED" {
        // إغلاق بقية التقديمات عند استيفاء العدد المطلوب فقط
        let row: Option<(uuid::Uuid, i32, i64)> = sqlx::query_as(
            "SELECT j.id, j.headcount, (SELECT COUNT(*) FROM job_applications x WHERE x.job_id = j.id AND x.status = 'ACCEPTED') 
             FROM jobs j WHERE j.id = (SELECT job_id FROM job_applications WHERE id = $1) AND j.organization_id = $2",
        ).bind(app_id).bind(ctx.org_id).fetch_optional(&state.db).await?;
        if let Some((job_uuid, headcount, accepted)) = row {
            if accepted >= headcount as i64 {
                sqlx::query("UPDATE jobs SET status = 'ACCEPTED', updated_at = now() WHERE id = $1")
                    .bind(job_uuid).execute(&state.db).await?;
                sqlx::query("UPDATE job_applications SET status = 'REJECTED', updated_at = now() WHERE job_id = $1 AND id != $2 AND status IN ('SENT','VIEWED','SHORTLISTED')")
                    .bind(job_uuid).bind(app_id).execute(&state.db).await?;
            }
        }
    }
    Ok(JsonRes(json!({ "status": status })))
}

async fn my_applications(State(state): State<SharedState>, headers: HeaderMap) -> AppResult<JsonRes<Value>> {
    let user = require_user(&state.db, &headers).await?;
    let rows: Vec<(uuid::Uuid, String, String)> = sqlx::query_as(
        "SELECT a.id, j.title, a.status::text
         FROM job_applications a JOIN jobs j ON j.id = a.job_id
         WHERE a.worker_user_id = $1 ORDER BY a.created_at DESC LIMIT 200",
    ).bind(user.id).fetch_all(&state.db).await?;
    let apps: Vec<Value> = rows.into_iter().map(|(id, title, status)| json!({
        "id": id, "title": title, "status": status,
    })).collect();
    Ok(JsonRes(json!({ "applications": apps })))
}
