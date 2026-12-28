// ====== Message Credit Engine (المواصفة 5 + 6) ======
// المصدر الوحيد المسؤول عن خصم وإضافة رصيد الرسائل (6.1).
// ممنوع على أي وحدة أخرى تعديل الرصيد — وحدة المراسلات تطلب من هنا حصراً.
//
// القواعد المطبقة حرفياً:
// - رصيدان منفصلان: الرسائل المخصصة (message_entitlements) والرصيد الاحتياطي (reserve_wallets) — لا يُدمجان.
// - ترتيب الاستهلاك إلزامي: PACKAGE ثم RESERVE ثم منع الإرسال (5.6).
// - مصدر تمويل واحد لكل رسالة يُسجَّل في message_usage (5.7 — لا خصم مزدوج).
// - حد العمال المستهدفين بقيد فريد (organization_id, subscription_id, worker_id) — 6.2.
// - Idempotency: لا خصم ولا تكرار لنفس المفتاح (6.4).
// - كل العمليات داخل معاملة PostgreSQL واحدة مع FOR UPDATE (6.3) — أي فشل يتراجع كاملاً.
// - الرصيد لا يصبح سالباً أبداً (قيود CHECK + شروط الترقية الشرطية).
// - كل عملية تُسجَّل في audit_logs (6.5).

use chrono::Utc;
use serde_json::json;
use sqlx::PgPool;
use uuid::Uuid;

use crate::error::*;

// ====== صفوف القراءة ======
#[derive(Debug, sqlx::FromRow)]
struct SubscriptionRow {
    id: Uuid,
    organization_id: Uuid,
    plan_id: Uuid,
    status: String,
    current_period_start: chrono::DateTime<Utc>,
    current_period_end: chrono::DateTime<Utc>,
    renewal_mode: String,
}

#[derive(Debug, sqlx::FromRow)]
struct PlanRow {
    id: Uuid,
    name: String,
    code: String,
    price: f64,
    billing_period: String,
    included_messages: i32,
    unique_worker_limit: i32,
    active_jobs_limit: i32,
    production_orders_limit: i32,
    member_limit: i32,
}

#[derive(Debug, sqlx::FromRow)]
struct EntitlementRow {
    id: Uuid,
    subscription_id: Uuid,
    organization_id: Uuid,
    allocated_messages: i32,
    used_messages: i32,
    unique_worker_limit: i32,
}

#[derive(Debug, sqlx::FromRow)]
struct WalletRow {
    id: Uuid,
    organization_id: Uuid,
    balance: i32,
}

pub struct ChargeOutcome {
    pub message_id: Uuid,
    pub conversation_id: Uuid,
    pub credit_source: &'static str, // "PACKAGE" أو "RESERVE"
    pub charged: bool,
    pub is_duplicate: bool,
}

