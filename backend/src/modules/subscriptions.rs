// وحدة الاشتراكات والباقات (القسم الخامس) — شراء الرصيد الاحتياطي والفواتير
use axum::extract::{Query, State, Json};
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json as JsonRes, Router};
use serde_json::{json, Value};

use crate::error::{AppError, AppResult};
use crate::modules::auth::{guard, org_context};
use crate::modules::credit_engine::{balance_snapshot, change_plan};
use crate::state::SharedState;

pub fn router() -> Router<SharedState> {
    Router::new()
        .route("/subscriptions", post(subscribe))
        .route("/subscriptions/current", get(current))
        .route("/subscriptions/renew", post(renew))
        .route("/reserve-credit/purchases", post(purchase_pack))
        .route("/invoices", get(invoices))
}

pub async fn list_plans(State(state): State<SharedState>) -> AppResult<JsonRes<Value>> {
    let rows: Vec<(uuid::Uuid, String, String, f64, String, String, i32, i32, i32, i32, i32, Option<String>, String, bool, bool)> = sqlx::query_as(
        "SELECT id, code, name, price, currency, billing_period::text, included_messages, unique_worker_limit,
                active_jobs_limit, production_orders_limit, member_limit, search_features, visibility::text,
                reserve_pack_allowed, is_default
         FROM message_plans WHERE active = true ORDER BY price ASC",
    ).fetch_all(&state.db).await?;
    let plans: Vec<Value> = rows.into_iter().map(|(id, code, name, price, currency, period, msgs, workers, jobs, orders, members, features, visibility, reserve_ok, is_default)| json!({
        "id": id, "code": code, "name": name, "price": price, "currency": currency,
        "billing_period": period, "included_messages": msgs,
        "unique_worker_limit": workers, "active_jobs_limit": jobs,
        "production_orders_limit": orders, "member_limit": members,
        "search_features": features, "visibility": visibility,
        "reserve_pack_allowed": reserve_ok, "active": true, "is_default": is_default,
    })).collect();
    Ok(JsonRes(json!({ "plans": plans })))
}

async fn subscribe(State(state): State<SharedState>, headers: HeaderMap, Json(body): Json<Value>) -> AppResult<Response> {
    guard(&axum::http::Method::POST, "/api/v1/subscriptions", &headers)?;
    let (user, ctx) = org_context(&state, &headers).await?;
    if !["OWNER", "ADMIN"].contains(&ctx.role.as_str()) {
        return Err(AppError::Forbidden("إدارة الاشتراك من صلاحيات مالك/مدير المنشأة.".into()));
    }
    let plan_id: uuid::Uuid = body.get("plan_id").and_then(|v| v.as_str()).and_then(|s| s.parse().ok())
        .ok_or_else(|| AppError::Unprocessable("plan_id مطلوب.".into()))?;
    let plan: Option<(f64, String)> = sqlx::query_as("SELECT price, name FROM message_plans WHERE id = $1 AND active = true")
        .bind(plan_id).fetch_optional(&state.db).await?;
    let (price, name) = plan.ok_or_else(|| AppError::NotFound("الباقة غير متاحة.".into()))?;

    if price == 0.0 {
        // الباقة المجانية: تفعيل فوري — لكن لا إعادة تفعيل لنفس الباقة المجانية القائمة (منع تصفير الرصيد)
        let current: Option<(uuid::Uuid, f64)> = sqlx::query_as(
            "SELECT s.plan_id, p.price FROM subscriptions s JOIN message_plans p ON p.id = s.plan_id
             WHERE s.organization_id = $1 AND s.status IN ('ACTIVE','TRIAL') AND s.current_period_end > now() ORDER BY s.created_at DESC LIMIT 1",
        ).bind(ctx.org_id).fetch_optional(&state.db).await?;
        if let Some((cur_plan, cur_price)) = current {
            if cur_plan == plan_id && cur_price == 0.0 {
                return Err(AppError::Conflict("الباقة المجانية تعمل حالياً — تُجدد عند انتهاء الدورة، ولا يمكن إعادة تفعيلها لتصفير الرصيد.".into()));
            }
        }
        let sub_id = change_plan(&state.db, ctx.org_id, plan_id, Some(user.id)).await?;
        return Ok((StatusCode::CREATED, JsonRes(json!({
            "subscription_id": sub_id, "status": "ACTIVE", "plan": name,
        }))).into_response());
    }
    // المدفوعة: فاتورة PENDING — لا تفعيل قبل تأكيد الدفع (6.6)
    let inv_id = uuid::Uuid::new_v4();
    sqlx::query(
        "INSERT INTO invoices (id, organization_id, kind, action, reference_id, description, amount, currency, status, created_at, due_at)
         VALUES ($1, $2, 'SUBSCRIPTION', 'PLAN_CHANGE', $3, $4, $5, 'EGP', 'PENDING', now(), now() + interval '3 days')",
    ).bind(inv_id).bind(ctx.org_id).bind(plan_id)
     .bind(format!("اشتراك باقة {name}")).bind(price)
     .execute(&state.db).await?;
    sqlx::query(
        "INSERT INTO payments (id, invoice_id, method, status, created_at)
         VALUES ($1, $2, 'ADMIN_CONFIRMED', 'PENDING', now())",
    ).bind(uuid::Uuid::new_v4()).bind(inv_id).execute(&state.db).await?;
    Ok((StatusCode::CREATED, JsonRes(json!({
        "status": "PENDING_PAYMENT", "plan": name, "invoice_id": inv_id,
    }))).into_response())
}

