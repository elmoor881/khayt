// وحدة المراسلات (القسم الثامن) — لا تلمس الرصيد مباشرة: تطلب من Message Credit Engine حصراً (6.1)
use axum::extract::{Path, Query, State, Json};
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json as JsonRes, Router};
use serde_json::{json, Value};

use crate::error::{AppError, AppResult};
use crate::modules::auth::{guard, org_context};
use crate::modules::credit_engine;
use crate::security::{require_messaging_member, require_user};
use crate::state::SharedState;

pub fn router() -> Router<SharedState> {
    Router::new()
        .route("/conversations", post(create_conversation).get(list_conversations))
        .route("/conversations/{id}/messages", get(list_messages))
        .route("/conversations/{id}/archive", post(archive))
        .route("/conversations/{id}/block", post(block))
        .route("/messages", post(send_message))
        .route("/employer/message-balance", get(message_balance))
        .route("/employer/message-usage", get(message_usage))
}

async fn create_conversation(State(state): State<SharedState>, headers: HeaderMap, Json(body): Json<Value>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::POST, "/api/v1/conversations", &headers)?;
    let user = require_user(&state.db, &headers).await?;
    let ctx = require_messaging_member(&state.db, &user).await?;
    let worker_id: uuid::Uuid = body.get("worker_id").and_then(|v| v.as_str()).and_then(|s| s.parse().ok())
        .ok_or_else(|| AppError::Unprocessable("worker_id مطلوب.".into()))?;

    let exists: Option<(uuid::Uuid,)> = sqlx::query_as(
        "SELECT id FROM conversations WHERE organization_id = $1 AND worker_user_id = $2",
    ).bind(ctx.org_id).bind(worker_id).fetch_optional(&state.db).await?;
    if let Some((id,)) = exists {
        return Ok(JsonRes(json!({ "conversation": { "id": id, "already_exists": true } })));
    }

    // فحص مبكر لحد العمال المستهدفين عند بدء المحادثة (الخصم يُتمه المحرك عند أول رسالة)
    let snap = credit_engine::balance_snapshot(&state.db, ctx.org_id).await?;
    let limit = snap["worker_reach"]["limit"].as_i64().unwrap_or(0);
    let used = snap["worker_reach"]["used"].as_i64().unwrap_or(0);
    let sub_id = snap["subscription"]["id"].as_str().and_then(|s| s.parse::<uuid::Uuid>().ok());
    if snap["subscription"].is_null() {
        return Err(crate::error::no_subscription());
    }
    let reached = sqlx::query_as::<_, (i64,)>(
        "SELECT COUNT(*) FROM subscription_worker_reach WHERE organization_id = $1 AND subscription_id = $2 AND worker_id = $3",
    ).bind(ctx.org_id).bind(sub_id).bind(worker_id).fetch_one(&state.db).await?;
    if reached.0 == 0 && used >= limit {
        return Err(crate::error::reach_limit());
    }

    let id = uuid::Uuid::new_v4();
    sqlx::query(
        "INSERT INTO conversations (id, organization_id, worker_user_id, subject, status, last_message_at, created_at)
         VALUES ($1, $2, $3, $4, 'ACTIVE', now(), now())",
    ).bind(id).bind(ctx.org_id).bind(worker_id)
     .bind(body.get("subject").and_then(|v| v.as_str()))
     .execute(&state.db).await?;
    Ok(JsonRes(json!({ "conversation": { "id": id } })))
}

async fn list_conversations(State(state): State<SharedState>, headers: HeaderMap, Query(q): Query<Value>) -> AppResult<JsonRes<Value>> {
    let user = require_user(&state.db, &headers).await?;
    let role = q.get("role").and_then(|v| v.as_str()).unwrap_or("employer");
    let rows: Vec<(uuid::Uuid, String, Option<String>, String, Option<chrono::DateTime<chrono::Utc>>)> = if role == "worker" {
        sqlx::query_as(
            "SELECT c.id, o.name, c.subject, c.status::text, c.last_message_at
             FROM conversations c JOIN organizations o ON o.id = c.organization_id
             WHERE c.worker_user_id = $1 ORDER BY c.last_message_at DESC NULLS LAST",
        ).bind(user.id).fetch_all(&state.db).await?
    } else {
        let (u, ctx) = org_context(&state, &headers).await?;
        sqlx::query_as(
            "SELECT c.id, u2.full_name, c.subject, c.status::text, c.last_message_at
             FROM conversations c JOIN users u2 ON u2.id = c.worker_user_id
             WHERE c.organization_id = $1 ORDER BY c.last_message_at DESC NULLS LAST",
        ).bind(ctx.org_id).fetch_all(&state.db).await?
    };
    let convs: Vec<Value> = rows.into_iter().map(|(id, other, subject, status, last)| json!({
        "id": id, "other": other, "subject": subject, "status": status,
        "last_message_at": last.map(|t| t.to_rfc3339()),
    })).collect();
    Ok(JsonRes(json!({ "conversations": convs, "role": role })))
}

