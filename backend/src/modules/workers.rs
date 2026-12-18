// وحدة العمال: البحث الحتمي (4.2) — درجة مطابقة بلا ذكاء اصطناعي + الملفات
use axum::extract::{Path, Query, State};
use axum::http::HeaderMap;
use axum::routing::get;
use axum::{Json as JsonRes, Router};
use serde_json::{json, Value};

use crate::error::{AppError, AppResult};
use crate::security::require_user;
use crate::state::SharedState;

pub fn router() -> Router<SharedState> {
    Router::new()
        .route("/workers/search", get(search))
        .route("/workers/{id}", get(profile))
}

// الأوزان القابلة للضبط من system_settings (4.2) — ترتيب حتمي بالكامل
async fn weights(db: &sqlx::PgPool) -> serde_json::Value {
    let row: Option<(String,)> = sqlx::query_as("SELECT value FROM system_settings WHERE key = 'search_weights'")
        .fetch_optional(db).await.ok().flatten();
    row.and_then(|r| serde_json::from_str::<Value>(&r.0).ok())
        .unwrap_or(json!({
            "specialty": 40, "governorate": 20, "city": 10, "experience": 10,
            "skills": 15, "availability": 5, "rating_factor": 4, "verified": 6,
            "machine": 8, "wage": 5
        }))
}

async fn search(State(state): State<SharedState>, Query(q): Query<Value>) -> AppResult<JsonRes<Value>> {
    let w = weights(&state.db).await;
    let g = |k: &str| w.get(k).and_then(|v| v.as_i64()).unwrap_or(0) as i32;

    let specialty: Option<i32> = q.get("specialty").and_then(|v| v.as_i64()).map(|v| v as i32);
    let gov: Option<i32> = q.get("governorate").and_then(|v| v.as_i64()).map(|v| v as i32);
    let city = q.get("city").and_then(|v| v.as_str()).map(|s| s.to_string());
    let skills = q.get("skills").and_then(|v| v.as_str()).map(|s| s.to_string());
    let machine = q.get("machine").and_then(|v| v.as_str()).map(|s| s.to_string());
    let min_exp: i32 = q.get("min_experience").and_then(|v| v.as_i64()).unwrap_or(0) as i32;
    let max_wage: Option<f64> = q.get("max_wage").and_then(|v| v.as_f64());
    let availability = q.get("availability").and_then(|v| v.as_str()).map(|s| s.to_string());
    let verified_only = q.get("verified").and_then(|v| v.as_str()).map(|s| s == "1" || s == "true").unwrap_or(false);
    let min_rating: f64 = q.get("min_rating").and_then(|v| v.as_f64()).unwrap_or(0.0);
    let text_q = q.get("q").and_then(|v| v.as_str()).map(|s| format!("%{}%", s));

    // معاملات معدة دائمة (NULL = تجاهل الفلتر) — حماية كاملة من الحقن
    let where_sql = "u.status = 'ACTIVE' AND wp.accepting_offers = true
        AND ($1::text IS NULL OR u.full_name ILIKE $1)
        AND ($2::int IS NULL OR wp.specialty_id = $2)
        AND ($3::int IS NULL OR wp.governorate_id = $3)
        AND ($4::text IS NULL OR wp.city ILIKE '%' || $4 || '%')
        AND ($5::text IS NULL OR wp.machine_types ILIKE '%' || $5 || '%')
        AND ($6::int IS NULL OR wp.experience_years >= $6)
        AND ($7::float8 IS NULL OR wp.expected_wage IS NULL OR wp.expected_wage <= $7)
        AND ($8::text IS NULL OR wp.availability = $8)
        AND ($9::bool IS NULL OR wp.verified = $9)
        AND ($10::float8 IS NULL OR wp.rating_avg >= $10)";

    let sql = format!(
        "SELECT u.id, u.full_name, wp.headline, wp.specialty_id, wp.experience_years, wp.expected_wage, wp.wage_type::text,
                wp.governorate_id, wp.city, wp.machine_types, wp.availability::text, wp.rating_avg, wp.rating_count, wp.verified,
                (SELECT string_agg(skill, ', ') FROM worker_skills WHERE worker_user_id = u.id) AS skills,
                sp.name_ar AS specialty_name, g2.name_ar AS governorate_name
         FROM worker_profiles wp
         JOIN users u ON u.id = wp.user_id
         LEFT JOIN specialties sp ON sp.id = wp.specialty_id
         LEFT JOIN governorates g2 ON g2.id = wp.governorate_id
         WHERE {where_sql}
         ORDER BY wp.rating_avg DESC, wp.experience_years DESC
         LIMIT 500"
    );

    let rows = sqlx::query_as::<_, WorkerRow>(&sql)
        .bind(text_q.clone())
        .bind(specialty).bind(gov)
        .bind(city.clone()).bind(machine.clone())
        .bind(if min_exp > 0 { Some(min_exp) } else { None })
        .bind(max_wage)
        .bind(availability.clone())
        .bind(if verified_only { Some(true) } else { None })
        .bind(if min_rating > 0.0 { Some(min_rating) } else { None })
        .fetch_all(&state.db).await?;

    // ====== درجة المطابقة الحتمية (نفس منطق طبقة المعاينة) ======
    let skill_list: Vec<String> = skills.as_deref().map(|s| s.split(',').map(|x| x.trim().to_string()).filter(|x| !x.is_empty()).collect()).unwrap_or_default();
    let mut scored: Vec<(WorkerRow, i32)> = rows.into_iter().map(|r| {
        let mut score = 0i32;
        if let Some(sp) = specialty { if r.specialty_id == Some(sp) { score += g("specialty"); } }
        if let Some(gv) = gov { if r.governorate_id == Some(gv) { score += g("governorate"); } }
        if let Some(ref c) = city { if let Some(ref wc) = r.city { if wc.contains(c.as_str()) { score += g("city"); } } }
        if r.experience_years >= min_exp {
            score += g("experience") + (r.experience_years - min_exp).min(5);
        }
        if !skill_list.is_empty() {
            let mine: Vec<String> = r.skills.as_deref().map(|s| s.split(',').map(|x| x.trim().to_string()).collect()).unwrap_or_default();
            let matched = skill_list.iter().filter(|s| mine.contains(s)).count();
            score += (g("skills") * matched as i32) / skill_list.len() as i32;
        }
        if let Some(ref m) = machine { if let Some(ref mt) = r.machine_types { if mt.contains(m.as_str()) { score += g("machine"); } } }
        if r.availability.as_deref() == Some("AVAILABLE") { score += g("availability"); }
        if verified_only { score += g("verified"); } else if r.verified == Some(true) { score += g("verified") / 2; }
        if max_wage.is_some() && (r.expected_wage.is_none() || r.expected_wage.unwrap_or(0.0) <= max_wage.unwrap_or(f64::MAX)) { score += g("wage"); }
        score += (r.rating_avg.unwrap_or(0.0) * g("rating_factor") as f64) as i32;
        (r, score)
    }).collect();
    scored.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.id.cmp(&b.0.id)));

    let workers: Vec<Value> = scored.into_iter().map(|(r, score)| json!({
        "user_id": r.id, "full_name": r.full_name, "headline": r.headline,
        "specialty": r.specialty_name, "specialty_id": r.specialty_id,
        "experience_years": r.experience_years, "expected_wage": r.expected_wage, "wage_type": r.wage_type,
        "governorate": r.governorate_name, "city": r.city, "availability": r.availability,
        "machine_types": r.machine_types, "skills": r.skills,
        "rating_avg": r.rating_avg, "rating_count": r.rating_count, "verified": r.verified,
        "score": score,
    })).collect();
    Ok(JsonRes(json!({ "workers": workers, "sort": "match_score_desc", "weights": w })))
}

