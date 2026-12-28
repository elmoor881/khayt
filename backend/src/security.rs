// الأمان: Argon2id + الجلسات + CSRF + Rate Limiting (القسم الثالث عشر)
use axum::http::{HeaderMap, Method};
use chrono::{Duration, Utc};
use rand::RngCore;
use rand::rngs::OsRng;
use sha2::{Digest, Sha256};
use sqlx::PgPool;
use uuid::Uuid;

use crate::error::{account_suspended, AppError, AppResult};

pub const SESSION_COOKIE: &str = "khayt_session";
pub const CSRF_COOKIE: &str = "khayt_csrf";
const SESSION_TTL_DAYS: i64 = 14;

// ====== كلمات المرور: Argon2id ======
use argon2::password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString};
use argon2::Argon2;

pub fn hash_password(password: &str) -> AppResult<String> {
    let salt = SaltString::generate(&mut OsRng);
    let argon2 = Argon2::default(); // Argon2id v19 (المواصفة 13)
    let hash = argon2
        .hash_password(password.as_bytes(), &salt)
        .map_err(|e| AppError::Internal(format!("hash: {e}")))?;
    Ok(hash.to_string())
}

pub fn verify_password(password: &str, hash: &str) -> bool {
    match PasswordHash::new(hash) {
        Ok(parsed) => Argon2::default().verify_password(password.as_bytes(), &parsed).is_ok(),
        Err(_) => false,
    }
}

// ====== أدوات الرموز والكوكيز ======
pub fn random_hex(bytes: usize) -> String {
    let mut buf = vec![0u8; bytes];
    OsRng.fill_bytes(&mut buf);
    hex::encode(buf)
}

pub fn sha256_hex(s: &str) -> String {
    hex::encode(Sha256::digest(s.as_bytes()))
}

// ====== تحديد محاولات الدخول (brute-force) — مثبت في قاعدة البيانات عبر إطار الوقت ======
const PHONE_MAX_FAILURES: i64 = 5;
const IP_MAX_FAILURES: i64 = 20;
const LOGIN_WINDOW_MIN: i64 = 15; // نافذة الرصد

/// يُستدعى قبل التحقق من كلمة المرور — 429 عند تجاوز الحد (للرقم أو للـIP)
pub async fn assert_login_allowed(db: &PgPool, phone: &str, ip: &str) -> AppResult<()> {
    let phone_fails: (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM login_attempts WHERE phone = $1 AND success = false AND created_at > now() - ($2 || ' minutes')::interval",
    )
    .bind(phone)
    .bind(LOGIN_WINDOW_MIN)
    .fetch_one(db)
    .await?;
    if phone_fails.0 >= PHONE_MAX_FAILURES {
        return Err(AppError::RateLimited(
            "تم إيقاف الدخول مؤقتاً لهذا الرقم بعد محاولات فاشلة متكررة — انتظر 15 دقيقة ثم أعد المحاولة، أو استخدم «نسيت كلمة المرور؟».".into(),
        ));
    }
    let ip_fails: (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM login_attempts WHERE ip = $1 AND success = false AND created_at > now() - ($2 || ' minutes')::interval",
    )
    .bind(ip)
    .bind(LOGIN_WINDOW_MIN)
    .fetch_one(db)
    .await?;
    if ip_fails.0 >= IP_MAX_FAILURES {
        return Err(AppError::RateLimited(
            "تم إيقاف الدخول مؤقتاً من هذا الجهاز بعد محاولات فاشلة متكررة — انتظر قليلاً ثم أعد المحاولة.".into(),
        ));
    }
    Ok(())
}

/// يُسجَّل بعد التحقق: نجاح يُصفّر رصيد الفشل للرقم؛ فشل يُضاف
pub async fn record_login_outcome(db: &PgPool, phone: &str, ip: &str, success: bool) -> AppResult<()> {
    if success {
        sqlx::query("DELETE FROM login_attempts WHERE phone = $1 AND success = false")
            .bind(phone)
            .execute(db)
            .await?;
        sqlx::query("INSERT INTO login_attempts (phone, ip, success) VALUES ($1, $2, true)")
            .bind(phone).bind(ip)
            .execute(db)
            .await?;
    } else {
        sqlx::query("INSERT INTO login_attempts (phone, ip, success) VALUES ($1, $2, false)")
            .bind(phone).bind(ip)
            .execute(db)
            .await?;
    }
    // تنظيف دوري: ما تجاوز ساعة يُحذف
    sqlx::query("DELETE FROM login_attempts WHERE created_at < now() - interval '1 hour'")
        .execute(db)
        .await?;
    Ok(())
}