async fn list_messages(State(state): State<SharedState>, headers: HeaderMap, Path(conv_id): Path<uuid::Uuid>) -> AppResult<JsonRes<Value>> {
    let user = require_user(&state.db, &headers).await?;
    let conv: Option<(uuid::Uuid, uuid::Uuid)> = sqlx::query_as(
        "SELECT organization_id, worker_user_id FROM conversations WHERE id = $1",
    ).bind(conv_id).fetch_optional(&state.db).await?;
    let (org_id, worker_id) = conv.ok_or_else(|| AppError::NotFound("المحادثة غير موجودة.".into()))?;
    let allowed = if worker_id == user.id {
        true
    } else {
        // صاحب العمل: عضوية بصلاحية مراسلة أو دور مالك/مدير — لا تُقرأ النصوص بمجرد العضوية
        let m: Option<(bool, String)> = sqlx::query_as(
            "SELECT can_message, role FROM organization_members WHERE organization_id = $1 AND user_id = $2 AND status = 'ACTIVE'",
        ).bind(org_id).bind(user.id).fetch_optional(&state.db).await?;
        m.map(|(can_msg, role)| can_msg || role == "OWNER" || role == "ADMIN").unwrap_or(false)
            || user.user_type == "ADMIN"
    };
    if !allowed {
        return Err(AppError::Forbidden("المحادثة لا تخصك.".into()));
    }
    let rows: Vec<(uuid::Uuid, String, Option<uuid::Uuid>, String, bool, chrono::DateTime<chrono::Utc>)> = sqlx::query_as(
        "SELECT id, sender_type::text, sender_user_id, body, is_free, created_at
         FROM messages WHERE conversation_id = $1 ORDER BY created_at ASC LIMIT 200",
    ).bind(conv_id).fetch_all(&state.db).await?;
    let msgs: Vec<Value> = rows.into_iter().map(|(id, st, su, body, free, at)| json!({
        "id": id, "sender_type": st, "sender_user_id": su, "body": body, "is_free": free,
        "created_at": at.to_rfc3339(),
    })).collect();
    // وسم المقروء للجهة المقابلة — معامل مرتبط (لا SQL مُنسّق)
    let viewer_side: &str = if worker_id == user.id { "EMPLOYER" } else { "WORKER" };
    sqlx::query(
        "UPDATE messages SET read_at = now() WHERE conversation_id = $1 AND read_at IS NULL AND sender_type = $2",
    ).bind(conv_id).bind(viewer_side).execute(&state.db).await?;
    Ok(JsonRes(json!({ "messages": msgs })))
}

async fn send_message(State(state): State<SharedState>, headers: HeaderMap, Json(body): Json<Value>) -> AppResult<Response> {
    guard(&axum::http::Method::POST, "/api/v1/messages", &headers)?;
    let user = require_user(&state.db, &headers).await?;
    let text = body.get("body").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
    if text.is_empty() {
        return Err(AppError::Unprocessable("نص الرسالة مطلوب.".into()));
    }
    if text.len() > 4000 {
        return Err(AppError::Unprocessable("الرسالة أطول من 4000 حرف.".into()));
    }
    let idem = body.get("idempotency_key").and_then(|v| v.as_str()).map(|s| s.to_string());
    let conversation_id: Option<uuid::Uuid> = body.get("conversation_id").and_then(|v| v.as_str()).and_then(|s| s.parse().ok());

    // مسار العامل: الرد مجاني حصراً (5.8)
    if user.user_type == "WORKER" {
        let conv_id = conversation_id.ok_or_else(|| AppError::BadRequest("محادثة مطلوبة.".into()))?;
        let outcome = credit_engine::send_worker_message(&state.db, user.id, conv_id, &text, idem.as_deref()).await?;
        return Ok((StatusCode::CREATED, JsonRes(json!({
            "message_id": outcome.message_id, "charged": false, "credit_source": null,
            "is_duplicate": outcome.is_duplicate,
        }))).into_response());
    }

    // مسار صاحب العمل: المرور عبر المحرك — المصدر الوحيد للمحاسبة (6.1)
    let ctx = require_messaging_member(&state.db, &user).await?;
    let worker_id: uuid::Uuid = match body.get("worker_id").and_then(|v| v.as_str()).and_then(|s| s.parse().ok()) {
        Some(w) => w,
        None => {
            let conv: Option<(uuid::Uuid,)> = sqlx::query_as(
                "SELECT worker_user_id FROM conversations WHERE id = $1 AND organization_id = $2",
            ).bind(conversation_id).bind(ctx.org_id).fetch_optional(&state.db).await?;
            conv.map(|r| r.0).ok_or_else(|| AppError::BadRequest("يجب تحديد المحادثة أو العامل المستهدف.".into()))?
        }
    };
    let outcome = credit_engine::send_employer_message(
        &state.db, ctx.org_id, user.id, worker_id, conversation_id, &text, idem.as_deref(),
    ).await?;
    let balance = credit_engine::balance_snapshot(&state.db, ctx.org_id).await?;
    Ok((StatusCode::CREATED, JsonRes(json!({
        "message_id": outcome.message_id,
        "credit_source": outcome.credit_source,
        "charged": outcome.charged,
        "is_duplicate": outcome.is_duplicate,
        "balance": balance,
    }))).into_response())
}