/// الإرسال من صاحب العمل إلى عامل — كل الخطوات داخل معاملة واحدة (6.3).
/// المراحل: Idempotency → المحادثة → حالات المنع → الاشتراك → حد العمال → تحديد المصدر → الخصم → الحفظ → التدقيق.
pub async fn send_employer_message(
    db: &PgPool,
    org_id: Uuid,
    sender_user_id: Uuid,
    worker_id: Uuid,
    conversation_id: Option<Uuid>,
    body: &str,
    idempotency_key: Option<&str>,
) -> AppResult<ChargeOutcome> {
    let mut tx = db.begin().await?;

    // 1) Idempotency — لا خصم ولا رسالة مكررة (6.4) — مفتاح موسوب بالنطاق: منشأة + مرسل
    if let Some(key) = idempotency_key {
        let existing: Option<(Uuid, Uuid)> = sqlx::query_as(
            "SELECT m.id, m.conversation_id FROM messages m JOIN conversations c ON c.id = m.conversation_id
             WHERE m.idempotency_key = $1 AND c.organization_id = $2 AND m.sender_user_id = $3 AND m.sender_type = 'EMPLOYER'",
        )
        .bind(key)
        .bind(org_id)
        .bind(sender_user_id)
        .fetch_optional(&mut *tx)
        .await?;
        if let Some((mid, conv)) = existing {
            return Ok(ChargeOutcome {
                message_id: mid,
                conversation_id: conv,
                credit_source: "PACKAGE",
                charged: false,
                is_duplicate: true,
            });
        }
    }

    // 2) المحادثة: قائمة أو جديدة
    let conv: (Uuid, String) = if let Some(cid) = conversation_id {
        sqlx::query_as::<_, (Uuid, String)>(
            "SELECT id, status FROM conversations WHERE id = $1 AND organization_id = $2 AND worker_user_id = $3",
        )
        .bind(cid)
        .bind(org_id)
        .bind(worker_id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(|| AppError::NotFound("المحادثة غير موجودة أو لا تخص منشأتك.".into()))?
    } else {
        // جلب محادثة قائمة أو إنشاء جديدة — إنشاء المحادثة = بدء تواصل
        let existing: Option<Uuid> = sqlx::query_as::<_, (Uuid,)>(
            "SELECT id FROM conversations WHERE organization_id = $1 AND worker_user_id = $2 FOR UPDATE",
        )
        .bind(org_id)
        .bind(worker_id)
        .fetch_optional(&mut *tx)
        .await?
        .map(|r| r.0);
        match existing {
            Some(id) => sqlx::query_as::<_, (Uuid, String)>("SELECT id, status FROM conversations WHERE id = $1")
                .bind(id)
                .fetch_one(&mut *tx)
                .await?,
            None => {
                // تحقق من العامل
                let worker_status: Option<(String,)> =
                    sqlx::query_as("SELECT status FROM users WHERE id = $1 AND user_type = 'WORKER'")
                        .bind(worker_id)
                        .fetch_optional(&mut *tx)
                        .await?;
                if worker_status.is_none() {
                    return Err(AppError::NotFound("الملف غير موجود.".into()));
                }
                let new_id = Uuid::new_v4();
                sqlx::query(
                    "INSERT INTO conversations (id, organization_id, worker_user_id, status, last_message_at, created_at)
                     VALUES ($1, $2, $3, 'ACTIVE', now(), now())",
                )
                .bind(new_id)
                .bind(org_id)
                .bind(worker_id)
                .execute(&mut *tx)
                .await?;
                (new_id, "ACTIVE".to_string())
            }
        }
    };
    let (conv_id, conv_status) = conv;

    // 3) حالات منع الإرسال (5.14)
    match conv_status.as_str() {
        "BLOCKED_BY_WORKER" => return Err(blocked_by_worker()),
        "BLOCKED_ADMIN" => return Err(conversation_blocked()),
        "ARCHIVED" => {
            sqlx::query("UPDATE conversations SET status = 'ACTIVE' WHERE id = $1")
                .bind(conv_id)
                .execute(&mut *tx)
                .await?;
        }
        _ => {}
    }

    // 4) الاشتراك الجاري + الاستحقاق (بقفل FOR UPDATE — منع الإنفاق المتزامن)
    let sub: SubscriptionRow = sqlx::query_as::<_, SubscriptionRow>(
        "SELECT s.id, s.organization_id, s.plan_id, s.status, s.current_period_start, s.current_period_end, s.renewal_mode
         FROM subscriptions s
         WHERE s.organization_id = $1 AND s.status IN ('ACTIVE','TRIAL')
         ORDER BY s.created_at DESC LIMIT 1 FOR UPDATE",
    )
    .bind(org_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(no_subscription)?;

    if sub.current_period_end < Utc::now() {
        if sub.renewal_mode == "AUTO" {
            // تجديد تلقائي داخل المعاملة (5.11): استحقاق جديد بصفر استخدام — الاحتياطي محفوظ
            renew_subscription_tx(&mut tx, &sub).await?;
        } else {
            sqlx::query("UPDATE subscriptions SET status = 'EXPIRED', updated_at = now() WHERE id = $1")
                .bind(sub.id)
                .execute(&mut *tx)
                .await?;
            return Err(no_subscription());
        }
    }

    let plan: PlanRow = sqlx::query_as::<_, PlanRow>("SELECT * FROM message_plans WHERE id = $1")
        .bind(sub.plan_id)
        .fetch_one(&mut *tx)
        .await?;

    let ent: EntitlementRow = sqlx::query_as::<_, EntitlementRow>(
        "SELECT * FROM message_entitlements WHERE subscription_id = $1 FOR UPDATE",
    )
    .bind(sub.id)
    .fetch_one(&mut *tx)
    .await?;

    // 5) حد العمال المستهدفين — عند أول تواصل خلال هذه الدورة (قيد فريد 6.2)
    let reached: Option<(Uuid,)> = sqlx::query_as(
        "SELECT id FROM subscription_worker_reach WHERE organization_id = $1 AND subscription_id = $2 AND worker_id = $3",
    )
    .bind(org_id)
    .bind(sub.id)
    .bind(worker_id)
    .fetch_optional(&mut *tx)
    .await?;
    if reached.is_none() {
        let count: (i64,) = sqlx::query_as(
            "SELECT COUNT(DISTINCT worker_id) FROM subscription_worker_reach WHERE organization_id = $1 AND subscription_id = $2",
        )
        .bind(org_id)
        .bind(sub.id)
        .fetch_one(&mut *tx)
        .await?;
        if count.0 >= ent.unique_worker_limit as i64 {
            return Err(reach_limit());
        }
        // القيد الفريد يمنع احتساب العامل نفسه مرتين حتى مع السباق
        sqlx::query(
            "INSERT INTO subscription_worker_reach (id, organization_id, subscription_id, worker_id, first_contact_at)
             VALUES ($1, $2, $3, $4, now())
             ON CONFLICT (organization_id, subscription_id, worker_id) DO NOTHING",
        )
        .bind(Uuid::new_v4())
        .bind(org_id)
        .bind(sub.id)
        .bind(worker_id)
        .execute(&mut *tx)
        .await?;
    }

    // 6) تحديد مصدر التمويل الواحد: PACKAGE أولاً ثم RESERVE (5.6 / 5.7)
    let message_id = Uuid::new_v4();
    let credit_source: &'static str;
    let remaining = ent.allocated_messages - ent.used_messages;
    if remaining > 0 {
        credit_source = "PACKAGE";
        // الخصم الشرطي يمنع تجاوز المخصص حتى تحت السباق (لا رصيد سالب)
        let updated = sqlx::query(
            "UPDATE message_entitlements SET used_messages = used_messages + 1
             WHERE id = $1 AND used_messages < allocated_messages",
        )
        .bind(ent.id)
        .execute(&mut *tx)
        .await?;
        if updated.rows_affected() == 0 {
            return Err(no_credit());
        }
    } else {
        let wallet: WalletRow = sqlx::query_as::<_, WalletRow>(
            "SELECT * FROM reserve_wallets WHERE organization_id = $1 FOR UPDATE",
        )
        .bind(org_id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(no_credit)?;
        if wallet.balance <= 0 {
            return Err(no_credit());
        }
        credit_source = "RESERVE";
        let before = wallet.balance;
        let updated = sqlx::query(
            "UPDATE reserve_wallets SET balance = balance - 1, updated_at = now() WHERE id = $1 AND balance > 0",
        )
        .bind(wallet.id)
        .execute(&mut *tx)
        .await?;
        if updated.rows_affected() == 0 {
            return Err(no_credit());
        }
        let idem = idempotency_key
            .map(|s| s.to_string())
            .unwrap_or_else(|| format!("msg-{message_id}"));
        sqlx::query(
            "INSERT INTO reserve_transactions
             (id, organization_id, transaction_type, quantity, balance_before, balance_after, source, reference_id, idempotency_key, reason, performed_by, created_at)
             VALUES ($1, $2, 'DEDUCTION', 1, $3, $4, 'MESSAGE_SEND', NULL, $5, 'خصم رسالة صادرة', $6, now())",
        )
        .bind(Uuid::new_v4())
        .bind(org_id)
        .bind(before)
        .bind(before - 1)
        .bind(idem)
        .bind(sender_user_id)
        .execute(&mut *tx)
        .await?;
    }

    // 7) حفظ الرسالة + سجل الاستخدام + التدقيق + تحديث المحادثة — كلها قبل الاعتماد
    sqlx::query(
        "INSERT INTO messages (id, conversation_id, sender_type, sender_user_id, body, is_free, created_at)
         VALUES ($1, $2, 'EMPLOYER', $3, $4, false, now())",
    )
    .bind(message_id)
    .bind(conv_id)
    .bind(sender_user_id)
    .bind(body)
    .execute(&mut *tx)
    .await?;

    if let Some(key) = idempotency_key {
        sqlx::query("UPDATE messages SET idempotency_key = $1 WHERE id = $2")
            .bind(key)
            .bind(message_id)
            .execute(&mut *tx)
            .await?;
    }

    sqlx::query(
        "INSERT INTO message_usage
         (id, organization_id, conversation_id, message_id, recipient_worker_id, credit_source, quantity, subscription_id, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, 1, $7, now())",
    )
    .bind(Uuid::new_v4())
    .bind(org_id)
    .bind(conv_id)
    .bind(message_id)
    .bind(worker_id)
    .bind(credit_source)
    .bind(sub.id)
    .execute(&mut *tx)
    .await?;

    sqlx::query("UPDATE conversations SET last_message_at = now() WHERE id = $1")
        .bind(conv_id)
        .execute(&mut *tx)
        .await?;

    audit_log_tx(
        &mut tx,
        Some(sender_user_id),
        Some(org_id),
        "MESSAGE_SENT",
        Some("message"),
        Some(&message_id.to_string()),
        Some(1),
        None,
        Some(remaining),
        Some(&format!("إرسال رسالة من صاحب العمل — المصدر {credit_source}")),
        None,
    )
    .await?;

    tx.commit().await?;
    Ok(ChargeOutcome {
        message_id,
        conversation_id: conv_id,
        credit_source,
        charged: true,
        is_duplicate: false,
    })
}

/// رد العامل: مجاني حصراً (5.8) — لا خصم ولا زيادة ولا أثر على أي رصيد.
pub async fn send_worker_message(
    db: &PgPool,
    worker_id: Uuid,
    conversation_id: Uuid,
    body: &str,
    idempotency_key: Option<&str>,
) -> AppResult<ChargeOutcome> {
    let mut tx = db.begin().await?;
    if let Some(key) = idempotency_key {
        let existing: Option<(Uuid, Uuid)> = sqlx::query_as(
            "SELECT id, conversation_id FROM messages WHERE idempotency_key = $1 AND sender_user_id = $2 AND sender_type = 'WORKER'",
        )
        .bind(key)
        .bind(worker_id)
        .fetch_optional(&mut *tx)
        .await?;
        if let Some((mid, conv)) = existing {
            return Ok(ChargeOutcome {
                message_id: mid,
                conversation_id: conv,
                credit_source: "PACKAGE",
                charged: false,
                is_duplicate: true,
            });
        }
    }
    let conv: (Uuid, String) = sqlx::query_as::<_, (Uuid, String)>(
        "SELECT id, status FROM conversations WHERE id = $1 AND worker_user_id = $2",
    )
    .bind(conversation_id)
    .bind(worker_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| AppError::NotFound("المحادثة غير موجودة أو لا تخصك.".into()))?;
    if conv.1 == "BLOCKED_ADMIN" {
        return Err(conversation_blocked());
    }
    let message_id = Uuid::new_v4();
    // is_free = true: رد العامل لا يُحسب أبداً ضمن حدود صاحب العمل (5.5)
    sqlx::query(
        "INSERT INTO messages (id, conversation_id, sender_type, sender_user_id, body, is_free, created_at)
         VALUES ($1, $2, 'WORKER', $3, $4, true, now())",
    )
    .bind(message_id)
    .bind(conversation_id)
    .bind(worker_id)
    .bind(body)
    .execute(&mut *tx)
    .await?;
    if let Some(key) = idempotency_key {
        sqlx::query("UPDATE messages SET idempotency_key = $1 WHERE id = $2")
            .bind(key)
            .bind(message_id)
            .execute(&mut *tx)
            .await?;
    }
    sqlx::query("UPDATE conversations SET last_message_at = now() WHERE id = $1")
        .bind(conversation_id)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(ChargeOutcome {
        message_id,
        conversation_id,
        credit_source: "PACKAGE",
        charged: false,
        is_duplicate: false,
    })
}

// ====== لقطة الرصيد (5.13) ======
pub async fn balance_snapshot(db: &PgPool, org_id: Uuid) -> AppResult<serde_json::Value> {
    #[derive(sqlx::FromRow)]
    struct SubJoin {
        id: Uuid,
        name: String,
        price: f64,
        status: String,
        current_period_start: chrono::DateTime<Utc>,
        current_period_end: chrono::DateTime<Utc>,
        renewal_mode: String,
        code: String,
    }
    let sub: Option<SubJoin> = sqlx::query_as::<_, SubJoin>(
        "SELECT s.id, p.name, p.price, s.status::text AS status, s.current_period_start, s.current_period_end, s.renewal_mode, p.code
         FROM subscriptions s JOIN message_plans p ON p.id = s.plan_id
         WHERE s.organization_id = $1 ORDER BY s.created_at DESC LIMIT 1",
    )
    .bind(org_id)
    .fetch_optional(db)
    .await?;

    let mut allocated: i32 = 0;
    let mut used: i32 = 0;
    let mut reach_limit: i32 = 0;
    let mut reach_used: i64 = 0;
    if let Some(ref s) = sub {
        let ent: Option<(i32, i32, i32)> = sqlx::query_as(
            "SELECT allocated_messages, used_messages, unique_worker_limit FROM message_entitlements WHERE subscription_id = $1",
        )
        .bind(s.id)
        .fetch_optional(db)
        .await?;
        if let Some((a, u, l)) = ent {
            allocated = a;
            used = u;
            reach_limit = l;
        }
        let count: (i64,) = sqlx::query_as(
            "SELECT COUNT(DISTINCT worker_id) FROM subscription_worker_reach WHERE organization_id = $1 AND subscription_id = $2",
        )
        .bind(org_id)
        .bind(s.id)
        .fetch_one(db)
        .await?;
        reach_used = count.0;
    }

    let reserve: (i32,) = sqlx::query_as(
        "SELECT COALESCE((SELECT balance FROM reserve_wallets WHERE organization_id = $1), 0)",
    )
    .bind(org_id)
    .fetch_one(db)
    .await?;

    let sub_json = match sub {
        Some(s) => json!({
            "id": s.id, "plan_name": s.name, "plan_code": s.code, "status": s.status,
            "price": s.price, "renewal_mode": s.renewal_mode,
            "current_period_start": s.current_period_start.to_rfc3339(),
            "current_period_end": s.current_period_end.to_rfc3339(),
        }),
        None => serde_json::Value::Null,
    };

    Ok(json!({
        "subscription": sub_json,
        "included_messages": {
            "allocated": allocated, "used": used,
            "remaining": allocated - used,
        },
        "worker_reach": { "limit": reach_limit, "used": reach_used },
        "reserve_balance": reserve.0,
    }))
}

// ====== التجديد (5.11) — لا انتقال للمخصصة، الاحتياطي محفوظ ======
async fn renew_subscription_tx(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    sub: &SubscriptionRow,
) -> AppResult<Uuid> {
    let plan: PlanRow = sqlx::query_as::<_, PlanRow>("SELECT * FROM message_plans WHERE id = $1")
        .bind(sub.plan_id)
        .fetch_one(&mut **tx)
        .await?;
    let period_days: i64 = match plan.billing_period.as_str() {
        "YEARLY" => 365,
        "QUARTERLY" => 91,
        _ => 30,
    };
    let ent_id = Uuid::new_v4();
    sqlx::query(
        "UPDATE subscriptions SET status = 'ACTIVE', current_period_start = now(),
         current_period_end = now() + make_interval(days => $1), updated_at = now() WHERE id = $2",
    )
    .bind(period_days)
    .bind(sub.id)
    .execute(&mut **tx)
    .await?;
    sqlx::query(
        "INSERT INTO message_entitlements (id, subscription_id, organization_id, allocated_messages, used_messages, unique_worker_limit, created_at)
         VALUES ($1, $2, $3, $4, 0, $5, now())",
    )
    .bind(ent_id)
    .bind(sub.id)
    .bind(sub.organization_id)
    .bind(plan.included_messages)
    .bind(plan.unique_worker_limit)
    .execute(&mut **tx)
    .await?;
    Ok(ent_id)
}

// ====== تغيير الباقة (5.12) — استحقاق جديد من التغيير، لا منح مزدوج، الاحتياطي محفوظ ======
pub async fn change_plan(db: &PgPool, org_id: Uuid, plan_id: Uuid, performed_by: Option<Uuid>) -> AppResult<Uuid> {
    let mut tx = db.begin().await?;
    let plan: PlanRow = sqlx::query_as::<_, PlanRow>(
        "SELECT * FROM message_plans WHERE id = $1 AND active = true",
    )
    .bind(plan_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| AppError::NotFound("الباقة غير متاحة.".into()))?;

    sqlx::query(
        "UPDATE subscriptions SET status = 'CANCELLED', updated_at = now()
         WHERE organization_id = $1 AND status IN ('ACTIVE','TRIAL','PAST_DUE','EXPIRED')",
    )
    .bind(org_id)
    .execute(&mut *tx)
    .await?;

    let sub_id = Uuid::new_v4();
    let period_days: i64 = match plan.billing_period.as_str() {
        "YEARLY" => 365,
        "QUARTERLY" => 91,
        _ => 30,
    };
    sqlx::query(
        "INSERT INTO subscriptions (id, organization_id, plan_id, status, started_at, current_period_start, current_period_end, renewal_mode, created_at, updated_at)
         VALUES ($1, $2, $3, 'ACTIVE', now(), now(), now() + make_interval(days => $4), 'MANUAL', now(), now())",
    )
    .bind(sub_id)
    .bind(org_id)
    .bind(plan_id)
    .bind(period_days)
    .execute(&mut *tx)
    .await?;

    let ent_id = Uuid::new_v4();
    sqlx::query(
        "INSERT INTO message_entitlements (id, subscription_id, organization_id, allocated_messages, used_messages, unique_worker_limit, created_at)
         VALUES ($1, $2, $3, $4, 0, $5, now())",
    )
    .bind(ent_id)
    .bind(sub_id)
    .bind(org_id)
    .bind(plan.included_messages)
    .bind(plan.unique_worker_limit)
    .execute(&mut *tx)
    .await?;

    audit_log_tx(&mut tx, performed_by, Some(org_id), "PLAN_CHANGED",
        Some("subscription"), Some(&sub_id.to_string()), None, None, None,
        Some(&format!("تفعيل باقة {}", plan.name)), Some(&ent_id.to_string())).await?;

    tx.commit().await?;
    Ok(sub_id)
}

// ====== إضافة رصيد احتياطي (بعد تأكيد الدفع فقط — 6.6) ======
pub async fn grant_reserve(
    db: &PgPool,
    org_id: Uuid,
    units: i32,
    tx_type: &str, // PURCHASE | GRANT | REFUND | ADJUSTMENT_ADD
    source: &str,
    reference_id: Option<&str>,
    reason: &str,
    performed_by: Option<Uuid>,
    idempotency_key: Option<&str>,
) -> AppResult<(i32, i32)> {
    if units <= 0 {
        return Err(AppError::BadRequest("عدد الوحدات يجب أن يكون أكبر من صفر.".into()));
    }
    let mut tx = db.begin().await?;
    if let Some(key) = idempotency_key {
        // مفتاح موسوب بالمنشأة — لا يصادف مفتاحاً لمنشأة أخرى
        let dup: Option<(Uuid,)> =
            sqlx::query_as("SELECT id FROM reserve_transactions WHERE idempotency_key = $1 AND organization_id = $2")
                .bind(key)
                .bind(org_id)
                .fetch_optional(&mut *tx)
                .await?;
        if dup.is_some() {
            let bal: (i32,) = sqlx::query_as(
                "SELECT COALESCE((SELECT balance FROM reserve_wallets WHERE organization_id = $1), 0)",
            )
            .bind(org_id)
            .fetch_one(&mut *tx)
            .await?;
            return Ok((bal.0, bal.0));
        }
    }
    // إنشاء المحفظة إن لم توجد
    sqlx::query(
        "INSERT INTO reserve_wallets (id, organization_id, balance, updated_at)
         VALUES ($1, $2, 0, now()) ON CONFLICT (organization_id) DO NOTHING",
    )
    .bind(Uuid::new_v4())
    .bind(org_id)
    .execute(&mut *tx)
    .await?;

    let wallet: WalletRow = sqlx::query_as::<_, WalletRow>(
        "SELECT * FROM reserve_wallets WHERE organization_id = $1 FOR UPDATE",
    )
    .bind(org_id)
    .fetch_one(&mut *tx)
    .await?;
    let before = wallet.balance;
    let after = before + units;
    sqlx::query("UPDATE reserve_wallets SET balance = $1, updated_at = now() WHERE id = $2")
        .bind(after)
        .bind(wallet.id)
        .execute(&mut *tx)
        .await?;
    sqlx::query(
        "INSERT INTO reserve_transactions
         (id, organization_id, transaction_type, quantity, balance_before, balance_after, source, reference_id, idempotency_key, reason, performed_by, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, now())",
    )
    .bind(Uuid::new_v4())
    .bind(org_id)
    .bind(tx_type)
    .bind(units)
    .bind(before)
    .bind(after)
    .bind(source)
    .bind(reference_id)
    .bind(idempotency_key.unwrap_or("auto"))
    .bind(reason)
    .bind(performed_by)
    .execute(&mut *tx)
    .await?;

    audit_log_tx(&mut tx, performed_by, Some(org_id), "RESERVE_GRANTED",
        Some("reserve_wallet"), None, Some(units), Some(before), Some(after), Some(reason), None).await?;

    tx.commit().await?;
    Ok((before, after))
}

// ====== خصم تصحيحي موثق (9.2) — سبب إلزامي وصلاحية مستقلة ======
pub async fn deduct_reserve_adjustment(
    db: &PgPool,
    org_id: Uuid,
    units: i32,
    reason: &str,
    performed_by: Uuid,
) -> AppResult<(i32, i32)> {
    if reason.trim().len() < 10 {
        return Err(AppError::BadRequest(
            "سبب التصحيح إلزامي (10 أحرف على الأقل) للتوثيق.".into(),
        ));
    }
    let mut tx = db.begin().await?;
    let wallet: WalletRow = sqlx::query_as::<_, WalletRow>(
        "SELECT * FROM reserve_wallets WHERE organization_id = $1 FOR UPDATE",
    )
    .bind(org_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| AppError::NotFound("لا محفظة لهذه المنشأة.".into()))?;
    if wallet.balance < units {
        return Err(AppError::BadRequest("الرصيد أقل من الكمية المطلوب خصمها.".into()));
    }
    let before = wallet.balance;
    let after = before - units;
    sqlx::query("UPDATE reserve_wallets SET balance = $1, updated_at = now() WHERE id = $2")
        .bind(after)
        .bind(wallet.id)
        .execute(&mut *tx)
        .await?;
    sqlx::query(
        "INSERT INTO reserve_transactions
         (id, organization_id, transaction_type, quantity, balance_before, balance_after, source, reference_id, idempotency_key, reason, performed_by, created_at)
         VALUES ($1, $2, 'ADJUSTMENT_SUB', $3, $4, $5, 'ADMIN_ADJUSTMENT', NULL, $6, $7, $8, now())",
    )
    .bind(Uuid::new_v4())
    .bind(org_id)
    .bind(units)
    .bind(before)
    .bind(after)
    .bind(format!("adj-{}", Uuid::new_v4()))
    .bind(reason)
    .bind(performed_by)
    .execute(&mut *tx)
    .await?;
    audit_log_tx(&mut tx, Some(performed_by), Some(org_id), "RESERVE_ADJUSTED",
        Some("reserve_wallet"), None, Some(units), Some(before), Some(after), Some(reason), None).await?;
    tx.commit().await?;
    Ok((before, after))
}

// ====== حدود الباقة للوظائف/الطلبيات (حدين منفصلين عن الرسائل — 5.2) ======
pub async fn assert_plan_limit(
    db: &PgPool,
    org_id: Uuid,
    resource: &str, // "active_jobs" | "production_orders"
) -> AppResult<()> {
    let sub: Option<(Uuid, i32, i32, chrono::DateTime<Utc>, String)> = sqlx::query_as(
        "SELECT s.id, p.active_jobs_limit, p.production_orders_limit, s.current_period_end, s.renewal_mode
         FROM subscriptions s JOIN message_plans p ON p.id = s.plan_id
         WHERE s.organization_id = $1 AND s.status IN ('ACTIVE','TRIAL')
         ORDER BY s.created_at DESC LIMIT 1",
    )
    .bind(org_id)
    .fetch_optional(db)
    .await?;
    let (sub_id, jobs_limit, orders_limit, end, mode) =
        sub.ok_or_else(no_subscription)?;
    if end < Utc::now() && mode != "AUTO" {
        return Err(no_subscription());
    }
    let (limit, count, label): (i32, i64, &str) = match resource {
        "active_jobs" => {
            let c: (i64,) = sqlx::query_as(
                "SELECT COUNT(*) FROM jobs WHERE organization_id = $1 AND status IN ('DRAFT','PUBLISHED','REVIEWING')",
            )
            .bind(org_id)
            .fetch_one(db)
            .await?;
            (jobs_limit, c.0, "الوظائف النشطة")
        }
        _ => {
            let c: (i64,) = sqlx::query_as(
                "SELECT COUNT(*) FROM production_orders WHERE organization_id = $1 AND status IN ('DRAFT','PUBLISHED','RECEIVING_OFFERS','REVIEWING_OFFERS')",
            )
            .bind(org_id)
            .fetch_one(db)
            .await?;
            (orders_limit, c.0, "طلبيات الإنتاج")
        }
    };
    let _ = sub_id;
    if count >= limit as i64 {
        return Err(AppError::Forbidden(format!(
            "حد {label} في باقتك ({limit}) مستنفد — رقّ الباقة."
        )));
    }
    Ok(())
}

// ====== سجل التدقيق (6.5) — لا تعديل يدوي؛ التصحيح بمعاملة موثقة ======
#[allow(clippy::too_many_arguments)]
async fn audit_log_tx(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    actor: Option<Uuid>,
    org: Option<Uuid>,
    action: &str,
    entity_type: Option<&str>,
    entity_id: Option<&str>,
    quantity: Option<i32>,
    balance_before: Option<i32>,
    balance_after: Option<i32>,
    reason: Option<&str>,
    reference_id: Option<&str>,
) -> AppResult<()> {
    sqlx::query(
        "INSERT INTO audit_logs (id, actor_user_id, organization_id, action, entity_type, entity_id, quantity, balance_before, balance_after, reason, reference_id, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, now())",
    )
    .bind(Uuid::new_v4())
    .bind(actor)
    .bind(org)
    .bind(action)
    .bind(entity_type)
    .bind(entity_id)
    .bind(quantity)
    .bind(balance_before)
    .bind(balance_after)
    .bind(reason)
    .bind(reference_id)
    .execute(&mut **tx)
    .await?;
    Ok(())
}

// رسالة نظام مجانية (إشعارات/خدمة) — لا تمر بالمحاسبة إطلاقاً (5.5)
pub async fn insert_system_message(db: &PgPool, conversation_id: Uuid, body: &str) -> AppResult<Uuid> {
    let id = Uuid::new_v4();
    sqlx::query(
        "INSERT INTO messages (id, conversation_id, sender_type, body, is_free, created_at)
         VALUES ($1, $2, 'SYSTEM', $3, true, now())",
    )
    .bind(id)
    .bind(conversation_id)
    .bind(body)
    .execute(db)
    .await?;
    Ok(id)
}
