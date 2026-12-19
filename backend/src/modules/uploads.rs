// وحدة رفع الصور (5.6): مخزن موحد بسياق وصلاحيات — multipart + بصمة الملف
use axum::body::Bytes;
use axum::extract::{Path, Query, State};
use axum::http::{header, HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json as JsonRes, Router};
use serde_json::{json, Value};

use crate::error::{AppError, AppResult};
use crate::modules::auth::{guard, org_context};
use crate::security::require_user;
use crate::state::SharedState;

const MAX_BYTES: usize = 4 * 1024 * 1024; // 4MB صارم — المتصفح يضغط عادةً قبل الإرسال
const MAX_PER_CONTEXT: i64 = 24;
const IMAGE_CONTEXTS: &[&str] = &["WORKER_PORTFOLIO", "WORKSHOP_GALLERY", "FACTORY_GALLERY", "PRODUCTION_ORDER", "GENERAL"];

pub fn router() -> Router<SharedState> {
    Router::new()
        .route("/uploads", post(upload))
        .route("/images/{id}", get(serve))
        .route("/images", get(list))
        .route("/images/{id}", axum::routing::delete(delete))
}

fn image_url(id: uuid::Uuid) -> String {
    format!("/api/v1/images/{id}")
}

fn image_meta(r: &sqlx::postgres::PgRow) -> Value {
    let id: uuid::Uuid = r.get("id");
    json!({
        "id": id,
        "url": image_url(id),
        "context": r.try_get::<String, _>("context").unwrap_or_default(),
        "ref_id": r.try_get::<Option<uuid::Uuid>, _>("ref_id").ok().flatten(),
        "caption": r.try_get::<Option<String>, _>("caption").ok().flatten(),
        "mime": r.try_get::<String, _>("mime").unwrap_or_default(),
        "bytes": r.try_get::<i32, _>("bytes").unwrap_or_default(),
        "owner_user_id": r.try_get::<uuid::Uuid, _>("owner_user_id").unwrap_or_default(),
        "owner_org_id": r.try_get::<Option<uuid::Uuid>, _>("owner_org_id").ok().flatten(),
        "created_at": r.try_get::<chrono::DateTime<chrono::Utc>, _>("created_at").map(|t| t.to_rfc3339()).unwrap_or_default(),
    })
}

