// وحدة الاستكمال — سد فجوة العقد بين المحرك المدمج وخادم Rust (تفعيل البنية الكاملة)
// كل مسار هنا له نظير مطابق في طبقة المعاينة (frontend/src/server/routes) — نفس الأشكال والسلوك.
use axum::extract::{Path, Query, State, Json};
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post, put, delete};
use axum::{Json as JsonRes, Router};
use serde_json::{json, Value};

use crate::error::{AppError, AppResult};
use crate::modules::auth::{guard, org_context, org_editor_context};
use crate::modules::credit_engine::balance_snapshot;
use crate::modules::notifications::notify;
use crate::security::require_user;
use crate::state::SharedState;

pub fn router() -> Router<SharedState> {
    Router::new()
        // ====== الفهارس العامة ======
        .route("/governorates/{id}/cities", get(gov_cities))
        .route("/reserve-packs", get(reserve_packs))
        // ====== الوظائف: إدارة صاحب العمل وعروض العمل ======
        .route("/employer/jobs", get(employer_jobs))
        .route("/jobs/{id}/offers", post(create_job_offer))
        .route("/worker/offers", get(worker_offers))
        .route("/worker/offers/{id}", put(worker_offer_decide))
        // ====== المنشآت ======
        .route("/organizations/{id}/members/{member_id}", delete(remove_member))
        // ====== الورش: اللوحة الحالية ======
        .route("/workshops/current", get(workshop_current).put(workshop_update))
        .route("/workshops/current/accepting-orders", post(workshop_accepting))
        // ====== الإنتاج: دورة الحالات ======
        .route("/production-orders/{id}/review-offers", post(review_offers))
        .route("/production-orders/{id}/start-production", post(start_production))
        .route("/production-orders/{id}/cancel", post(cancel_order))
        .route("/production-orders/{id}/dispute", post(dispute_order))
        // ====== الاتفاقيات ======
        .route("/agreements/mine", get(agreements_mine))
        .route("/agreements/of-order/{id}", get(agreement_of_order))
        .route("/agreements/{id}", get(agreement_detail))
        .route("/agreements/{id}/sign", post(sign_agreement))
        .route("/agreements/{id}/deliveries/{did}", put(review_delivery))
        // ====== عروض الورشة ======
        .route("/workshop/bids", get(workshop_bids))
        .route("/workshop/bids/{id}", put(update_bid))
        // ====== المراسلات: الإبلاغ والدعم ======
        .route("/conversations/{id}/report", post(report_conversation))
        .route("/support/messages", post(support_message))
        // ====== الفوترة ======
        .route("/employer/billing", get(employer_billing))
        // ====== الإدارة — الأقسام المكملة ======
        .route("/admin/workers", get(admin_workers))
        .route("/admin/jobs", get(admin_jobs))
        .route("/admin/jobs/{id}/status", put(admin_job_status))
        .route("/admin/orders", get(admin_orders))
        .route("/admin/orders/{id}/status", put(admin_order_status))
        .route("/admin/subscriptions", get(admin_subscriptions))
        .route("/admin/subscriptions/{id}", put(admin_subscription_action))
        .route("/admin/invoices", get(admin_invoices))
        .route("/admin/complaints", get(admin_complaints))
        .route("/admin/complaints/{id}", put(admin_complaint_update))
        .route("/admin/conversations", get(admin_conversations))
        .route("/admin/reviews", get(admin_reviews))
        .route("/admin/reviews/{id}", put(admin_review_update))
        .route("/admin/analytics", get(admin_analytics))
        .route("/admin/geo", get(admin_geo))
        .route("/admin/geo/governorates", post(admin_geo_add_gov))
        .route("/admin/geo/cities", post(admin_geo_add_city))
        .route("/admin/geo/cities/{id}", delete(admin_geo_del_city))
        .route("/admin/organizations/{id}/credits", get(admin_org_credits))
        .route("/admin/reset-demo", post(admin_reset_demo))
        .route("/admin/reserve-packs/{id}", put(admin_reserve_pack_update))
}

// ================= مساعدات عامة (مطابقة لطبقة المعاينة) =================

// قيمة استعلام رقمية — Query<Value> يسلّم القيم نصوصاً أحياناً
pub fn qnum(q: &Value, key: &str) -> Option<i64> {
    q.get(key).and_then(|v| match v {
        Value::Number(_) => v.as_i64(),
        Value::String(s) => s.trim().parse().ok(),
        _ => None,
    })
}

pub fn qf64(q: &Value, key: &str) -> Option<f64> {
    q.get(key).and_then(|v| match v {
        Value::Number(_) => v.as_f64(),
        Value::String(s) => s.trim().parse().ok(),
        _ => None,
    })
}

pub fn page_params(q: &Value, default_limit: i64, max_limit: i64) -> (i64, i64, i64) {
    let num = |key: &str| -> Option<i64> {
        q.get(key).and_then(|v| match v {
            Value::Number(_) => v.as_i64(),
            Value::String(s) => s.trim().parse().ok(),
            _ => None,
        })
    };
    let page = num("page").unwrap_or(1).clamp(1, 1_000_000);
    let limit = num("limit").unwrap_or(default_limit).clamp(1, max_limit);
    (page, limit, (page - 1).saturating_mul(limit))
}

fn opt_str(body: &Value, key: &str, max_chars: usize) -> Option<String> {
    let s = body.get(key)?.as_str()?.trim();
    if s.is_empty() {
        return None;
    }
    Some(s.chars().take(max_chars).collect())
}

fn opt_i64(body: &Value, key: &str, min: i64, max: i64) -> Option<i64> {
    let v = body.get(key)?.as_i64()?;
    if v < min || v > max {
        return None;
    }
    Some(v)
}

fn opt_f64(body: &Value, key: &str, min: f64, max: f64) -> Option<f64> {
    let v = body.get(key)?.as_f64()?;
    if v < min || v > max {
        return None;
    }
    Some(v)
}

fn opt_bool(body: &Value, key: &str) -> Option<bool> {
    body.get(key)?.as_bool()
}

pub fn csv_list(csv: &Option<String>) -> Vec<String> {
    csv.as_deref()
        .map(|s| s.split(',').map(|x| x.trim()).filter(|x| !x.is_empty()).map(|x| x.to_string()).collect())
        .unwrap_or_default()
}

pub fn employment_ar(t: &str) -> &str {
    match t {
        "FULL_TIME" => "دوام كامل",
        "PART_TIME" => "دوام جزئي",
        "DAILY" => "يومية",
        "PIECE" => "بالقطعة",
        "TEMPORARY" => "عمل مؤقت",
        "SEASONAL" => "عمل موسمي",
        _ => t,
    }
}

pub fn order_status_ar(s: &str) -> &'static str {
    match s {
        "DRAFT" => "مسودة",
        "PUBLISHED" => "منشورة",
        "RECEIVING_OFFERS" => "استقبال عروض",
        "REVIEWING_OFFERS" => "مراجعة عروض",
        "AWARDED" => "مرسّاة",
        "IN_PRODUCTION" => "تحت التنفيذ",
        "QUALITY_REVIEW" => "فحص جودة",
        "DELIVERED" => "تم التسليم",
        "COMPLETED" => "مكتملة",
        "CANCELLED" => "ملغاة",
        "DISPUTED" => "نزاع",
        _ => "غير معروفة",
    }
}

async fn require_worker(db: &sqlx::PgPool, headers: &HeaderMap) -> AppResult<crate::security::SessionUser> {
    let user = require_user(db, headers).await?;
    if user.user_type != "WORKER" {
        return Err(AppError::Forbidden("هذه الواجهة مخصصة للعمال.".into()));
    }
    Ok(user)
}

async fn admin(headers: &HeaderMap, db: &sqlx::PgPool) -> AppResult<crate::security::SessionUser> {
    let user = require_user(db, headers).await?;
    if user.user_type != "ADMIN" {
        return Err(AppError::Forbidden("هذه الواجهة مخصصة للإدارة فقط.".into()));
    }
    Ok(user)
}

// ================= الفهارس العامة =================

async fn gov_cities(State(state): State<SharedState>, Path(id): Path<i32>) -> AppResult<JsonRes<Value>> {
    let rows: Vec<(i32, String)> =
        sqlx::query_as("SELECT id, name_ar FROM cities WHERE governorate_id = $1 ORDER BY id")
            .bind(id).fetch_all(&state.db).await?;
    let cities: Vec<Value> = rows.into_iter().map(|(cid, name)| json!({ "id": cid, "name_ar": name })).collect();
    Ok(JsonRes(json!({ "cities": cities })))
}

async fn reserve_packs(State(state): State<SharedState>) -> AppResult<JsonRes<Value>> {
    let rows: Vec<(uuid::Uuid, String, String, i32, f64, String)> = sqlx::query_as(
        "SELECT id, code, name, units, price, currency FROM reserve_packs WHERE active = true ORDER BY units ASC",
    ).fetch_all(&state.db).await?;
    let packs: Vec<Value> = rows.into_iter().map(|(id, code, name, units, price, currency)| json!({
        "id": id, "code": code, "name": name, "units": units, "price": price, "currency": currency,
    })).collect();
    Ok(JsonRes(json!({ "packs": packs })))
}



// ================= الوظائف: إدارة صاحب العمل وعروض العمل =================

#[derive(sqlx::FromRow)]
pub struct JobListRow {
    pub id: uuid::Uuid,
    pub organization_id: uuid::Uuid,
    pub title: String,
    pub employment_type: String,
    pub headcount: i32,
    pub wage: Option<f64>,
    pub wage_type: Option<String>,
    pub hours_per_day: Option<f64>,
    pub start_date: Option<chrono::NaiveDate>,
    pub experience_required: i32,
    pub skills: Option<String>,
    pub status: String,
    pub views_count: i32,
    pub applications_count: i32,
    pub is_demo: bool,
    pub org_name: String,
    pub org_verification: String,
    pub org_level: String,
    pub governorate: Option<String>,
    pub city: Option<String>,
}

#[derive(sqlx::FromRow)]
pub struct JobDetailRow {
    pub id: uuid::Uuid,
    pub organization_id: uuid::Uuid,
    pub title: String,
    pub employment_type: String,
    pub headcount: i32,
    pub wage: Option<f64>,
    pub wage_type: Option<String>,
    pub hours_per_day: Option<f64>,
    pub start_date: Option<chrono::NaiveDate>,
    pub experience_required: i32,
    pub skills: Option<String>,
    pub status: String,
    pub views_count: i32,
    pub applications_count: i32,
    pub is_demo: bool,
    pub conditions: Option<String>,
    pub created_at: chrono::DateTime<chrono::Utc>,
    pub city: Option<String>,
    pub org_name: String,
    pub org_description: Option<String>,
    pub org_verification: String,
    pub org_level: String,
    pub governorate: Option<String>,
    pub specialty_name: Option<String>,
}

#[derive(sqlx::FromRow)]
pub struct OrderListRow {
    pub id: uuid::Uuid,
    pub product_type: String,
    pub quantity: i32,
    pub target_price: Option<f64>,
    pub currency: String,
    pub deadline: Option<chrono::NaiveDate>,
    pub quality_terms: Option<String>,
    pub delivery_location: Option<String>,
    pub status: String,
    pub materials: Option<String>,
    pub specs: Option<String>,
    pub design_url: Option<String>,
    pub is_demo: bool,
    pub created_at: chrono::DateTime<chrono::Utc>,
    pub org_name: String,
    pub org_verification: String,
    pub governorate: Option<String>,
    pub city: Option<String>,
    pub bids_count: i64,
}

#[derive(sqlx::FromRow)]
pub struct OrderDetailRow {
    pub id: uuid::Uuid,
    pub product_type: String,
    pub organization_id: uuid::Uuid,
    pub quantity: i32,
    pub target_price: Option<f64>,
    pub currency: String,
    pub deadline: Option<chrono::NaiveDate>,
    pub specs: Option<String>,
    pub materials: Option<String>,
    pub quality_terms: Option<String>,
    pub delivery_location: Option<String>,
    pub status: String,
    pub design_url: Option<String>,
    pub is_demo: bool,
    pub created_at: chrono::DateTime<chrono::Utc>,
    pub org_name: String,
    pub org_verification: String,
    pub org_level: String,
    pub governorate: Option<String>,
    pub city: Option<String>,
}

#[derive(sqlx::FromRow)]
pub struct BidFullRow {
    pub id: uuid::Uuid,
    pub bidder_organization_id: uuid::Uuid,
    pub unit_price: f64,
    pub total_price: f64,
    pub duration_days: i32,
    pub monthly_capacity: Option<i32>,
    pub conditions: Option<String>,
    pub notes: Option<String>,
    pub status: String,
    pub created_at: chrono::DateTime<chrono::Utc>,
    pub bidder_name: String,
    pub machines_count: Option<i32>,
    pub capacity_per_day: Option<i32>,
    pub lead_time_days: Option<i32>,
    pub city: Option<String>,
    pub bidder_verification: String,
    pub bidder_rating: f64,
    pub bidder_rating_count: i32,
}

