// وحدة طلبيات الإنتاج (4.4 + 4.5): 11 حالة + عروض + ترسية + اتفاق + مراحل
use axum::extract::{Path, State, Json};
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json as JsonRes, Router};
use serde_json::{json, Value};

use crate::error::{AppError, AppResult};
use crate::modules::auth::{guard, org_context};
use crate::modules::credit_engine::assert_plan_limit;
use crate::state::SharedState;

pub fn router() -> Router<SharedState> {
    Router::new()
        .route("/production-orders", get(list_public).post(create))
        .route("/production-orders/{id}", get(detail))
        .route("/production-orders/{id}/publish", post(publish))
        .route("/production-orders/{id}/bids", get(order_bids).post(submit_bid))
        .route("/production-orders/{id}/award", post(award))
        .route("/production-orders/{id}/complete", post(complete))
        .route("/agreements/{id}/milestones/{mid}", axum::routing::put(update_milestone))
        .route("/agreements/{id}/deliveries", post(record_delivery))
}

async fn list_public(State(state): State<SharedState>) -> AppResult<JsonRes<Value>> {
    let rows: Vec<(uuid::Uuid, String, String, i32, Option<f64>, Option<String>, String)> = sqlx::query_as(
        "SELECT po.id, po.product_type, o.name, po.quantity, po.target_price, po.deadline, po.status::text
         FROM production_orders po JOIN organizations o ON o.id = po.organization_id
         WHERE po.status IN ('PUBLISHED','RECEIVING_OFFERS','REVIEWING_OFFERS')
         ORDER BY po.created_at DESC LIMIT 100",
    ).fetch_all(&state.db).await?;
    let orders: Vec<Value> = rows.into_iter().map(|(id, product, org, qty, price, deadline, status)| json!({
        "id": id, "product_type": product, "organization": { "name": org }, "quantity": qty,
        "target_price": price, "deadline": deadline, "status": status,
    })).collect();
    Ok(JsonRes(json!({ "orders": orders })))
}

async fn create(State(state): State<SharedState>, headers: HeaderMap, Json(body): Json<Value>) -> AppResult<Response> {
    guard(&axum::http::Method::POST, "/api/v1/production-orders", &headers)?;
    let (_u, ctx) = org_context(&state, &headers).await?;
    if !["FACTORY", "BRAND"].contains(&ctx.org_type.as_str()) {
        return Err(AppError::Forbidden("نشر الطلبيات متاح للمصانع والعلامات.".into()));
    }
    assert_plan_limit(&state.db, ctx.org_id, "production_orders").await?;
    let product_type = body.get("product_type").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
    let quantity = body.get("quantity").and_then(|v| v.as_i64()).unwrap_or(0) as i32;
    if product_type.len() < 3 || quantity <= 0 {
        return Err(AppError::Unprocessable("نوع المنتج والكمية إلزاميان.".into()));
    }
    let id = uuid::Uuid::new_v4();
    let status = if body.get("publish").and_then(|v| v.as_bool()).unwrap_or(false) { "PUBLISHED" } else { "DRAFT" };
    sqlx::query(
        "INSERT INTO production_orders (id, organization_id, product_type, quantity, design_url, specs, materials, target_price,
            deadline, quality_terms, delivery_location, status, is_demo, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::text::date, $10, $11, $12, false, now(), now())",
    )
    .bind(id).bind(ctx.org_id).bind(&product_type).bind(quantity)
    .bind(body.get("design_url").and_then(|v| v.as_str()))
    .bind(body.get("specs").and_then(|v| v.as_str()))
    .bind(body.get("materials").and_then(|v| v.as_str()))
    .bind(body.get("target_price").and_then(|v| v.as_f64()))
    .bind(body.get("deadline").and_then(|v| v.as_str()))
    .bind(body.get("quality_terms").and_then(|v| v.as_str()))
    .bind(body.get("delivery_location").and_then(|v| v.as_str()))
    .bind(status)
    .execute(&state.db).await?;

    // ====== ربط صور التصميم المرفوعة مسبقاً بالطلبية الجديدة (5.6) ======
    let design_url_provided = body.get("design_url").and_then(|v| v.as_str()).is_some();
    let mut first_image_url: Option<String> = None;
    if let Some(ids) = body.get("image_ids").and_then(|v| v.as_array()) {
        for raw in ids.iter().take(8) {
            let Some(img_id) = raw.as_str().and_then(|s| uuid::Uuid::parse_str(s).ok()) else { continue };
            // تُقبل فقط صور منشأة صاحبة الطلبية غير مرتبطة بعد — فصل صارم بين المنشآت
            let n = sqlx::query(
                "UPDATE uploaded_images SET ref_id = $1 WHERE id = $2 AND owner_org_id = $3 AND context = 'PRODUCTION_ORDER' AND ref_id IS NULL AND status = 'ACTIVE'",
            )
            .bind(id).bind(img_id).bind(ctx.org_id)
            .execute(&state.db).await?;
            if n.rows_affected() > 0 && first_image_url.is_none() {
                first_image_url = Some(format!("/api/v1/images/{img_id}"));
            }
        }
        if let Some(url) = first_image_url.filter(|_| !design_url_provided) {
            sqlx::query("UPDATE production_orders SET design_url = $1 WHERE id = $2")
                .bind(&url).bind(id)
                .execute(&state.db).await?;
        }
    }
    Ok((StatusCode::CREATED, JsonRes(json!({ "order": { "id": id, "status": status } }))).into_response())
}

