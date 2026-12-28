// وحدة المدفوعات (القسم السابع): تأكيد إداري + Webhook مزود عند تفعيله + Idempotency
use axum::extract::{Path, State, Json};
use axum::http::HeaderMap;
use axum::routing::{get, post};
use axum::{Json as JsonRes, Router};
use serde_json::{json, Value};

use crate::error::{AppError, AppResult};
use crate::modules::auth::guard;
use crate::modules::credit_engine;
use crate::security::require_user;
use crate::state::SharedState;

pub fn router() -> Router<SharedState> {
    Router::new()
        .route("/payments/webhooks/provider", post(webhook_provider))
        .route("/admin/payments", get(admin_list))
        .route("/admin/payments/{id}/confirm", post(confirm))
        .route("/admin/payments/{id}/reject", post(reject))
}

async fn webhook_provider(State(_state): State<SharedState>, headers: HeaderMap, Json(body): Json<Value>) -> AppResult<JsonRes<Value>> {
    let _ = body;
    let signature = headers.get("x-khayt-pay-signature").and_then(|v| v.to_str().ok());
    let secret = std::env::var("KHAYT_PAY_WEBHOOK_SECRET").ok();
    match secret {
        None => Ok(JsonRes(json!({ "error": {
            "code": "PROVIDER_NOT_CONFIGURED",
            "message": "مزود الدفع غير مفعّل بعد — الدفع الحالي بتأكيد الإدارة.",
        }}))),
        Some(_) => {
            if signature.is_none() {
                return Err(AppError::BadRequest("توقيع Webhook مفقود.".into()));
            }
            // عند التفعيل: تحقق HMAC ثم نفس مسار التأكيد — الإضافة بعد التحقق فقط
            Ok(JsonRes(json!({ "received": true })))
        }
    }
}

async fn admin_list(State(state): State<SharedState>, headers: HeaderMap) -> AppResult<JsonRes<Value>> {
    let user = require_user(&state.db, &headers).await?;
    if user.user_type != "ADMIN" {
        return Err(AppError::Forbidden("هذه الواجهة مخصصة للإدارة فقط.".into()));
    }
    let rows: Vec<(uuid::Uuid, uuid::Uuid, String, String, f64, String, String)> = sqlx::query_as(
        "SELECT p.id, p.invoice_id, i.description, i.action::text, i.amount, i.status::text, p.status::text
         FROM payments p JOIN invoices i ON i.id = p.invoice_id
         ORDER BY p.created_at DESC LIMIT 100",
    ).fetch_all(&state.db).await?;
    let payments: Vec<Value> = rows.into_iter().map(|(id, inv, desc, action, amount, inv_status, p_status)| json!({
        "id": id, "invoice_id": inv, "description": desc, "action": action,
        "amount": amount, "invoice_status": inv_status, "status": p_status,
    })).collect();
    Ok(JsonRes(json!({ "payments": payments })))
}