#[derive(sqlx::FromRow)]
pub struct BidLimitedRow {
    pub id: uuid::Uuid,
    pub bidder_organization_id: uuid::Uuid,
    pub duration_days: i32,
    pub status: String,
    pub created_at: chrono::DateTime<chrono::Utc>,
    pub bidder_name: String,
    pub capacity_per_day: Option<i32>,
}

#[derive(sqlx::FromRow)]
pub struct WorkshopListRow {
    pub id: uuid::Uuid,
    pub name: String,
    pub description: Option<String>,
    pub city: Option<String>,
    pub verification: String,
    pub rating_avg: f64,
    pub rating_count: i32,
    pub governorate: Option<String>,
    pub machines_count: i32,
    pub workers_count: i32,
    pub capacity_per_day: i32,
    pub capacity_unit: String,
    pub min_order_qty: i32,
    pub lead_time_days: Option<i32>,
    pub accepting_orders: bool,
    pub is_demo: bool,
    pub specialties: Option<String>,
}

#[derive(sqlx::FromRow)]
pub struct ServiceListRow {
    pub id: uuid::Uuid,
    pub service_type: String,
    pub title: String,
    pub description: Option<String>,
    pub price_from: Option<f64>,
    pub unit: Option<String>,
    pub delivery_days: Option<i32>,
    pub org_name: String,
    pub verification: String,
    pub city: Option<String>,
    pub governorate: Option<String>,
}

#[derive(sqlx::FromRow)]
struct EmployerJobRow {
    id: uuid::Uuid,
    title: String,
    employment_type: String,
    status: String,
    headcount: i32,
    wage: Option<f64>,
    wage_type: Option<String>,
    hours_per_day: Option<f64>,
    start_date: Option<chrono::NaiveDate>,
    experience_required: i32,
    skills: Option<String>,
    city: Option<String>,
    conditions: Option<String>,
    views_count: i32,
    applications_count: i32,
    is_demo: bool,
    created_at: chrono::DateTime<chrono::Utc>,
    governorate: Option<String>,
    specialty_name: Option<String>,
    new_applications: i64,
}

async fn employer_jobs(State(state): State<SharedState>, headers: HeaderMap) -> AppResult<JsonRes<Value>> {
    let (_u, ctx) = org_context(&state, &headers).await?;
    let rows: Vec<EmployerJobRow> = sqlx::query_as(
        "SELECT j.id, j.title, j.employment_type::text, j.status::text, j.headcount, j.wage, j.wage_type,
                j.hours_per_day, j.start_date, j.experience_required, j.skills, j.city, j.conditions,
                j.views_count, j.applications_count, j.is_demo, j.created_at,
                g.name_ar AS governorate, sp.name_ar AS specialty_name,
                (SELECT COUNT(*) FROM job_applications a WHERE a.job_id = j.id AND a.status NOT IN ('REJECTED','WITHDRAWN')) AS new_applications
         FROM jobs j
         LEFT JOIN governorates g ON g.id = j.governorate_id
         LEFT JOIN specialties sp ON sp.id = j.specialty_id
         WHERE j.organization_id = $1
         ORDER BY j.created_at DESC LIMIT 500",
    ).bind(ctx.org_id).fetch_all(&state.db).await?;
    let jobs: Vec<Value> = rows.into_iter().map(|r| json!({
        "id": r.id, "title": r.title, "employment_type": r.employment_type, "status": r.status,
        "headcount": r.headcount, "wage": r.wage, "wage_type": r.wage_type, "hours_per_day": r.hours_per_day,
        "start_date": r.start_date.map(|d| d.to_string()), "experience_required": r.experience_required,
        "skills": csv_list(&r.skills), "city": r.city, "conditions": r.conditions,
        "views_count": r.views_count, "applications_count": r.applications_count, "is_demo": r.is_demo,
        "created_at": r.created_at.to_rfc3339(),
        "governorate": r.governorate, "specialty_name": r.specialty_name, "new_applications": r.new_applications,
    })).collect();
    Ok(JsonRes(json!({ "jobs": jobs })))
}

async fn create_job_offer(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>, Json(body): Json<Value>) -> AppResult<Response> {
    guard(&axum::http::Method::POST, "/api/v1/jobs/{id}/offers", &headers)?;
    let (_u, ctx) = org_editor_context(&state, &headers).await?;
    let job: Option<(uuid::Uuid, String, uuid::Uuid, String)> = sqlx::query_as(
        "SELECT id, title, organization_id, status::text FROM jobs WHERE id = $1",
    ).bind(id).fetch_optional(&state.db).await?;
    let (job_id, title, org_id, job_status) = job.ok_or_else(|| AppError::NotFound("الوظيفة غير موجودة ضمن منشأتك.".into()))?;
    if org_id != ctx.org_id {
        return Err(AppError::Forbidden("الوظيفة ليست ضمن منشأتك.".into()));
    }
    if !["PUBLISHED", "REVIEWING"].contains(&job_status.as_str()) {
        return Err(AppError::Forbidden("إرسال العروض متاح للوظائف المنشورة فقط.".into()));
    }
    let worker_id: uuid::Uuid = body.get("worker_user_id").and_then(|v| v.as_str()).and_then(|s| s.parse().ok())
        .ok_or_else(|| AppError::Unprocessable("worker_user_id مطلوب.".into()))?;
    // لا عرض قائم مكر لنفس العامل على نفس الوظيفة
    let dup: Option<(uuid::Uuid,)> = sqlx::query_as(
        "SELECT id FROM job_offers WHERE job_id = $1 AND worker_user_id = $2 AND status = 'PENDING'",
    ).bind(job_id).bind(worker_id).fetch_optional(&state.db).await?;
    if dup.is_some() {
        return Err(AppError::Conflict("هناك عرض قائم لنفس العامل على هذه الوظيفة.".into()));
    }
    let profile: Option<(String,)> = sqlx::query_as("SELECT headline FROM worker_profiles WHERE user_id = $1")
        .bind(worker_id).fetch_optional(&state.db).await?;
    if profile.is_none() {
        return Err(AppError::NotFound("الملف غير موجود.".into()));
    }
    let offer_id = uuid::Uuid::new_v4();
    sqlx::query(
        "INSERT INTO job_offers (id, job_id, worker_user_id, status, wage, wage_type, start_date, message, created_at)
         VALUES ($1, $2, $3, 'PENDING', $4, $5, $6::text::date, $7, now())",
    )
    .bind(offer_id).bind(job_id).bind(worker_id)
    .bind(opt_f64(&body, "wage", 0.0, 10_000_000.0))
    .bind(opt_str(&body, "wage_type", 20))
    .bind(opt_str(&body, "start_date", 10))
    .bind(opt_str(&body, "message", 2000))
    .execute(&state.db).await?;
    notify(&state.db, worker_id, "JOB_OFFER", "عرض عمل جديد", &format!("وصلك عرض عمل لوظيفة «{title}».")).await;
    Ok((StatusCode::CREATED, JsonRes(json!({ "offer": { "id": offer_id, "status": "PENDING" } }))).into_response())
}

async fn worker_offers(State(state): State<SharedState>, headers: HeaderMap) -> AppResult<JsonRes<Value>> {
    let worker = require_worker(&state.db, &headers).await?;
    let rows: Vec<(uuid::Uuid, String, Option<f64>, Option<String>, Option<chrono::NaiveDate>, Option<String>, chrono::DateTime<chrono::Utc>, Option<chrono::DateTime<chrono::Utc>>, String, String)> = sqlx::query_as(
        "SELECT o.id, o.status::text, o.wage, o.wage_type, o.start_date, o.message, o.created_at, o.responded_at,
                j.title, org.name
         FROM job_offers o
         JOIN jobs j ON j.id = o.job_id
         JOIN organizations org ON org.id = j.organization_id
         WHERE o.worker_user_id = $1
         ORDER BY o.created_at DESC LIMIT 500",
    ).bind(worker.id).fetch_all(&state.db).await?;
    let offers: Vec<Value> = rows.into_iter().map(|(id, status, wage, wage_type, start, message, created, responded, title, org_name)| json!({
        "id": id, "status": status, "wage": wage, "wage_type": wage_type,
        "start_date": start.map(|d| d.to_string()), "message": message,
        "created_at": created.to_rfc3339(), "responded_at": responded.map(|t| t.to_rfc3339()),
        "job_id": serde_json::Value::Null, "title": title, "org_name": org_name,
    })).collect();
    Ok(JsonRes(json!({ "offers": offers })))
}

async fn worker_offer_decide(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>, Json(body): Json<Value>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::PUT, "/api/v1/worker/offers/{id}", &headers)?;
    let worker = require_worker(&state.db, &headers).await?;
    let offer: Option<(uuid::Uuid,)> = sqlx::query_as("SELECT id FROM job_offers WHERE id = $1 AND worker_user_id = $2")
        .bind(id).bind(worker.id).fetch_optional(&state.db).await?;
    if offer.is_none() {
        return Err(AppError::NotFound("العرض غير موجود.".into()));
    }
    let status = body.get("status").and_then(|v| v.as_str()).unwrap_or("");
    if !["ACCEPTED", "DECLINED"].contains(&status) {
        return Err(AppError::Unprocessable("الرد يكون ACCEPTED أو DECLINED.".into()));
    }
    sqlx::query("UPDATE job_offers SET status = $1, responded_at = now() WHERE id = $2")
        .bind(status).bind(id).execute(&state.db).await?;
    Ok(JsonRes(json!({ "status": status })))
}

// ================= المنشآت =================

async fn remove_member(State(state): State<SharedState>, headers: HeaderMap, Path((org_id, member_id)): Path<(uuid::Uuid, uuid::Uuid)>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::DELETE, "/api/v1/organizations/{id}/members/{memberId}", &headers)?;
    let user = require_user(&state.db, &headers).await?;
    let me: Option<(String,)> = sqlx::query_as(
        "SELECT role FROM organization_members WHERE organization_id = $1 AND user_id = $2 AND status = 'ACTIVE'",
    ).bind(org_id).bind(user.id).fetch_optional(&state.db).await?;
    let role = me.map(|r| r.0).unwrap_or_default();
    if role != "OWNER" {
        return Err(AppError::Forbidden("إزالة الأعضاء من صلاحيات المالك.".into()));
    }
    let target: Option<(uuid::Uuid, String)> = sqlx::query_as(
        "SELECT id, role FROM organization_members WHERE id = $1 AND organization_id = $2",
    ).bind(member_id).bind(org_id).fetch_optional(&state.db).await?;
    let (_tid, trole) = target.ok_or_else(|| AppError::NotFound("العضو غير موجود.".into()))?;
    if trole == "OWNER" {
        return Err(AppError::Forbidden("لا يمكن إزالة المالك.".into()));
    }
    sqlx::query("UPDATE organization_members SET status = 'REMOVED' WHERE id = $1")
        .bind(member_id).execute(&state.db).await?;
    Ok(JsonRes(json!({ "removed": true })))
}

// ================= الورش: اللوحة الحالية =================

async fn workshop_current(State(state): State<SharedState>, headers: HeaderMap) -> AppResult<JsonRes<Value>> {
    let (_u, ctx) = org_context(&state, &headers).await?;
    if ctx.org_type != "WORKSHOP" {
        return Err(AppError::NotFound("منشأتك ليست ورشة.".into()));
    }
    let w: Option<(uuid::Uuid, Option<String>, Option<i32>, Option<String>, Option<String>, i32, i32, i32, Option<String>, Option<i32>, i32, bool)> = sqlx::query_as(
        "SELECT id, about, governorate_id, city, address, machines_count, workers_count, capacity_per_day,
                capacity_unit, lead_time_days, min_order_qty, accepting_orders
         FROM workshops WHERE organization_id = $1",
    ).bind(ctx.org_id).fetch_optional(&state.db).await?;
    let (wid, about, gov, city, address, machines, workers, capacity, unit, lead, min_qty, accepting) =
        w.ok_or_else(|| AppError::NotFound("ملف الورشة غير موجود.".into()))?;
    let machines_rows: Vec<(uuid::Uuid, String, Option<String>, i32, Option<String>)> = sqlx::query_as(
        "SELECT id, machine_type, brand, count, notes FROM workshop_machines WHERE workshop_id = $1",
    ).bind(wid).fetch_all(&state.db).await?;
    let specs: Vec<(String,)> = sqlx::query_as(
        "SELECT s.name_ar FROM workshop_skills ws JOIN specialties s ON s.id = ws.specialty_id WHERE ws.workshop_id = $1",
    ).bind(wid).fetch_all(&state.db).await?;
    let machines_json: Vec<Value> = machines_rows.into_iter().map(|(id, mtype, brand, count, notes)| json!({
        "id": id, "machine_type": mtype, "brand": brand, "count": count, "notes": notes,
    })).collect();
    Ok(JsonRes(json!({ "workshop": {
        "id": wid, "about": about, "governorate_id": gov, "city": city, "address": address,
        "machines_count": machines, "workers_count": workers, "capacity_per_day": capacity,
        "capacity_unit": unit, "lead_time_days": lead, "min_order_qty": min_qty,
        "accepting_orders": accepting, "machines": machines_json,
        "specialties": specs.into_iter().map(|(s,)| s).collect::<Vec<_>>(),
    }})))
}