async fn detail(State(state): State<SharedState>, Path(id): Path<uuid::Uuid>) -> AppResult<JsonRes<Value>> {
    let r: Option<(uuid::Uuid, String, uuid::Uuid, String, i32, Option<f64>, Option<String>, Option<String>, Option<String>, Option<String>, Option<String>, String)> =
        sqlx::query_as(
            "SELECT po.id, po.product_type, po.organization_id, o.name, po.quantity, po.target_price, po.deadline, po.specs,
                    po.materials, po.quality_terms, po.delivery_location, po.status::text
             FROM production_orders po JOIN organizations o ON o.id = po.organization_id WHERE po.id = $1",
        ).bind(id).fetch_optional(&state.db).await?;
    let (oid, product, org_id, org_name, qty, price, deadline, specs, materials, quality, location, status) =
        r.ok_or_else(|| AppError::NotFound("الطلبية غير موجودة.".into()))?;
    // صور الطلبية المرفوعة (5.6)
    let images: Vec<(uuid::Uuid, Option<String>, i32)> = sqlx::query_as(
        "SELECT id, caption, bytes FROM uploaded_images WHERE context = 'PRODUCTION_ORDER' AND ref_id = $1 AND status = 'ACTIVE' ORDER BY created_at ASC",
    ).bind(id).fetch_all(&state.db).await?;
    let images_json: Vec<Value> = images.into_iter().map(|(img_id, caption, bytes)| json!({
        "id": img_id, "url": format!("/api/v1/images/{img_id}"), "caption": caption, "bytes": bytes,
    })).collect();
    Ok(JsonRes(json!({ "order": {
        "id": oid, "product_type": product, "organization": { "id": org_id, "name": org_name },
        "quantity": qty, "target_price": price, "deadline": deadline, "specs": specs,
        "materials": materials, "quality_terms": quality, "delivery_location": location, "status": status,
        "images": images_json,
    }})))
}

async fn publish(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::POST, &format!("/api/v1/production-orders/{id}/publish"), &headers)?;
    let (_u, ctx) = org_context(&state, &headers).await?;
    let n = sqlx::query("UPDATE production_orders SET status = 'RECEIVING_OFFERS', updated_at = now() WHERE id = $1 AND organization_id = $2 AND status = 'DRAFT'")
        .bind(id).bind(ctx.org_id).execute(&state.db).await?;
    if n.rows_affected() == 0 {
        return Err(AppError::Forbidden("النشر متاح من المسودة فقط وضمن منشأتك.".into()));
    }
    Ok(JsonRes(json!({ "status": "RECEIVING_OFFERS" })))
}