// ====== رفع صورة (multipart/form-data: file + context + ref_id? + caption?) ======
async fn upload(State(state): State<SharedState>, headers: HeaderMap, mut multipart: axum::extract::Multipart) -> AppResult<Response> {
    guard(&axum::http::Method::POST, "/api/v1/uploads", &headers)?;
    let user = require_user(&state.db, &headers).await?;

    let mut file: Option<Bytes> = None;
    let mut context = "GENERAL".to_string();
    let mut ref_raw: Option<String> = None;
    let mut caption: Option<String> = None;

    // قراءة أجزاء الملف — نتجاهل الحقول غير المعروفة ونرفض تعدد الملفات
    while let Some(field) = multipart.next_field().await.map_err(|e| {
        AppError::BadRequest(format!("تعذر قراءة بيانات الملف المرسل: {e}"))
    })? {
        match field.name().unwrap_or("") {
            "file" => {
                if file.is_some() {
                    return Err(AppError::BadRequest("ملف واحد لكل طلب.".into()));
                }
                let bytes = field.bytes().await.map_err(|e| AppError::BadRequest(format!("تعذر قراءة الملف: {e}")))?;
                file = Some(bytes);
            }
            "context" => {
                if let Ok(v) = field.text().await { context = v.trim().to_string(); }
            }
            "ref_id" => {
                if let Ok(v) = field.text().await { ref_raw = Some(v.trim().to_string()); }
            }
            "caption" => {
                if let Ok(v) = field.text().await {
                    caption = Some(v.trim().chars().take(300).collect::<String>()).filter(|s| !s.is_empty());
                }
            }
            _ => { let _ = field.bytes().await; }
        }
    }

    let data = file.ok_or_else(|| AppError::Unprocessable("الحقل «file» مطلوب.".into()))?;
    if data.is_empty() {
        return Err(AppError::Unprocessable("الملف فارغ.".into()));
    }
    if data.len() > MAX_BYTES {
        return Err(AppError::Unprocessable(format!("حجم الصورة يتجاوز {}MB.", MAX_BYTES / 1024 / 1024)));
    }
    // بصمة الملف — لا نثق بالترويسة ولا بالاسم
    let mime = sniff_mime(&data)
        .ok_or_else(|| AppError::Unprocessable("الصيغ المدعومة: JPG وPNG وWebP فقط.".into()))?
        .to_string();

    if !IMAGE_CONTEXTS.contains(&context.as_str()) {
        return Err(AppError::Unprocessable("سياق الصورة غير معروف.".into()));
    }

    // ====== صلاحيات السياق ======
    let mut ref_id: Option<uuid::Uuid> = None;
    let mut owner_org_id: Option<uuid::Uuid> = None;
    if context == "WORKER_PORTFOLIO" {
        if user.user_type != "WORKER" {
            return Err(AppError::Forbidden("معرض الأعمال متاح لحسابات العمال.".into()));
        }
        ref_id = Some(user.id); // معرض العامل يملكه العامل — لا يقبل ref_id من العميل
    } else {
        let (_u, ctx) = org_context(&state, &headers).await?;
        owner_org_id = Some(ctx.org_id);
        match context.as_str() {
            "FACTORY_GALLERY" => {
                let org_ref = match ref_raw.as_deref().filter(|s| !s.is_empty()) {
                    Some(v) => uuid::Uuid::parse_str(v).map_err(|_| AppError::Unprocessable("ref_id غير صالح.".into()))?,
                    None => ctx.org_id,
                };
                if org_ref != ctx.org_id {
                    return Err(AppError::Forbidden("معرض المصنع يخص منشأتك فقط.".into()));
                }
                ref_id = Some(org_ref);
            }
            "WORKSHOP_GALLERY" => {
                let wid = ref_raw.as_deref().filter(|s| !s.is_empty())
                    .ok_or_else(|| AppError::Unprocessable("ref_id (معرّف الورشة) مطلوب لمعرض الورشة.".into()))?;
                let wid = uuid::Uuid::parse_str(wid).map_err(|_| AppError::Unprocessable("ref_id غير صالح.".into()))?;
                let ws: Option<(uuid::Uuid,)> = sqlx::query_as(
                    "SELECT organization_id FROM workshops WHERE id = $1",
                ).bind(wid).fetch_optional(&state.db).await?;
                let ws_org = ws.map(|r| r.0).ok_or_else(|| AppError::NotFound("الورشة غير موجودة.".into()))?;
                if ws_org != ctx.org_id {
                    return Err(AppError::Forbidden("معرض الورشة يخص منشأتك فقط.".into()));
                }
                ref_id = Some(wid);
            }
            "PRODUCTION_ORDER" => {
                // أثناء الإنشاء تكون null ثم تُربط بالطلبية عند إنشائها
                if let Some(v) = ref_raw.as_deref().filter(|s| !s.is_empty()) {
                    let oid = uuid::Uuid::parse_str(v).map_err(|_| AppError::Unprocessable("ref_id غير صالح.".into()))?;
                    let owner: Option<(uuid::Uuid,)> = sqlx::query_as(
                        "SELECT organization_id FROM production_orders WHERE id = $1",
                    ).bind(oid).fetch_optional(&state.db).await?;
                    let ord_org = owner.map(|r| r.0).ok_or_else(|| AppError::NotFound("الطلبية غير موجودة.".into()))?;
                    if ord_org != ctx.org_id {
                        return Err(AppError::Forbidden("صور الطلبية تخص طلبيات منشأتك.".into()));
                    }
                    ref_id = Some(oid);
                }
            }
            _ => {}
        }
    }

    // حد العد لكل معرض
    let count: (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM uploaded_images WHERE owner_user_id = $1 AND context = $2 AND ref_id IS NOT DISTINCT FROM $3",
    )
    .bind(user.id).bind(&context).bind(ref_id)
    .fetch_one(&state.db).await?;
    if count.0 >= MAX_PER_CONTEXT {
        return Err(AppError::Unprocessable(format!("الحد الأقصى {MAX_PER_CONTEXT} صورة لكل معرض — احذف بعض الصور أولاً.")));
    }

    let id = uuid::Uuid::new_v4();
    sqlx::query(
        "INSERT INTO uploaded_images (id, owner_user_id, owner_org_id, context, ref_id, caption, mime, bytes, data, status, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'ACTIVE', now())",
    )
    .bind(id).bind(user.id).bind(owner_org_id).bind(&context).bind(ref_id)
    .bind(&caption).bind(&mime).bind(data.len() as i32).bind(data.as_ref())
    .execute(&state.db).await?;

    let row = sqlx::query("SELECT * FROM uploaded_images WHERE id = $1").bind(id).fetch_one(&state.db).await?;
    Ok((StatusCode::CREATED, JsonRes(json!({ "image": image_meta(&row) }))).into_response())
}