async fn workshop_update(State(state): State<SharedState>, headers: HeaderMap, Json(body): Json<Value>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::PUT, "/api/v1/workshops/current", &headers)?;
    let (_u, ctx) = org_editor_context(&state, &headers).await?;
    if ctx.org_type != "WORKSHOP" {
        return Err(AppError::Forbidden("هذه الواجهة للورش فقط.".into()));
    }
    let w: Option<(uuid::Uuid, Option<String>, Option<i32>, Option<String>, Option<String>, i32, i32, i32, Option<String>, Option<i32>, i32, bool)> = sqlx::query_as(
        "SELECT id, about, governorate_id, city, address, machines_count, workers_count, capacity_per_day,
                capacity_unit, lead_time_days, min_order_qty, accepting_orders
         FROM workshops WHERE organization_id = $1",
    ).bind(ctx.org_id).fetch_optional(&state.db).await?;
    let (wid, about, gov, city, address, machines, workers, capacity, unit, lead, min_qty, accepting) =
        w.ok_or_else(|| AppError::NotFound("ملف الورشة غير موجود.".into()))?;

    sqlx::query(
        "UPDATE workshops SET
            about = COALESCE($1, about),
            governorate_id = COALESCE($2, governorate_id),
            city = COALESCE($3, city),
            address = COALESCE($4, address),
            machines_count = COALESCE($5, machines_count),
            workers_count = COALESCE($6, workers_count),
            capacity_per_day = COALESCE($7, capacity_per_day),
            capacity_unit = COALESCE($8, capacity_unit),
            min_order_qty = COALESCE($9, min_order_qty),
            lead_time_days = COALESCE($10, lead_time_days),
            accepting_orders = COALESCE($11, accepting_orders),
            updated_at = now()
         WHERE id = $12",
    )
    .bind(opt_str(&body, "about", 3000).or(about.clone()))
    .bind(opt_i64(&body, "governorate_id", 1, 40).map(|v| v as i32).or(gov))
    .bind(opt_str(&body, "city", 100).or(city.clone()))
    .bind(opt_str(&body, "address", 300).or(address.clone()))
    .bind(opt_i64(&body, "machines_count", 0, 5000).map(|v| v as i32).unwrap_or(machines))
    .bind(opt_i64(&body, "workers_count", 0, 5000).map(|v| v as i32).unwrap_or(workers))
    .bind(opt_i64(&body, "capacity_per_day", 0, 1_000_000).map(|v| v as i32).unwrap_or(capacity))
    .bind(opt_str(&body, "capacity_unit", 40).or(unit.clone()))
    .bind(opt_i64(&body, "min_order_qty", 1, 100_000).map(|v| v as i32).unwrap_or(min_qty))
    .bind(opt_i64(&body, "lead_time_days", 0, 365).map(|v| v as i32).or(lead))
    .bind(opt_bool(&body, "accepting_orders").unwrap_or(accepting))
    .bind(wid)
    .execute(&state.db).await?;

    // الماكينات — قائمة كاملة تستبدل
    if let Some(machines_list) = body.get("machines").and_then(|v| v.as_array()) {
        sqlx::query("DELETE FROM workshop_machines WHERE workshop_id = $1").bind(wid).execute(&state.db).await?;
        for m in machines_list.iter().take(50) {
            let mtype = m.get("machine_type").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
            if mtype.is_empty() { continue; }
            let count = m.get("count").and_then(|v| v.as_i64()).unwrap_or(1).clamp(1, 5000) as i32;
            sqlx::query(
                "INSERT INTO workshop_machines (id, workshop_id, machine_type, brand, count, notes) VALUES ($1, $2, $3, $4, $5, $6)",
            )
            .bind(uuid::Uuid::new_v4()).bind(wid)
            .bind(mtype.chars().take(100).collect::<String>())
            .bind(m.get("brand").and_then(|v| v.as_str()).map(|s| s.chars().take(100).collect::<String>()))
            .bind(count)
            .bind(m.get("notes").and_then(|v| v.as_str()).map(|s| s.chars().take(300).collect::<String>()))
            .execute(&state.db).await?;
        }
        sqlx::query(
            "UPDATE workshops SET machines_count = (SELECT COALESCE(SUM(count),0) FROM workshop_machines WHERE workshop_id = $1) WHERE id = $1",
        ).bind(wid).execute(&state.db).await?;
    }

    // التخصصات — بالاسم
    if let Some(specs) = body.get("specialties").and_then(|v| v.as_array()) {
        sqlx::query("DELETE FROM workshop_skills WHERE workshop_id = $1").bind(wid).execute(&state.db).await?;
        for s in specs.iter().take(15) {
            let name = s.as_str().unwrap_or("").trim().to_string();
            if name.is_empty() { continue; }
            let sp: Option<(i32,)> = sqlx::query_as("SELECT id FROM specialties WHERE name_ar = $1 OR name_en = $1")
                .bind(&name).fetch_optional(&state.db).await?;
            if let Some((sp_id,)) = sp {
                sqlx::query("INSERT INTO workshop_skills (workshop_id, specialty_id) VALUES ($1, $2)")
                    .bind(wid).bind(sp_id).execute(&state.db).await?;
            }
        }
    }

    // الطاقة الإنتاجية
    if let Some(cap_list) = body.get("capacity_list").and_then(|v| v.as_array()) {
        sqlx::query("DELETE FROM production_capacity WHERE workshop_id = $1").bind(wid).execute(&state.db).await?;
        for c in cap_list.iter().take(10) {
            let pt = c.get("product_type").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
            if pt.is_empty() { continue; }
            sqlx::query(
                "INSERT INTO production_capacity (workshop_id, product_type, daily_capacity, unit_price_min, unit_price_max, notes)
                 VALUES ($1, $2, $3, $4, $5, $6)",
            )
            .bind(wid)
            .bind(pt.chars().take(100).collect::<String>())
            .bind(c.get("daily_capacity").and_then(|v| v.as_i64()).unwrap_or(0).clamp(0, 1_000_000) as i32)
            .bind(c.get("unit_price_min").and_then(|v| v.as_f64()))
            .bind(c.get("unit_price_max").and_then(|v| v.as_f64()))
            .bind(c.get("notes").and_then(|v| v.as_str()).map(|s| s.chars().take(300).collect::<String>()))
            .execute(&state.db).await?;
        }
    }
    Ok(JsonRes(json!({ "updated": true })))
}

async fn workshop_accepting(State(state): State<SharedState>, headers: HeaderMap, Json(body): Json<Value>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::POST, "/api/v1/workshops/current/accepting-orders", &headers)?;
    let (_u, ctx) = org_editor_context(&state, &headers).await?;
    if ctx.org_type != "WORKSHOP" {
        return Err(AppError::Forbidden("هذه الواجهة للورش فقط.".into()));
    }
    let accepting = opt_bool(&body, "accepting_orders").unwrap_or(false);
    let w: Option<(uuid::Uuid,)> = sqlx::query_as("SELECT id FROM workshops WHERE organization_id = $1")
        .bind(ctx.org_id).fetch_optional(&state.db).await?;
    let (wid,) = w.ok_or_else(|| AppError::NotFound("ملف الورشة غير موجود.".into()))?;
    sqlx::query("UPDATE workshops SET accepting_orders = $1, updated_at = now() WHERE id = $2")
        .bind(accepting).bind(wid).execute(&state.db).await?;
    Ok(JsonRes(json!({ "accepting_orders": accepting })))
}

// ================= الإنتاج: دورة الحالات (11 حالة) =================

async fn review_offers(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::POST, "/api/v1/production-orders/{id}/review-offers", &headers)?;
    let (_u, ctx) = org_editor_context(&state, &headers).await?;
    let o: Option<(uuid::Uuid, String)> = sqlx::query_as("SELECT id, status::text FROM production_orders WHERE id = $1")
        .bind(id).fetch_optional(&state.db).await?;
    let (oid, status) = o.ok_or_else(|| AppError::NotFound("الطلبية غير موجودة ضمن منشأتك.".into()))?;
    let org_check: Option<(uuid::Uuid,)> = sqlx::query_as("SELECT organization_id FROM production_orders WHERE id = $1")
        .bind(oid).fetch_optional(&state.db).await?;
    if org_check.map(|r| r.0) != Some(ctx.org_id) {
        return Err(AppError::NotFound("الطلبية غير موجودة ضمن منشأتك.".into()));
    }
    if status != "RECEIVING_OFFERS" {
        return Err(AppError::Forbidden("الطلبية ليست في مرحلة استقبال العروض.".into()));
    }
    sqlx::query("UPDATE production_orders SET status = 'REVIEWING_OFFERS', updated_at = now() WHERE id = $1").bind(oid).execute(&state.db).await?;
    sqlx::query("UPDATE production_bids SET status = 'UNDER_REVIEW' WHERE order_id = $1 AND status = 'SUBMITTED'").bind(oid).execute(&state.db).await?;
    Ok(JsonRes(json!({ "status": "REVIEWING_OFFERS" })))
}

async fn start_production(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::POST, "/api/v1/production-orders/{id}/start-production", &headers)?;
    let (_u, ctx) = org_editor_context(&state, &headers).await?;
    let agr: Option<(uuid::Uuid, uuid::Uuid, uuid::Uuid, String, bool, bool, String)> = sqlx::query_as(
        "SELECT a.id, a.factory_organization_id, a.workshop_organization_id, a.status::text, a.signed_factory_at IS NOT NULL, a.signed_workshop_at IS NOT NULL, po.status::text
         FROM production_agreements a JOIN production_orders po ON po.id = a.order_id WHERE a.order_id = $1",
    ).bind(id).fetch_optional(&state.db).await?;
    let (agr_id, factory_org, workshop_org, status, signed_factory, signed_workshop, order_status) =
        agr.ok_or_else(|| AppError::NotFound("لا توجد اتفاقية لهذه الطلبية.".into()))?;
    if factory_org != ctx.org_id && workshop_org != ctx.org_id {
        return Err(AppError::Forbidden("الطلبية ليست ضمن تعاقدات منشأتك.".into()));
    }
    if status != "ACTIVE" || !signed_factory || !signed_workshop {
        return Err(AppError::Forbidden("بدء الإنتاج يتطلب توقيع الاتفاقية من الطرفين.".into()));
    }
    if order_status != "AWARDED" {
        return Err(AppError::Conflict("بدء التنفيذ متاح للطلبيات المرسّاة فقط (AWARDED) — الطلبية في حالة متقدمة.".into()));
    }
    sqlx::query("UPDATE production_orders SET status = 'IN_PRODUCTION', updated_at = now() WHERE id = $1 AND status = 'AWARDED'").bind(id).execute(&state.db).await?;
    sqlx::query("UPDATE production_milestones SET status = 'IN_PROGRESS' WHERE agreement_id = $1 AND seq = 1").bind(agr_id).execute(&state.db).await?;
    Ok(JsonRes(json!({ "status": "IN_PRODUCTION" })))
}

async fn cancel_order(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::POST, "/api/v1/production-orders/{id}/cancel", &headers)?;
    let (_u, ctx) = org_editor_context(&state, &headers).await?;
    let o: Option<(uuid::Uuid, String)> = sqlx::query_as("SELECT organization_id, status::text FROM production_orders WHERE id = $1")
        .bind(id).fetch_optional(&state.db).await?;
    let (org_id, status) = o.ok_or_else(|| AppError::NotFound("الطلبية غير موجودة ضمن منشأتك.".into()))?;
    if org_id != ctx.org_id {
        return Err(AppError::NotFound("الطلبية غير موجودة ضمن منشأتك.".into()));
    }
    if status == "COMPLETED" || status == "CANCELLED" {
        return Err(AppError::Forbidden("لا يمكن إلغاء طلبية مكتملة أو ملغاة.".into()));
    }
    sqlx::query("UPDATE production_orders SET status = 'CANCELLED', updated_at = now() WHERE id = $1").bind(id).execute(&state.db).await?;
    // إلغاء الاتفاقية المرتبطة أيضاً — لا تبقى نشطة على طلبية ملغاة
    sqlx::query("UPDATE production_agreements SET status = 'CANCELLED' WHERE order_id = $1 AND status IN ('ACTIVE','DISPUTED')")
        .bind(id).execute(&state.db).await?;
    Ok(JsonRes(json!({ "status": "CANCELLED" })))
}

