// وحدة البحث العام — فلاتر حتمية (4.2) وتُستدعى أيضاً من مسارات عامة أخرى
use axum::extract::{Query, State};
use axum::routing::get;
use axum::{Json as JsonRes, Router};
use serde_json::{json, Value};

use crate::error::AppResult;
use crate::state::SharedState;

pub fn router() -> Router<SharedState> {
    Router::new()
        .route("/search/jobs", get(search_jobs))
        .route("/search/workshops", get(search_workshops))
        .route("/governorates", get(governorates))
        .route("/specialties", get(specialties))
        .route("/services", get(services))
}

async fn search_jobs(State(state): State<SharedState>, Query(q): Query<Value>) -> AppResult<JsonRes<Value>> {
    let gov: Option<i32> = q.get("governorate").and_then(|v| v.as_i64()).map(|v| v as i32);
    let etype = q.get("employment_type").and_then(|v| v.as_str()).map(|s| s.to_string());
    let text = q.get("q").and_then(|v| v.as_str()).map(|s| s.to_string());
    let rows: Vec<(uuid::Uuid, String, String, i32, Option<f64>, Option<String>, Option<String>, String)> = sqlx::query_as(
        "SELECT j.id, j.title, o.name, j.headcount, j.wage, j.employment_type::text, g.name_ar, j.status::text
         FROM jobs j JOIN organizations o ON o.id = j.organization_id
         LEFT JOIN governorates g ON g.id = j.governorate_id
         WHERE j.status = 'PUBLISHED'
           AND ($1::int IS NULL OR j.governorate_id = $1)
           AND ($2::text IS NULL OR j.employment_type::text = $2)
           AND ($3::text IS NULL OR j.title ILIKE '%' || $3 || '%' OR j.skills ILIKE '%' || $3 || '%')
         ORDER BY j.created_at DESC LIMIT 100",
    )
    .bind(gov).bind(etype).bind(text)
    .fetch_all(&state.db).await?;
    let jobs: Vec<Value> = rows.into_iter().map(|(id, title, org, hc, wage, e, g, s)| json!({
        "id": id, "title": title, "organization": { "name": org }, "headcount": hc,
        "wage": wage, "employment_type": e, "governorate": g, "status": s,
    })).collect();
    Ok(JsonRes(json!({ "jobs": jobs })))
}

async fn search_workshops(State(state): State<SharedState>, Query(q): Query<Value>) -> AppResult<JsonRes<Value>> {
    let gov: Option<i32> = q.get("governorate").and_then(|v| v.as_i64()).map(|v| v as i32);
    let rows: Vec<(uuid::Uuid, String, i32, i32, bool)> = sqlx::query_as(
        "SELECT w.id, o.name, w.machines_count, w.capacity_per_day, w.accepting_orders
         FROM workshops w JOIN organizations o ON o.id = w.organization_id
         WHERE o.status = 'ACTIVE' AND ($1::int IS NULL OR o.governorate_id = $1)
         ORDER BY w.accepting_orders DESC, o.rating_avg DESC LIMIT 100",
    )
    .bind(gov)
    .fetch_all(&state.db).await?;
    let workshops: Vec<Value> = rows.into_iter().map(|(id, name, machines, capacity, accepting)| json!({
        "id": id, "name": name, "machines_count": machines, "capacity_per_day": capacity, "accepting_orders": accepting,
    })).collect();
    Ok(JsonRes(json!({ "workshops": workshops })))
}

async fn governorates(State(state): State<SharedState>) -> AppResult<JsonRes<Value>> {
    let rows: Vec<(i32, String, String)> = sqlx::query_as("SELECT id, name_ar, name_en FROM governorates ORDER BY id")
        .fetch_all(&state.db).await?;
    let govs: Vec<Value> = rows.into_iter().map(|(id, ar, en)| json!({ "id": id, "name_ar": ar, "name_en": en })).collect();
    Ok(JsonRes(json!({ "governorates": govs })))
}

async fn specialties(State(state): State<SharedState>) -> AppResult<JsonRes<Value>> {
    let rows: Vec<(i32, String, String)> = sqlx::query_as("SELECT id, name_ar, name_en FROM specialties ORDER BY id")
        .fetch_all(&state.db).await?;
    let specs: Vec<Value> = rows.into_iter().map(|(id, ar, en)| json!({ "id": id, "name_ar": ar, "name_en": en })).collect();
    Ok(JsonRes(json!({ "specialties": specs })))
}

async fn services(State(state): State<SharedState>) -> AppResult<JsonRes<Value>> {
    let rows: Vec<(uuid::Uuid, String, String, Option<f64>, Option<String>, Option<i32>)> = sqlx::query_as(
        "SELECT s.id, s.service_type::text, s.title, s.price_from, s.unit, s.delivery_days
         FROM services s JOIN organizations o ON o.id = s.organization_id
         WHERE s.active = true AND o.status = 'ACTIVE' ORDER BY s.price_from ASC LIMIT 100",
    ).fetch_all(&state.db).await?;
    let services: Vec<Value> = rows.into_iter().map(|(id, t, title, price, unit, days)| json!({
        "id": id, "service_type": t, "title": title, "price_from": price, "unit": unit, "delivery_days": days,
    })).collect();
    Ok(JsonRes(json!({ "services": services })))
}
