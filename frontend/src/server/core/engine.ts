// ====== Message Credit Engine — طبقة المعاينة ======
// المصدر الوحيد لخصم وإضافة رصيد الرسائل (المواصفة 6.1).
// يُطابق حرفياً: الترتيب إلزامي (PACKAGE ثم RESERVE)، مصدر واحد لكل رسالة،
// حد العمال المستهدفين، Idempotency، منع السالب، معاملة ذرية واحدة، سجل تدقيق.
import { one, run, all, tx, now, nowPlusDays, randomUUID } from "./db";
import { ApiError, errors } from "./http";
import { notify, audit } from "./lib";

export interface CreditSourceResult {
  message_id: string;
  credit_source: "PACKAGE" | "RESERVE";
  charged: boolean;
  is_duplicate: boolean;
  previous_message_id?: string;
}

interface SendEmployerMessageInput {
  organizationId: string;
  senderUserId: string;
  workerUserId: string;
  body: string;
  idempotencyKey?: string | null;
  conversationId?: string | null;
  subject?: string | null;
  attachmentUrl?: string | null;
  isDemo?: boolean;
}

// الحد الأقصى للرسائل المرسلة في الدقيقة الواحدة لكل مستخدم (بسيط — منع الرسائل الجماعية)
const RATE_LIMIT_PER_MIN = 30;
const rateWindow: Map<string, number[]> = new Map();

function rateLimit(userKey: string): void {
  const nowMs = Date.now();
  const arr = (rateWindow.get(userKey) || []).filter((t) => nowMs - t < 60_000);
  if (arr.length >= RATE_LIMIT_PER_MIN) {
    throw errors.rateLimited("عدد كبير من الرسائل في دقيقة واحدة — انتظر قليلاً.");
  }
  arr.push(nowMs);
  rateWindow.set(userKey, arr);
  // تنظيف دوري: لا تنمو الخريطة بلا حدود (تسرب ذاكرة)
  if (rateWindow.size > 5000) {
    for (const [k, v] of rateWindow) {
      if (v.every((t) => nowMs - t >= 60_000)) rateWindow.delete(k);
    }
  }
}