async fn dispute_order(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>, Json(body): Json<Value>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::POST, "/api/v1/production-orders/{id}/dispute", &headers)?;
    let user = require_user(&state.db, &headers).await?;
    let (_u, ctx) = org_context(&state, &headers).await?;
    let o: Option<(uuid::Uuid,)> = sqlx::query_as("SELECT organization_id FROM production_orders WHERE id = $1")
        .bind(id).fetch_optional(&state.db).await?;
    let order_org = o.map(|r| r.0).ok_or_else(|| AppError::NotFound("الطلبية غير موجودة.".into()))?;
    let agr: Option<(uuid::Uuid, uuid::Uuid)> = sqlx::query_as(
        "SELECT id, workshop_organization_id FROM production_agreements WHERE order_id = $1",
    ).bind(id).fetch_optional(&state.db).await?;
    let involved = match &agr {
        Some((_, ws)) => vec![order_org, *ws],
        None => vec![order_org],
    };
    if !involved.contains(&ctx.org_id) {
        return Err(AppError::Forbidden("الطلبية ليست ضمن تعاقدات منشأتك.".into()));
    }
    let (agr_id, _) = agr.ok_or_else(|| AppError::Forbidden("النزاع يتطلب اتفاقية قائمة.".into()))?;
    sqlx::query("UPDATE production_orders SET status = 'DISPUTED', updated_at = now() WHERE id = $1").bind(id).execute(&state.db).await?;
    sqlx::query("UPDATE production_agreements SET status = 'DISPUTED' WHERE id = $1").bind(agr_id).execute(&state.db).await?;
    let reason = opt_str(&body, "reason", 2000).unwrap_or_else(|| "نزاع مفتوح من أحد الأطراف".to_string());
    sqlx::query(
        "INSERT INTO moderation_reports (id, reporter_user_id, target_type, target_id, conversation_id, reason, details, status, created_at)
         VALUES ($1, $2, 'ORDER', $3, NULL, 'نزاع على طلبية إنتاج', $4, 'OPEN', now())",
    )
    .bind(uuid::Uuid::new_v4()).bind(user.id).bind(id.to_string()).bind(&reason)
    .execute(&state.db).await?;
    Ok(JsonRes(json!({ "status": "DISPUTED" })))
}

// ================= الاتفاقيات =================

#[derive(sqlx::FromRow)]
struct AgreementRow {
    id: uuid::Uuid,
    order_id: uuid::Uuid,
    bid_id: uuid::Uuid,
    factory_organization_id: uuid::Uuid,
    workshop_organization_id: uuid::Uuid,
    unit_price: f64,
    total_price: f64,
    duration_days: i32,
    deadline: Option<chrono::NaiveDate>,
    terms_snapshot: String,
    status: String,
    created_at: chrono::DateTime<chrono::Utc>,
    signed_factory_at: Option<chrono::DateTime<chrono::Utc>>,
    signed_workshop_at: Option<chrono::DateTime<chrono::Utc>>,
    completed_at: Option<chrono::DateTime<chrono::Utc>>,
    product_type: String,
    quantity: i32,
}

fn agreement_json(a: &AgreementRow, factory_name: Option<&str>, workshop_name: Option<&str>, order_status: Option<&str>) -> Value {
    let terms: Value = serde_json::from_str(&a.terms_snapshot).unwrap_or(Value::Null);
    json!({
        "id": a.id, "order_id": a.order_id, "bid_id": a.bid_id,
        "factory_organization_id": a.factory_organization_id,
        "workshop_organization_id": a.workshop_organization_id,
        "unit_price": a.unit_price, "total_price": a.total_price,
        "duration_days": a.duration_days,
        "deadline": a.deadline.map(|d| d.to_string()),
        "terms_snapshot": a.terms_snapshot, "terms": terms,
        "status": a.status, "created_at": a.created_at.to_rfc3339(),
        "signed_factory_at": a.signed_factory_at.map(|t| t.to_rfc3339()),
        "signed_workshop_at": a.signed_workshop_at.map(|t| t.to_rfc3339()),
        "completed_at": a.completed_at.map(|t| t.to_rfc3339()),
        "product_type": a.product_type, "quantity": a.quantity,
        "order_status": order_status,
        "factory_name": factory_name, "workshop_name": workshop_name,
    })
}

async fn milestones_json(db: &sqlx::PgPool, agr_id: uuid::Uuid) -> AppResult<Vec<Value>> {
    let rows: Vec<(uuid::Uuid, i32, String, Option<String>, Option<chrono::NaiveDate>, String, Option<chrono::DateTime<chrono::Utc>>)> = sqlx::query_as(
        "SELECT id, seq, title, description, due_date, status::text, done_at FROM production_milestones WHERE agreement_id = $1 ORDER BY seq",
    ).bind(agr_id).fetch_all(db).await?;
    Ok(rows.into_iter().map(|(id, seq, title, desc, due, status, done)| json!({
        "id": id, "seq": seq, "title": title, "description": desc,
        "due_date": due.map(|d| d.to_string()), "status": status,
        "done_at": done.map(|t| t.to_rfc3339()),
    })).collect())
}

async fn deliveries_json(db: &sqlx::PgPool, agr_id: uuid::Uuid) -> AppResult<Vec<Value>> {
    let rows: Vec<(uuid::Uuid, Option<uuid::Uuid>, i32, Option<String>, String, chrono::DateTime<chrono::Utc>, Option<chrono::DateTime<chrono::Utc>>)> = sqlx::query_as(
        "SELECT id, milestone_id, quantity, notes, status::text, delivered_at, reviewed_at FROM production_deliveries WHERE agreement_id = $1 ORDER BY delivered_at DESC",
    ).bind(agr_id).fetch_all(db).await?;
    Ok(rows.into_iter().map(|(id, mid, qty, notes, status, delivered, reviewed)| json!({
        "id": id, "milestone_id": mid, "quantity": qty, "notes": notes, "status": status,
        "delivered_at": delivered.to_rfc3339(), "reviewed_at": reviewed.map(|t| t.to_rfc3339()),
    })).collect())
}

async fn agreements_mine(State(state): State<SharedState>, headers: HeaderMap) -> AppResult<JsonRes<Value>> {
    let (_u, ctx) = org_context(&state, &headers).await?;
    let rows: Vec<AgreementRow> = sqlx::query_as(
        "SELECT a.id, a.order_id, a.bid_id, a.factory_organization_id, a.workshop_organization_id,
                a.unit_price, a.total_price, a.duration_days, a.deadline, a.terms_snapshot, a.status::text,
                a.created_at, a.signed_factory_at, a.signed_workshop_at, a.completed_at,
                po.product_type, po.quantity
         FROM production_agreements a
         JOIN production_orders po ON po.id = a.order_id
         WHERE a.factory_organization_id = $1 OR a.workshop_organization_id = $1
         ORDER BY a.created_at DESC LIMIT 200",
    ).bind(ctx.org_id).fetch_all(&state.db).await?;
    let mut agreements = Vec::new();
    for a in &rows {
        let fo: Option<(String,)> = sqlx::query_as("SELECT name FROM organizations WHERE id = $1").bind(a.factory_organization_id).fetch_optional(&state.db).await?;
        let wo: Option<(String,)> = sqlx::query_as("SELECT name FROM organizations WHERE id = $1").bind(a.workshop_organization_id).fetch_optional(&state.db).await?;
        let os: Option<(String,)> = sqlx::query_as("SELECT status::text FROM production_orders WHERE id = $1").bind(a.order_id).fetch_optional(&state.db).await?;
        agreements.push(agreement_json(a, fo.map(|r| r.0).as_deref(), wo.map(|r| r.0).as_deref(), os.map(|r| r.0).as_deref()));
    }
    Ok(JsonRes(json!({ "agreements": agreements })))
}

async fn agreement_of_order(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>) -> AppResult<JsonRes<Value>> {
    let user = require_user(&state.db, &headers).await?;
    let agr: Option<AgreementRow> = sqlx::query_as(
        "SELECT a.id, a.order_id, a.bid_id, a.factory_organization_id, a.workshop_organization_id,
                a.unit_price, a.total_price, a.duration_days, a.deadline, a.terms_snapshot, a.status::text,
                a.created_at, a.signed_factory_at, a.signed_workshop_at, a.completed_at,
                po.product_type, po.quantity
         FROM production_agreements a JOIN production_orders po ON po.id = a.order_id WHERE a.order_id = $1",
    ).bind(id).fetch_optional(&state.db).await?;
    let Some(a) = agr else { return Ok(JsonRes(json!({ "agreement": null }))); };
    let my_orgs: Vec<(uuid::Uuid,)> = sqlx::query_as(
        "SELECT organization_id FROM organization_members WHERE user_id = $1 AND status = 'ACTIVE'",
    ).bind(user.id).fetch_all(&state.db).await?;
    let mine: Vec<uuid::Uuid> = my_orgs.into_iter().map(|r| r.0).collect();
    if !mine.contains(&a.factory_organization_id) && !mine.contains(&a.workshop_organization_id) && user.user_type != "ADMIN" {
        return Err(AppError::Forbidden("الاتفاقية ليست ضمن منشأتك.".into()));
    }
    let milestones = milestones_json(&state.db, a.id).await?;
    let deliveries = deliveries_json(&state.db, a.id).await?;
    let fo: Option<(String,)> = sqlx::query_as("SELECT name FROM organizations WHERE id = $1").bind(a.factory_organization_id).fetch_optional(&state.db).await?;
    let wo: Option<(String,)> = sqlx::query_as("SELECT name FROM organizations WHERE id = $1").bind(a.workshop_organization_id).fetch_optional(&state.db).await?;
    let mut aj = agreement_json(&a, fo.map(|r| r.0).as_deref(), wo.map(|r| r.0).as_deref(), None);
    aj["milestones"] = json!(milestones);
    aj["deliveries"] = json!(deliveries);
    Ok(JsonRes(json!({ "agreement": aj })))
}

async fn agreement_detail(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>) -> AppResult<JsonRes<Value>> {
    let user = require_user(&state.db, &headers).await?;
    let agr: Option<AgreementRow> = sqlx::query_as(
        "SELECT a.id, a.order_id, a.bid_id, a.factory_organization_id, a.workshop_organization_id,
                a.unit_price, a.total_price, a.duration_days, a.deadline, a.terms_snapshot, a.status::text,
                a.created_at, a.signed_factory_at, a.signed_workshop_at, a.completed_at,
                po.product_type, po.quantity
         FROM production_agreements a JOIN production_orders po ON po.id = a.order_id WHERE a.id = $1",
    ).bind(id).fetch_optional(&state.db).await?;
    let a = agr.ok_or_else(|| AppError::NotFound("الاتفاقية غير موجودة.".into()))?;
    let my_orgs: Vec<(uuid::Uuid,)> = sqlx::query_as(
        "SELECT organization_id FROM organization_members WHERE user_id = $1 AND status = 'ACTIVE'",
    ).bind(user.id).fetch_all(&state.db).await?;
    let mine: Vec<uuid::Uuid> = my_orgs.into_iter().map(|r| r.0).collect();
    if !mine.contains(&a.factory_organization_id) && !mine.contains(&a.workshop_organization_id) && user.user_type != "ADMIN" {
        return Err(AppError::Forbidden("الاتفاقية ليست ضمن منشأتك.".into()));
    }
    let milestones = milestones_json(&state.db, a.id).await?;
    let deliveries = deliveries_json(&state.db, a.id).await?;
    let fo: Option<(String,)> = sqlx::query_as("SELECT name FROM organizations WHERE id = $1").bind(a.factory_organization_id).fetch_optional(&state.db).await?;
    let wo: Option<(String,)> = sqlx::query_as("SELECT name FROM organizations WHERE id = $1").bind(a.workshop_organization_id).fetch_optional(&state.db).await?;
    let aj = agreement_json(&a, fo.map(|r| r.0).as_deref(), wo.map(|r| r.0).as_deref(), None);
    Ok(JsonRes(json!({ "agreement": aj, "milestones": milestones, "deliveries": deliveries })))
}

async fn sign_agreement(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::POST, "/api/v1/agreements/{id}/sign", &headers)?;
    let (_u, ctx) = org_editor_context(&state, &headers).await?;
    let agr: Option<(uuid::Uuid, uuid::Uuid, uuid::Uuid, String, bool, bool)> = sqlx::query_as(
        "SELECT id, factory_organization_id, workshop_organization_id, status::text, signed_factory_at IS NOT NULL, signed_workshop_at IS NOT NULL
         FROM production_agreements WHERE id = $1",
    ).bind(id).fetch_optional(&state.db).await?;
    let (agr_id, factory_org, workshop_org, status, signed_factory, signed_workshop) =
        agr.ok_or_else(|| AppError::NotFound("الاتفاقية غير موجودة.".into()))?;
    if status != "ACTIVE" {
        return Err(AppError::Forbidden("توقيع اتفاقية غير نشطة غير ممكن.".into()));
    }
    if factory_org == ctx.org_id {
        if signed_factory {
            return Err(AppError::Conflict("وقّعت منشأتك هذه الاتفاقية مسبقاً.".into()));
        }
        sqlx::query("UPDATE production_agreements SET signed_factory_at = now() WHERE id = $1").bind(agr_id).execute(&state.db).await?;
    } else if workshop_org == ctx.org_id {
        if signed_workshop {
            return Err(AppError::Conflict("وقّعت منشأتك هذه الاتفاقية مسبقاً.".into()));
        }
        sqlx::query("UPDATE production_agreements SET signed_workshop_at = now() WHERE id = $1").bind(agr_id).execute(&state.db).await?;
    } else {
        return Err(AppError::Forbidden("الاتفاقية ليست ضمن منشأتك.".into()));
    }
    Ok(JsonRes(json!({ "signed": true })))
}