async fn order_bids(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>) -> AppResult<JsonRes<Value>> {
    let (_u, ctx) = org_context(&state, &headers).await?;
    let owner: Option<(uuid::Uuid,)> = sqlx::query_as("SELECT organization_id FROM production_orders WHERE id = $1")
        .bind(id).fetch_optional(&state.db).await?;
    let org_id = owner.map(|r| r.0).ok_or_else(|| AppError::NotFound("الطلبية غير موجودة.".into()))?;
    // المصنع يرى كل العروض؛ الورشة ترى عرضها فقط — عزل بيانات المنشآت
    let rows: Vec<(uuid::Uuid, uuid::Uuid, f64, f64, i32, Option<i32>, Option<String>, Option<String>, String)> = if org_id == ctx.org_id {
        sqlx::query_as(
            "SELECT b.id, b.bidder_organization_id, b.unit_price, b.total_price, b.duration_days, b.monthly_capacity, b.conditions, b.notes, b.status::text
             FROM production_bids b WHERE b.order_id = $1 ORDER BY b.total_price ASC",
        ).bind(id).fetch_all(&state.db).await?
    } else {
        sqlx::query_as(
            "SELECT b.id, b.bidder_organization_id, b.unit_price, b.total_price, b.duration_days, b.monthly_capacity, b.conditions, b.notes, b.status::text
             FROM production_bids b WHERE b.order_id = $1 AND b.bidder_organization_id = $2",
        ).bind(id).bind(ctx.org_id).fetch_all(&state.db).await?
    };
    let bids: Vec<Value> = rows.into_iter().map(|(bid, bidder, unit, total, days, cap, cond, notes, st)| json!({
        "id": bid, "bidder_organization_id": bidder, "unit_price": unit, "total_price": total,
        "duration_days": days, "monthly_capacity": cap, "conditions": cond, "notes": notes, "status": st,
    })).collect();
    Ok(JsonRes(json!({ "bids": bids })))
}

async fn submit_bid(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>, Json(body): Json<Value>) -> AppResult<Response> {
    guard(&axum::http::Method::POST, &format!("/api/v1/production-orders/{id}/bids"), &headers)?;
    let (_u, ctx) = org_context(&state, &headers).await?;
    if ctx.org_type != "WORKSHOP" {
        return Err(AppError::Forbidden("تقديم العروض متاح للورش.".into()));
    }
    let order: Option<(String,)> = sqlx::query_as("SELECT status::text FROM production_orders WHERE id = $1")
        .bind(id).fetch_optional(&state.db).await?;
    let status = order.map(|r| r.0).ok_or_else(|| AppError::NotFound("الطلبية غير موجودة.".into()))?;
    if !["RECEIVING_OFFERS", "PUBLISHED"].contains(&status.as_str()) {
        return Err(AppError::Forbidden("الطلبية ليست في مرحلة استقبال العروض.".into()));
    }
    let unit_price = body.get("unit_price").and_then(|v| v.as_f64());
    let total_price = body.get("total_price").and_then(|v| v.as_f64());
    let duration_days = body.get("duration_days").and_then(|v| v.as_i64()).map(|v| v as i32);
    if unit_price.is_none() || total_price.is_none() || duration_days.is_none() {
        return Err(AppError::Unprocessable("سعر الوحدة والإجمالي والمدة إلزامية.".into()));
    }
    let bid_id = uuid::Uuid::new_v4();
    sqlx::query(
        "INSERT INTO production_bids (id, order_id, bidder_organization_id, unit_price, total_price, duration_days, monthly_capacity, conditions, notes, status, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'SUBMITTED', now())
         ON CONFLICT (order_id, bidder_organization_id) DO NOTHING",
    )
    .bind(bid_id).bind(id).bind(ctx.org_id)
    .bind(unit_price).bind(total_price).bind(duration_days)
    .bind(body.get("monthly_capacity").and_then(|v| v.as_i64()).map(|v| v as i32))
    .bind(body.get("conditions").and_then(|v| v.as_str()))
    .bind(body.get("notes").and_then(|v| v.as_str()))
    .execute(&state.db).await?;
    Ok((StatusCode::CREATED, JsonRes(json!({ "bid": { "id": bid_id, "status": "SUBMITTED" } }))).into_response())
}

