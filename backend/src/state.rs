// حالة التطبيق المشتركة
use sqlx::PgPool;
use std::sync::Arc;

use crate::config::Config;

pub struct AppState {
    pub db: PgPool,
    pub config: Config,
}

pub type SharedState = Arc<AppState>;