async fn review_delivery(State(state): State<SharedState>, headers: HeaderMap, Path((agr_id, delivery_id)): Path<(uuid::Uuid, uuid::Uuid)>, Json(body): Json<Value>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::PUT, "/api/v1/agreements/{id}/deliveries/{did}", &headers)?;
    let (_u, ctx) = org_editor_context(&state, &headers).await?;
    let agr: Option<(uuid::Uuid, uuid::Uuid)> = sqlx::query_as(
        "SELECT order_id, factory_organization_id FROM production_agreements WHERE id = $1",
    ).bind(agr_id).fetch_optional(&state.db).await?;
    let (order_id, factory_org) = agr.ok_or_else(|| AppError::Forbidden("مراجعة التسليمات من صلاحيات المصنع (فحص الجودة).".into()))?;
    if factory_org != ctx.org_id {
        return Err(AppError::Forbidden("مراجعة التسليمات من صلاحيات المصنع (فحص الجودة).".into()));
    }
    let d: Option<(uuid::Uuid,)> = sqlx::query_as("SELECT id FROM production_deliveries WHERE id = $1 AND agreement_id = $2")
        .bind(delivery_id).bind(agr_id).fetch_optional(&state.db).await?;
    if d.is_none() {
        return Err(AppError::NotFound("التسليم غير موجود.".into()));
    }
    let status = body.get("status").and_then(|v| v.as_str()).unwrap_or("");
    if !["APPROVED", "REJECTED"].contains(&status) {
        return Err(AppError::Unprocessable("الحالة APPROVED أو REJECTED.".into()));
    }
    sqlx::query("UPDATE production_deliveries SET status = $1, reviewed_at = now() WHERE id = $2")
        .bind(status).bind(delivery_id).execute(&state.db).await?;
    if status == "APPROVED" {
        let approved: Option<(i64,)> = sqlx::query_as(
            "SELECT COALESCE(SUM(quantity),0) FROM production_deliveries WHERE agreement_id = $1 AND status = 'APPROVED'",
        ).bind(agr_id).fetch_optional(&state.db).await?;
        let qty: Option<(i32,)> = sqlx::query_as("SELECT quantity FROM production_orders WHERE id = $1")
            .bind(order_id).fetch_optional(&state.db).await?;
        if approved.map(|r| r.0).unwrap_or(0) >= qty.map(|r| r.0).unwrap_or(0) as i64 {
            sqlx::query("UPDATE production_orders SET status = 'DELIVERED', updated_at = now() WHERE id = $1").bind(order_id).execute(&state.db).await?;
        } else {
            sqlx::query("UPDATE production_orders SET status = 'IN_PRODUCTION', updated_at = now() WHERE id = $1 AND status != 'IN_PRODUCTION'").bind(order_id).execute(&state.db).await?;
        }
    }
    Ok(JsonRes(json!({ "status": status })))
}

// ================= عروض الورشة =================

#[derive(sqlx::FromRow)]
struct WorkshopBidRow {
    id: uuid::Uuid,
    order_id: uuid::Uuid,
    bidder_organization_id: uuid::Uuid,
    unit_price: f64,
    total_price: f64,
    duration_days: i32,
    monthly_capacity: Option<i32>,
    conditions: Option<String>,
    notes: Option<String>,
    status: String,
    created_at: chrono::DateTime<chrono::Utc>,
    product_type: String,
    quantity: i32,
    deadline: Option<chrono::NaiveDate>,
    order_status: String,
    target_price: Option<f64>,
    factory_name: String,
    factory_verification: String,
    governorate: Option<String>,
    city: Option<String>,
}

async fn workshop_bids(State(state): State<SharedState>, headers: HeaderMap) -> AppResult<JsonRes<Value>> {
    let (_u, ctx) = org_context(&state, &headers).await?;
    let rows: Vec<WorkshopBidRow> = sqlx::query_as(
        "SELECT b.id, b.order_id, b.bidder_organization_id, b.unit_price, b.total_price, b.duration_days,
                b.monthly_capacity, b.conditions, b.notes, b.status::text, b.created_at,
                po.product_type, po.quantity, po.deadline, po.status::text AS order_status, po.target_price,
                o.name AS factory_name, o.verification_status::text AS factory_verification,
                g.name_ar AS governorate, o.city
         FROM production_bids b
         JOIN production_orders po ON po.id = b.order_id
         JOIN organizations o ON o.id = po.organization_id
         LEFT JOIN governorates g ON g.id = o.governorate_id
         WHERE b.bidder_organization_id = $1
         ORDER BY b.created_at DESC LIMIT 500",
    ).bind(ctx.org_id).fetch_all(&state.db).await?;
    let bids: Vec<Value> = rows.into_iter().map(|r| json!({
        "id": r.id, "order_id": r.order_id, "bidder_organization_id": r.bidder_organization_id,
        "unit_price": r.unit_price, "total_price": r.total_price, "duration_days": r.duration_days,
        "monthly_capacity": r.monthly_capacity, "conditions": r.conditions, "notes": r.notes,
        "status": r.status, "created_at": r.created_at.to_rfc3339(),
        "product_type": r.product_type, "quantity": r.quantity,
        "deadline": r.deadline.map(|d| d.to_string()), "order_status": r.order_status,
        "target_price": r.target_price, "factory_name": r.factory_name,
        "factory_verification": r.factory_verification,
        "governorate": r.governorate, "city": r.city,
    })).collect();
    Ok(JsonRes(json!({ "bids": bids })))
}

async fn update_bid(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>, Json(body): Json<Value>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::PUT, "/api/v1/workshop/bids/{id}", &headers)?;
    let (_u, ctx) = org_editor_context(&state, &headers).await?;
    let b: Option<(uuid::Uuid, uuid::Uuid, String, f64, f64, i32, Option<i32>, Option<String>, Option<String>)> = sqlx::query_as(
        "SELECT id, order_id, status::text, unit_price, total_price, duration_days, monthly_capacity, conditions, notes
         FROM production_bids WHERE id = $1 AND bidder_organization_id = $2",
    ).bind(id).bind(ctx.org_id).fetch_optional(&state.db).await?;
    let (bid_id, order_id, status, unit, total, days, cap, conditions, notes) =
        b.ok_or_else(|| AppError::NotFound("العرض غير موجود.".into()))?;
    if status != "SUBMITTED" {
        return Err(AppError::Forbidden("التعديل متاح للعروض غير المحسومة فقط.".into()));
    }
    let order: Option<(String,)> = sqlx::query_as("SELECT status::text FROM production_orders WHERE id = $1")
        .bind(order_id).fetch_optional(&state.db).await?;
    if let Some((os,)) = &order {
        if !["RECEIVING_OFFERS", "PUBLISHED"].contains(&os.as_str()) {
            return Err(AppError::Forbidden("الطلبية خرجت من مرحلة العروض.".into()));
        }
    }
    sqlx::query(
        "UPDATE production_bids SET unit_price = $1, total_price = $2, duration_days = $3,
                monthly_capacity = $4, conditions = $5, notes = $6
         WHERE id = $7",
    )
    .bind(opt_f64(&body, "unit_price", 0.01, 100_000.0).unwrap_or(unit))
    .bind(opt_f64(&body, "total_price", 0.01, 100_000_000.0).unwrap_or(total))
    .bind(opt_i64(&body, "duration_days", 1, 365).map(|v| v as i32).unwrap_or(days))
    .bind(opt_i64(&body, "monthly_capacity", 0, 1_000_000).map(|v| v as i32).or(cap))
    .bind(opt_str(&body, "conditions", 1000).or(conditions))
    .bind(opt_str(&body, "notes", 2000).or(notes))
    .bind(bid_id)
    .execute(&state.db).await?;
    Ok(JsonRes(json!({ "updated": true })))
}

// ================= المراسلات: الإبلاغ والدعم =================

async fn report_conversation(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>, Json(body): Json<Value>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::POST, "/api/v1/conversations/{id}/report", &headers)?;
    let user = require_user(&state.db, &headers).await?;
    // الإبلاغ من أطراف المحادثة فقط — لا بلاغات عشوائية على محادثات الآخرين
    let conv: Option<(uuid::Uuid, uuid::Uuid)> = sqlx::query_as(
        "SELECT organization_id, worker_user_id FROM conversations WHERE id = $1",
    ).bind(id).fetch_optional(&state.db).await?;
    let (conv_org, conv_worker) = conv.ok_or_else(|| AppError::NotFound("المحادثة غير موجودة.".into()))?;
    if user.id != conv_worker && user.user_type != "ADMIN" {
        let m: Option<(uuid::Uuid,)> = sqlx::query_as(
            "SELECT id FROM organization_members WHERE organization_id = $1 AND user_id = $2 AND status = 'ACTIVE'",
        ).bind(conv_org).bind(user.id).fetch_optional(&state.db).await?;
        if m.is_none() {
            return Err(AppError::Forbidden("الإبلاغ من أطراف المحادثة فقط.".into()));
        }
    }
    let reason = body.get("reason").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
    if reason.chars().count() < 5 {
        return Err(AppError::Unprocessable("سبب الإبلاغ مطلوب.".into()));
    }
    sqlx::query(
        "INSERT INTO moderation_reports (id, reporter_user_id, target_type, target_id, conversation_id, reason, details, status, created_at)
         VALUES ($1, $2, 'CONVERSATION', $3, $3, $4, $5, 'OPEN', now())",
    )
    .bind(uuid::Uuid::new_v4()).bind(user.id).bind(id)
    .bind(reason.chars().take(200).collect::<String>())
    .bind(opt_str(&body, "details", 2000))
    .execute(&state.db).await?;
    Ok(JsonRes(json!({ "reported": true })))
}

async fn support_message(State(state): State<SharedState>, headers: HeaderMap, Json(body): Json<Value>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::POST, "/api/v1/support/messages", &headers)?;
    let user = require_user(&state.db, &headers).await?;
    let reason = body.get("reason").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
    if reason.chars().count() < 5 {
        return Err(AppError::Unprocessable("الموضوع مطلوب (5 أحرف على الأقل).".into()));
    }
    let details = body.get("details").and_then(|v| v.as_str()).map(|s| s.chars().take(2000).collect::<String>());
    sqlx::query(
        "INSERT INTO moderation_reports (id, reporter_user_id, target_type, target_id, conversation_id, reason, details, status, created_at)
         VALUES ($1, $2, 'USER', $3, NULL, $4, $5, 'OPEN', now())",
    )
    .bind(uuid::Uuid::new_v4()).bind(user.id).bind(user.id)
    .bind(format!("رسالة دعم: {}", &reason.chars().take(200).collect::<String>()))
    .bind(details)
    .execute(&state.db).await?;
    Ok(JsonRes(json!({ "received": true })))
}

// ================= الفوترة =================

async fn employer_billing(State(state): State<SharedState>, headers: HeaderMap) -> AppResult<JsonRes<Value>> {
    let (_u, ctx) = org_context(&state, &headers).await?;
    let rows: Vec<(uuid::Uuid, String, String, String, f64, String, String, chrono::DateTime<chrono::Utc>, Option<chrono::DateTime<chrono::Utc>>, Option<chrono::DateTime<chrono::Utc>>)> = sqlx::query_as(
        "SELECT i.id, i.kind::text, i.action::text, i.description, i.amount, i.status::text, i.currency,
                i.created_at, i.paid_at, i.due_at
         FROM invoices i WHERE i.organization_id = $1 ORDER BY i.created_at DESC LIMIT 100",
    ).bind(ctx.org_id).fetch_all(&state.db).await?;
    let mut invoices = Vec::new();
    for (id, kind, action, desc, amount, status, currency, created, paid, due) in rows {
        let pay: Option<(String,)> = sqlx::query_as(
            "SELECT p.status::text FROM payments p WHERE p.invoice_id = $1 ORDER BY p.created_at DESC LIMIT 1",
        ).bind(id).fetch_optional(&state.db).await?;
        invoices.push(json!({
            "id": id, "kind": kind, "action": action, "description": desc, "amount": amount,
            "status": status, "currency": currency, "created_at": created.to_rfc3339(),
            "paid_at": paid.map(|t| t.to_rfc3339()), "due_at": due.map(|t| t.to_rfc3339()),
            "payment_status": pay.map(|r| r.0),
        }));
    }
    let totals: Option<(f64, f64)> = sqlx::query_as(
        "SELECT
            (SELECT COALESCE(SUM(amount),0) FROM invoices WHERE organization_id = $1 AND status = 'PAID'),
            (SELECT COALESCE(SUM(amount),0) FROM invoices WHERE organization_id = $1 AND status = 'PENDING')",
    ).bind(ctx.org_id).fetch_optional(&state.db).await?;
    let (total_paid, total_pending) = totals.unwrap_or((0.0, 0.0));
    Ok(JsonRes(json!({
        "invoices": invoices,
        "totals": { "total_paid": total_paid, "total_pending": total_pending },
    })))
}

// ================= الإدارة — الأقسام المكملة (القسم التاسع) =================

