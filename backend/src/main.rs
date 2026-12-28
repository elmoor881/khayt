// KHAYT — خيط | الخادم الرئيسي
// Modular Monolith: كل وحدة في modules/ والوحدات المحاسبية مستقلة عن المراسلات (المواصفة 11).
use std::net::SocketAddr;
use std::sync::Arc;

use axum::extract::DefaultBodyLimit;
use axum::http::header::{HeaderName, HeaderValue};
use axum::Router;
use sqlx::postgres::PgPoolOptions;
use tower_http::cors::{AllowOrigin, CorsLayer};
use tower_http::set_header::SetResponseHeaderLayer;
use tower_http::trace::TraceLayer;

mod config;
mod error;
mod modules;
mod routes;
mod security;
mod state;

use state::AppState;

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    dotenvy::dotenv().ok();
    tracing_subscriber::fmt()
        .with_env_filter(tracing_subscriber::EnvFilter::from_default_env().add_directive("khayt_backend=info".parse()?))
        .init();

    let config = config::Config::from_env()?;
    tracing::info!("KHAYT backend starting — {}", config.bind_addr);

    // قاعدة البيانات
    let pool = PgPoolOptions::new()
        .max_connections(config.db_max_connections)
        .acquire_timeout(std::time::Duration::from_secs(10))
        .connect(&config.database_url)
        .await?;
    tracing::info!("database connected");

    // التهجيرات المرقّمة (قابلة للتراجع المنضبط — القسم العاشر)
    sqlx::migrate!("./migrations").run(&pool).await?;
    tracing::info!("migrations applied");

    // البيانات الأولية الجوهرية (باقات + محافظ + إدارة) — مرة واحدة
    modules::administration::seed_core(&pool).await?;

    // بذرة العرض الموسّعة — خلف SEED_DEMO=1 فقط (بيئات العرض/الحاوية المؤقتة)
    if std::env::var("SEED_DEMO").map(|v| v == "1").unwrap_or(false) {
        if let Err(e) = modules::demo_seed::run(&pool).await {
            return Err(format!("demo seed failed: {e:?}").into());
        }
    }

    let state = Arc::new(AppState { db: pool, config: config.clone() });

    // CORS مقيّد: فقط النطاقات المصرح بها (KHAYT_ALLOWED_ORIGINS) — الوكيل نفس الأصل لا يحتاج CORS أصلاً؛
    // تركها مفتوحة بالكامل يعرّض الجلسات لسياسات أصل غير متوقعة.
    let cors = match std::env::var("KHAYT_ALLOWED_ORIGINS") {
        Ok(list) if !list.trim().is_empty() => {
            let origins: Vec<HeaderValue> = list
                .split(',')
                .map(|s| s.trim())
                .filter(|s| !s.is_empty())
                .filter_map(|s| s.parse().ok())
                .collect();
            CorsLayer::new()
                .allow_origin(AllowOrigin::list(origins))
                .allow_methods(tower_http::cors::Any)
                .allow_headers(tower_http::cors::Any)
        }
        _ => CorsLayer::new(), // بلا ترويسات CORS — الطلبات عبر الوكيل نفس الأصل تعمل طبيعيًا
    };

    let app: Router = routes::v1_router(state)
        .layer(TraceLayer::new_for_http())
        // ترويسات أمن على كل الردود
        .layer(SetResponseHeaderLayer::overriding(
            HeaderName::from_static("x-content-type-options"),
            HeaderValue::from_static("nosniff"),
        ))
        .layer(SetResponseHeaderLayer::overriding(
            HeaderName::from_static("x-frame-options"),
            HeaderValue::from_static("DENY"),
        ))
        .layer(SetResponseHeaderLayer::overriding(
            HeaderName::from_static("referrer-policy"),
            HeaderValue::from_static("strict-origin-when-cross-origin"),
        ))
        .layer(SetResponseHeaderLayer::overriding(
            HeaderName::from_static("permissions-policy"),
            HeaderValue::from_static("camera=(), microphone=(), geolocation=()"),
        ))
        .layer(SetResponseHeaderLayer::overriding(
            HeaderName::from_static("strict-transport-security"),
            HeaderValue::from_static("max-age=31536000"),
        ))
        // سقف جسم الطلب: 5MB — يستوعب رفع الصور (4MB) ويمنع استنزاف الذاكرة
        .layer(DefaultBodyLimit::max(5 * 1024 * 1024))
        .layer(cors);

    let listener = tokio::net::TcpListener::bind(&config.bind_addr).await?;
    tracing::info!("listening on http://{}", config.bind_addr);
    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal())
        .await?;
    Ok(())
}

async fn shutdown_signal() {
    let ctrl_c = async {
        tokio::signal::ctrl_c().await.expect("failed to install Ctrl+C handler");
    };
    #[cfg(unix)]
    let terminate = async {
        tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
            .expect("failed to install SIGTERM handler")
            .recv()
            .await;
    };
    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();
    tokio::select! {
        _ = ctrl_c => {},
        _ = terminate => {},
    }
    tracing::info!("shutdown signal received");
}