/// كلمة مرور مؤقتة قابلة للقراءة هاتفياً (بلا رموز ملتبسة 0/O/1/I): Khayt-XXXXXX
pub fn random_temp_password() -> String {
    const ALPHABET: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let mut buf = [0u8; 6];
    OsRng.fill_bytes(&mut buf);
    let code: String = buf.iter().map(|b| ALPHABET[(*b as usize) % ALPHABET.len()] as char).collect();
    format!("Khayt-{code}")
}

pub fn parse_cookie(headers: &HeaderMap, name: &str) -> Option<String> {
    let raw = headers.get(axum::http::header::COOKIE)?.to_str().ok()?;
    for pair in raw.split(';') {
        let mut it = pair.trim().splitn(2, '=');
        if it.next()? == name {
            return it.next().map(|v| v.to_string());
        }
    }
    None
}

pub fn set_cookie_header(name: &str, value: &str, max_age_days: i64, secure: bool) -> String {
    cookie_header(name, value, max_age_days, true, secure)
}

/// توحيد رقم موبايل مصري إلى 01[0/1/2/5]+8 أرقام؛ يعيد None إن لم يطابق.
/// هوية المنصة: رقم الهاتف هو المعرّف الوحيد — لا بريد إلكتروني.
pub fn normalize_egypt_phone(raw: &str) -> Option<String> {
    let digits: String = raw.chars().filter(|c| c.is_ascii_digit()).collect();
    let national = if digits.starts_with("0020") {
        format!("0{}", &digits[4..])
    } else if digits.starts_with("20") && digits.len() >= 12 {
        format!("0{}", &digits[2..])
    } else {
        digits
    };
    if national.len() == 11
        && national.starts_with("01")
        && matches!(national.as_bytes()[2], b'0' | b'1' | b'2' | b'5')
    {
        Some(national)
    } else {
        None
    }
}

/// كوكي بخيارات: الجلسة HttpOnly، وتوكن CSRF قابل للقراءة من المتصفح (double-submit — 13)
/// secure: تُضاف عند التقديم عبر HTTPS (خلف وكيل موثوق مثل Render)
pub fn cookie_header(name: &str, value: &str, max_age_days: i64, http_only: bool, secure: bool) -> String {
    let hp = if http_only { "HttpOnly; " } else { "" };
    let sp = if secure { "Secure; " } else { "" };
    format!("{name}={value}; Path=/; {hp}{sp}SameSite=Lax; Max-Age={}", max_age_days * 86400)
}

/// هل الطلب قادم عبر HTTPS؟ (x-forwarded-proto من الوكيل الموثوق)
pub fn secure_request(headers: &HeaderMap) -> bool {
    headers
        .get("x-forwarded-proto")
        .and_then(|v| v.to_str().ok())
        .map(|p| p.eq_ignore_ascii_case("https"))
        .unwrap_or(false)
}

/// IP العميل الحقيقي: آخر مدخل في X-Forwarded-For — يضيفه الوكيل الموثوق (Render)،
/// فلا يتحكم فيه العميل (المدخل الأول قابل للانتحال).
pub fn client_ip(headers: &HeaderMap) -> String {
    let raw = headers.get("x-forwarded-for").and_then(|v| v.to_str().ok()).unwrap_or("");
    let parts: Vec<&str> = raw.split(',').map(|s| s.trim()).filter(|s| !s.is_empty()).collect();
    parts.last().copied().unwrap_or("local").to_string()
}

// ====== الجلسات ======
#[derive(Debug, Clone, sqlx::FromRow)]
pub struct SessionUser {
    pub id: Uuid,
    pub phone: String,
    pub full_name: String,
    pub user_type: String,
    pub status: String,
    pub active_org_id: Option<Uuid>,
}

pub struct SessionTokens {
    pub token: String,
    pub csrf: String,
}