async fn admin_workers(State(state): State<SharedState>, headers: HeaderMap, Query(q): Query<Value>) -> AppResult<JsonRes<Value>> {
    admin(&headers, &state.db).await?;
    let (page, limit, offset) = page_params(&q, 20, 100);
    let text = q.get("q").and_then(|v| v.as_str()).map(|s| format!("%{s}%"));
    let rows: Vec<(uuid::Uuid, String, String, String, i32, f64, i32, bool, Option<String>, Option<String>, Option<String>, bool)> = sqlx::query_as(
        "SELECT u.id, u.full_name, u.phone, u.status::text, wp.experience_years, wp.rating_avg, wp.rating_count,
                wp.verified, wp.availability::text, sp.name_ar, g.name_ar, wp.is_demo
         FROM worker_profiles wp
         JOIN users u ON u.id = wp.user_id
         LEFT JOIN specialties sp ON sp.id = wp.specialty_id
         LEFT JOIN governorates g ON g.id = wp.governorate_id
         WHERE ($1::text IS NULL OR u.full_name ILIKE $1 OR u.phone LIKE $1)
         ORDER BY wp.verified ASC, wp.rating_avg DESC LIMIT $2 OFFSET $3",
    ).bind(text).bind(limit).bind(offset).fetch_all(&state.db).await?;
    let total: (i64,) = sqlx::query_as("SELECT COUNT(*) FROM worker_profiles").fetch_one(&state.db).await?;
    let workers: Vec<Value> = rows.into_iter().map(|(id, name, phone, status, exp, rating, rc, verified, avail, spec, gov, is_demo)| json!({
        "id": id, "full_name": name, "phone": phone, "status": status, "experience_years": exp,
        "rating_avg": rating, "rating_count": rc, "verified": verified, "availability": avail,
        "specialty": spec, "governorate": gov, "is_demo": is_demo,
    })).collect();
    Ok(JsonRes(json!({ "workers": workers, "page": page, "limit": limit, "total": total.0 })))
}

async fn admin_jobs(State(state): State<SharedState>, headers: HeaderMap, Query(q): Query<Value>) -> AppResult<JsonRes<Value>> {
    admin(&headers, &state.db).await?;
    let (page, limit, offset) = page_params(&q, 20, 100);
    let rows: Vec<(uuid::Uuid, String, String, i32, i32, String, Option<f64>, bool, chrono::DateTime<chrono::Utc>, String, Option<String>, Option<String>)> = sqlx::query_as(
        "SELECT j.id, j.title, j.status::text, j.views_count, j.applications_count, j.employment_type::text, j.wage,
                j.is_demo, j.created_at, o.name, g.name_ar, j.city
         FROM jobs j JOIN organizations o ON o.id = j.organization_id
         LEFT JOIN governorates g ON g.id = j.governorate_id
         ORDER BY j.created_at DESC LIMIT $1 OFFSET $2",
    ).bind(limit).bind(offset).fetch_all(&state.db).await?;
    let total: (i64,) = sqlx::query_as("SELECT COUNT(*) FROM jobs").fetch_one(&state.db).await?;
    let jobs: Vec<Value> = rows.into_iter().map(|(id, title, status, views, apps, etype, wage, is_demo, created, org, gov, city)| json!({
        "id": id, "title": title, "status": status, "views_count": views, "applications_count": apps,
        "employment_type": etype, "wage": wage, "is_demo": is_demo, "created_at": created.to_rfc3339(),
        "org_name": org, "governorate": gov, "city": city,
    })).collect();
    Ok(JsonRes(json!({ "jobs": jobs, "page": page, "limit": limit, "total": total.0 })))
}

async fn admin_job_status(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>, Json(body): Json<Value>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::PUT, "/api/v1/admin/jobs/{id}/status", &headers)?;
    let admin_user = admin(&headers, &state.db).await?;
    let status = body.get("status").and_then(|v| v.as_str()).unwrap_or("");
    if !["CLOSED", "PUBLISHED"].contains(&status) {
        return Err(AppError::Unprocessable("الإدارة تغلق أو تعيد نشر الوظيفة فقط.".into()));
    }
    sqlx::query("UPDATE jobs SET status = $1, closed_at = CASE WHEN $1 = 'CLOSED' THEN now() ELSE NULL END, updated_at = now() WHERE id = $2")
        .bind(status).bind(id).execute(&state.db).await?;
    let _ = admin_user;
    Ok(JsonRes(json!({ "status": status })))
}

async fn admin_orders(State(state): State<SharedState>, headers: HeaderMap, Query(q): Query<Value>) -> AppResult<JsonRes<Value>> {
    admin(&headers, &state.db).await?;
    let (page, limit, offset) = page_params(&q, 20, 100);
    let rows: Vec<(uuid::Uuid, String, i32, String, Option<f64>, Option<chrono::NaiveDate>, bool, chrono::DateTime<chrono::Utc>, String, i64)> = sqlx::query_as(
        "SELECT po.id, po.product_type, po.quantity, po.status::text, po.target_price, po.deadline, po.is_demo, po.created_at,
                o.name, (SELECT COUNT(*) FROM production_bids b WHERE b.order_id = po.id)
         FROM production_orders po JOIN organizations o ON o.id = po.organization_id
         ORDER BY po.created_at DESC LIMIT $1 OFFSET $2",
    ).bind(limit).bind(offset).fetch_all(&state.db).await?;
    let total: (i64,) = sqlx::query_as("SELECT COUNT(*) FROM production_orders").fetch_one(&state.db).await?;
    let orders: Vec<Value> = rows.into_iter().map(|(id, product, qty, status, price, deadline, is_demo, created, org, bids)| json!({
        "id": id, "product_type": product, "quantity": qty, "status": status, "target_price": price,
        "deadline": deadline.map(|d| d.to_string()), "is_demo": is_demo, "created_at": created.to_rfc3339(),
        "org_name": org, "bids_count": bids,
    })).collect();
    Ok(JsonRes(json!({ "orders": orders, "page": page, "limit": limit, "total": total.0 })))
}

async fn admin_order_status(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>, Json(body): Json<Value>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::PUT, "/api/v1/admin/orders/{id}/status", &headers)?;
    let _admin_user = admin(&headers, &state.db).await?;
    let status = body.get("status").and_then(|v| v.as_str()).unwrap_or("");
    if !["CANCELLED", "DISPUTED"].contains(&status) {
        return Err(AppError::Unprocessable("الإدارة تلغي الطلبية أو تعلن نزاعاً.".into()));
    }
    sqlx::query("UPDATE production_orders SET status = $1, updated_at = now() WHERE id = $2")
        .bind(status).bind(id).execute(&state.db).await?;
    Ok(JsonRes(json!({ "status": status })))
}

async fn admin_subscriptions(State(state): State<SharedState>, headers: HeaderMap, Query(q): Query<Value>) -> AppResult<JsonRes<Value>> {
    admin(&headers, &state.db).await?;
    let (page, limit, offset) = page_params(&q, 20, 100);
    let rows: Vec<(uuid::Uuid, String, chrono::DateTime<chrono::Utc>, chrono::DateTime<chrono::Utc>, String, chrono::DateTime<chrono::Utc>, String, String, f64, i32, i32)> = sqlx::query_as(
        "SELECT s.id, s.status::text, s.current_period_start, s.current_period_end, s.renewal_mode::text, s.created_at,
                o.name, p.name, p.price,
                (SELECT COALESCE(allocated_messages,0) FROM message_entitlements e WHERE e.subscription_id = s.id),
                (SELECT COALESCE(used_messages,0) FROM message_entitlements e WHERE e.subscription_id = s.id)
         FROM subscriptions s
         JOIN organizations o ON o.id = s.organization_id
         JOIN message_plans p ON p.id = s.plan_id
         ORDER BY s.created_at DESC LIMIT $1 OFFSET $2",
    ).bind(limit).bind(offset).fetch_all(&state.db).await?;
    let total: (i64,) = sqlx::query_as("SELECT COUNT(*) FROM subscriptions").fetch_one(&state.db).await?;
    let subs: Vec<Value> = rows.into_iter().map(|(id, status, ps, pe, mode, created, org, plan, price, allocated, used)| json!({
        "id": id, "status": status, "current_period_start": ps.to_rfc3339(), "current_period_end": pe.to_rfc3339(),
        "renewal_mode": mode, "created_at": created.to_rfc3339(), "org_name": org, "plan_name": plan,
        "price": price, "allocated": allocated, "used": used,
    })).collect();
    Ok(JsonRes(json!({ "subscriptions": subs, "page": page, "limit": limit, "total": total.0 })))
}

async fn admin_subscription_action(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>, Json(body): Json<Value>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::PUT, "/api/v1/admin/subscriptions/{id}", &headers)?;
    let admin_user = admin(&headers, &state.db).await?;
    let action = body.get("action").and_then(|v| v.as_str()).unwrap_or("");
    let sub: Option<(uuid::Uuid,)> = sqlx::query_as("SELECT id FROM subscriptions WHERE id = $1")
        .bind(id).fetch_optional(&state.db).await?;
    let (sub_id,) = sub.ok_or_else(|| AppError::NotFound("الاشتراك غير موجود.".into()))?;
    if action == "RENEW" {
        renew_subscription(&state.db, sub_id, Some(admin_user.id)).await?;
        return Ok(JsonRes(json!({ "status": "ACTIVE", "renewed": true })));
    }
    if action == "CANCEL" {
        sqlx::query("UPDATE subscriptions SET status = 'CANCELLED', updated_at = now() WHERE id = $1")
            .bind(sub_id).execute(&state.db).await?;
        return Ok(JsonRes(json!({ "status": "CANCELLED" })));
    }
    Err(AppError::Unprocessable("الإجراء RENEW أو CANCEL.".into()))
}

// تجديد دورة الاشتراك — لا انتقال للمخصصة، الاحتياطي محفوظ (5.11)
// subscription_id UNIQUE في message_entitlements — التجديد يحدّث الصف نفسه ولا يُدرج جديداً
pub(crate) async fn renew_subscription(db: &sqlx::PgPool, sub_id: uuid::Uuid, _performed_by: Option<uuid::Uuid>) -> AppResult<()> {
    let plan: Option<(uuid::Uuid, uuid::Uuid, i32, i32, String)> = sqlx::query_as(
        "SELECT p.id, s.organization_id, p.included_messages, p.unique_worker_limit, p.billing_period
         FROM subscriptions s JOIN message_plans p ON p.id = s.plan_id WHERE s.id = $1",
    ).bind(sub_id).fetch_optional(db).await?;
    let (plan_id, org_id, msgs, workers, period) = plan.ok_or_else(|| AppError::NotFound("الاشتراك غير موجود.".into()))?;
    let days: i64 = match period.as_str() { "YEARLY" => 365, "QUARTERLY" => 91, _ => 30 };
    let mut tx = db.begin().await?;
    sqlx::query("UPDATE subscriptions SET status = 'ACTIVE', current_period_start = now(), current_period_end = now() + make_interval(days => $1), updated_at = now() WHERE id = $2")
        .bind(days).bind(sub_id).execute(&mut *tx).await?;
    let updated = sqlx::query(
        "UPDATE message_entitlements SET allocated_messages = $1, used_messages = 0, unique_worker_limit = $2 WHERE subscription_id = $3",
    )
    .bind(msgs).bind(workers).bind(sub_id)
    .execute(&mut *tx).await?;
    if updated.rows_affected() == 0 {
        sqlx::query(
            "INSERT INTO message_entitlements (id, subscription_id, organization_id, allocated_messages, used_messages, unique_worker_limit, created_at)
             VALUES ($1, $2, $3, $4, 0, $5, now())",
        )
        .bind(uuid::Uuid::new_v4()).bind(sub_id).bind(org_id).bind(msgs).bind(workers)
        .execute(&mut *tx).await?;
    }
    tx.commit().await?;
    let _ = plan_id;
    Ok(())
}

async fn admin_invoices(State(state): State<SharedState>, headers: HeaderMap, Query(q): Query<Value>) -> AppResult<JsonRes<Value>> {
    admin(&headers, &state.db).await?;
    let status = q.get("status").and_then(|v| v.as_str()).unwrap_or("ALL");
    let rows: Vec<(uuid::Uuid, String, String, String, f64, String, String, chrono::DateTime<chrono::Utc>, Option<chrono::DateTime<chrono::Utc>>, Option<chrono::NaiveDate>, Option<chrono::DateTime<chrono::Utc>>)> = sqlx::query_as(
        "SELECT i.id, i.kind::text, i.action::text, i.description, i.amount, i.status::text, i.currency,
                i.created_at, i.paid_at, i.due_at::date, i.period_start
         FROM invoices i JOIN organizations o ON o.id = i.organization_id
         WHERE ($1::text IS NULL OR i.status = $1)
         ORDER BY i.created_at DESC LIMIT 100",
    ).bind(if status == "ALL" { None } else { Some(status.to_string()) })
    .fetch_all(&state.db).await?;
    let mut invoices = Vec::new();
    for (id, kind, action, desc, amount, st, currency, created, paid, due, period_start) in rows {
        let org: Option<(String,)> = sqlx::query_as("SELECT name FROM organizations WHERE id = (SELECT organization_id FROM invoices WHERE id = $1)")
            .bind(id).fetch_optional(&state.db).await?;
        let pay: Option<(String,)> = sqlx::query_as("SELECT p.status::text FROM payments p WHERE p.invoice_id = $1 ORDER BY p.created_at DESC LIMIT 1")
            .bind(id).fetch_optional(&state.db).await?;
        invoices.push(json!({
            "id": id, "kind": kind, "action": action, "description": desc, "amount": amount,
            "status": st, "currency": currency, "created_at": created.to_rfc3339(),
            "paid_at": paid.map(|t| t.to_rfc3339()), "due_at": due.map(|d| d.to_string()),
            "period_start": period_start.map(|t| t.to_rfc3339()),
            "org_name": org.map(|r| r.0), "payment_status": pay.map(|r| r.0),
        }));
    }
    let totals: (f64, f64) = sqlx::query_as(
        "SELECT COALESCE(SUM(CASE WHEN status = 'PAID' THEN amount ELSE 0 END),0),
                COALESCE(SUM(CASE WHEN status = 'PENDING' THEN amount ELSE 0 END),0)
         FROM invoices",
    ).fetch_one(&state.db).await?;
    Ok(JsonRes(json!({ "invoices": invoices, "totals": { "paid": totals.0, "pending": totals.1 } })))
}

