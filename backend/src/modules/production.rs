// وحدة طلبيات الإنتاج (4.4 + 4.5): 11 حالة + عروض + ترسية + اتفاق + مراحل
use axum::extract::{Path, Query, State, Json};
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json as JsonRes, Router};
use serde_json::{json, Value};

use crate::error::{AppError, AppResult};
use crate::modules::auth::{guard, org_context, org_editor_context};
use crate::modules::credit_engine::assert_plan_limit;
use crate::state::SharedState;

pub fn router() -> Router<SharedState> {
    Router::new()
        .route("/production-orders", get(list_public).post(create))
        .route("/production-orders/{id}", get(detail).put(crate::modules::completion::update_order))
        .route("/production-orders/{id}/publish", post(publish))
        .route("/production-orders/{id}/bids", get(order_bids).post(submit_bid))
        .route("/production-orders/{id}/award", post(award))
        .route("/production-orders/{id}/complete", post(complete))
        .route("/agreements/{id}/milestones/{mid}", axum::routing::put(update_milestone))
        .route("/agreements/{id}/deliveries", post(record_delivery))
}

async fn list_public(State(state): State<SharedState>, headers: HeaderMap, Query(q): Query<Value>) -> AppResult<JsonRes<Value>> {
    let (page, limit, offset) = crate::modules::completion::page_params(&q, 20, 100);
    let status = q.get("status").and_then(|v| v.as_str()).map(|s| s.to_string());
    let mine = q.get("mine").and_then(|v| v.as_str()) == Some("1");
    let mut conds: Vec<String> = Vec::new();
    let mut status_bind: Option<String> = None;
    let mut org_bind: Option<uuid::Uuid> = None;
    if mine {
        let (_u, ctx) = org_context(&state, &headers).await?;
        org_bind = Some(ctx.org_id);
        conds.push("po.organization_id = $1".to_string());
    } else {
        // حالات العرض للعامة — المسودات والملغي تظهر ضمن «طلبياتي» فقط
        const PUBLIC_ORDER_STATUSES: &[&str] = &["PUBLISHED", "RECEIVING_OFFERS", "REVIEWING_OFFERS", "AWARDED", "IN_PRODUCTION", "QUALITY_REVIEW", "DELIVERED", "COMPLETED", "DISPUTED"];
        match status.as_deref() {
            Some(s) if s != "ALL" => {
                if !PUBLIC_ORDER_STATUSES.contains(&s) {
                    return Err(AppError::Unprocessable("حالة الطلبية غير متاحة للعرض العام — استخدم «طلبياتي».".into()));
                }
                status_bind = Some(s.to_string());
                conds.push("po.status::text = $1".to_string());
            }
            _ => conds.push("po.status::text IN ('PUBLISHED','RECEIVING_OFFERS','REVIEWING_OFFERS')".to_string()),
        }
    }
    let has_filter = status_bind.is_some() || org_bind.is_some();
    let limit_ph = if has_filter { 2 } else { 1 };
    let offset_ph = limit_ph + 1;
    let base_sql = "SELECT po.id, po.product_type, po.quantity, po.target_price, po.currency, po.deadline, po.quality_terms,
                po.delivery_location, po.status::text, po.materials, po.specs, po.design_url, po.is_demo, po.created_at,
                o.name AS org_name, o.verification_status::text AS org_verification,
                g.name_ar AS governorate, o.city,
                (SELECT COUNT(*) FROM production_bids b WHERE b.order_id = po.id) AS bids_count
         FROM production_orders po
         JOIN organizations o ON o.id = po.organization_id
         LEFT JOIN governorates g ON g.id = o.governorate_id";
    let rows_sql = format!(
        "{base_sql} WHERE {} ORDER BY po.created_at DESC LIMIT ${limit_ph} OFFSET ${offset_ph}",
        conds.join(" AND ")
    );
    let mut qb = sqlx::query_as::<_, crate::modules::completion::OrderListRow>(&rows_sql);
    if status_bind.is_some() { qb = qb.bind(status_bind.clone()); }
    if org_bind.is_some() { qb = qb.bind(org_bind); }
    let rows = qb.bind(limit).bind(offset).fetch_all(&state.db).await?;
    let count_sql = format!("SELECT COUNT(*) FROM production_orders po WHERE {}", conds.join(" AND "));
    let mut cb = sqlx::query_as::<_, (i64,)>(&count_sql);
    if status_bind.is_some() { cb = cb.bind(status_bind); }
    if org_bind.is_some() { cb = cb.bind(org_bind); }
    let total = cb.fetch_one(&state.db).await?.0;
    let orders: Vec<Value> = rows.into_iter().map(|r| json!({
        "id": r.id, "product_type": r.product_type, "quantity": r.quantity,
        "target_price": r.target_price, "currency": r.currency,
        "deadline": r.deadline.map(|d| d.to_string()),
        "quality_terms": r.quality_terms, "delivery_location": r.delivery_location,
        "status": r.status,
        "status_ar": crate::modules::completion::order_status_ar(&r.status),
        "materials": r.materials, "specs": r.specs, "design_url": r.design_url,
        "is_demo": r.is_demo, "created_at": r.created_at.to_rfc3339(),
        "organization": { "id": Value::Null, "name": r.org_name, "verification_status": r.org_verification },
        "location": { "governorate": r.governorate, "city": r.city },
        "bids_count": r.bids_count,
    })).collect();
    Ok(JsonRes(json!({ "orders": orders, "page": page, "limit": limit, "total": total })))
}