pub async fn create_session(db: &PgPool, user_id: Uuid, org_id: Option<Uuid>) -> AppResult<SessionTokens> {
    let token = random_hex(32);
    let csrf = random_hex(24);
    let expires_at = Utc::now() + Duration::days(SESSION_TTL_DAYS);
    sqlx::query(
        "INSERT INTO user_sessions (id, user_id, token_hash, csrf_token, active_org_id, expires_at, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, now())",
    )
    .bind(Uuid::new_v4())
    .bind(user_id)
    .bind(sha256_hex(&token))
    .bind(&csrf)
    .bind(org_id)
    .bind(expires_at)
    .execute(db)
    .await?;
    Ok(SessionTokens { token, csrf })
}

pub async fn destroy_session(db: &PgPool, headers: &HeaderMap) -> AppResult<()> {
    if let Some(token) = parse_cookie(headers, SESSION_COOKIE) {
        sqlx::query("DELETE FROM user_sessions WHERE token_hash = $1")
            .bind(sha256_hex(&token))
            .execute(db)
            .await?;
    }
    Ok(())
}

/// حلّ الطلب إلى مستخدم — 401 إن لم توجد جلسة صالحة
pub async fn require_user(db: &PgPool, headers: &HeaderMap) -> AppResult<SessionUser> {
    let user = resolve_user(db, headers).await.ok_or_else(|| {
        AppError::Unauthorized("الجلسة غير صالحة أو منتهية — سجّل الدخول من جديد.".into())
    })?;
    if user.status == "SUSPENDED" {
        return Err(account_suspended());
    }
    Ok(user)
}

pub async fn resolve_user(db: &PgPool, headers: &HeaderMap) -> Option<SessionUser> {
    let token = parse_cookie(headers, SESSION_COOKIE)?;
    let row: Option<SessionUser> = sqlx::query_as::<_, SessionUser>(
        "SELECT u.id, u.phone, u.full_name, u.user_type, u.status, s.active_org_id
         FROM user_sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = $1 AND s.expires_at > now()",
    )
    .bind(sha256_hex(&token))
    .fetch_optional(db)
    .await
    .ok()
    .flatten();
    row.filter(|u| u.status != "SUSPENDED")
}

pub async fn switch_session_org(db: &PgPool, headers: &HeaderMap, org_id: Uuid) -> AppResult<()> {
    let token = parse_cookie(headers, SESSION_COOKIE)
        .ok_or_else(|| AppError::Unauthorized("لا جلسة.".into()))?;
    sqlx::query("UPDATE user_sessions SET active_org_id = $1 WHERE token_hash = $2")
        .bind(org_id)
        .bind(sha256_hex(&token))
        .execute(db)
        .await?;
    Ok(())
}

// ====== CSRF: طلبات التعديل تتطلب ترويسة مطابقة لكوكيز (double submit) ======
const PUBLIC_MUTATIONS: &[&str] = &["/api/v1/auth/register", "/api/v1/auth/login", "/api/v1/auth/logout"];

pub fn assert_csrf(method: &Method, path: &str, headers: &HeaderMap) -> AppResult<()> {
    if method == Method::GET || method == Method::HEAD || method == Method::OPTIONS {
        return Ok(());
    }
    if PUBLIC_MUTATIONS.iter().any(|p| path == *p) {
        return Ok(());
    }
    let cookie = parse_cookie(headers, CSRF_COOKIE);
    let header = headers
        .get("x-csrf-token")
        .and_then(|v| v.to_str().ok())
        .map(|s| s.to_string());
    match (cookie, header) {
        (Some(c), Some(h)) if c == h => Ok(()),
        (None, _) => Err(AppError::Forbidden(
            "طلب التعديل ينقصه توكن الحماية (CSRF).".into(),
        )),
        _ => Err(AppError::Forbidden(
            "توكن الحماية (CSRF) غير صالح — أعد تحميل الصفحة.".into(),
        )),
    }
}

// ====== Rate Limiting بسيط في الذاكرة (لكل IP) ======
use std::collections::HashMap;
use std::sync::Mutex;
use std::time::Instant;

const RATE_LIMIT_PER_MINUTE: usize = 120;

static RATE_WINDOW: Mutex<Option<HashMap<String, Vec<Instant>>>> = Mutex::new(None);