async fn admin_complaints(State(state): State<SharedState>, headers: HeaderMap, Query(q): Query<Value>) -> AppResult<JsonRes<Value>> {
    admin(&headers, &state.db).await?;
    let status = q.get("status").and_then(|v| v.as_str()).unwrap_or("ALL");
    let rows: Vec<(uuid::Uuid, String, String, String, Option<String>, String, chrono::DateTime<chrono::Utc>, Option<chrono::DateTime<chrono::Utc>>, String)> = sqlx::query_as(
        "SELECT r.id, r.target_type::text, r.target_id, r.reason, r.details, r.status::text, r.created_at, r.resolved_at, u.full_name
         FROM moderation_reports r JOIN users u ON u.id = r.reporter_user_id
         WHERE ($1::text IS NULL OR r.status = $1)
         ORDER BY r.created_at DESC LIMIT 100",
    ).bind(if status == "ALL" { None } else { Some(status.to_string()) })
    .fetch_all(&state.db).await?;
    let complaints: Vec<Value> = rows.into_iter().map(|(id, ttype, tid, reason, details, st, created, resolved, reporter)| json!({
        "id": id, "target_type": ttype, "target_id": tid, "reason": reason, "details": details,
        "status": st, "created_at": created.to_rfc3339(), "resolved_at": resolved.map(|t| t.to_rfc3339()),
        "reporter_name": reporter,
    })).collect();
    Ok(JsonRes(json!({ "complaints": complaints })))
}

async fn admin_complaint_update(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>, Json(body): Json<Value>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::PUT, "/api/v1/admin/complaints/{id}", &headers)?;
    let admin_user = admin(&headers, &state.db).await?;
    let rep: Option<(String,)> = sqlx::query_as("SELECT target_type::text FROM moderation_reports WHERE id = $1")
        .bind(id).fetch_optional(&state.db).await?;
    let ttype = rep.map(|r| r.0).ok_or_else(|| AppError::NotFound("البلاغ غير موجود.".into()))?;
    let status = body.get("status").and_then(|v| v.as_str()).unwrap_or("");
    if !["REVIEWING", "RESOLVED", "DISMISSED"].contains(&status) {
        return Err(AppError::Unprocessable("الحالة غير صالحة.".into()));
    }
    sqlx::query("UPDATE moderation_reports SET status = $1, resolved_at = now(), resolved_by = $2 WHERE id = $3")
        .bind(status).bind(admin_user.id).bind(id).execute(&state.db).await?;
    if status == "RESOLVED" && ttype == "CONVERSATION" && body.get("block_conversation").and_then(|v| v.as_bool()).unwrap_or(false) {
        let target: Option<(String,)> = sqlx::query_as("SELECT target_id FROM moderation_reports WHERE id = $1")
            .bind(id).fetch_optional(&state.db).await?;
        if let Some((tid,)) = target {
            if let Ok(cid) = tid.parse::<uuid::Uuid>() {
                sqlx::query("UPDATE conversations SET status = 'BLOCKED_ADMIN' WHERE id = $1")
                    .bind(cid).execute(&state.db).await?;
            }
        }
    }
    Ok(JsonRes(json!({ "status": status })))
}

async fn admin_conversations(State(state): State<SharedState>, headers: HeaderMap, Query(q): Query<Value>) -> AppResult<JsonRes<Value>> {
    admin(&headers, &state.db).await?;
    let (page, limit, offset) = page_params(&q, 20, 100);
    let rows: Vec<(uuid::Uuid, String, Option<String>, Option<chrono::DateTime<chrono::Utc>>, chrono::DateTime<chrono::Utc>, String, String, i64, i64)> = sqlx::query_as(
        "SELECT c.id, c.status::text, c.subject, c.last_message_at, c.created_at,
                o.name, u.full_name,
                (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id),
                (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id AND m.is_free = false)
         FROM conversations c
         JOIN organizations o ON o.id = c.organization_id
         JOIN users u ON u.id = c.worker_user_id
         ORDER BY c.last_message_at DESC NULLS LAST LIMIT $1 OFFSET $2",
    ).bind(limit).bind(offset).fetch_all(&state.db).await?;
    let total: (i64,) = sqlx::query_as("SELECT COUNT(*) FROM conversations").fetch_one(&state.db).await?;
    let convs: Vec<Value> = rows.into_iter().map(|(id, status, subject, last, created, org, worker, msgs, charged)| json!({
        "id": id, "status": status, "subject": subject,
        "last_message_at": last.map(|t| t.to_rfc3339()), "created_at": created.to_rfc3339(),
        "org_name": org, "worker_name": worker, "messages_count": msgs, "charged_messages": charged,
    })).collect();
    Ok(JsonRes(json!({ "conversations": convs, "page": page, "limit": limit, "total": total.0 })))
}

async fn admin_reviews(State(state): State<SharedState>, headers: HeaderMap) -> AppResult<JsonRes<Value>> {
    admin(&headers, &state.db).await?;
    let rows: Vec<(uuid::Uuid, String, f64, Option<String>, String, chrono::DateTime<chrono::Utc>, Option<String>, Option<String>, Option<String>)> = sqlx::query_as(
        "SELECT r.id, r.direction::text, r.overall, r.comment, r.status::text, r.created_at,
                ru.full_name, wu.full_name, o.name
         FROM reviews r
         LEFT JOIN users ru ON ru.id = r.reviewer_user_id
         LEFT JOIN users wu ON wu.id = r.reviewee_worker_id
         LEFT JOIN organizations o ON o.id = r.reviewee_organization_id
         ORDER BY r.created_at DESC LIMIT 100",
    ).fetch_all(&state.db).await?;
    let reviews: Vec<Value> = rows.into_iter().map(|(id, direction, overall, comment, status, created, reviewer, worker, org)| json!({
        "id": id, "direction": direction, "overall": overall, "comment": comment, "status": status,
        "created_at": created.to_rfc3339(), "reviewer_name": reviewer, "worker_name": worker, "org_name": org,
    })).collect();
    Ok(JsonRes(json!({ "reviews": reviews })))
}

async fn admin_review_update(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>, Json(body): Json<Value>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::PUT, "/api/v1/admin/reviews/{id}", &headers)?;
    let _admin_user = admin(&headers, &state.db).await?;
    let status = body.get("status").and_then(|v| v.as_str()).unwrap_or("");
    if !["PUBLISHED", "HIDDEN"].contains(&status) {
        return Err(AppError::Unprocessable("الحالة PUBLISHED أو HIDDEN.".into()));
    }
    let review: Option<(Option<uuid::Uuid>, Option<uuid::Uuid>)> = sqlx::query_as(
        "SELECT reviewee_worker_id, reviewee_organization_id FROM reviews WHERE id = $1",
    ).bind(id).fetch_optional(&state.db).await?;
    let (worker_id, org_id) = review.ok_or_else(|| AppError::NotFound("التقييم غير موجود.".into()))?;
    sqlx::query("UPDATE reviews SET status = $1 WHERE id = $2").bind(status).bind(id).execute(&state.db).await?;
    if let Some(w) = worker_id {
        sqlx::query(
            "UPDATE worker_profiles SET
                rating_avg = COALESCE((SELECT AVG(overall) FROM reviews WHERE reviewee_worker_id = $1 AND status = 'PUBLISHED'),0),
                rating_count = (SELECT COUNT(*) FROM reviews WHERE reviewee_worker_id = $1 AND status = 'PUBLISHED')
             WHERE user_id = $1",
        ).bind(w).execute(&state.db).await?;
    }
    if let Some(o) = org_id {
        sqlx::query(
            "UPDATE organizations SET
                rating_avg = COALESCE((SELECT AVG(overall) FROM reviews WHERE reviewee_organization_id = $1 AND status = 'PUBLISHED'),0),
                rating_count = (SELECT COUNT(*) FROM reviews WHERE reviewee_organization_id = $1 AND status = 'PUBLISHED')
             WHERE id = $1",
        ).bind(o).execute(&state.db).await?;
    }
    Ok(JsonRes(json!({ "status": status })))
}

async fn admin_analytics(State(state): State<SharedState>, headers: HeaderMap) -> AppResult<JsonRes<Value>> {
    admin(&headers, &state.db).await?;
    let users_by_type: Vec<(String, i64)> = sqlx::query_as("SELECT user_type::text, COUNT(*) FROM users GROUP BY user_type").fetch_all(&state.db).await?;
    let orgs_by_type: Vec<(String, i64)> = sqlx::query_as("SELECT org_type::text, COUNT(*) FROM organizations GROUP BY org_type").fetch_all(&state.db).await?;
    let jobs_by_status: Vec<(String, i64)> = sqlx::query_as("SELECT status::text, COUNT(*) FROM jobs GROUP BY status").fetch_all(&state.db).await?;
    let orders_by_status: Vec<(String, i64)> = sqlx::query_as("SELECT status::text, COUNT(*) FROM production_orders GROUP BY status").fetch_all(&state.db).await?;
    let messages_by_day: Vec<(chrono::NaiveDate, i64)> = sqlx::query_as(
        "SELECT created_at::date AS day, COUNT(*) FROM message_usage WHERE created_at > now() - interval '14 days' GROUP BY created_at::date ORDER BY day",
    ).fetch_all(&state.db).await?;
    let usage_by_source: Vec<(String, i64)> = sqlx::query_as("SELECT credit_source::text, COUNT(*) FROM message_usage GROUP BY credit_source").fetch_all(&state.db).await?;
    let top_specialties: Vec<(String, i64)> = sqlx::query_as(
        "SELECT sp.name_ar, COUNT(*) FROM worker_profiles wp JOIN specialties sp ON sp.id = wp.specialty_id GROUP BY sp.name_ar ORDER BY COUNT(*) DESC LIMIT 10",
    ).fetch_all(&state.db).await?;
    let revenue_by_kind: Vec<(String, i64, f64)> = sqlx::query_as(
        "SELECT kind::text, COUNT(*), COALESCE(SUM(amount),0) FROM invoices WHERE status = 'PAID' GROUP BY kind",
    ).fetch_all(&state.db).await?;
    Ok(JsonRes(json!({
        "users_by_type": users_by_type.into_iter().map(|(t, c)| json!({"user_type": t, "count": c})).collect::<Vec<_>>(),
        "orgs_by_type": orgs_by_type.into_iter().map(|(t, c)| json!({"org_type": t, "count": c})).collect::<Vec<_>>(),
        "jobs_by_status": jobs_by_status.into_iter().map(|(s, c)| json!({"status": s, "count": c})).collect::<Vec<_>>(),
        "orders_by_status": orders_by_status.into_iter().map(|(s, c)| json!({"status": s, "count": c})).collect::<Vec<_>>(),
        "messages_by_day": messages_by_day.into_iter().map(|(d, c)| json!({"day": d.to_string(), "charged": c})).collect::<Vec<_>>(),
        "usage_by_source": usage_by_source.into_iter().map(|(s, c)| json!({"credit_source": s, "count": c})).collect::<Vec<_>>(),
        "top_specialties": top_specialties.into_iter().map(|(n, c)| json!({"name_ar": n, "workers_count": c})).collect::<Vec<_>>(),
        "revenue_by_kind": revenue_by_kind.into_iter().map(|(k, c, t)| json!({"kind": k, "count": c, "total": t})).collect::<Vec<_>>(),
    })))
}

async fn admin_geo(State(state): State<SharedState>, headers: HeaderMap) -> AppResult<JsonRes<Value>> {
    admin(&headers, &state.db).await?;
    let govs: Vec<(i32, String, String, i64)> = sqlx::query_as(
        "SELECT g.id, g.name_ar, g.name_en, (SELECT COUNT(*) FROM cities c WHERE c.governorate_id = g.id)
         FROM governorates g ORDER BY g.id",
    ).fetch_all(&state.db).await?;
    let cities: Vec<(i32, String, String, i32)> = sqlx::query_as(
        "SELECT c.id, c.name_ar, g.name_ar, c.governorate_id FROM cities c JOIN governorates g ON g.id = c.governorate_id ORDER BY c.governorate_id, c.id LIMIT 500",
    ).fetch_all(&state.db).await?;
    Ok(JsonRes(json!({
        "governorates": govs.into_iter().map(|(id, ar, en, cnt)| json!({"id": id, "name_ar": ar, "name_en": en, "cities_count": cnt})).collect::<Vec<_>>(),
        "cities": cities.into_iter().map(|(id, ar, gov, gid)| json!({"id": id, "name_ar": ar, "governorate": gov, "governorate_id": gid})).collect::<Vec<_>>(),
    })))
}