async fn create(State(state): State<SharedState>, headers: HeaderMap, Json(body): Json<Value>) -> AppResult<Response> {
    guard(&axum::http::Method::POST, "/api/v1/production-orders", &headers)?;
    let (_u, ctx) = org_editor_context(&state, &headers).await?;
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

async fn detail(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>) -> AppResult<JsonRes<Value>> {
    let r: Option<crate::modules::completion::OrderDetailRow> = sqlx::query_as(
        "SELECT po.id, po.product_type, po.organization_id, po.quantity, po.target_price, po.currency, po.deadline,
                po.specs, po.materials, po.quality_terms, po.delivery_location, po.status::text, po.design_url,
                po.is_demo, po.created_at,
                o.name AS org_name, o.verification_status::text AS org_verification, o.profile_level::text AS org_level,
                g.name_ar AS governorate, o.city
         FROM production_orders po JOIN organizations o ON o.id = po.organization_id
         LEFT JOIN governorates g ON g.id = o.governorate_id
         WHERE po.id = $1",
    ).bind(id).fetch_optional(&state.db).await?;
    let r = r.ok_or_else(|| AppError::NotFound("الطلبية غير موجودة.".into()))?;
    // المسودات وغير المنشور: أصحاب المنشأة فقط — لا تُكشف للزوار
    const PUBLIC_ORDER_STATUSES: &[&str] = &["PUBLISHED", "RECEIVING_OFFERS", "REVIEWING_OFFERS", "AWARDED", "IN_PRODUCTION", "QUALITY_REVIEW", "DELIVERED", "COMPLETED", "DISPUTED"];
    if !PUBLIC_ORDER_STATUSES.contains(&r.status.as_str()) {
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
            return Err(AppError::NotFound("الطلبية غير موجودة.".into()));
        }
    }
    // مواصفات مرقّمة + صور مرفوعة (5.6)
    let specs_list: Vec<(String, String)> = sqlx::query_as(
        "SELECT spec_key, spec_value FROM production_specs WHERE order_id = $1",
    ).bind(id).fetch_all(&state.db).await?;
    let images: Vec<(uuid::Uuid, Option<String>, i32, chrono::DateTime<chrono::Utc>)> = sqlx::query_as(
        "SELECT id, caption, bytes, created_at FROM uploaded_images WHERE context = 'PRODUCTION_ORDER' AND ref_id = $1 AND status = 'ACTIVE' ORDER BY created_at ASC",
    ).bind(id).fetch_all(&state.db).await?;
    let images_json: Vec<Value> = images.into_iter().map(|(img_id, caption, bytes, created)| json!({
        "id": img_id, "url": format!("/api/v1/images/{img_id}"), "caption": caption, "bytes": bytes,
        "created_at": created.to_rfc3339(),
    })).collect();
    // العروض: المصنع يرى الكل، الورشة ترى عرضها فقط، غير المسجلين لا يروا الأسعار
    let user = crate::security::resolve_user(&state.db, &headers).await;
    let mut bids: Vec<Value> = Vec::new();
    if let Some(u) = &user {
        let my_orgs: Vec<(uuid::Uuid,)> = sqlx::query_as(
            "SELECT organization_id FROM organization_members WHERE user_id = $1 AND status = 'ACTIVE'",
        ).bind(u.id).fetch_all(&state.db).await?;
        let mine: Vec<uuid::Uuid> = my_orgs.into_iter().map(|x| x.0).collect();
        if mine.contains(&r.organization_id) {
            let rows: Vec<crate::modules::completion::BidFullRow> = sqlx::query_as(
                "SELECT b.id, b.bidder_organization_id, b.unit_price, b.total_price, b.duration_days, b.monthly_capacity,
                        b.conditions, b.notes, b.status::text, b.created_at,
                        o.name AS bidder_name, w.machines_count, w.capacity_per_day, w.lead_time_days,
                        o.city, o.verification_status::text AS bidder_verification, o.rating_avg AS bidder_rating, o.rating_count AS bidder_rating_count
                 FROM production_bids b
                 JOIN organizations o ON o.id = b.bidder_organization_id
                 LEFT JOIN workshops w ON w.organization_id = b.bidder_organization_id
                 WHERE b.order_id = $1 ORDER BY b.total_price ASC",
            ).bind(id).fetch_all(&state.db).await?;
            bids = rows.into_iter().map(|x| json!({
                "id": x.id, "bidder_organization_id": x.bidder_organization_id,
                "unit_price": x.unit_price, "total_price": x.total_price,
                "duration_days": x.duration_days, "monthly_capacity": x.monthly_capacity,
                "conditions": x.conditions, "notes": x.notes, "status": x.status,
                "created_at": x.created_at.to_rfc3339(),
                "bidder_name": x.bidder_name, "machines_count": x.machines_count,
                "capacity_per_day": x.capacity_per_day, "lead_time_days": x.lead_time_days,
                "city": x.city, "bidder_verification": x.bidder_verification,
                "bidder_rating": x.bidder_rating, "bidder_rating_count": x.bidder_rating_count,
            })).collect();
        } else if !mine.is_empty() {
            let rows: Vec<crate::modules::completion::BidLimitedRow> = sqlx::query_as(
                "SELECT b.id, b.bidder_organization_id, b.duration_days, b.status::text, b.created_at,
                        o.name AS bidder_name,
                        (SELECT capacity_per_day FROM workshops WHERE organization_id = b.bidder_organization_id) AS capacity_per_day
                 FROM production_bids b JOIN organizations o ON o.id = b.bidder_organization_id
                 WHERE b.order_id = $1 AND b.bidder_organization_id = ANY($2)",
            ).bind(id).bind(&mine).fetch_all(&state.db).await?;
            bids = rows.into_iter().map(|x| json!({
                "id": x.id, "bidder_organization_id": x.bidder_organization_id,
                "duration_days": x.duration_days, "status": x.status,
                "created_at": x.created_at.to_rfc3339(),
                "bidder_name": x.bidder_name, "capacity_per_day": x.capacity_per_day,
            })).collect();
        }
    }
    let agreement: Option<(uuid::Uuid,)> = sqlx::query_as("SELECT id FROM production_agreements WHERE order_id = $1")
        .bind(id).fetch_optional(&state.db).await?;
    Ok(JsonRes(json!({
        "order": {
            "id": r.id, "product_type": r.product_type, "quantity": r.quantity,
            "target_price": r.target_price, "currency": r.currency,
            "deadline": r.deadline.map(|d| d.to_string()),
            "quality_terms": r.quality_terms, "delivery_location": r.delivery_location,
            "status": r.status,
            "status_ar": crate::modules::completion::order_status_ar(&r.status),
            "materials": r.materials, "specs": r.specs, "design_url": r.design_url,
            "is_demo": r.is_demo, "created_at": r.created_at.to_rfc3339(),
            "organization": { "id": r.organization_id, "name": r.org_name, "verification_status": r.org_verification, "profile_level": r.org_level },
            "location": { "governorate": r.governorate, "city": r.city },
            "specs_list": specs_list.into_iter().map(|(k, v)| json!({ "spec_key": k, "spec_value": v })).collect::<Vec<_>>(),
            "images": images_json,
        },
        "bids": bids,
        "has_agreement": agreement.is_some(),
    })))
}