pub fn rate_limit(ip: &str) -> AppResult<()> {
    let mut guard = RATE_WINDOW.lock().unwrap();
    let map = guard.get_or_insert_with(HashMap::new);
    let now = Instant::now();
    let hits = map.entry(ip.to_string()).or_default();
    hits.retain(|t| now.duration_since(*t).as_secs() < 60);
    if hits.len() >= RATE_LIMIT_PER_MINUTE {
        return Err(AppError::TooManyRequestsPublic());
    }
    hits.push(now);
    Ok(())
}

// مساعدة صغيرة لأن TooManyRequests ليس في enum أعلاه — نضيفه هنا لتجنب تعديل enum
impl AppError {
    pub fn TooManyRequestsPublic() -> AppError {
        AppError::RateLimited("عدد كبير من المحاولات — انتظر قليلاً ثم أعد.".into())
    }
}

// ====== سياق المنشأة (3.5): عضوية + صلاحيات + فصل المنشآت ======
#[derive(Debug, Clone)]
pub struct OrgContext {
    pub org_id: Uuid,
    pub org_name: String,
    pub org_type: String,
    pub org_status: String,
    pub role: String,
    pub can_message: bool,
}

pub async fn require_org_member(db: &PgPool, user: &SessionUser, headers: &HeaderMap) -> AppResult<OrgContext> {
    // سياق المنشأة من الجلسة (الأساس) — لا يجوز استخدام رصيد منشأة أخرى دون تفويض (قاعدة 3.5)
    let org_id = match user.active_org_id {
        Some(id) => id,
        None => {
            // fallback: أول عضوية نشطة
            let first: Option<(Uuid,)> =
                sqlx::query_as("SELECT organization_id FROM organization_members WHERE user_id = $1 AND status = 'ACTIVE' ORDER BY created_at ASC LIMIT 1")
                    .bind(user.id)
                    .fetch_optional(db)
                    .await?;
            first.map(|r| r.0).ok_or_else(|| AppError::BadRequest("لا يوجد سياق منشأة — أنشئ أو انضم لمنشأة أولاً.".into()))?
        }
    };
    let _ = headers;
    let ctx: Option<(String, String, String, String, bool)> = sqlx::query_as(
        "SELECT o.name, o.org_type::text, o.status::text, m.role, m.can_message
         FROM organization_members m JOIN organizations o ON o.id = m.organization_id
         WHERE m.organization_id = $1 AND m.user_id = $2 AND m.status = 'ACTIVE'",
    )
    .bind(org_id)
    .bind(user.id)
    .fetch_optional(db)
    .await?;
    let (name, org_type, org_status, role, can_message) =
        ctx.ok_or_else(|| AppError::Forbidden("أنت لست عضواً في هذه المنشأة.".into()))?;
    if org_status != "ACTIVE" {
        return Err(AppError::Forbidden("المنشأة موقوفة.".into()));
    }
    Ok(OrgContext {
        org_id,
        org_name: name,
        org_type,
        org_status,
        role,
        can_message,
    })
}

/// عضوية بصلاحية مراسلة (تُستدعى من وحدة المراسلات فقط)
pub async fn require_messaging_member(db: &PgPool, user: &SessionUser) -> AppResult<OrgContext> {
    let ctx = require_org_member(db, user, &HeaderMap::new()).await?;
    if !ctx.can_message {
        return Err(crate::error::no_messaging_permission());
    }
    Ok(ctx)
}

/// صلاحية التعديل داخل المنشأة (وظائف/طلبيات/تعاقدات): OWNER أو ADMIN أو MANAGER
/// — يمنع صعود صلاحية عضو MEMBER عادي إلى أفعال إدارية داخل منشأته
pub async fn require_org_editor(db: &PgPool, user: &SessionUser, headers: &HeaderMap) -> AppResult<OrgContext> {
    let ctx = require_org_member(db, user, headers).await?;
    if !["OWNER", "ADMIN", "MANAGER"].contains(&ctx.role.as_str()) {
        return Err(AppError::Forbidden(
            "هذا الإجراء يتطلب صلاحية مالك أو مدير في المنشأة — العضوية العادية للعرض فقط.".into(),
        ));
    }
    Ok(ctx)
}
