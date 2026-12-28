// ====== المراسلات (القسم الثامن) — كل الإرسال يمر عبر Message Credit Engine حصراً ======
// الفصل المعماري: وحدة المراسلات لا تلمس الرصيد مباشرة (11) — تطلب من المحرك فقط.
import { Ctx, RouteDef, json, ok, errors, ApiError, optStr, pageParams } from "@/server/route-types";
import { one, all, run, now, randomUUID } from "@/server/core/db";
import { requireUser, requireWorker, requireOrgMember, requireMessagingMember } from "@/server/core/auth";
import { sendEmployerMessage, sendWorkerMessage, getBalanceSnapshot } from "@/server/core/engine";
import { notify, audit } from "@/server/core/lib";

export const messagingRoutes: RouteDef[] = [
  {
    // إنشاء/فتح محادثة مع عامل — يخضع لحد العمال المستهدفين (بدء التواصل)
    method: "POST",
    pattern: "/conversations",
    handler: async (ctx: Ctx) => {
      const oc = requireMessagingMember(ctx);
      const workerId = String(ctx.body?.worker_id || "");
      const w = one<any>(`SELECT id, user_type, status FROM users WHERE id = ?`, workerId);
      if (!w || w.user_type !== "WORKER") throw errors.notFound("الملف غير موجود.");
      if (w.status !== "ACTIVE") throw errors.forbidden("حساب العامل غير نشط.");
      const existing = one<any>(`SELECT * FROM conversations WHERE organization_id = ? AND worker_user_id = ?`, oc.org.id, workerId);
      if (existing) return json({ conversation: { ...existing, already_exists: true } });
      // فحص الحد هنا يتم داخل المحرك عند أول رسالة أيضاً — لكن بدء المحادثة نفسه يحتاج فحصاً مبكراً
      const snap = getBalanceSnapshot(oc.org.id);
      const reach = one<any>(
        `SELECT COUNT(DISTINCT worker_id) AS c FROM subscription_worker_reach WHERE organization_id = ? AND subscription_id = ?`,
        oc.org.id, snap.subscription?.id
      );
      const alreadyReached = one<any>(
        `SELECT id FROM subscription_worker_reach WHERE organization_id = ? AND subscription_id = ? AND worker_id = ?`,
        oc.org.id, snap.subscription?.id, workerId
      );
      if (!alreadyReached && reach.c >= snap.worker_reach.limit) {
        throw errors.reachLimit();
      }
      if (!snap.subscription) throw errors.noSubscription();
      const id = randomUUID();
      run(
        `INSERT INTO conversations (id, organization_id, worker_user_id, subject, status, last_message_at, created_at)
         VALUES (?, ?, ?, ?, 'ACTIVE', ?, ?)`,
        id, oc.org.id, workerId, optStr(ctx, "subject", 200), now(), now()
      );
      const conv = one<any>(`SELECT * FROM conversations WHERE id = ?`, id);
      return json({ conversation: conv }, 201);
    },
  },
  {
    method: "GET",
    pattern: "/conversations",
    handler: (ctx: Ctx) => {
      const user = requireUser(ctx);
      // العامل يرى محادثاته كلها؛ صاحب العمل يرى محادثات منشأته النشطة
      const role = ctx.query.get("role") || (user.user_type === "WORKER" ? "worker" : "employer");
      let rows: any[] = [];
      if (role === "worker") {
        rows = all<any>(
          `SELECT c.*, o.name AS org_name, o.verification_status, u.full_name AS worker_name,
                  (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id AND m.sender_type != 'WORKER' AND m.read_at IS NULL) AS unread_worker
           FROM conversations c JOIN organizations o ON o.id = c.organization_id
           JOIN users u ON u.id = c.worker_user_id
           WHERE c.worker_user_id = ?
           ORDER BY c.last_message_at DESC`,
          user.id
        );
      } else {
        const oc = requireOrgMember(ctx);
        rows = all<any>(
          `SELECT c.*, o.name AS org_name, u.full_name AS worker_name,
                  (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id AND m.sender_type != 'EMPLOYER' AND m.read_at IS NULL) AS unread_employer
           FROM conversations c JOIN organizations o ON o.id = c.organization_id
           JOIN users u ON u.id = c.worker_user_id
           WHERE c.organization_id = ?
           ORDER BY c.last_message_at DESC`,
          oc.org.id
        );
      }
      return json({ conversations: rows, role });
    },
  },
  {
    method: "GET",
    pattern: "/conversations/:id/messages",
    handler: (ctx: Ctx) => {
      const user = requireUser(ctx);
      const conv = one<any>(`SELECT * FROM conversations WHERE id = ?`, ctx.params.id);
      if (!conv) throw errors.notFound("المحادثة غير موجودة.");
      // صلاحية: العامل المعني أو عضو بصلاحية مراسلة/إداري في منشأة المحادثة
      let allowed = false;
      if (conv.worker_user_id === user.id) allowed = true;
      else {
        const m = one<any>(
          `SELECT id, role, can_message FROM organization_members WHERE organization_id = ? AND user_id = ? AND status='ACTIVE'`,
          conv.organization_id, user.id
        );
        if (m && (m.can_message || m.role === "OWNER" || m.role === "ADMIN")) allowed = true;
      }
      if (!allowed && user.user_type !== "ADMIN") throw errors.forbidden("المحادثة لا تخصك.");
      const after = ctx.query.get("after");
      // استرجاع الرسائل الفائتة بعد وقت معين (8.3) + ترتيب الخادم
      const rows = after
        ? all<any>(
            `SELECT id, conversation_id, sender_type, sender_user_id, body, attachment_url, read_at, is_free, created_at
             FROM messages WHERE conversation_id = ? AND created_at > ? ORDER BY created_at ASC LIMIT 200`,
            ctx.params.id, after
          )
        : all<any>(
            `SELECT id, conversation_id, sender_type, sender_user_id, body, attachment_url, read_at, is_free, created_at
             FROM messages WHERE conversation_id = ? ORDER BY created_at ASC LIMIT 200`,
            ctx.params.id
          );
      // وسم الرسائل الواردة بالمقروءة
      const viewerIsWorker = conv.worker_user_id === user.id;
      run(
        `UPDATE messages SET read_at = ? WHERE conversation_id = ? AND read_at IS NULL AND ${
          viewerIsWorker ? "sender_type != 'WORKER'" : "sender_type = 'WORKER'"
        }`,
        now(), ctx.params.id
      );
      return json({ messages: rows, conversation: { ...conv, viewer_side: viewerIsWorker ? "worker" : "employer" } });
    },
  },
  {
    // إرسال الرسالة — المصدر الوحيد للمحاسبة: Message Credit Engine
    method: "POST",
    pattern: "/messages",
    handler: (ctx: Ctx) => {
      const user = requireUser(ctx);
      const body = String(ctx.body?.body || "").trim();
      if (!body) throw new ApiError(422, "EMPTY_BODY", "نص الرسالة مطلوب.");
      if (body.length > 4000) throw new ApiError(422, "TOO_LONG", "الرسالة أطول من 4000 حرف.");
      const idempotencyKey = ctx.body?.idempotency_key ? String(ctx.body.idempotency_key).slice(0, 100) : null;
      const attachmentUrl = optStr(ctx, "attachment_url", 500);

      const conversationId = ctx.body?.conversation_id ? String(ctx.body.conversation_id) : null;
      const workerId = ctx.body?.worker_id ? String(ctx.body.worker_id) : null;

      // مسار العامل: الرد على محادثته — مجاني حصراً (5.8)
      if (user.user_type === "WORKER" && conversationId) {
        const result = sendWorkerMessage({ conversationId, workerUserId: user.id, body, idempotencyKey });
        return json({ ...result, charged: false, credit_source: null }, 201);
      }

      // مسار صاحب العمل: يمر عبر المحرك (خصم PACKAGE ثم RESERVE)
      const oc = requireMessagingMember(ctx);
      const workerTarget = workerId
        || one<any>(`SELECT worker_user_id FROM conversations WHERE id = ?`, conversationId || "")?.worker_user_id;
      if (!workerTarget) throw errors.badRequest("يجب تحديد المحادثة أو العامل المستهدف.");
      if (conversationId) {
        const conv = one<any>(`SELECT * FROM conversations WHERE id = ?`, conversationId);
        if (!conv) throw errors.notFound("المحادثة غير موجودة.");
        if (conv.organization_id !== oc.org.id) throw errors.forbidden("المحادثة لا تخص منشأتك.");
        if (conv.worker_user_id !== workerTarget) throw errors.badRequest("تعارض بين المحادثة والعامل المستهدف.");
      }
      const result = sendEmployerMessage({
        organizationId: oc.org.id,
        senderUserId: user.id,
        workerUserId: workerTarget,
        body,
        idempotencyKey,
        conversationId,
        attachmentUrl,
      });
      // لقطة الرصيد بعد الإرسال — تُعرض في الواجهة فوراً (5.13)
      const snapshot = getBalanceSnapshot(oc.org.id);
      return json({
        ...result,
        balance: snapshot,
      }, 201);
    },
  },
  {
    method: "POST",
    pattern: "/conversations/:id/archive",
    handler: (ctx: Ctx) => {
      const user = requireUser(ctx);
      const conv = one<any>(`SELECT * FROM conversations WHERE id = ?`, ctx.params.id);
      if (!conv) throw errors.notFound("المحادثة غير موجودة.");
      const isWorker = conv.worker_user_id === user.id;
      const m = isWorker ? { id: "1" } : one<any>(`SELECT id FROM organization_members WHERE organization_id = ? AND user_id = ? AND status='ACTIVE'`, conv.organization_id, user.id);
      if (!m) throw errors.forbidden("المحادثة لا تخصك.");
      run(`UPDATE conversations SET status = 'ARCHIVED' WHERE id = ?`, ctx.params.id);
      return ok({ archived: true });
    },
  },
  {
    // حظر العامل لصاحب العمل (8.1 حظر وإبلاغ)
    method: "POST",
    pattern: "/conversations/:id/block",
    handler: (ctx: Ctx) => {
      const worker = requireWorker(ctx);
      const conv = one<any>(`SELECT * FROM conversations WHERE id = ? AND worker_user_id = ?`, ctx.params.id, worker.id);
      if (!conv) throw errors.notFound("المحادثة غير موجودة.");
      run(`UPDATE conversations SET status = 'BLOCKED_BY_WORKER' WHERE id = ?`, ctx.params.id);
      return ok({ blocked: true });
    },
  },
  {
    method: "POST",
    pattern: "/conversations/:id/report",
    handler: (ctx: Ctx) => {
      const user = requireUser(ctx);
      const conv = one<any>(`SELECT * FROM conversations WHERE id = ?`, ctx.params.id);
      if (!conv) throw errors.notFound("المحادثة غير موجودة.");
      const reason = String(ctx.body?.reason || "").trim();
      if (reason.length < 5) throw new ApiError(422, "BAD_REASON", "سبب الإبلاغ مطلوب.");
      run(
        `INSERT INTO moderation_reports (id, reporter_user_id, target_type, target_id, conversation_id, reason, details, status, created_at)
         VALUES (?, ?, 'CONVERSATION', ?, ?, ?, ?, 'OPEN', ?)`,
        randomUUID(), user.id, ctx.params.id, ctx.params.id, reason.slice(0, 200), optStr(ctx, "details", 2000), now()
      );
      return ok({ reported: true });
    },
  },
  {
    // قناة الدعم (تواصل معنا) — تصل لفريق الإشراف في قسم Complaints
    method: "POST",
    pattern: "/support/messages",
    handler: (ctx: Ctx) => {
      const user = requireUser(ctx);
      const reason = String(ctx.body?.reason || "").trim();
      const details = ctx.body?.details ? String(ctx.body.details).slice(0, 2000) : null;
      if (reason.length < 5) throw new ApiError(422, "BAD_REASON", "الموضوع مطلوب (5 أحرف على الأقل).");
      run(
        `INSERT INTO moderation_reports (id, reporter_user_id, target_type, target_id, conversation_id, reason, details, status, created_at)
         VALUES (?, ?, 'USER', ?, NULL, ?, ?, 'OPEN', ?)`,
        randomUUID(), user.id, user.id, `رسالة دعم: ${reason.slice(0, 200)}`, details, now()
      );
      return ok({ received: true });
    },
  },
  {
    // لوحة رصيد الرسائل (5.13)
    method: "GET",
    pattern: "/employer/message-balance",
    handler: (ctx: Ctx) => {
      const oc = requireOrgMember(ctx);
      const snapshot = getBalanceSnapshot(oc.org.id);
      return json({ ...snapshot, organization: { id: oc.org.id, name: oc.org.name } });
    },
  },
  {
    // سجل الاستهلاك والخصومات (5.13 + 6.5)
    method: "GET",
    pattern: "/employer/message-usage",
    handler: (ctx: Ctx) => {
      const oc = requireOrgMember(ctx);
      const { page, limit, offset } = pageParams(ctx, 30);
      const from = ctx.query.get("from");
      const usage = all<any>(
        `SELECT mu.id, mu.credit_source, mu.quantity, mu.created_at, mu.conversation_id, mu.recipient_worker_id,
                u.full_name AS worker_name, m.body AS message_preview
         FROM message_usage mu
         LEFT JOIN users u ON u.id = mu.recipient_worker_id
         LEFT JOIN messages m ON m.id = mu.message_id
         WHERE mu.organization_id = ?
         ORDER BY mu.created_at DESC
         LIMIT ? OFFSET ?`,
        oc.org.id, limit, offset
      );
      const reserveTx = all<any>(
        `SELECT id, transaction_type, quantity, balance_before, balance_after, source, reason, created_at
         FROM reserve_transactions WHERE organization_id = ?
         ORDER BY created_at DESC LIMIT 50`,
        oc.org.id
      );
      const summary = one<any>(
        `SELECT
          (SELECT COUNT(*) FROM message_usage WHERE organization_id = ?) AS total_charged,
          (SELECT COUNT(*) FROM message_usage WHERE organization_id = ? AND credit_source = 'PACKAGE') AS from_package,
          (SELECT COUNT(*) FROM message_usage WHERE organization_id = ? AND credit_source = 'RESERVE') AS from_reserve`,
        oc.org.id, oc.org.id, oc.org.id
      );
      const snapshot = getBalanceSnapshot(oc.org.id);
      return json({ usage, reserve_transactions: reserveTx, summary, balance: snapshot, page, limit });
    },
  },
];