async fn publish(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::POST, &format!("/api/v1/production-orders/{id}/publish"), &headers)?;
    let (_u, ctx) = org_editor_context(&state, &headers).await?;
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
    let (_u, ctx) = org_editor_context(&state, &headers).await?;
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
    let (user, ctx) = org_editor_context(&state, &headers).await?;
    let bid_id: uuid::Uuid = body.get("bid_id").and_then(|v| v.as_str()).and_then(|s| s.parse().ok())
        .ok_or_else(|| AppError::Unprocessable("bid_id مطلوب.".into()))?;
    // العرض يجب أن ينتمي لهذه الطلبية حصراً — لا ترسية بعرض من طلبية أخرى
    let bid: Option<(uuid::Uuid, uuid::Uuid, f64, f64, i32, Option<String>)> = sqlx::query_as(
        "SELECT order_id, bidder_organization_id, unit_price, total_price, duration_days, conditions FROM production_bids WHERE id = $1 AND order_id = $2",
    ).bind(bid_id).bind(id).fetch_optional(&state.db).await?;
    let (_oid, workshop_org, unit, total, days, conditions) = bid.ok_or_else(|| AppError::NotFound("العرض غير موجود لهذه الطلبية.".into()))?;
    let order: Option<(uuid::Uuid, Option<String>, Option<String>, Option<String>, Option<String>, Option<String>, String)> = sqlx::query_as(
        "SELECT organization_id, product_type, specs, materials, quality_terms, deadline, status::text FROM production_orders WHERE id = $1",
    ).bind(id).fetch_optional(&state.db).await?;
    let (factory_org, product, specs, materials, quality, deadline, order_status) = order.ok_or_else(|| AppError::NotFound("الطلبية غير موجودة.".into()))?;
    if factory_org != ctx.org_id {
        return Err(AppError::Forbidden("الترسية من صلاحيات المصنع المالك.".into()));
    }
    if !["RECEIVING_OFFERS", "REVIEWING_OFFERS", "PUBLISHED"].contains(&order_status.as_str()) {
        return Err(AppError::Conflict("الترسية متاحة قبل بدء التنفيذ فقط — الطلبية في حالة متقدمة.".into()));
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
    let (_u, ctx) = org_editor_context(&state, &headers).await?;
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
    let (_u, ctx) = org_editor_context(&state, &headers).await?;
    let status = body.get("status").and_then(|v| v.as_str()).unwrap_or("");
    if !["IN_PROGRESS", "DONE", "LATE", "CANCELLED"].contains(&status) {
        return Err(AppError::Unprocessable("حالة المرحلة غير صالحة.".into()));
    }
    // انتقالات أحادية الاتجاه — لا رجوع بعد الإنجاز
    let cur: Option<(String,)> = sqlx::query_as(
        "SELECT m.status::text FROM production_milestones m JOIN production_agreements a ON a.id = m.agreement_id 
         WHERE m.id = $1 AND m.agreement_id = $2 AND a.workshop_organization_id = $3",
    ).bind(mid).bind(agr_id).bind(ctx.org_id).fetch_optional(&state.db).await?;
    let cur_status = cur.map(|r| r.0).ok_or_else(|| AppError::Forbidden("تحديث المراحل من صلاحيات الورشة المنفذة.".into()))?;
    let rank = |s: &str| match s { "PENDING" => 0, "IN_PROGRESS" => 1, _ => 2 };
    let new_rank = rank(status);
    if new_rank <= rank(&cur_status) {
        return Err(AppError::Forbidden("انتقال حالة المرحلة غير صالح — لا رجوع بعد الإنجاز.".into()));
    }
    if status == "CANCELLED" && !["PENDING", "IN_PROGRESS"].contains(&cur_status.as_str()) {
        return Err(AppError::Forbidden("لا يمكن إلغاء مرحلة منجزة.".into()));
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
    let (_u, ctx) = org_editor_context(&state, &headers).await?;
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
