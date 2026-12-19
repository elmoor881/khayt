// وحدات الـ Modular Monolith (المواصفة 11)
// الوحدات المحاسبية (credit_engine) مستقلة تماماً عن واجهة المراسلات — المراسلات تطلب منها حصراً.
pub mod administration;
pub mod auth;
pub mod completion;
pub mod credit_engine;
pub mod demo_seed;
pub mod jobs;
pub mod messaging;
pub mod notifications;
pub mod organizations;
pub mod payments;
pub mod production;
pub mod reviews;
pub mod search;
pub mod subscriptions;
pub mod uploads;
pub mod workers;
pub mod workshops;