async fn award(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>, Json(body): Json<Value>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::POST, &format!("/api/v1/production-orders/{id}/award"), &headers)?;
    let (user, ctx) = org_context(&state, &headers).await?;
    let bid_id: uuid::Uuid = body.get("bid_id").and_then(|v| v.as_str()).and_then(|s| s.parse().ok())
        .ok_or_else(|| AppError::Unprocessable("bid_id مطلوب.".into()))?;
    let bid: Option<(uuid::Uuid, uuid::Uuid, f64, f64, i32, Option<String>)> = sqlx::query_as(
        "SELECT order_id, bidder_organization_id, unit_price, total_price, duration_days, conditions FROM production_bids WHERE id = $1",
    ).bind(bid_id).fetch_optional(&state.db).await?;
    let (_oid, workshop_org, unit, total, days, conditions) = bid.ok_or_else(|| AppError::NotFound("العرض غير موجود.".into()))?;
    let order: Option<(uuid::Uuid, Option<String>, Option<String>, Option<String>, Option<String>, Option<String>)> = sqlx::query_as(
        "SELECT organization_id, product_type, specs, materials, quality_terms, deadline FROM production_orders WHERE id = $1",
    ).bind(id).fetch_optional(&state.db).await?;
    let (factory_org, product, specs, materials, quality, deadline) = order.ok_or_else(|| AppError::NotFound("الطلبية غير موجودة.".into()))?;
    if factory_org != ctx.org_id {
        return Err(AppError::Forbidden("الترسية من صلاحيات المصنع المالك.".into()));
    }

    let mut tx = state.db.begin().await?;
    let agr_id = uuid::Uuid::new_v4();
    let terms = json!({
        "order_id": id, "product_type": product, "specs": specs, "materials": materials,
        "quality_terms": quality, "deadline": deadline, "unit_price": unit,
        "total_price": total, "duration_days": days, "conditions": conditions,
    });
    sqlx::query(
        "INSERT INTO production_agreements (id, order_id, bid_id, factory_organization_id, workshop_organization_id,
            unit_price, total_price, duration_days, deadline, terms_snapshot, status, created_at, signed_factory_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'ACTIVE', now(), now())",
    )
    .bind(agr_id).bind(id).bind(bid_id).bind(factory_org).bind(workshop_org)
    .bind(unit).bind(total).bind(days).bind(deadline).bind(terms.to_string())
    .execute(&mut *tx).await?;
    sqlx::query("UPDATE production_orders SET status = 'AWARDED', awarded_bid_id = $1, updated_at = now() WHERE id = $2")
        .bind(bid_id).bind(id).execute(&mut *tx).await?;
    sqlx::query("UPDATE production_bids SET status = 'ACCEPTED' WHERE id = $1").bind(bid_id).execute(&mut *tx).await?;
    sqlx::query("UPDATE production_bids SET status = 'REJECTED' WHERE order_id = $1 AND id != $2 AND status = 'SUBMITTED'")
        .bind(id).bind(bid_id).execute(&mut *tx).await?;
    // مراحل التنفيذ الافتراضية (4.5)
    for (seq, title, pct) in [(1i32, "تجهيز الخامات والباترون", 5i32), (2, "قص وتجميع", 40), (3, "خياطة وتشطيب", 70), (4, "فحص الجودة والتغليف", 95), (5, "التسليم النهائي", 100)] {
        sqlx::query(
            "INSERT INTO production_milestones (id, agreement_id, seq, title, due_date, status)
             VALUES ($1, $2, $3, $4, now() + make_interval(days => $5::int * $6 / 100), 'PENDING')",
        )
        .bind(uuid::Uuid::new_v4()).bind(agr_id).bind(seq).bind(title)
        .bind(days).bind(100i32)
        .execute(&mut *tx).await?;
    }
    tx.commit().await?;
    let _ = user;
    Ok(JsonRes(json!({ "agreement_id": agr_id, "status": "AWARDED",
        "note": "ترسية بلا أي عمولة — قيمة الاتفاق بين المصنع والورشة مباشرة (القسم السابع)." })))
}