async fn current(State(state): State<SharedState>, headers: HeaderMap) -> AppResult<JsonRes<Value>> {
    let (_u, ctx) = org_context(&state, &headers).await?;
    let snap = balance_snapshot(&state.db, ctx.org_id).await?;
    Ok(JsonRes(snap))
}

async fn renew(State(state): State<SharedState>, headers: HeaderMap) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::POST, "/api/v1/subscriptions/renew", &headers)?;
    let (user, ctx) = org_context(&state, &headers).await?;
    if !["OWNER", "ADMIN"].contains(&ctx.role.as_str()) {
        return Err(AppError::Forbidden("تجديد الاشتراك من صلاحيات مالك/مدير المنشأة.".into()));
    }
    let sub: Option<(uuid::Uuid, f64, String, String)> = sqlx::query_as(
        "SELECT s.id, p.price, p.name, s.status::text FROM subscriptions s JOIN message_plans p ON p.id = s.plan_id
         WHERE s.organization_id = $1 AND s.status IN ('ACTIVE','TRIAL','EXPIRED','PAST_DUE') ORDER BY s.created_at DESC LIMIT 1",
    ).bind(ctx.org_id).fetch_optional(&state.db).await?;
    let (sub_id, price, name, _status) = sub.ok_or_else(crate::error::no_subscription)?;
    if price == 0.0 {
        // الباقة المجانية: تجديد فعلي — تمتد الدورة ويُصفّر الاستحقاق، الاحتياطي محفوظ (5.11)
        crate::modules::completion::renew_subscription(&state.db, sub_id, Some(user.id)).await?;
        return Ok(JsonRes(json!({ "status": "ACTIVE", "invoice_id": null })));
    }
    let inv_id = uuid::Uuid::new_v4();
    sqlx::query(
        "INSERT INTO invoices (id, organization_id, kind, action, reference_id, description, amount, currency, status, created_at, due_at)
         VALUES ($1, $2, 'SUBSCRIPTION', 'RENEWAL', $3, $4, $5, 'EGP', 'PENDING', now(), now() + interval '3 days')",
    ).bind(inv_id).bind(ctx.org_id).bind(sub_id)
     .bind(format!("تجديد باقة {name}")).bind(price)
     .execute(&state.db).await?;
    sqlx::query(
        "INSERT INTO payments (id, invoice_id, method, status, created_at)
         VALUES ($1, $2, 'ADMIN_CONFIRMED', 'PENDING', now())",
    ).bind(uuid::Uuid::new_v4()).bind(inv_id).execute(&state.db).await?;
    let _ = user;
    Ok(JsonRes(json!({ "status": "PENDING_PAYMENT", "invoice_id": inv_id })))
}

