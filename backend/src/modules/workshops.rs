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
    let r: Option<(uuid::Uuid, String, Option<String>, i32, i32, i32, Option<i32>, bool, f64, i32)> = sqlx::query_as(
        "SELECT w.id, o.name, w.about, w.machines_count, w.workers_count, w.capacity_per_day, w.lead_time_days, w.accepting_orders, o.rating_avg, o.rating_count
         FROM workshops w JOIN organizations o ON o.id = w.organization_id
         WHERE w.id = $1 AND o.status = 'ACTIVE'",
    ).bind(id).fetch_optional(&state.db).await?;
    let (wid, name, about, machines, workers, capacity, lead, accepting, rating, rc) =
        r.ok_or_else(|| AppError::NotFound("الورشة غير موجودة.".into()))?;
    let machines_rows: Vec<(String, Option<String>, i32)> = sqlx::query_as(
        "SELECT machine_type, brand, count FROM workshop_machines WHERE workshop_id = $1",
    ).bind(wid).fetch_all(&state.db).await?;
    let reviews: Vec<(f64, Option<String>, chrono::DateTime<chrono::Utc>)> = sqlx::query_as(
        "SELECT overall, comment, created_at FROM reviews r JOIN workshops w2 ON w2.organization_id = r.reviewee_organization_id WHERE w2.id = $1 AND r.status = 'PUBLISHED' LIMIT 10",
    ).bind(wid).fetch_all(&state.db).await?;
    Ok(JsonRes(json!({
        "workshop": {
            "id": wid, "name": name, "about": about, "machines_count": machines,
            "workers_count": workers, "capacity_per_day": capacity, "lead_time_days": lead,
            "accepting_orders": accepting, "rating_avg": rating, "rating_count": rc,
            "machines": machines_rows.into_iter().map(|(t, b, c)| json!({"machine_type": t, "brand": b, "count": c})).collect::<Vec<_>>(),
            "reviews": reviews.into_iter().map(|(o, c, t)| json!({"overall": o, "comment": c, "created_at": t.to_rfc3339()})).collect::<Vec<_>>(),
        },
    })))
}