async fn complete(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::POST, &format!("/api/v1/production-orders/{id}/complete"), &headers)?;
    let (_u, ctx) = org_context(&state, &headers).await?;
    let n = sqlx::query(
        "UPDATE production_orders SET status = 'COMPLETED', updated_at = now()
         WHERE id = $1 AND organization_id = $2 AND status IN ('DELIVERED','QUALITY_REVIEW')",
    ).bind(id).bind(ctx.org_id).execute(&state.db).await?;
    if n.rows_affected() == 0 {
        return Err(AppError::Forbidden("الإكمال متاح بعد التسليم وضمن منشأتك.".into()));
    }
    sqlx::query("UPDATE production_agreements SET status = 'COMPLETED', completed_at = now() WHERE order_id = $1 AND status = 'ACTIVE'")
        .bind(id).execute(&state.db).await?;
    Ok(JsonRes(json!({ "status": "COMPLETED", "note": "الاكتمال الموثق يفتح التقييم المتبادل (4.6)." })))
}

async fn update_milestone(State(state): State<SharedState>, headers: HeaderMap, Path((agr_id, mid)): Path<(uuid::Uuid, uuid::Uuid)>, Json(body): Json<Value>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::PUT, "/api/v1/agreements", &headers)?;
    let (_u, ctx) = org_context(&state, &headers).await?;
    let status = body.get("status").and_then(|v| v.as_str()).unwrap_or("");
    if !["IN_PROGRESS", "DONE", "LATE", "CANCELLED"].contains(&status) {
        return Err(AppError::Unprocessable("حالة المرحلة غير صالحة.".into()));
    }
    let n = sqlx::query(
        "UPDATE production_milestones m SET status = $1, done_at = CASE WHEN $1 = 'DONE' THEN now() ELSE m.done_at END
         FROM production_agreements a
         WHERE m.id = $2 AND m.agreement_id = $3 AND a.id = m.agreement_id AND a.workshop_organization_id = $4",
    ).bind(status).bind(mid).bind(agr_id).bind(ctx.org_id).execute(&state.db).await?;
    if n.rows_affected() == 0 {
        return Err(AppError::Forbidden("تحديث المراحل من صلاحيات الورشة المنفذة.".into()));
    }
    Ok(JsonRes(json!({ "status": status })))
}

async fn record_delivery(State(state): State<SharedState>, headers: HeaderMap, Path(agr_id): Path<uuid::Uuid>, Json(body): Json<Value>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::POST, &format!("/api/v1/agreements/{agr_id}/deliveries"), &headers)?;
    let (_u, ctx) = org_context(&state, &headers).await?;
    let quantity = body.get("quantity").and_then(|v| v.as_i64()).unwrap_or(0) as i32;
    if quantity <= 0 {
        return Err(AppError::Unprocessable("كمية التسليم مطلوبة.".into()));
    }
    let n = sqlx::query(
        "SELECT 1 FROM production_agreements WHERE id = $1 AND workshop_organization_id = $2",
    ).bind(agr_id).bind(ctx.org_id).fetch_optional(&state.db).await?;
    if n.is_none() {
        return Err(AppError::Forbidden("تسجيل التسليمات من صلاحيات الورشة المنفذة.".into()));
    }
    let id = uuid::Uuid::new_v4();
    sqlx::query(
        "INSERT INTO production_deliveries (id, agreement_id, quantity, notes, status, delivered_at)
         VALUES ($1, $2, $3, $4, 'PENDING', now())",
    ).bind(id).bind(agr_id).bind(quantity)
     .bind(body.get("notes").and_then(|v| v.as_str()))
     .execute(&state.db).await?;
    Ok(JsonRes(json!({ "delivery": { "id": id, "status": "PENDING" } })))
}
