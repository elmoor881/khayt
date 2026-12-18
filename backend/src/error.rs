// أخطاء التطبيق — نفس أكواد REST المتفق عليها (القسم الرابع عشر)
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde_json::json;

#[derive(Debug)]
pub enum AppError {
    BadRequest(String),
    Unauthorized(String),
    Forbidden(String),
    NotFound(String),
    Conflict(String),
    Unprocessable(String),
    RateLimited(String),
    PaymentRequired(String),
    Internal(String),
    Db(sqlx::Error),
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        let (status, code, message) = match self {
            AppError::BadRequest(m) => (StatusCode::BAD_REQUEST, "BAD_REQUEST", m),
            AppError::Unauthorized(m) => (StatusCode::UNAUTHORIZED, "UNAUTHORIZED", m),
            AppError::Forbidden(m) => (StatusCode::FORBIDDEN, "FORBIDDEN", m),
            AppError::NotFound(m) => (StatusCode::NOT_FOUND, "NOT_FOUND", m),
            AppError::Conflict(m) => (StatusCode::CONFLICT, "CONFLICT", m),
            AppError::Unprocessable(m) => (StatusCode::UNPROCESSABLE_ENTITY, "UNPROCESSABLE", m),
            AppError::RateLimited(m) => (StatusCode::TOO_MANY_REQUESTS, "RATE_LIMITED", m),
            AppError::PaymentRequired(m) => (StatusCode::PAYMENT_REQUIRED, "PAYMENT_REQUIRED", m),
            AppError::Internal(m) => (StatusCode::INTERNAL_SERVER_ERROR, "INTERNAL", m),
            AppError::Db(e) => {
                tracing::error!(error = ?e, "database error");
                (StatusCode::INTERNAL_SERVER_ERROR, "INTERNAL", "حدث خطأ غير متوقع في الخادم.".to_string())
            }
        };
        let body = json!({ "error": { "code": code, "message": message, "details": null } });
        (status, Json(body)).into_response()
    }
}

impl From<sqlx::Error> for AppError {
    fn from(e: sqlx::Error) -> Self {
        AppError::Db(e)
    }
}

impl From<argon2::Error> for AppError {
    fn from(_: argon2::Error) -> Self {
        AppError::Internal("فشل في معالجة كلمة المرور.".into())
    }
}

// ====== أخطاء محرك الرسائل المحاسبية (5.14) — نفس الأكواد في طبقة المعاينة ======
pub fn no_subscription() -> AppError {
    AppError::Forbidden("لا يوجد اشتراك صالح أو باقة مجانية فعّالة — يجب الاشتراك أولاً.".into())
}
pub fn reach_limit() -> AppError {
    AppError::Forbidden("استنفدت حد العمال المستهدفين في الباقة. رقّ الباقة أو راسِب العمال الحاليين فقط.".into())
}
pub fn no_credit() -> AppError {
    AppError::PaymentRequired("انتهت الرسائل المخصصة ولا يوجد رصيد احتياطي كافٍ. اشترِ رصيداً إضافياً أو جدّد الباقة.".into())
}
pub fn insufficient_reserve() -> AppError {
    AppError::PaymentRequired("الرصيد الاحتياطي غير كافٍ لإتمام الإرسال.".into())
}
pub fn account_suspended() -> AppError {
    AppError::Forbidden("الحساب موقوف — تواصل مع الدعم.".into())
}
pub fn no_messaging_permission() -> AppError {
    AppError::Forbidden("عضويتك في المنشأة لا تمنح صلاحية المراسلة.".into())
}
pub fn blocked_by_worker() -> AppError {
    AppError::Forbidden("لا يمكن إرسال الرسالة — العامل حظر التواصل مع منشأتك.".into())
}
pub fn conversation_blocked() -> AppError {
    AppError::Forbidden("المحادثة محظورة إدارياً.".into())
}

pub type AppResult<T> = Result<T, AppError>;