async fn archive(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::POST, &format!("/api/v1/conversations/{id}/archive"), &headers)?;
    let user = require_user(&state.db, &headers).await?;
    let n = sqlx::query("UPDATE conversations SET status = 'ARCHIVED' WHERE id = $1 AND (worker_user_id = $2 OR organization_id IN (SELECT organization_id FROM organization_members WHERE user_id = $2 AND status = 'ACTIVE'))")
        .bind(id).bind(user.id).execute(&state.db).await?;
    if n.rows_affected() == 0 {
        return Err(AppError::NotFound("المحادثة غير موجودة أو لا تخصك.".into()));
    }
    Ok(JsonRes(json!({ "archived": true })))
}

async fn block(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::POST, &format!("/api/v1/conversations/{id}/block"), &headers)?;
    let user = require_user(&state.db, &headers).await?;
    if user.user_type != "WORKER" {
        return Err(AppError::Forbidden("الحظر من صلاحية العامل في محادثته.".into()));
    }
    let n = sqlx::query("UPDATE conversations SET status = 'BLOCKED_BY_WORKER' WHERE id = $1 AND worker_user_id = $2")
        .bind(id).bind(user.id).execute(&state.db).await?;
    if n.rows_affected() == 0 {
        return Err(AppError::NotFound("المحادثة غير موجودة.".into()));
    }
    Ok(JsonRes(json!({ "blocked": true })))
}

async fn message_balance(State(state): State<SharedState>, headers: HeaderMap) -> AppResult<JsonRes<Value>> {
    let (_u, ctx) = org_context(&state, &headers).await?;
    let snap = credit_engine::balance_snapshot(&state.db, ctx.org_id).await?;
    Ok(JsonRes(snap))
}

async fn message_usage(State(state): State<SharedState>, headers: HeaderMap, Query(q): Query<Value>) -> AppResult<JsonRes<Value>> {
    let (_u, ctx) = org_context(&state, &headers).await?;
    let (page, limit, offset) = crate::modules::completion::page_params(&q, 30, 100);
    let usage: Vec<(uuid::Uuid, String, i32, chrono::DateTime<chrono::Utc>, uuid::Uuid, uuid::Uuid, Option<String>, Option<String>)> = sqlx::query_as(
        "SELECT mu.id, mu.credit_source::text, mu.quantity, mu.created_at, mu.conversation_id, mu.recipient_worker_id,
                u.full_name AS worker_name, m.body AS message_preview
         FROM message_usage mu
         LEFT JOIN users u ON u.id = mu.recipient_worker_id
         LEFT JOIN messages m ON m.id = mu.message_id
         WHERE mu.organization_id = $1
         ORDER BY mu.created_at DESC LIMIT $2 OFFSET $3",
    ).bind(ctx.org_id).bind(limit).bind(offset).fetch_all(&state.db).await?;
    let reserve_tx: Vec<(String, i32, i32, i32, Option<String>, Option<String>, chrono::DateTime<chrono::Utc>)> = sqlx::query_as(
        "SELECT transaction_type::text, quantity, balance_before, balance_after, source, reason, created_at
         FROM reserve_transactions WHERE organization_id = $1 ORDER BY created_at DESC LIMIT 50",
    ).bind(ctx.org_id).fetch_all(&state.db).await?;
    let summary: (i64, i64, i64) = sqlx::query_as(
        "SELECT
            (SELECT COUNT(*) FROM message_usage WHERE organization_id = $1),
            (SELECT COUNT(*) FROM message_usage WHERE organization_id = $1 AND credit_source = 'PACKAGE'),
            (SELECT COUNT(*) FROM message_usage WHERE organization_id = $1 AND credit_source = 'RESERVE')",
    ).bind(ctx.org_id).fetch_one(&state.db).await?;
    let snap = credit_engine::balance_snapshot(&state.db, ctx.org_id).await?;
    Ok(JsonRes(json!({
        "usage": usage.into_iter().map(|(id, s, qty, t, conv, worker, wname, preview)| json!({
            "id": id, "credit_source": s, "quantity": qty, "created_at": t.to_rfc3339(),
            "conversation_id": conv, "recipient_worker_id": worker,
            "worker_name": wname, "message_preview": preview,
        })).collect::<Vec<_>>(),
        "reserve_transactions": reserve_tx.into_iter().map(|(t, qty, b, a, source, reason, c)| json!({
            "transaction_type": t, "quantity": qty, "balance_before": b, "balance_after": a,
            "source": source, "reason": reason, "created_at": c.to_rfc3339(),
        })).collect::<Vec<_>>(),
        "summary": { "total_charged": summary.0, "from_package": summary.1, "from_reserve": summary.2 },
        "balance": snap,
        "page": page, "limit": limit,
    })))
}