async fn admin_geo_add_gov(State(state): State<SharedState>, headers: HeaderMap, Json(body): Json<Value>) -> AppResult<Response> {
    guard(&axum::http::Method::POST, "/api/v1/admin/geo/governorates", &headers)?;
    let _admin_user = admin(&headers, &state.db).await?;
    let name_ar = body.get("name_ar").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
    if name_ar.is_empty() {
        return Err(AppError::Unprocessable("اسم المحافظة مطلوب.".into()));
    }
    let dup: Option<(i32,)> = sqlx::query_as("SELECT id FROM governorates WHERE name_ar = $1")
        .bind(&name_ar).fetch_optional(&state.db).await?;
    if dup.is_some() {
        return Err(AppError::Conflict("المحافظة موجودة.".into()));
    }
    sqlx::query("INSERT INTO governorates (name_ar, name_en) VALUES ($1, $2)")
        .bind(&name_ar).bind(opt_str(&body, "name_en", 100)).execute(&state.db).await?;
    Ok((StatusCode::CREATED, JsonRes(json!({ "created": true }))).into_response())
}

async fn admin_geo_add_city(State(state): State<SharedState>, headers: HeaderMap, Json(body): Json<Value>) -> AppResult<Response> {
    guard(&axum::http::Method::POST, "/api/v1/admin/geo/cities", &headers)?;
    let _admin_user = admin(&headers, &state.db).await?;
    let gov_id = opt_i64(&body, "governorate_id", 1, 1000).map(|v| v as i32);
    let name_ar = body.get("name_ar").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
    let gov = gov_id.ok_or_else(|| AppError::Unprocessable("المحافظة والمدينة مطلوبان.".into()))?;
    if name_ar.is_empty() {
        return Err(AppError::Unprocessable("المحافظة والمدينة مطلوبان.".into()));
    }
    let g: Option<(i32,)> = sqlx::query_as("SELECT id FROM governorates WHERE id = $1")
        .bind(gov).fetch_optional(&state.db).await?;
    if g.is_none() {
        return Err(AppError::NotFound("المحافظة غير موجودة.".into()));
    }
    sqlx::query("INSERT INTO cities (governorate_id, name_ar) VALUES ($1, $2)")
        .bind(gov).bind(&name_ar).execute(&state.db).await?;
    Ok((StatusCode::CREATED, JsonRes(json!({ "created": true }))).into_response())
}

async fn admin_geo_del_city(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<i32>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::DELETE, "/api/v1/admin/geo/cities/{id}", &headers)?;
    let _admin_user = admin(&headers, &state.db).await?;
    let c: Option<(i32,)> = sqlx::query_as("SELECT id FROM cities WHERE id = $1")
        .bind(id).fetch_optional(&state.db).await?;
    if c.is_none() {
        return Err(AppError::NotFound("المدينة غير موجودة.".into()));
    }
    sqlx::query("DELETE FROM cities WHERE id = $1").bind(id).execute(&state.db).await?;
    Ok(JsonRes(json!({ "deleted": true })))
}

async fn admin_org_credits(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>) -> AppResult<JsonRes<Value>> {
    admin(&headers, &state.db).await?;
    let org: Option<(String,)> = sqlx::query_as("SELECT name FROM organizations WHERE id = $1")
        .bind(id).fetch_optional(&state.db).await?;
    let org_name = org.map(|r| r.0).ok_or_else(|| AppError::NotFound("المنشأة غير موجودة.".into()))?;
    let snap = balance_snapshot(&state.db, id).await?;
    let txs: Vec<(uuid::Uuid, String, i32, i32, i32, Option<String>, Option<String>, chrono::DateTime<chrono::Utc>)> = sqlx::query_as(
        "SELECT id, transaction_type::text, quantity, balance_before, balance_after, source, reason, created_at
         FROM reserve_transactions WHERE organization_id = $1 ORDER BY created_at DESC LIMIT 50",
    ).bind(id).fetch_all(&state.db).await?;
    let transactions: Vec<Value> = txs.into_iter().map(|(tid, t, q, b, a, src, reason, created)| json!({
        "id": tid, "transaction_type": t, "quantity": q, "balance_before": b, "balance_after": a,
        "source": src, "reason": reason, "created_at": created.to_rfc3339(),
    })).collect();
    Ok(JsonRes(json!({
        "organization": { "name": org_name },
        "balance": snap,
        "reserve_transactions": transactions,
    })))
}

async fn admin_reset_demo(State(state): State<SharedState>, headers: HeaderMap, Json(body): Json<Value>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::POST, "/api/v1/admin/reset-demo", &headers)?;
    let _admin_user = admin(&headers, &state.db).await?;
    let confirm = body.get("confirm").and_then(|v| v.as_str()).unwrap_or("");
    if confirm != "RESET-DEMO" {
        return Err(AppError::Unprocessable("اكتب RESET-DEMO للتأكيد.".into()));
    }
    Ok(JsonRes(json!({ "note": "أعد تشغيل خدمة الخلفية لإعادة بذر بيانات العرض (بيئة حاوية مؤقتة)." })))
}

async fn admin_reserve_pack_update(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>, Json(body): Json<Value>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::PUT, "/api/v1/admin/reserve-packs/{id}", &headers)?;
    let _admin_user = admin(&headers, &state.db).await?;
    let pack: Option<(String, i32, f64, bool)> = sqlx::query_as("SELECT name, units, price, active FROM reserve_packs WHERE id = $1")
        .bind(id).fetch_optional(&state.db).await?;
    let (name, units, price, active) = pack.ok_or_else(|| AppError::NotFound("الحزمة غير موجودة.".into()))?;
    sqlx::query("UPDATE reserve_packs SET name = $1, units = $2, price = $3, active = $4 WHERE id = $5")
        .bind(opt_str(&body, "name", 100).unwrap_or(name))
        .bind(opt_i64(&body, "units", 1, 100_000).map(|v| v as i32).unwrap_or(units))
        .bind(opt_f64(&body, "price", 1.0, 100_000.0).unwrap_or(price))
        .bind(opt_bool(&body, "active").unwrap_or(active))
        .bind(id)
        .execute(&state.db).await?;
    Ok(JsonRes(json!({ "updated": true })))
}

// ================= تعديلات الكيانات (وظيفة/منشأة/طلبية) =================

/// PUT /jobs/{id} — تعديل وظيفة (غير مغلقة/مقبولة) لمنشأتها
pub async fn update_job(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>, Json(body): Json<Value>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::PUT, "/api/v1/jobs/{id}", &headers)?;
    let (_u, ctx) = org_editor_context(&state, &headers).await?;
    let j: Option<(uuid::Uuid, String)> = sqlx::query_as("SELECT organization_id, status::text FROM jobs WHERE id = $1")
        .bind(id).fetch_optional(&state.db).await?;
    let (org_id, status) = j.ok_or_else(|| AppError::NotFound("الوظيفة غير موجودة.".into()))?;
    if org_id != ctx.org_id {
        return Err(AppError::Forbidden("الوظيفة ليست ضمن منشأتك.".into()));
    }
    if status == "ACCEPTED" || status == "CLOSED" {
        return Err(AppError::Forbidden("لا يمكن تعديل وظيفة مغلقة أو مقبولة.".into()));
    }
    sqlx::query(
        "UPDATE jobs SET
            title = COALESCE($1, title),
            specialty_id = COALESCE($2, specialty_id),
            skills = COALESCE($3, skills),
            employment_type = COALESCE($4, employment_type),
            headcount = COALESCE($5, headcount),
            governorate_id = COALESCE($6, governorate_id),
            city = COALESCE($7, city),
            experience_required = COALESCE($8, experience_required),
            wage = COALESCE($9, wage),
            wage_type = COALESCE($10, wage_type),
            hours_per_day = COALESCE($11, hours_per_day),
            start_date = COALESCE($12::text::date, start_date),
            conditions = COALESCE($13, conditions),
            updated_at = now()
         WHERE id = $14",
    )
    .bind(opt_str(&body, "title", 200))
    .bind(opt_i64(&body, "specialty_id", 1, 9999).map(|v| v as i32))
    .bind(body.get("skills").and_then(|v| v.as_str()).map(|s| s.to_string()))
    .bind(opt_str(&body, "employment_type", 20))
    .bind(opt_i64(&body, "headcount", 1, 1000).map(|v| v as i32))
    .bind(opt_i64(&body, "governorate_id", 1, 40).map(|v| v as i32))
    .bind(opt_str(&body, "city", 100))
    .bind(opt_i64(&body, "experience_required", 0, 50).map(|v| v as i32))
    .bind(opt_f64(&body, "wage", 0.0, 10_000_000.0))
    .bind(opt_str(&body, "wage_type", 20))
    .bind(opt_f64(&body, "hours_per_day", 0.0, 24.0))
    .bind(opt_str(&body, "start_date", 10))
    .bind(opt_str(&body, "conditions", 2000))
    .bind(id)
    .execute(&state.db).await?;
    Ok(JsonRes(json!({ "updated": true })))
}

/// PUT /organizations/{id} — تعديل بيانات منشأة (مالك/مدير)
pub async fn update_org(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>, Json(body): Json<Value>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::PUT, "/api/v1/organizations/{id}", &headers)?;
    let user = require_user(&state.db, &headers).await?;
    let member: Option<(String,)> = sqlx::query_as(
        "SELECT role FROM organization_members WHERE organization_id = $1 AND user_id = $2 AND status = 'ACTIVE'",
    ).bind(id).bind(user.id).fetch_optional(&state.db).await?;
    let role = member.map(|r| r.0).unwrap_or_default();
    if !["OWNER", "ADMIN"].contains(&role.as_str()) {
        return Err(AppError::Forbidden("تعديل بيانات المنشأة يتطلب صلاحية مالك أو مدير.".into()));
    }
    sqlx::query(
        "UPDATE organizations SET
            name = COALESCE($1, name),
            description = COALESCE($2, description),
            governorate_id = COALESCE($3, governorate_id),
            city = COALESCE($4, city),
            address = COALESCE($5, address),
            contact_phone = COALESCE($6, contact_phone),
            website = COALESCE($7, website),
            updated_at = now()
         WHERE id = $8",
    )
    .bind(opt_str(&body, "name", 200))
    .bind(opt_str(&body, "description", 3000))
    .bind(opt_i64(&body, "governorate_id", 1, 40).map(|v| v as i32))
    .bind(opt_str(&body, "city", 100))
    .bind(opt_str(&body, "address", 300))
    .bind(opt_str(&body, "contact_phone", 30))
    .bind(opt_str(&body, "website", 200))
    .bind(id)
    .execute(&state.db).await?;
    Ok(JsonRes(json!({ "updated": true })))
}

/// PUT /production-orders/{id} — تعديل مسودة طلبية (4.5: كل تعديل لاحق بموافقة الأطراف)
pub async fn update_order(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>, Json(body): Json<Value>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::PUT, "/api/v1/production-orders/{id}", &headers)?;
    let (_u, ctx) = org_editor_context(&state, &headers).await?;
    let o: Option<(uuid::Uuid, String)> = sqlx::query_as("SELECT organization_id, status::text FROM production_orders WHERE id = $1")
        .bind(id).fetch_optional(&state.db).await?;
    let (org_id, status) = o.ok_or_else(|| AppError::NotFound("الطلبية غير موجودة ضمن منشأتك.".into()))?;
    if org_id != ctx.org_id {
        return Err(AppError::NotFound("الطلبية غير موجودة ضمن منشأتك.".into()));
    }
    if status != "DRAFT" {
        return Err(AppError::Forbidden("التعديل متاح للمسودات فقط (يُسجَّل كل تعديل لاحقاً بموافقة الأطراف — 4.5).".into()));
    }
    sqlx::query(
        "UPDATE production_orders SET
            product_type = COALESCE($1, product_type),
            quantity = COALESCE($2, quantity),
            design_url = COALESCE($3, design_url),
            specs = COALESCE($4, specs),
            materials = COALESCE($5, materials),
            target_price = COALESCE($6, target_price),
            deadline = COALESCE($7::text::date, deadline),
            quality_terms = COALESCE($8, quality_terms),
            delivery_location = COALESCE($9, delivery_location),
            updated_at = now()
         WHERE id = $10",
    )
    .bind(opt_str(&body, "product_type", 300))
    .bind(opt_i64(&body, "quantity", 1, 1_000_000).map(|v| v as i32))
    .bind(opt_str(&body, "design_url", 500))
    .bind(opt_str(&body, "specs", 4000))
    .bind(opt_str(&body, "materials", 2000))
    .bind(opt_f64(&body, "target_price", 0.0, 100_000_000.0))
    .bind(opt_str(&body, "deadline", 10))
    .bind(opt_str(&body, "quality_terms", 2000))
    .bind(opt_str(&body, "delivery_location", 300))
    .bind(id)
    .execute(&state.db).await?;
    Ok(JsonRes(json!({ "updated": true })))
}