/// تأكيد الدفع الإداري — ينفذ الأثر المالي كاملاً (تفعيل الباقة / إضافة الرصيد / تجديد الدورة)
/// حمايات: التأكيد المكرر مرفوض، الإضافة عبر المحرك مع Idempotency على مستوى الفاتورة.
async fn confirm(State(state): State<SharedState>, headers: HeaderMap, Path(payment_id): Path<uuid::Uuid>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::POST, &format!("/api/v1/admin/payments/{payment_id}/confirm"), &headers)?;
    let admin = require_user(&state.db, &headers).await?;
    if admin.user_type != "ADMIN" {
        return Err(AppError::Forbidden("التأكيد من صلاحيات الإدارة.".into()));
    }
    let payment: Option<(uuid::Uuid, String)> =
        sqlx::query_as("SELECT invoice_id, status FROM payments WHERE id = $1")
            .bind(payment_id).fetch_optional(&state.db).await?;
    let (invoice_id, p_status) = payment.ok_or_else(|| AppError::NotFound("الدفع غير موجود.".into()))?;
    if p_status == "CONFIRMED" {
        return Err(AppError::Conflict("تم تأكيد هذا الدفع مسبقاً — لا إضافة مزدوجة.".into()));
    }
    let invoice: Option<(uuid::Uuid, String, String, Option<String>, f64)> = sqlx::query_as(
        "SELECT organization_id, action::text, description, reference_id, amount FROM invoices WHERE id = $1",
    ).bind(invoice_id).fetch_optional(&state.db).await?;
    let (org_id, action, desc, reference_id, _amount) = invoice.ok_or_else(|| AppError::NotFound("الفاتورة غير موجودة.".into()))?;

    let mut effect = String::new();
    if action == "RESERVE_PACK" {
        // إضافة الرصيد الاحتياطي بعد التحقق من الدفع (6.6) — Idempotency على مستوى الفاتورة
        let pack_id: uuid::Uuid = reference_id.as_deref().and_then(|r| r.parse().ok())
            .ok_or_else(|| AppError::BadRequest("مرجع الفاتورة غير صالح.".into()))?;
        let pack: Option<(i32,)> = sqlx::query_as("SELECT units FROM reserve_packs WHERE id = $1")
            .bind(pack_id).fetch_optional(&state.db).await?;
        let units = pack.map(|r| r.0).ok_or_else(|| AppError::NotFound("الحزمة غير موجودة.".into()))?;
        credit_engine::grant_reserve(
            &state.db, org_id, units, "PURCHASE", "INVOICE", Some(&invoice_id.to_string()),
            &format!("تأكيد دفع فاتورة {desc}"), Some(admin.id),
            Some(&format!("invoice-{invoice_id}")),
        ).await?;
        effect = format!("أُضيف {units} رسالة احتياطية.");
    } else if action == "PLAN_CHANGE" {
        // تفعيل الباقة بعد الدفع — لا تفعيل قبل الدفع (6.6)
        let plan_id: uuid::Uuid = reference_id.as_deref().and_then(|r| r.parse().ok())
            .ok_or_else(|| AppError::BadRequest("مرجع الفاتورة غير صالح.".into()))?;
        credit_engine::change_plan(&state.db, org_id, plan_id, Some(admin.id)).await?;
        effect = "فُعّلت الباقة الجديدة.".into();
    } else if action == "RENEWAL" {
        // تجديد الدورة: استحقاق جديد بصفر استخدام — الاحتياطي محفوظ (5.11)
        let sub_id: uuid::Uuid = reference_id.as_deref().and_then(|r| r.parse().ok())
            .ok_or_else(|| AppError::BadRequest("مرجع الفاتورة غير صالح.".into()))?;
        let sub: Option<(uuid::Uuid, uuid::Uuid)> = sqlx::query_as(
            "SELECT organization_id, plan_id FROM subscriptions WHERE id = $1",
        ).bind(sub_id).fetch_optional(&state.db).await?;
        if let Some((sub_org, plan_id)) = sub {
            let plan: Option<(i32, i32)> = sqlx::query_as(
                "SELECT included_messages, unique_worker_limit FROM message_plans WHERE id = $1",
            ).bind(plan_id).fetch_optional(&state.db).await?;
            if let Some((included, limit)) = plan {
                let mut tx = state.db.begin().await?;
                sqlx::query("UPDATE subscriptions SET status = 'ACTIVE', current_period_start = now(), current_period_end = now() + interval '30 days', updated_at = now() WHERE id = $1")
                    .bind(sub_id).execute(&mut *tx).await?;
                // subscription_id UNIQUE — تحديث الاستحقاق نفسه لا إدراج صف جديد
                let renewed = sqlx::query(
                    "UPDATE message_entitlements SET allocated_messages = $1, used_messages = 0, unique_worker_limit = $2 WHERE subscription_id = $3",
                )
                .bind(included).bind(limit).bind(sub_id)
                .execute(&mut *tx).await?;
                if renewed.rows_affected() == 0 {
                    sqlx::query(
                        "INSERT INTO message_entitlements (id, subscription_id, organization_id, allocated_messages, used_messages, unique_worker_limit, created_at)
                         VALUES ($1, $2, $3, $4, 0, $5, now())",
                    ).bind(uuid::Uuid::new_v4()).bind(sub_id).bind(sub_org).bind(included).bind(limit)
                     .execute(&mut *tx).await?;
                }
                tx.commit().await?;
                effect = "جُدّدت دورة الاشتراك.".into();
            }
        }
    }

    sqlx::query("UPDATE invoices SET status = 'PAID', paid_at = now() WHERE id = $1").bind(invoice_id).execute(&state.db).await?;
    sqlx::query("UPDATE payments SET status = 'CONFIRMED', confirmed_by = $1, confirmed_at = now() WHERE id = $2")
        .bind(admin.id).bind(payment_id).execute(&state.db).await?;
    Ok(JsonRes(json!({ "confirmed": true, "effect": effect })))
}

async fn reject(State(state): State<SharedState>, headers: HeaderMap, Path(payment_id): Path<uuid::Uuid>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::POST, &format!("/api/v1/admin/payments/{payment_id}/reject"), &headers)?;
    let admin = require_user(&state.db, &headers).await?;
    if admin.user_type != "ADMIN" {
        return Err(AppError::Forbidden("الرفض من صلاحيات الإدارة.".into()));
    }
    let n = sqlx::query(
        "UPDATE payments SET status = 'FAILED', confirmed_by = $1, confirmed_at = now()
         WHERE id = $2 AND status = 'PENDING'",
    ).bind(admin.id).bind(payment_id).execute(&state.db).await?;
    if n.rows_affected() == 0 {
        return Err(AppError::Conflict("لا يمكن رفض دفع مؤكد أو غير موجود.".into()));
    }
    sqlx::query("UPDATE invoices SET status = 'CANCELLED' WHERE id = (SELECT invoice_id FROM payments WHERE id = $1)")
        .bind(payment_id).execute(&state.db).await?;
    Ok(JsonRes(json!({ "rejected": true })))
}
