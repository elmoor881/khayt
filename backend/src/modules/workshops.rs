// وحدة الورش (4.3): البحث + الملف العام
use axum::extract::{Path, Query, State};
use axum::routing::get;
use axum::{Json as JsonRes, Router};
use serde_json::{json, Value};

use crate::error::{AppError, AppResult};
use crate::state::SharedState;

pub fn router() -> Router<SharedState> {
    Router::new()
        .route("/workshops/search", get(search))
        .route("/workshops/{id}", get(profile))
}

async fn search(State(state): State<SharedState>, Query(q): Query<Value>) -> AppResult<JsonRes<Value>> {
    let (page, limit, offset) = crate::modules::completion::page_params(&q, 20, 100);
    let gov: Option<i32> = q.get("governorate").and_then(|v| v.as_i64()).map(|v| v as i32);
    let city = q.get("city").and_then(|v| v.as_str()).map(|s| format!("%{}%", s));
    let specialty = q.get("specialty").and_then(|v| v.as_str()).map(|s| format!("%{}%", s));
    let min_capacity: Option<i32> = q.get("min_capacity").and_then(|v| v.as_i64()).map(|v| v as i32);
    let accepting = q.get("accepting_orders").and_then(|v| v.as_str()).map(|s| s == "1");

    let rows: Vec<crate::modules::completion::WorkshopListRow> = sqlx::query_as(
        "SELECT w.id, o.name, o.description, o.city, o.verification_status::text AS verification, o.rating_avg, o.rating_count,
                g.name_ar AS governorate,
                w.machines_count, w.workers_count, w.capacity_per_day, w.capacity_unit, w.min_order_qty,
                w.lead_time_days, w.accepting_orders, w.is_demo,
                (SELECT string_agg(s.name_ar, ', ') FROM workshop_skills ws JOIN specialties s ON s.id = ws.specialty_id WHERE ws.workshop_id = w.id) AS specialties
         FROM workshops w
         JOIN organizations o ON o.id = w.organization_id
         LEFT JOIN governorates g ON g.id = o.governorate_id
         WHERE o.status = 'ACTIVE' AND o.org_type = 'WORKSHOP'
           AND ($1::int IS NULL OR o.governorate_id = $1)
           AND ($2::text IS NULL OR o.city ILIKE $2)
           AND ($3::text IS NULL OR EXISTS (SELECT 1 FROM workshop_skills ws2 JOIN specialties s2 ON s2.id = ws2.specialty_id WHERE ws2.workshop_id = w.id AND s2.name_ar ILIKE $3))
           AND ($4::int IS NULL OR w.capacity_per_day >= $4)
           AND ($5::bool IS NULL OR w.accepting_orders = $5)
         ORDER BY w.accepting_orders DESC, o.rating_avg DESC, w.capacity_per_day DESC
         LIMIT $6 OFFSET $7",
    )
    .bind(gov).bind(city.as_deref()).bind(specialty.as_deref()).bind(min_capacity).bind(accepting)
    .bind(limit).bind(offset)
    .fetch_all(&state.db).await?;
    let total: (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM workshops w JOIN organizations o ON o.id = w.organization_id
         WHERE o.status = 'ACTIVE' AND o.org_type = 'WORKSHOP'
           AND ($1::int IS NULL OR o.governorate_id = $1)
           AND ($2::text IS NULL OR o.city ILIKE $2)
           AND ($3::text IS NULL OR EXISTS (SELECT 1 FROM workshop_skills ws2 JOIN specialties s2 ON s2.id = ws2.specialty_id WHERE ws2.workshop_id = w.id AND s2.name_ar ILIKE $3))
           AND ($4::int IS NULL OR w.capacity_per_day >= $4)
           AND ($5::bool IS NULL OR w.accepting_orders = $5)",
    )
    .bind(gov).bind(city.as_deref()).bind(specialty.as_deref()).bind(min_capacity).bind(accepting)
    .fetch_one(&state.db).await?;

    let workshops: Vec<Value> = rows.into_iter().map(|r| json!({
        "id": r.id, "name": r.name, "about": r.description, "description": r.description,
        "city": r.city, "verification_status": r.verification,
        "rating_avg": r.rating_avg, "rating_count": r.rating_count, "governorate": r.governorate,
        "machines_count": r.machines_count, "workers_count": r.workers_count,
        "capacity_per_day": r.capacity_per_day, "capacity_unit": r.capacity_unit,
        "min_order_qty": r.min_order_qty, "lead_time_days": r.lead_time_days,
        "accepting_orders": r.accepting_orders, "is_demo": r.is_demo,
        "specialties": crate::modules::completion::csv_list(&r.specialties),
    })).collect();
    Ok(JsonRes(json!({ "workshops": workshops, "page": page, "limit": limit, "total": total.0 })))
}

