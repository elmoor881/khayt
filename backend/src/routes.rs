// تجميع مسارات REST v1 (القسم الرابع عشر)
use axum::routing::get;
use axum::Router;

use crate::state::SharedState;

pub fn v1_router(state: SharedState) -> Router {
    Router::new()
        .route("/health", get(health))
        .nest("/api/v1", api_v1())
        .with_state(state)
}

async fn health() -> &'static str {
    "KHAYT OK"
}

fn api_v1() -> Router<SharedState> {
    Router::new()
        .merge(crate::modules::auth::router())
        .merge(crate::modules::organizations::router())
        .merge(crate::modules::workers::router())
        .merge(crate::modules::workshops::router())
        .merge(crate::modules::jobs::router())
        .merge(crate::modules::production::router())
        .merge(crate::modules::messaging::router())
        .merge(crate::modules::subscriptions::router())
        .merge(crate::modules::payments::router())
        .merge(crate::modules::notifications::router())
        .merge(crate::modules::reviews::router())
        .merge(crate::modules::search::router())
        .merge(crate::modules::administration::router())
        .merge(crate::modules::uploads::router())
        .merge(crate::modules::completion::router())
        .route("/plans", get(crate::modules::subscriptions::list_plans))
}
