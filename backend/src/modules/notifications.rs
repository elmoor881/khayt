// وحدة الإشعارات — إشعارات النظام مجانية ولا تُحسب ضمن أي رصيد (5.5)
use axum::extract::{Path, Query, State};
use axum::http::HeaderMap;
use axum::routing::{get, post};
use axum::{Json as JsonRes, Router};
use serde_json::{json, Value};

use crate::error::AppResult;
use crate::modules::auth::guard;
use crate::security::require_user;
use crate::state::SharedState;

pub fn router() -> Router<SharedState> {
    Router::new()
        .route("/notifications", get(list))
        .route("/notifications/read-all", post(read_all))
        .route("/notifications/{id}/read", axum::routing::put(mark_read))
}

async fn list(State(state): State<SharedState>, headers: HeaderMap, Query(q): Query<Value>) -> AppResult<JsonRes<Value>> {
    let user = require_user(&state.db, &headers).await?;
    let (page, limit, offset) = crate::modules::completion::page_params(&q, 30, 60);
    let rows: Vec<(uuid::Uuid, String, String, Option<String>, Option<String>, Option<chrono::DateTime<chrono::Utc>>, Option<chrono::DateTime<chrono::Utc>>)> =
        sqlx::query_as(
            "SELECT id, type, title, body, link, read_at, created_at FROM notifications
             WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2 OFFSET $3",
        ).bind(user.id).bind(limit).bind(offset).fetch_all(&state.db).await?;
    let unread: (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM notifications WHERE user_id = $1 AND read_at IS NULL",
    ).bind(user.id).fetch_one(&state.db).await?;
    let notifs: Vec<Value> = rows.into_iter().map(|(id, ntype, title, body, link, read, created)| json!({
        "id": id, "type": ntype, "title": title, "body": body, "link": link,
        "read_at": read.map(|t| t.to_rfc3339()), "created_at": created.map(|t| t.to_rfc3339()),
    })).collect();
    Ok(JsonRes(json!({ "notifications": notifs, "unread": unread.0, "page": page, "limit": limit })))
}

async fn mark_read(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::PUT, "/api/v1/notifications", &headers)?;
    let user = require_user(&state.db, &headers).await?;
    sqlx::query("UPDATE notifications SET read_at = now() WHERE id = $1 AND user_id = $2 AND read_at IS NULL")
        .bind(id).bind(user.id).execute(&state.db).await?;
    Ok(JsonRes(json!({ "ok": true })))
}

async fn read_all(State(state): State<SharedState>, headers: HeaderMap) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::POST, "/api/v1/notifications/read-all", &headers)?;
    let user = require_user(&state.db, &headers).await?;
    sqlx::query("UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL")
        .bind(user.id).execute(&state.db).await?;
    Ok(JsonRes(json!({ "ok": true })))
}

// إرسال إشعار لمستخدم (تُستخدم من الوحدات الأخرى)
pub async fn notify(db: &sqlx::PgPool, user_id: uuid::Uuid, ntype: &str, title: &str, body: &str) {
    let _ = sqlx::query(
        "INSERT INTO notifications (id, user_id, type, title, body, created_at)
         VALUES ($1, $2, $3, $4, $5, now())",
    )
    .bind(uuid::Uuid::new_v4()).bind(user_id).bind(ntype).bind(title).bind(body)
    .execute(db)
    .await
    .is_ok();
}
