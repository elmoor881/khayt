// بذرة العرض الموسّعة — تعكس بذرة طبقة المعاينة (seed.ts) على PostgreSQL.
// تُنفَّذ مرة واحدة عند الإقلاع خلف SEED_DEMO=1 (بيئات العرض/الحاوية المؤقتة) — تتجاهل نفسها إن بُذرت.
// كلمة مرور كل حسابات العرض: Demo!2026 — تُحسب وقت التشغيل (Argon2id) وتُحقن مكان العنصر النائب.
use crate::error::AppResult;
use crate::security::hash_password;

const SEED_SQL: &str = include_str!("../../seed_demo.sql");

pub async fn run(db: &sqlx::PgPool) -> AppResult<()> {
    let seeded: Option<(String,)> = sqlx::query_as("SELECT value FROM system_settings WHERE key = 'demo_seeded'")
        .fetch_optional(db)
        .await?;
    if seeded.is_some() {
        tracing::info!("demo seed already applied — skipping");
        return Ok(());
    }
    let hash = hash_password("Demo!2026")?;
    let sql = SEED_SQL.replace("__DEMO_PW_HASH__", &hash);
    sqlx::raw_sql(sql.as_str())
        .execute(db)
        .await?;
    tracing::info!("demo seed applied (24 عاملاً، 12 وظيفة، 4 ورش، 3 طلبيات، 8 خدمات، 149 رسالة مخصصة + 50 احتياطية)");
    Ok(())
}