async fn profile(State(state): State<SharedState>, Path(id): Path<uuid::Uuid>) -> AppResult<JsonRes<Value>> {
    #[derive(sqlx::FromRow)]
    struct WProfile {
        id: uuid::Uuid,
        org_id: uuid::Uuid,
        name: String,
        about: Option<String>,
        gov_id: Option<i32>,
        city: Option<String>,
        address: Option<String>,
        machines_count: i32,
        workers_count: i32,
        capacity_per_day: i32,
        capacity_unit: Option<String>,
        min_order_qty: i32,
        lead_time_days: Option<i32>,
        accepting_orders: bool,
        rating_avg: f64,
        rating_count: i32,
        verification: String,
        profile_level: String,
        description: Option<String>,
        is_demo: bool,
    }
    let r: Option<WProfile> = sqlx::query_as(
        "SELECT w.id, o.id AS org_id, o.name, w.about, w.governorate_id AS gov_id, w.city, w.address,
                w.machines_count, w.workers_count, w.capacity_per_day, w.capacity_unit, w.min_order_qty,
                w.lead_time_days, w.accepting_orders, o.rating_avg, o.rating_count,
                o.verification_status::text AS verification, o.profile_level::text AS profile_level,
                o.description, w.is_demo
         FROM workshops w JOIN organizations o ON o.id = w.organization_id
         WHERE w.id = $1 AND o.status = 'ACTIVE'",
    ).bind(id).fetch_optional(&state.db).await?;
    let w = r.ok_or_else(|| AppError::NotFound("الورشة غير موجودة.".into()))?;
    let governorate: Option<(String,)> = match w.gov_id {
        Some(gid) => sqlx::query_as("SELECT name_ar FROM governorates WHERE id = $1").bind(gid).fetch_optional(&state.db).await?,
        None => None,
    };
    let machines_rows: Vec<(uuid::Uuid, String, Option<String>, i32, Option<String>)> = sqlx::query_as(
        "SELECT id, machine_type, brand, count, notes FROM workshop_machines WHERE workshop_id = $1",
    ).bind(w.id).fetch_all(&state.db).await?;
    let specialties: Vec<(i32, String)> = sqlx::query_as(
        "SELECT s.id, s.name_ar FROM workshop_skills ws JOIN specialties s ON s.id = ws.specialty_id WHERE ws.workshop_id = $1",
    ).bind(w.id).fetch_all(&state.db).await?;
    let products: Vec<(i32, String, Option<String>, Option<String>)> = sqlx::query_as(
        "SELECT id, product_type, image_url, note FROM workshop_products WHERE workshop_id = $1",
    ).bind(w.id).fetch_all(&state.db).await?;
    let capacity_rows: Vec<(i32, String, i32, Option<f64>, Option<f64>, Option<String>)> = sqlx::query_as(
        "SELECT id, product_type, daily_capacity, unit_price_min, unit_price_max, notes FROM production_capacity WHERE workshop_id = $1",
    ).bind(w.id).fetch_all(&state.db).await?;
    let portfolio: Vec<(uuid::Uuid, String, Option<String>, Option<String>)> = sqlx::query_as(
        "SELECT id, title, image_url, description FROM workshop_portfolio WHERE workshop_id = $1",
    ).bind(w.id).fetch_all(&state.db).await?;
    let reviews: Vec<(f64, Option<String>, chrono::DateTime<chrono::Utc>)> = sqlx::query_as(
        "SELECT r.overall, r.comment, r.created_at FROM reviews r
         JOIN workshops w2 ON w2.organization_id = r.reviewee_organization_id
         WHERE w2.id = $1 AND r.status = 'PUBLISHED' ORDER BY r.created_at DESC LIMIT 10",
    ).bind(w.id).fetch_all(&state.db).await?;
    Ok(JsonRes(json!({ "workshop": {
        "id": w.id, "organization_id": w.org_id, "name": w.name, "about": w.about, "description": w.description,
        "governorate": governorate.map(|g| g.0), "city": w.city, "address": w.address,
        "machines_count": w.machines_count, "workers_count": w.workers_count,
        "capacity_per_day": w.capacity_per_day, "capacity_unit": w.capacity_unit,
        "min_order_qty": w.min_order_qty, "lead_time_days": w.lead_time_days,
        "accepting_orders": w.accepting_orders, "rating_avg": w.rating_avg, "rating_count": w.rating_count,
        "verification_status": w.verification, "profile_level": w.profile_level, "is_demo": w.is_demo,
        "machines": machines_rows.into_iter().map(|(mid, t, b, c, n)| json!({
            "id": mid, "machine_type": t, "brand": b, "count": c, "notes": n,
        })).collect::<Vec<_>>(),
        "specialties": specialties.into_iter().map(|(sid, name_ar)| json!({ "id": sid, "name_ar": name_ar })).collect::<Vec<_>>(),
        "products": products.into_iter().map(|(pid, ptype, img, note)| json!({
            "id": pid, "product_type": ptype, "image_url": img, "note": note,
        })).collect::<Vec<_>>(),
        "capacity": capacity_rows.into_iter().map(|(cid, ptype, cap, pmin, pmax, notes)| json!({
            "id": cid, "product_type": ptype, "daily_capacity": cap,
            "unit_price_min": pmin, "unit_price_max": pmax, "notes": notes,
        })).collect::<Vec<_>>(),
        "portfolio": portfolio.into_iter().map(|(pid, title, img, desc)| json!({
            "id": pid, "title": title, "image_url": img, "description": desc,
        })).collect::<Vec<_>>(),
        "reviews": reviews.into_iter().map(|(o, c, t)| json!({ "overall": o, "comment": c, "created_at": t.to_rfc3339() })).collect::<Vec<_>>(),
    }})))
}