async fn purchase_pack(State(state): State<SharedState>, headers: HeaderMap, Json(body): Json<Value>) -> AppResult<Response> {
    guard(&axum::http::Method::POST, "/api/v1/reserve-credit/purchases", &headers)?;
    let (user, ctx) = org_context(&state, &headers).await?;
    if !["OWNER", "ADMIN"].contains(&ctx.role.as_str()) {
        return Err(AppError::Forbidden("شراء الرصيد من صلاحيات مالك/مدير المنشأة.".into()));
    }
    let pack_id: uuid::Uuid = body.get("pack_id").and_then(|v| v.as_str()).and_then(|s| s.parse().ok())
        .ok_or_else(|| AppError::Unprocessable("pack_id مطلوب.".into()))?;
    let pack: Option<(i32, f64, String)> = sqlx::query_as(
        "SELECT units, price, name FROM reserve_packs WHERE id = $1 AND active = true",
    ).bind(pack_id).fetch_optional(&state.db).await?;
    let (units, price, name) = pack.ok_or_else(|| AppError::NotFound("الحزمة غير متاحة.".into()))?;
    let inv_id = uuid::Uuid::new_v4();
    sqlx::query(
        "INSERT INTO invoices (id, organization_id, kind, action, reference_id, description, amount, currency, status, created_at, due_at)
         VALUES ($1, $2, 'RESERVE_PACK', 'RESERVE_PACK', $3, $4, $5, 'EGP', 'PENDING', now(), now() + interval '3 days')",
    ).bind(inv_id).bind(ctx.org_id).bind(pack_id)
     .bind(format!("شراء {name} ({units} رسالة احتياطية)")).bind(price)
     .execute(&state.db).await?;
    sqlx::query(
        "INSERT INTO payments (id, invoice_id, method, status, created_at)
         VALUES ($1, $2, 'ADMIN_CONFIRMED', 'PENDING', now())",
    ).bind(uuid::Uuid::new_v4()).bind(inv_id).execute(&state.db).await?;
    let _ = user;
    Ok((StatusCode::CREATED, JsonRes(json!({
        "invoice_id": inv_id, "status": "PENDING_PAYMENT",
        "note": "لا تُضاف الوحدات قبل تأكيد الدفع (6.6).",
        "pack": { "name": name, "units": units, "price": price },
    }))).into_response())
}

async fn invoices(State(state): State<SharedState>, headers: HeaderMap) -> AppResult<JsonRes<Value>> {
    let (_u, ctx) = org_context(&state, &headers).await?;
    let rows: Vec<(uuid::Uuid, String, String, String, f64, String, String, chrono::DateTime<chrono::Utc>, Option<chrono::DateTime<chrono::Utc>>)> = sqlx::query_as(
        "SELECT id, kind::text, action::text, description, amount, status::text, currency, created_at, paid_at
         FROM invoices WHERE organization_id = $1 ORDER BY created_at DESC LIMIT 50",
    ).bind(ctx.org_id).fetch_all(&state.db).await?;
    let invs: Vec<Value> = rows.into_iter().map(|(id, kind, action, desc, amount, status, currency, created, paid)| json!({
        "id": id, "kind": kind, "action": action, "description": desc, "amount": amount,
        "status": status, "currency": currency, "created_at": created.to_rfc3339(),
        "paid_at": paid.map(|t| t.to_rfc3339()),
    })).collect();
    Ok(JsonRes(json!({ "invoices": invs })))
}

// استخدام Query المستورد
#[allow(dead_code)]
fn _q(_: Query<()>) {}