// ====== عرض الصورة (عام — تخزين مؤقت دائم) ======
async fn serve(State(state): State<SharedState>, Path(id): Path<uuid::Uuid>) -> Response {
    let row: Option<(String, Vec<u8>)> = sqlx::query_as(
        "SELECT mime, data FROM uploaded_images WHERE id = $1 AND status = 'ACTIVE'",
    )
    .bind(id)
    .fetch_optional(&state.db)
    .await
    .ok()
    .flatten();
    let Some((mime, data)) = row else {
        return (StatusCode::NOT_FOUND, JsonRes(json!({"error": {"code": "NOT_FOUND", "message": "الصورة غير موجودة."}}))).into_response();
    };
    (
        StatusCode::OK,
        [
            (header::CONTENT_TYPE, mime),
            (header::CACHE_CONTROL, "public, max-age=31536000, immutable".to_string()),
            (header::HeaderName::from_static("x-content-type-options"), "nosniff".to_string()),
        ],
        data,
    ).into_response()
}

// ====== قائمة صور سياق (عام للمعارض) ======
async fn list(State(state): State<SharedState>, Query(q): Query<Value>) -> AppResult<JsonRes<Value>> {
    let context = q.get("context").and_then(|v| v.as_str()).unwrap_or("").to_string();
    if !IMAGE_CONTEXTS.contains(&context.as_str()) {
        return Err(AppError::Unprocessable("حدد سياق الصور المطلوب (context).".into()));
    }
    let ref_id: Option<uuid::Uuid> = q.get("ref_id").and_then(|v| v.as_str()).and_then(|s| uuid::Uuid::parse_str(s).ok());
    let owner: Option<uuid::Uuid> = q.get("owner_user_id").and_then(|v| v.as_str()).and_then(|s| uuid::Uuid::parse_str(s).ok());
    let rows = sqlx::query(
        "SELECT * FROM uploaded_images WHERE context = $1 AND status = 'ACTIVE'
           AND ($2::uuid IS NULL OR ref_id = $2) AND ($3::uuid IS NULL OR owner_user_id = $3)
         ORDER BY created_at ASC LIMIT 100",
    )
    .bind(&context).bind(ref_id).bind(owner)
    .fetch_all(&state.db).await?;
    let images: Vec<Value> = rows.iter().map(image_meta).collect();
    Ok(JsonRes(json!({ "images": images })))
}

// ====== حذف: المالك أو مدير المنشأة أو الإدارة ======
async fn delete(State(state): State<SharedState>, headers: HeaderMap, Path(id): Path<uuid::Uuid>) -> AppResult<JsonRes<Value>> {
    guard(&axum::http::Method::DELETE, &format!("/api/v1/images/{id}"), &headers)?;
    let user = require_user(&state.db, &headers).await?;
    let row: Option<(uuid::Uuid, uuid::Uuid, Option<uuid::Uuid>, String)> = sqlx::query_as(
        "SELECT owner_user_id, id, owner_org_id, context FROM uploaded_images WHERE id = $1",
    )
    .bind(id)
    .fetch_optional(&state.db)
    .await?;
    let (owner_user, _img_id, owner_org, context) =
        row.ok_or_else(|| AppError::NotFound("الصورة غير موجودة.".into()))?;

    let mut allowed = owner_user == user.id || user.user_type == "ADMIN";
    if !allowed {
        if let Some(org) = owner_org {
            let member: Option<(bool,)> = sqlx::query_as(
                "SELECT (role IN ('OWNER','ADMIN')) FROM organization_members WHERE organization_id = $1 AND user_id = $2 AND status = 'ACTIVE'",
            )
            .bind(org).bind(user.id)
            .fetch_optional(&state.db).await?;
            allowed = member.map(|m| m.0).unwrap_or(false);
        }
    }
    if !allowed {
        return Err(AppError::Forbidden("لا تملك صلاحية حذف هذه الصورة.".into()));
    }

    let mut tx = state.db.begin().await?;
    sqlx::query("DELETE FROM uploaded_images WHERE id = $1").bind(id).execute(&mut *tx).await?;
    if context == "WORKER_PORTFOLIO" {
        sqlx::query("DELETE FROM worker_portfolio WHERE worker_user_id = $1 AND image_url = $2")
            .bind(owner_user).bind(image_url(id))
            .execute(&mut *tx).await?;
    }
    tx.commit().await?;
    Ok(JsonRes(json!({ "deleted": true })))
}

// بصمة الملف (magic bytes)
fn sniff_mime(b: &[u8]) -> Option<&'static str> {
    if b.len() >= 3 && b[0] == 0xff && b[1] == 0xd8 && b[2] == 0xff {
        return Some("image/jpeg");
    }
    if b.len() >= 8 && b[0] == 0x89 && b[1] == 0x50 && b[2] == 0x4e && b[3] == 0x47 {
        return Some("image/png");
    }
    if b.len() >= 12 && b[0..4] == *b"RIFF" && b[8..12] == *b"WEBP" {
        return Some("image/webp");
    }
    None
}

// استيراد لتجميع ImageMeta عبر sqlx::Row
use sqlx::Row;