/** الإرسال من صاحب العمل إلى عامل — كل الخطوات داخل معاملة واحدة (6.3) */
export function sendEmployerMessage(input: SendEmployerMessageInput): CreditSourceResult {
  rateLimit(`emp:${input.senderUserId}`);

  return tx(() => {
    // 1) Idempotency: لا خصم ولا تكرار لنفس المفتاح (6.4) — مفتاح موسوب بالنطاق: منشأة + مرسل
    if (input.idempotencyKey) {
      const existing = one<any>(
        `SELECT m.id FROM messages m JOIN conversations c ON c.id = m.conversation_id
         WHERE m.idempotency_key = ? AND c.organization_id = ? AND m.sender_user_id = ? AND m.sender_type = 'EMPLOYER'`,
        input.idempotencyKey, input.organizationId, input.senderUserId
      );
      if (existing) {
        return { message_id: existing.id, credit_source: "PACKAGE", charged: false, is_duplicate: true, previous_message_id: existing.id };
      }
    }

    // 2) المحادثة: قائمة أو جديدة
    let conv = input.conversationId
      ? one<any>(`SELECT * FROM conversations WHERE id = ?`, input.conversationId)
      : one<any>(`SELECT * FROM conversations WHERE organization_id = ? AND worker_user_id = ?`, input.organizationId, input.workerUserId);

    if (conv && (conv.organization_id !== input.organizationId)) {
      throw errors.forbidden("المحادثة لا تخص منشأتك.");
    }
    if (conv && conv.worker_user_id !== input.workerUserId) {
      throw errors.badRequest("العامل غير مطابق للمحادثة.");
    }
    if (!conv) {
      if (!input.workerUserId) throw errors.badRequest("يجب تحديد العامل المستهدف.");
      const worker = one<any>(`SELECT id, user_type, status FROM users WHERE id = ?`, input.workerUserId);
      if (!worker || worker.user_type !== "WORKER") throw errors.notFound("العامل غير موجود.");
      if (worker.status !== "ACTIVE") throw errors.forbidden("حساب العامل غير نشط.");
      const workerProfile = one<any>(`SELECT accepting_offers FROM worker_profiles WHERE user_id = ?`, input.workerUserId);
      if (workerProfile && !workerProfile.accepting_offers) {
        throw errors.forbidden("العامل لا يستقبل رسائل جديدة حالياً.");
      }
      // إنشاء المحادثة = بدء التواصل (يخضع لحد العمال المستهدفين أدناه)
      const convId = randomUUID();
      run(
        `INSERT INTO conversations (id, organization_id, worker_user_id, subject, status, last_message_at, created_at)
         VALUES (?, ?, ?, ?, 'ACTIVE', ?, ?)`,
        convId, input.organizationId, input.workerUserId, input.subject || null, now(), now()
      );
      conv = one<any>(`SELECT * FROM conversations WHERE id = ?`, convId);
    }

    // 3) حالات منع الإرسال (5.14)
    if (conv.status === "BLOCKED_BY_WORKER") throw errors.blockedByWorker();
    if (conv.status === "BLOCKED_ADMIN") throw errors.conversationBlocked();
    if (conv.status === "ARCHIVED") {
      run(`UPDATE conversations SET status = 'ACTIVE' WHERE id = ?`, conv.id);
      conv.status = "ACTIVE";
    }

    // 4) الاشتراك الجاري + الاستحقاق
    const sub = one<any>(
      `SELECT s.*, p.name AS plan_name, p.included_messages AS plan_messages
       FROM subscriptions s JOIN message_plans p ON p.id = s.plan_id
       WHERE s.organization_id = ? AND s.status IN ('ACTIVE','TRIAL')
       ORDER BY s.created_at DESC LIMIT 1`,
      input.organizationId
    );
    if (!sub) throw errors.noSubscription();

    let entitlement = one<any>(
      `SELECT * FROM message_entitlements WHERE subscription_id = ?`,
      sub.id
    );

    // انتهاء الدورة: تجديد تلقائي أو انتهاء (5.11)
    if (sub.current_period_end < now()) {
      if (sub.renewal_mode === "AUTO") {
        const renewal = renewSubscriptionInternal(sub.id, "AUTO_RENEWAL", null);
        entitlement = renewal.entitlement;
      } else {
        run(`UPDATE subscriptions SET status = 'EXPIRED', updated_at = ? WHERE id = ?`, now(), sub.id);
        throw errors.noSubscription();
      }
    }

    // 5) حد العمال المستهدفين — عند أول تواصل خلال هذه الدورة (6.2 قيد فريد)
    const reach = one<any>(
      `SELECT id FROM subscription_worker_reach WHERE organization_id = ? AND subscription_id = ? AND worker_id = ?`,
      input.organizationId, entitlement.subscription_id, input.workerUserId
    );
    if (!reach) {
      const reachCount = one<any>(
        `SELECT COUNT(*) AS c FROM subscription_worker_reach WHERE organization_id = ? AND subscription_id = ?`,
        input.organizationId, entitlement.subscription_id
      );
      if (reachCount.c >= entitlement.unique_worker_limit) {
        throw errors.reachLimit();
      }
      run(
        `INSERT OR IGNORE INTO subscription_worker_reach (id, organization_id, subscription_id, worker_id, first_contact_at)
         VALUES (?, ?, ?, ?, ?)`,
        randomUUID(), input.organizationId, entitlement.subscription_id, input.workerUserId, now()
      );
    }

    // 6) تحديد مصدر التمويل: PACKAGE أولاً ثم RESERVE (5.6) — مصدر واحد فقط (5.7)
    let creditSource: "PACKAGE" | "RESERVE";
    const remaining = entitlement.allocated_messages - entitlement.used_messages;
    if (remaining > 0) {
      creditSource = "PACKAGE";
      const bumped = run(
        `UPDATE message_entitlements SET used_messages = used_messages + 1 WHERE id = ? AND used_messages < allocated_messages`,
        entitlement.id
      );
      if (bumped.changes === 0) throw errors.noCredit();
    } else {
      const wallet = one<any>(`SELECT * FROM reserve_wallets WHERE organization_id = ?`, input.organizationId);
      if (!wallet || wallet.balance <= 0) {
        throw errors.noCredit();
      }
      creditSource = "RESERVE";
      const before = wallet.balance;
      const bumped = run(`UPDATE reserve_wallets SET balance = balance - 1, updated_at = ? WHERE id = ? AND balance > 0`, now(), wallet.id);
      if (bumped.changes === 0) throw errors.noCredit();
      const after = before - 1;
      run(
        `INSERT INTO reserve_transactions
         (id, organization_id, transaction_type, quantity, balance_before, balance_after, source, reference_id, idempotency_key, reason, performed_by, created_at)
         VALUES (?, ?, 'DEDUCTION', 1, ?, ?, 'MESSAGE_SEND', NULL, ?, 'خصم رسالة صادرة', ?, ?)`,
        randomUUID(), input.organizationId, before, after,
        input.idempotencyKey || `msg-${randomUUID()}`, input.senderUserId, now()
      );
    }

    // 7) حفظ الرسالة + سجل الاستخدام + التدقيق + الإشعار — كلها ضمن المعاملة
    const messageId = randomUUID();
    run(
      `INSERT INTO messages (id, conversation_id, sender_type, sender_user_id, body, attachment_url, read_at, idempotency_key, is_free, is_demo, created_at)
       VALUES (?, ?, 'EMPLOYER', ?, ?, ?, NULL, ?, 0, ?, ?)`,
      messageId, conv.id, input.senderUserId, input.body, input.attachmentUrl || null,
      input.idempotencyKey || null, input.isDemo ? 1 : 0, now()
    );
    run(
      `INSERT INTO message_usage
       (id, organization_id, conversation_id, message_id, recipient_worker_id, credit_source, quantity, subscription_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      randomUUID(), input.organizationId, conv.id, messageId, input.workerUserId, creditSource, entitlement.subscription_id, now()
    );
    run(`UPDATE conversations SET last_message_at = ? WHERE id = ?`, now(), conv.id);
    audit(input.senderUserId, input.organizationId, "MESSAGE_SENT",
      { entity_type: "message", entity_id: messageId, quantity: 1, credit_source: creditSource,
        balance_after: remaining > 0 ? remaining - 1 : undefined, reason: "إرسال رسالة من صاحب العمل" });
    notify(input.workerUserId, "MESSAGE_RECEIVED", "رسالة جديدة", `وصلك طلب تواصل من صاحب عمل على KHAYT.`, `/worker/messages?c=${conv.id}`);

    return { message_id: messageId, credit_source: creditSource, charged: true, is_duplicate: false };
  });
}

/** رد العامل: مجاني دائماً — لا خصم ولا زيادة ولا أثر على الرصيد (5.8) */
export function sendWorkerMessage(params: {
  conversationId: string; workerUserId: string; body: string; idempotencyKey?: string | null;
}): CreditSourceResult {
  rateLimit(`wrk:${params.workerUserId}`);
  return tx(() => {
    if (params.idempotencyKey) {
      const existing = one<any>(
        `SELECT id FROM messages WHERE idempotency_key = ? AND sender_user_id = ? AND sender_type = 'WORKER'`,
        params.idempotencyKey, params.workerUserId
      );
      if (existing) return { message_id: existing.id, credit_source: "PACKAGE", charged: false, is_duplicate: true, previous_message_id: existing.id };
    }
    const conv = one<any>(`SELECT * FROM conversations WHERE id = ?`, params.conversationId);
    if (!conv) throw errors.notFound("المحادثة غير موجودة.");
    if (conv.worker_user_id !== params.workerUserId) throw errors.forbidden("المحادثة لا تخصك.");
    if (conv.status === "BLOCKED_ADMIN") throw errors.conversationBlocked();
    const messageId = randomUUID();
    run(
      `INSERT INTO messages (id, conversation_id, sender_type, sender_user_id, body, read_at, idempotency_key, is_free, is_demo, created_at)
       VALUES (?, ?, 'WORKER', ?, ?, NULL, ?, 1, 0, ?)`,
      messageId, params.conversationId, params.workerUserId, params.body, params.idempotencyKey || null, now()
    );
    run(`UPDATE conversations SET last_message_at = ? WHERE id = ?`, now(), params.conversationId);
    // إشعار صاحب العمل (مجاني — إشعار نظام آلي)
    notifyOrgOwner(conv.organization_id, "MESSAGE_RECEIVED", "رد جديد من عامل",
      "وصلك رد من عامل على KHAYT — افتح المراسلات.", `/employer/messages?c=${params.conversationId}`);
    return { message_id: messageId, credit_source: "PACKAGE", charged: false, is_duplicate: false };
  });
}

function notifyOrgOwner(orgId: string, type: string, title: string, body: string, link: string): void {
  const owners = all<any>(
    `SELECT user_id FROM organization_members WHERE organization_id = ? AND can_message = 1 AND status = 'ACTIVE'`,
    orgId
  );
  for (const o of owners) notify(o.user_id, type, title, body, link);
}

// ====== لقطة الرصيد (5.13 لوحة مصغرة) ======
export function getBalanceSnapshot(orgId: string) {
  const sub = one<any>(
    `SELECT s.*, p.name AS plan_name, p.code AS plan_code, p.price, p.billing_period, p.included_messages AS plan_messages,
            p.unique_worker_limit AS plan_worker_limit, p.member_limit
     FROM subscriptions s JOIN message_plans p ON p.id = s.plan_id
     WHERE s.organization_id = ? ORDER BY s.created_at DESC LIMIT 1`,
    orgId
  );
  let entitlement: any = null;
  let expired = false;
  if (sub) {
    entitlement = one<any>(`SELECT * FROM message_entitlements WHERE subscription_id = ?`, sub.id);
    if (sub.current_period_end < now() && sub.status !== "EXPIRED") {
      expired = true;
      if (sub.renewal_mode === "AUTO") {
        const renewal = renewSubscriptionInternal(sub.id, "AUTO_RENEWAL", null);
        entitlement = renewal.entitlement;
        Object.assign(sub, { status: "ACTIVE", current_period_start: renewal.period_start, current_period_end: renewal.period_end });
        expired = false;
      } else {
        // نعلّمها منتهة لكن نُظهر اللقطة حتى يقرر التجديد
      }
    }
  }
  const wallet = one<any>(`SELECT balance FROM reserve_wallets WHERE organization_id = ?`, orgId);
  const reachUsed = entitlement
    ? one<any>(`SELECT COUNT(DISTINCT worker_id) AS c FROM subscription_worker_reach WHERE organization_id = ? AND subscription_id = ?`, orgId, entitlement.subscription_id)?.c ?? 0
    : 0;

  return {
    subscription: sub
      ? {
          id: sub.id, plan_name: sub.plan_name, plan_code: sub.plan_code, status: sub.status,
          renewal_mode: sub.renewal_mode,
          current_period_start: sub.current_period_start,
          current_period_end: sub.current_period_end,
          expired,
          price: sub.price, billing_period: sub.billing_period, member_limit: sub.member_limit,
        }
      : null,
    included_messages: entitlement
      ? {
          allocated: entitlement.allocated_messages,
          used: entitlement.used_messages,
          remaining: entitlement.allocated_messages - entitlement.used_messages,
        }
      : { allocated: 0, used: 0, remaining: 0 },
    worker_reach: {
      limit: entitlement?.unique_worker_limit ?? 0,
      used: reachUsed,
    },
    reserve_balance: wallet?.balance ?? 0,
  };
}

// ====== تجديد الاشتراك (5.11) — لا تنتقل المخصصة، يبقى الاحتياطي ======
// معاملة ذرية واحدة: الدورة الجديدة تصفّر الاستحقاق نفسه (subscription_id UNIQUE — لا صف جديد)
export function renewSubscriptionInternal(subscriptionId: string, reason: string, performedBy: string | null) {
  const sub = one<any>(`SELECT * FROM subscriptions WHERE id = ?`, subscriptionId);
  if (!sub) throw errors.notFound("الاشتراك غير موجود.");
  const plan = one<any>(`SELECT * FROM message_plans WHERE id = ?`, sub.plan_id);
  return tx(() => {
    const periodStart = now();
    const periodDays = plan.billing_period === "YEARLY" ? 365 : plan.billing_period === "QUARTERLY" ? 91 : 30;
    const periodEnd = nowPlusDays(periodDays);
    run(
      `UPDATE subscriptions SET status = 'ACTIVE', current_period_start = ?, current_period_end = ?, updated_at = ? WHERE id = ?`,
      periodStart, periodEnd, now(), subscriptionId
    );
    const existing = one<any>(`SELECT * FROM message_entitlements WHERE subscription_id = ?`, subscriptionId);
    let entitlement: any;
    if (existing) {
      run(
        `UPDATE message_entitlements SET allocated_messages = ?, used_messages = 0, unique_worker_limit = ? WHERE subscription_id = ?`,
        plan.included_messages, plan.unique_worker_limit, subscriptionId
      );
      entitlement = one<any>(`SELECT * FROM message_entitlements WHERE subscription_id = ?`, subscriptionId);
    } else {
      const entId = randomUUID();
      run(
        `INSERT INTO message_entitlements (id, subscription_id, organization_id, allocated_messages, used_messages, unique_worker_limit, created_at)
         VALUES (?, ?, ?, ?, 0, ?, ?)`,
        entId, subscriptionId, sub.organization_id, plan.included_messages, plan.unique_worker_limit, now()
      );
      entitlement = one<any>(`SELECT * FROM message_entitlements WHERE id = ?`, entId);
    }
    audit(performedBy, sub.organization_id, "SUBSCRIPTION_RENEWED",
      { entity_type: "subscription", entity_id: subscriptionId, reason, reference_id: entitlement.id });
    return { entitlement, period_start: periodStart, period_end: periodEnd };
  });
}

// ====== تغيير الباقة (5.12) — فترة جديدة، لا منح مزدوج، الاحتياطي محفوظ ======
// تُستدعى فقط عند التفعيل: فوري للباقة المجانية، أو بعد تأكيد الدفع للمدفوعة (6.6)
export function changePlan(orgId: string, newPlanId: string, performedBy: string | null): { subscription_id: string } {
  const plan = one<any>(`SELECT * FROM message_plans WHERE id = ? AND active = 1`, newPlanId);
  if (!plan) throw errors.notFound("الباقة غير متاحة.");
  return tx(() => {
    const oldSub = one<any>(
      `SELECT * FROM subscriptions WHERE organization_id = ? AND status IN ('ACTIVE','TRIAL','PAST_DUE','EXPIRED') ORDER BY created_at DESC LIMIT 1`,
      orgId
    );
    const subId = randomUUID();
    const periodStart = now();
    const periodDays = plan.billing_period === "YEARLY" ? 365 : plan.billing_period === "QUARTERLY" ? 91 : 30;
    run(
      `INSERT INTO subscriptions (id, organization_id, plan_id, status, started_at, current_period_start, current_period_end, renewal_mode, created_at, updated_at)
       VALUES (?, ?, ?, 'ACTIVE', ?, ?, ?, 'MANUAL', ?, ?)`,
      subId, orgId, newPlanId, periodStart, periodStart, nowPlusDays(periodDays), now(), now()
    );
    if (oldSub) {
      run(`UPDATE subscriptions SET status = 'CANCELLED', updated_at = ? WHERE id = ?`, now(), oldSub.id);
    }
    const entId = randomUUID();
    run(
      `INSERT INTO message_entitlements (id, subscription_id, organization_id, allocated_messages, used_messages, unique_worker_limit, created_at)
       VALUES (?, ?, ?, ?, 0, ?, ?)`,
      entId, subId, orgId, plan.included_messages, plan.unique_worker_limit, now()
    );
    audit(performedBy, orgId, "PLAN_CHANGED",
      { entity_type: "subscription", entity_id: subId, reason: `تفعيل باقة ${plan.name}`, reference_id: entId });
    return { subscription_id: subId };
  });
}

export function createInvoiceInternal(
  orgId: string,
  kind: "SUBSCRIPTION" | "RESERVE_PACK",
  action: "PLAN_CHANGE" | "RENEWAL" | "RESERVE_PACK",
  referenceId: string | null,
  description: string,
  amount: number,
  periodStart?: string,
  periodEnd?: string
): string {
  const invId = randomUUID();
  run(
    `INSERT INTO invoices (id, organization_id, kind, action, reference_id, description, amount, currency, status, period_start, period_end, created_at, due_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'EGP', 'PENDING', ?, ?, ?, ?)`,
    invId, orgId, kind, action, referenceId, description, amount, periodStart || null, periodEnd || null, now(), nowPlusDays(3)
  );
  run(
    `INSERT INTO payments (id, invoice_id, method, provider_ref, status, created_at)
     VALUES (?, ?, 'ADMIN_CONFIRMED', NULL, 'PENDING', ?)`,
    randomUUID(), invId, now()
  );
  return invId;
}

// ====== إضافة رصيد احتياطي (بعد تأكيد الدفع فقط — 6.6) ======
export function grantReserve(params: {
  organizationId: string; units: number; transactionType: "PURCHASE" | "GRANT" | "REFUND" | "ADJUSTMENT_ADD" | "EXPIRY";
  source: string; referenceId?: string | null; reason: string; performedBy?: string | null | undefined; idempotencyKey?: string | null;
}): { balance_before: number; balance_after: number } {
  if (params.units <= 0) throw errors.badRequest("عدد الوحدات يجب أن يكون أكبر من صفر.");
  return tx(() => {
    if (params.idempotencyKey) {
      const dup = one<any>(`SELECT id FROM reserve_transactions WHERE idempotency_key = ? AND organization_id = ?`, params.idempotencyKey, params.organizationId);
      if (dup) {
        const w = one<any>(`SELECT balance FROM reserve_wallets WHERE organization_id = ?`, params.organizationId);
        return { balance_before: w?.balance ?? 0, balance_after: w?.balance ?? 0 };
      }
    }
    let wallet = one<any>(`SELECT * FROM reserve_wallets WHERE organization_id = ?`, params.organizationId);
    if (!wallet) {
      run(`INSERT INTO reserve_wallets (id, organization_id, balance, updated_at) VALUES (?, ?, 0, ?)`, randomUUID(), params.organizationId, now());
      wallet = one<any>(`SELECT * FROM reserve_wallets WHERE organization_id = ?`, params.organizationId);
    }
    const before = wallet.balance;
    const after = before + params.units;
    run(`UPDATE reserve_wallets SET balance = ?, updated_at = ? WHERE id = ?`, after, now(), wallet.id);
    run(
      `INSERT INTO reserve_transactions
       (id, organization_id, transaction_type, quantity, balance_before, balance_after, source, reference_id, idempotency_key, reason, performed_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      randomUUID(), params.organizationId, params.transactionType, params.units, before, after,
      params.source, params.referenceId || null, params.idempotencyKey || `rt-${randomUUID()}`,
      params.reason, params.performedBy || null, now()
    );
    audit(params.performedBy || null, params.organizationId, "RESERVE_GRANTED",
      { entity_type: "reserve_wallet", quantity: params.units, balance_before: before, balance_after: after, reason: params.reason, reference_id: params.referenceId || null });
    return { balance_before: before, balance_after: after };
  });
}

// ====== خصم تصحيحي موثق (9.2) — لا يُسمح إلا بصلاحية مستقلة وسبب إلزامي ======
export function deductReserveAdjustment(params: {
  organizationId: string; units: number; reason: string; performedBy: string;
}): { balance_before: number; balance_after: number } {
  if (!params.reason || params.reason.trim().length < 10) {
    throw errors.badRequest("سبب التصحيح إلزامي (10 أحرف على الأقل) للتوثيق.");
  }
  return tx(() => {
    const wallet = one<any>(`SELECT * FROM reserve_wallets WHERE organization_id = ?`, params.organizationId);
    if (!wallet) throw errors.notFound("لا يوجد محفظة احتياطية لهذه المنشأة.");
    if (wallet.balance < params.units) throw errors.badRequest("الرصيد الاحتياطي أقل من الكمية المطلوب خصمها.");
    const before = wallet.balance;
    const after = before - params.units;
    run(`UPDATE reserve_wallets SET balance = ?, updated_at = ? WHERE id = ?`, after, now(), wallet.id);
    run(
      `INSERT INTO reserve_transactions
       (id, organization_id, transaction_type, quantity, balance_before, balance_after, source, reference_id, idempotency_key, reason, performed_by, created_at)
       VALUES (?, ?, 'ADJUSTMENT_SUB', ?, ?, ?, 'ADMIN_ADJUSTMENT', NULL, ?, ?, ?, ?)`,
      randomUUID(), params.organizationId, params.units, before, after,
      `adj-${randomUUID()}`, params.reason, params.performedBy, now()
    );
    audit(params.performedBy, params.organizationId, "RESERVE_ADJUSTED",
      { entity_type: "reserve_wallet", quantity: params.units, balance_before: before, balance_after: after, reason: params.reason });
    return { balance_before: before, balance_after: after };
  });
}

// ====== حد الوظائف النشطة / الطلبيات وفق الباقة (حدين منفصلين عن الرسائل) ======
export function assertPlanLimit(orgId: string, resource: "active_jobs" | "production_orders", attemptedAction: string): void {
  const sub = one<any>(
    `SELECT s.*, p.active_jobs_limit, p.production_orders_limit
     FROM subscriptions s JOIN message_plans p ON p.id = s.plan_id
     WHERE s.organization_id = ? AND s.status IN ('ACTIVE','TRIAL')
     ORDER BY s.created_at DESC LIMIT 1`,
    orgId
  );
  if (!sub) throw errors.noSubscription();
  if (sub.current_period_end < now() && sub.renewal_mode !== "AUTO") {
    throw errors.noSubscription();
  }
  if (resource === "active_jobs") {
    const count = one<any>(
      `SELECT COUNT(*) AS c FROM jobs WHERE organization_id = ? AND status IN ('DRAFT','PUBLISHED','REVIEWING')`,
      orgId
    );
    if (count.c >= sub.active_jobs_limit) {
      throw errors.forbidden(`حد الوظائف النشطة في باقتك (${sub.active_jobs_limit}) مستنفد — ${attemptedAction}`);
    }
  } else {
    const count = one<any>(
      `SELECT COUNT(*) AS c FROM production_orders
       WHERE organization_id = ? AND status IN ('DRAFT','PUBLISHED','RECEIVING_OFFERS','REVIEWING_OFFERS')`,
      orgId
    );
    if (count.c >= sub.production_orders_limit) {
      throw errors.forbidden(`حد طلبيات الإنتاج في باقتك (${sub.production_orders_limit}) مستنفد — ${attemptedAction}`);
    }
  }
}

export { one, run, all, tx, now, nowPlusDays, randomUUID };