#[derive(Debug, sqlx::FromRow)]
struct WorkerRow {
    id: uuid::Uuid,
    full_name: String,
    headline: Option<String>,
    specialty_id: Option<i32>,
    experience_years: i32,
    expected_wage: Option<f64>,
    wage_type: Option<String>,
    governorate_id: Option<i32>,
    city: Option<String>,
    machine_types: Option<String>,
    availability: Option<String>,
    rating_avg: Option<f64>,
    rating_count: Option<i32>,
    verified: Option<bool>,
    skills: Option<String>,
    specialty_name: Option<String>,
    governorate_name: Option<String>,
}

async fn profile(State(state): State<SharedState>, Path(id): Path<uuid::Uuid>) -> AppResult<JsonRes<Value>> {
    let r: Option<WorkerRow> = sqlx::query_as::<_, WorkerRow>(
        "SELECT u.id, u.full_name, wp.headline, wp.specialty_id, wp.experience_years, wp.expected_wage, wp.wage_type::text,
                wp.governorate_id, wp.city, wp.machine_types, wp.availability::text, wp.rating_avg, wp.rating_count, wp.verified,
                (SELECT string_agg(skill, ', ') FROM worker_skills WHERE worker_user_id = u.id) AS skills,
                sp.name_ar AS specialty_name, g2.name_ar AS governorate_name
         FROM worker_profiles wp
         JOIN users u ON u.id = wp.user_id
         LEFT JOIN specialties sp ON sp.id = wp.specialty_id
         LEFT JOIN governorates g2 ON g2.id = wp.governorate_id
         WHERE u.id = $1",
    ).bind(id).fetch_optional(&state.db).await?;
    let r = r.ok_or_else(|| AppError::NotFound("الملف غير موجود.".into()))?;
    let reviews: Vec<(f64, Option<String>, chrono::DateTime<chrono::Utc>)> = sqlx::query_as(
        "SELECT overall, comment, created_at FROM reviews WHERE reviewee_worker_id = $1 AND status = 'PUBLISHED' ORDER BY created_at DESC LIMIT 10",
    ).bind(id).fetch_all(&state.db).await?;
    Ok(JsonRes(json!({
        "worker": {
            "user_id": r.id, "full_name": r.full_name, "headline": r.headline,
            "specialty": r.specialty_name, "specialty_id": r.specialty_id,
            "experience_years": r.experience_years, "expected_wage": r.expected_wage, "wage_type": r.wage_type,
            "governorate": r.governorate_name, "city": r.city, "availability": r.availability,
            "machine_types": r.machine_types, "skills": r.skills,
            "rating_avg": r.rating_avg.unwrap_or(0.0), "rating_count": r.rating_count.unwrap_or(0),
            "verified": r.verified.unwrap_or(false),
        },
        "reviews": reviews.into_iter().map(|(o, c, t)| json!({
            "overall": o, "comment": c, "created_at": t.to_rfc3339(),
        })).collect::<Vec<_>>(),
    })))
}

// حماية الاستيراد غير المستخدم (headers تُمرر عند الحاجة لاحقاً)
#[allow(dead_code)]
fn _hdrs(_h: &HeaderMap) {}
