// ====== لوحة الإدارة (القسم التاسع) — 21 قسماً ======
import { Ctx, RouteDef, json, ok, errors, ApiError, optStr, optInt, optNum, optBool, pageParams } from "@/server/route-types";
import { one, all, run, now, randomUUID } from "@/server/core/db";
import { requireAdmin, hashPassword, revokeAllSessions, randomBytesBase } from "@/server/core/auth";
import { grantReserve, deductReserveAdjustment, changePlan, renewSubscriptionInternal, getBalanceSnapshot } from "@/server/core/engine";
import { notify, audit } from "@/server/core/lib";

export const adminRoutes: RouteDef[] = [
  // ====== 1. Dashboard ======
  {
    method: "GET",
    pattern: "/admin/stats",
    handler: () => {
      const counts = one<any>(`
        SELECT
          (SELECT COUNT(*) FROM users WHERE user_type='WORKER') AS workers,
          (SELECT COUNT(*) FROM users WHERE user_type IN ('EMPLOYER','SERVICE_PROVIDER')) AS employers,
          (SELECT COUNT(*) FROM organizations WHERE org_type='FACTORY') AS factories,
          (SELECT COUNT(*) FROM organizations WHERE org_type='WORKSHOP') AS workshops,
          (SELECT COUNT(*) FROM jobs WHERE status IN ('PUBLISHED','REVIEWING')) AS active_jobs,
          (SELECT COUNT(*) FROM production_orders WHERE status NOT IN ('DRAFT','CANCELLED','COMPLETED')) AS active_orders,
          (SELECT COUNT(*) FROM conversations) AS conversations,
          (SELECT COUNT(*) FROM users WHERE created_at > datetime('now','-7 day')) AS new_users_7d,
          (SELECT COUNT(*) FROM moderation_reports WHERE status='OPEN') AS open_complaints,
          (SELECT COUNT(*) FROM organization_verifications WHERE status='PENDING') AS pending_verifications,
          (SELECT COUNT(*) FROM invoices WHERE status='PENDING') AS pending_invoices,
          (SELECT COUNT(*) FROM users WHERE is_demo=1) AS demo_users
      `);
      const messageStats = one<any>(`
        SELECT
          (SELECT COUNT(*) FROM message_usage WHERE credit_source='PACKAGE') AS from_package,
          (SELECT COUNT(*) FROM message_usage WHERE credit_source='RESERVE') AS from_reserve,
          (SELECT COALESCE(SUM(balance),0) FROM reserve_wallets) AS total_reserve_balance,
          (SELECT COUNT(*) FROM subscriptions WHERE status='ACTIVE') AS active_subscriptions
      `);
      const revenue = one<any>(`SELECT COALESCE(SUM(amount),0) AS total FROM invoices WHERE status='PAID'`);
      const recentAudit = all<any>(`SELECT a.action, a.reason, a.created_at, u.full_name AS actor FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id ORDER BY a.created_at DESC LIMIT 12`);
      return json({ counts, message_stats: messageStats, revenue: revenue.total, recent_audit: recentAudit });
    },
  },

  // ====== 2. Users ======
  {
    method: "GET",
    pattern: "/admin/users",
    handler: (ctx: Ctx) => {
      requireAdmin(ctx);
      const { page, limit, offset } = pageParams(ctx, 20);
      const q = ctx.query.get("q");
      const type = ctx.query.get("type");
      const where: string[] = ["1=1"];
      const params: any[] = [];
      if (q) { where.push(`(u.full_name LIKE ? OR u.phone LIKE ?)`); params.push(`%${q}%`, `%${q}%`); }
      if (type) { where.push(`u.user_type = ?`); params.push(type); }
      const rows = all<any>(
        `SELECT u.id, u.phone, u.full_name, u.user_type, u.status, u.is_demo, u.created_at,
                (SELECT COUNT(*) FROM organization_members m WHERE m.user_id = u.id AND m.status='ACTIVE') AS orgs_count
         FROM users u WHERE ${where.join(" AND ")}
         ORDER BY u.created_at DESC LIMIT ? OFFSET ?`,
        ...params, limit, offset
      );
      const total = one<any>(`SELECT COUNT(*) AS c FROM users u WHERE ${where.join(" AND ")}`, ...params);
      return json({ users: rows, page, limit, total: total.c });
    },
  },
  {
    method: "PUT",
    pattern: "/admin/users/:id/status",
    handler: (ctx: Ctx) => {
      const admin = requireAdmin(ctx);
      const status = String(ctx.body?.status || "");
      if (!["ACTIVE", "SUSPENDED"].includes(status)) throw new ApiError(422, "BAD_STATUS", "الحالة ACTIVE أو SUSPENDED.");
      const u = one<any>(`SELECT id FROM users WHERE id = ?`, ctx.params.id);
      if (!u) throw errors.notFound("المستخدم غير موجود.");
      run(`UPDATE users SET status = ?, updated_at = ? WHERE id = ?`, status, now(), ctx.params.id);
      audit(admin.id, null, "USER_STATUS_CHANGED", { entity_type: "user", entity_id: ctx.params.id, reason: optStr(ctx, "reason", 500) || `تغيير حالة إلى ${status}` });
      return ok({ status });
    },
  },
  {
    // استعادة كلمة المرور (نسيت كلمة المرور؟ — الهاتف فقط بلا بريد): الإدارة تولد كلمة مؤقتة تُعرض مرة واحدة
    method: "POST",
    pattern: "/admin/users/:id/reset-password",
    handler: async (ctx: Ctx) => {
      const admin = requireAdmin(ctx);
      const u = one<any>(`SELECT id, phone, full_name, user_type FROM users WHERE id = ?`, ctx.params.id);
      if (!u) throw errors.notFound("المستخدم غير موجود.");
      if (u.user_type === "ADMIN") throw errors.forbidden("لا يمكن إعادة تعيين كلمة مرور حساب إدارة.");
      // كلمة مؤقتة قوية وقابلة للنطق: Khayt-XXXX6
      const code = randomBytesBase(6);
      const tempPassword = `Khayt-${code}`;
      const hash = await hashPassword(tempPassword);
      run(`UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?`, hash, now(), u.id);
      // قوة إعادة الدخول: كل جلساته تُغلق، وقفل التخمين على رقمه يُصفَّر (الهوية أثبتها المشرف)
      revokeAllSessions(u.id);
      run(`DELETE FROM login_attempts WHERE phone = ?`, u.phone);
      notify(u.id, "SYSTEM", "كلمة مرور مؤقتة من الإدارة", "أعادت الإدارة تعيين كلمة مرورك — سيتواصل معك المشرف لتسليمها، ثم غيّرها فوراً من «الأمان».");
      audit(admin.id, null, "USER_PASSWORD_RESET", { entity_type: "user", entity_id: u.id, reason: `إعادة تعيين كلمة مرور — ${u.full_name} (${u.phone})` });
      return json({ temp_password: tempPassword, phone: u.phone, note: "تُعرض مرة واحدة — تواصل مع المستخدم عبر هاتفه ثم اطلب منه تغييرها فوراً من صفحة الأمان." });
    },
  },

  // ====== 3. Workers ======
  {
    method: "GET",
    pattern: "/admin/workers",
    handler: (ctx: Ctx) => {
      requireAdmin(ctx);
      const { page, limit, offset } = pageParams(ctx, 20);
      const q = ctx.query.get("q");
      const rows = all<any>(
        `SELECT u.id, u.full_name, u.phone, u.status, wp.experience_years, wp.rating_avg, wp.rating_count, wp.verified, wp.availability, wp.is_demo,
                sp.name_ar AS specialty, g.name_ar AS governorate, wp.city
         FROM worker_profiles wp
         JOIN users u ON u.id = wp.user_id
         LEFT JOIN specialties sp ON sp.id = wp.specialty_id
         LEFT JOIN governorates g ON g.id = wp.governorate_id
         ${q ? "WHERE u.full_name LIKE ? OR u.phone LIKE ?" : ""}
         ORDER BY wp.verified ASC, wp.rating_avg DESC LIMIT ? OFFSET ?`,
        ...(q ? [`%${q}%`, `%${q}%`] : []), limit, offset
      );
      const total = one<any>(`SELECT COUNT(*) AS c FROM worker_profiles`);
      return json({ workers: rows, page, limit, total: total.c });
    },
  },
  {
    method: "PUT",
    pattern: "/admin/workers/:id/verify",
    handler: (ctx: Ctx) => {
      const admin = requireAdmin(ctx);
      const verified = optBool(ctx, "verified");
      run(`UPDATE worker_profiles SET verified = ?, updated_at = ? WHERE user_id = ?`, verified ? 1 : 0, now(), ctx.params.id);
      audit(admin.id, null, "WORKER_VERIFICATION", { entity_type: "worker", entity_id: ctx.params.id, reason: `توثيق عامل: ${verified ? "موثق" : "إلغاء التوثيق"}` });
      notify(ctx.params.id, "VERIFICATION", verified ? "تم توثيق ملفك" : "أُلغي توثيق ملفك", verified ? "ملفك المهني أصبح موثقاً — ظهور أعلى في نتائج البحث." : "أُلغي توثيق ملفك المهني.");
      return ok({ verified: !!verified });
    },
  },

  // ====== 4+5. Factories + Workshops (تُخدم من organizations مع فلتر النوع) ======
  {
    method: "GET",
    pattern: "/admin/organizations",
    handler: (ctx: Ctx) => {
      requireAdmin(ctx);
      const { page, limit, offset } = pageParams(ctx, 20);
      const type = ctx.query.get("type");
      const q = ctx.query.get("q");
      const where: string[] = ["1=1"];
      const params: any[] = [];
      if (type) { where.push(`o.org_type = ?`); params.push(type); }
      if (q) { where.push(`o.name LIKE ?`); params.push(`%${q}%`); }
      const rows = all<any>(
        `SELECT o.id, o.name, o.org_type, o.status, o.verification_status, o.profile_level, o.rating_avg, o.city, o.is_demo, o.created_at,
                g.name_ar AS governorate,
                (SELECT COUNT(*) FROM organization_members m WHERE m.organization_id = o.id AND m.status='ACTIVE') AS members_count,
                (SELECT COALESCE(balance,0) FROM reserve_wallets w WHERE w.organization_id = o.id) AS reserve_balance
         FROM organizations o LEFT JOIN governorates g ON g.id = o.governorate_id
         WHERE ${where.join(" AND ")}
         ORDER BY o.created_at DESC LIMIT ? OFFSET ?`,
        ...params, limit, offset
      );
      const total = one<any>(`SELECT COUNT(*) AS c FROM organizations o WHERE ${where.join(" AND ")}`, ...params);
      return json({ organizations: rows, page, limit, total: total.c });
    },
  },
  {
    method: "PUT",
    pattern: "/admin/organizations/:id/status",
    handler: (ctx: Ctx) => {
      const admin = requireAdmin(ctx);
      const status = String(ctx.body?.status || "");
      if (!["ACTIVE", "SUSPENDED"].includes(status)) throw new ApiError(422, "BAD_STATUS", "الحالة ACTIVE أو SUSPENDED.");
      run(`UPDATE organizations SET status = ?, updated_at = ? WHERE id = ?`, status, now(), ctx.params.id);
      audit(admin.id, ctx.params.id, "ORG_STATUS_CHANGED", { entity_type: "organization", entity_id: ctx.params.id, reason: optStr(ctx, "reason", 500) || `حالة المنشأة ${status}` });
      return ok({ status });
    },
  },

  // ====== 6. Jobs ======
  {
    method: "GET",
    pattern: "/admin/jobs",
    handler: (ctx: Ctx) => {
      requireAdmin(ctx);
      const { page, limit, offset } = pageParams(ctx, 20);
      const rows = all<any>(
        `SELECT j.id, j.title, j.status, j.views_count, j.applications_count, j.employment_type, j.wage, j.is_demo, j.created_at,
                o.name AS org_name, g.name_ar AS governorate, j.city
         FROM jobs j JOIN organizations o ON o.id = j.organization_id
         LEFT JOIN governorates g ON g.id = j.governorate_id
         ORDER BY j.created_at DESC LIMIT ? OFFSET ?`,
        limit, offset
      );
      const total = one<any>(`SELECT COUNT(*) AS c FROM jobs`);
      return json({ jobs: rows, page, limit, total: total.c });
    },
  },
  {
    method: "PUT",
    pattern: "/admin/jobs/:id/status",
    handler: (ctx: Ctx) => {
      const admin = requireAdmin(ctx);
      const status = String(ctx.body?.status || "");
      if (!["CLOSED", "PUBLISHED"].includes(status)) throw new ApiError(422, "BAD_STATUS", "الإدارة تغلق أو تعيد نشر الوظيفة فقط.");
      run(`UPDATE jobs SET status = ?, closed_at = ?, updated_at = ? WHERE id = ?`, status, status === "CLOSED" ? now() : null, now(), ctx.params.id);
      audit(admin.id, null, "JOB_STATUS_CHANGED", { entity_type: "job", entity_id: ctx.params.id, reason: `إداري: ${status}` });
      return ok({ status });
    },
  },

  // ====== 7. Production Orders ======
  {
    method: "GET",
    pattern: "/admin/orders",
    handler: (ctx: Ctx) => {
      requireAdmin(ctx);
      const { page, limit, offset } = pageParams(ctx, 20);
      const rows = all<any>(
        `SELECT po.id, po.product_type, po.quantity, po.status, po.target_price, po.deadline, po.is_demo, po.created_at,
                o.name AS org_name,
                (SELECT COUNT(*) FROM production_bids b WHERE b.order_id = po.id) AS bids_count
         FROM production_orders po JOIN organizations o ON o.id = po.organization_id
         ORDER BY po.created_at DESC LIMIT ? OFFSET ?`,
        limit, offset
      );
      const total = one<any>(`SELECT COUNT(*) AS c FROM production_orders`);
      return json({ orders: rows, page, limit, total: total.c });
    },
  },
  {
    method: "PUT",
    pattern: "/admin/orders/:id/status",
    handler: (ctx: Ctx) => {
      const admin = requireAdmin(ctx);
      const status = String(ctx.body?.status || "");
      if (!["CANCELLED", "DISPUTED"].includes(status)) throw new ApiError(422, "BAD_STATUS", "الإدارة تلغي الطلبية أو تعلن نزاعاً.");
      run(`UPDATE production_orders SET status = ?, updated_at = ? WHERE id = ?`, status, now(), ctx.params.id);
      audit(admin.id, null, "ORDER_STATUS_CHANGED", { entity_type: "production_order", entity_id: ctx.params.id, reason: optStr(ctx, "reason", 500) || `إداري: ${status}` });
      return ok({ status });
    },
  },

  // ====== 8. Conversations ======
  {
    method: "GET",
    pattern: "/admin/conversations",
    handler: (ctx: Ctx) => {
      requireAdmin(ctx);
      const { page, limit, offset } = pageParams(ctx, 20);
      const rows = all<any>(
        `SELECT c.id, c.status, c.subject, c.last_message_at, c.created_at,
                o.name AS org_name, u.full_name AS worker_name,
                (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) AS messages_count,
                (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id AND m.is_free = 0) AS charged_messages
         FROM conversations c
         JOIN organizations o ON o.id = c.organization_id
         JOIN users u ON u.id = c.worker_user_id
         ORDER BY c.last_message_at DESC LIMIT ? OFFSET ?`,
        limit, offset
      );
      const total = one<any>(`SELECT COUNT(*) AS c FROM conversations`);
      return json({ conversations: rows, page, limit, total: total.c });
    },
  },
  {
    method: "PUT",
    pattern: "/admin/conversations/:id/status",
    handler: (ctx: Ctx) => {
      const admin = requireAdmin(ctx);
      const status = String(ctx.body?.status || "");
      if (!["ACTIVE", "BLOCKED_ADMIN", "ARCHIVED"].includes(status)) throw new ApiError(422, "BAD_STATUS", "الحالة غير صالحة.");
      run(`UPDATE conversations SET status = ? WHERE id = ?`, status, ctx.params.id);
      audit(admin.id, null, "CONVERSATION_STATUS_CHANGED", { entity_type: "conversation", entity_id: ctx.params.id, reason: optStr(ctx, "reason", 500) || `إداري: ${status}` });
      return ok({ status });
    },
  },

  // ====== 9. Subscriptions ======
  {
    method: "GET",
    pattern: "/admin/subscriptions",
    handler: (ctx: Ctx) => {
      requireAdmin(ctx);
      const { page, limit, offset } = pageParams(ctx, 20);
      const rows = all<any>(
        `SELECT s.id, s.status, s.current_period_start, s.current_period_end, s.renewal_mode, s.created_at,
                o.name AS org_name, p.name AS plan_name, p.price,
                (SELECT COALESCE(allocated_messages,0) FROM message_entitlements e WHERE e.subscription_id = s.id) AS allocated,
                (SELECT COALESCE(used_messages,0) FROM message_entitlements e WHERE e.subscription_id = s.id) AS used
         FROM subscriptions s
         JOIN organizations o ON o.id = s.organization_id
         JOIN message_plans p ON p.id = s.plan_id
         ORDER BY s.created_at DESC LIMIT ? OFFSET ?`,
        limit, offset
      );
      const total = one<any>(`SELECT COUNT(*) AS c FROM subscriptions`);
      return json({ subscriptions: rows, page, limit, total: total.c });
    },
  },
  {
    method: "PUT",
    pattern: "/admin/subscriptions/:id",
    handler: (ctx: Ctx) => {
      const admin = requireAdmin(ctx);
      const action = String(ctx.body?.action || "");
      const sub = one<any>(`SELECT * FROM subscriptions WHERE id = ?`, ctx.params.id);
      if (!sub) throw errors.notFound("الاشتراك غير موجود.");
      if (action === "RENEW") {
        renewSubscriptionInternal(sub.id, "ADMIN_RENEWAL", admin.id);
        return ok({ status: "ACTIVE", renewed: true });
      }
      if (action === "CANCEL") {
        run(`UPDATE subscriptions SET status = 'CANCELLED', updated_at = ? WHERE id = ?`, now(), sub.id);
        audit(admin.id, sub.organization_id, "SUBSCRIPTION_CANCELLED", { entity_type: "subscription", entity_id: sub.id, reason: optStr(ctx, "reason", 500) || "إلغاء إداري" });
        return ok({ status: "CANCELLED" });
      }
      throw new ApiError(422, "BAD_ACTION", "الإجراء RENEW أو CANCEL.");
    },
  },

  // ====== 10. Message Plans (9.1) — إنشاء/تعديل/تفعيل/عروض مؤقتة ======
  {
    method: "GET",
    pattern: "/admin/plans",
    handler: () => {
      const plans = all<any>(`SELECT * FROM message_plans ORDER BY price ASC`);
      const packs = all<any>(`SELECT * FROM reserve_packs ORDER BY units ASC`);
      const activeSubs = one<any>(`SELECT COUNT(*) AS c FROM subscriptions s JOIN message_plans p ON p.id = s.plan_id WHERE p.code = ?`);
      return json({ plans, reserve_packs: packs, subscribers_count: activeSubs?.c ?? 0 });
    },
  },
  {
    method: "POST",
    pattern: "/admin/plans",
    handler: (ctx: Ctx) => {
      const admin = requireAdmin(ctx);
      const name = String(ctx.body?.name || "").trim();
      const included = optInt(ctx, "included_messages", 0, 100_000);
      const workers = optInt(ctx, "unique_worker_limit", 0, 100_000);
      const jobs = optInt(ctx, "active_jobs_limit", 0, 100_000);
      const orders = optInt(ctx, "production_orders_limit", 0, 100_000);
      const members = optInt(ctx, "member_limit", 1, 1000);
      const price = optNum(ctx, "price", 0, 100_000);
      if (!name || included === null || workers === null || jobs === null || orders === null || members === null || price === null) {
        throw new ApiError(422, "MISSING_FIELDS", "جميع حقول الباقة إلزامية.");
      }
      const id = randomUUID();
      run(
        `INSERT INTO message_plans (id, code, name, price, billing_period, included_messages, unique_worker_limit, active_jobs_limit,
          production_orders_limit, member_limit, search_features, visibility, reserve_pack_allowed, active, is_default, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'MONTHLY', ?, ?, ?, ?, ?, ?, ?, 1, 1, 0, ?, ?)`,
        id, `CUSTOM-${randomUUID().slice(0, 8)}`, name, price, included, workers, jobs, orders, members,
        optStr(ctx, "search_features", 300), String(optStr(ctx, "visibility", 20) || "PROFESSIONAL").toUpperCase(), now(), now()
      );
      audit(admin.id, null, "PLAN_CREATED", { entity_type: "message_plan", entity_id: id, reason: `باقة ${name}: ${included} رسالة / ${workers} عامل / ${price} ج.م` });
      return json({ plan_id: id }, 201);
    },
  },
  {
    method: "PUT",
    pattern: "/admin/plans/:id",
    handler: (ctx: Ctx) => {
      const admin = requireAdmin(ctx);
      const plan = one<any>(`SELECT * FROM message_plans WHERE id = ?`, ctx.params.id);
      if (!plan) throw errors.notFound("الباقة غير موجودة.");
      run(
        `UPDATE message_plans SET name = ?, price = ?, included_messages = ?, unique_worker_limit = ?, active_jobs_limit = ?,
          production_orders_limit = ?, member_limit = ?, search_features = ?, visibility = ?, promo_price = ?, promo_until = ?, updated_at = ?
        WHERE id = ?`,
        optStr(ctx, "name", 200) ?? plan.name,
        optNum(ctx, "price", 0, 100_000) ?? plan.price,
        optInt(ctx, "included_messages", 0, 100_000) ?? plan.included_messages,
        optInt(ctx, "unique_worker_limit", 0, 100_000) ?? plan.unique_worker_limit,
        optInt(ctx, "active_jobs_limit", 0, 100_000) ?? plan.active_jobs_limit,
        optInt(ctx, "production_orders_limit", 0, 100_000) ?? plan.production_orders_limit,
        optInt(ctx, "member_limit", 1, 1000) ?? plan.member_limit,
        optStr(ctx, "search_features", 300) ?? plan.search_features,
        String(optStr(ctx, "visibility", 20) || plan.visibility).toUpperCase(),
        optNum(ctx, "promo_price", 0, 100_000) ?? plan.promo_price,
        optStr(ctx, "promo_until", 10) ?? plan.promo_until,
        now(), ctx.params.id
      );
      audit(admin.id, null, "PLAN_UPDATED", { entity_type: "message_plan", entity_id: ctx.params.id, reason: `تعديل باقة ${plan.code} — الاشتراكات الحالية تُحترم وفق السياسة (9.1)` });
      return ok({ updated: true });
    },
  },
  {
    method: "PUT",
    pattern: "/admin/plans/:id/toggle",
    handler: (ctx: Ctx) => {
      const admin = requireAdmin(ctx);
      const plan = one<any>(`SELECT * FROM message_plans WHERE id = ?`, ctx.params.id);
      if (!plan) throw errors.notFound("الباقة غير موجودة.");
      const newActive = plan.active ? 0 : 1;
      run(`UPDATE message_plans SET active = ?, updated_at = ? WHERE id = ?`, newActive, now(), ctx.params.id);
      audit(admin.id, null, "PLAN_TOGGLED", { entity_type: "message_plan", entity_id: ctx.params.id, reason: newActive ? "تفعيل باقة" : "تعطيل باقة (للمشتركين الجدد فقط — الحاليون يكملون دورتهم)" });
      return ok({ active: !!newActive });
    },
  },
  {
    method: "PUT",
    pattern: "/admin/reserve-packs/:id",
    handler: (ctx: Ctx) => {
      const admin = requireAdmin(ctx);
      const pack = one<any>(`SELECT * FROM reserve_packs WHERE id = ?`, ctx.params.id);
      if (!pack) throw errors.notFound("الحزمة غير موجودة.");
      run(`UPDATE reserve_packs SET name = ?, units = ?, price = ?, active = ? WHERE id = ?`,
        optStr(ctx, "name", 100) ?? pack.name,
        optInt(ctx, "units", 1, 100_000) ?? pack.units,
        optNum(ctx, "price", 1, 100_000) ?? pack.price,
        optBool(ctx, "active") === null ? pack.active : optBool(ctx, "active") ? 1 : 0,
        ctx.params.id
      );
      audit(admin.id, null, "RESERVE_PACK_UPDATED", { entity_type: "reserve_pack", entity_id: ctx.params.id });
      return ok({ updated: true });
    },
  },

  // ====== 11. Reserve Credits (9.2) ======
  {
    method: "GET",
    pattern: "/admin/credits",
    handler: (ctx: Ctx) => {
      requireAdmin(ctx);
      const { page, limit, offset } = pageParams(ctx, 20);
      const wallets = all<any>(
        `SELECT w.organization_id, w.balance, w.updated_at, o.name AS org_name,
                (SELECT COUNT(*) FROM reserve_transactions rt WHERE rt.organization_id = w.organization_id) AS tx_count
         FROM reserve_wallets w JOIN organizations o ON o.id = w.organization_id
         ORDER BY w.balance DESC LIMIT ? OFFSET ?`,
        limit, offset
      );
      const q = ctx.query.get("org");
      const transactions = all<any>(
        `SELECT rt.*, o.name AS org_name, u.full_name AS performed_by_name
         FROM reserve_transactions rt
         JOIN organizations o ON o.id = rt.organization_id
         LEFT JOIN users u ON u.id = rt.performed_by
         ${q ? "WHERE o.name LIKE ?" : ""}
         ORDER BY rt.created_at DESC LIMIT 100`,
        ...(q ? [`%${q}%`] : [])
      );
      const totals = one<any>(`SELECT COUNT(*) AS orgs, COALESCE(SUM(balance),0) AS balance FROM reserve_wallets`);
      return json({ wallets, transactions, totals });
    },
  },
  {
    // إضافة رصيد تعويضي — صلاحية مستقلة وسبب إلزامي (9.2)
    method: "POST",
    pattern: "/admin/credits/adjust",
    handler: (ctx: Ctx) => {
      const admin = requireAdmin(ctx);
      const orgId = String(ctx.body?.organization_id || "");
      const units = optInt(ctx, "units", 1, 100_000);
      const direction = String(ctx.body?.direction || "ADD");
      const reason = optStr(ctx, "reason", 500);
      if (!orgId || !units) throw new ApiError(422, "MISSING_FIELDS", "المنشأة وعدد الوحدات مطلوبان.");
      if (!reason || reason.length < 10) throw new ApiError(422, "REASON_REQUIRED", "سبب التصحيح إلزامي (10 أحرف على الأقل) — التوثيق إلزامي (9.2).");
      const org = one<any>(`SELECT id, name FROM organizations WHERE id = ?`, orgId);
      if (!org) throw errors.notFound("المنشأة غير موجودة.");
      if (direction === "ADD") {
        const result = grantReserve({ organizationId: orgId, units, transactionType: "ADJUSTMENT_ADD", source: "ADMIN_ADJUSTMENT", reason, performedBy: admin.id });
        return ok({ ...result, direction });
      }
      if (direction === "SUB") {
        const result = deductReserveAdjustment({ organizationId: orgId, units, reason, performedBy: admin.id });
        return ok({ ...result, direction });
      }
      throw new ApiError(422, "BAD_DIRECTION", "الاتجاه ADD أو SUB.");
    },
  },

  // ====== 12. Payments (تأكيد الدفع — 6.6) ======
  {
    method: "GET",
    pattern: "/admin/payments",
    handler: (ctx: Ctx) => {
      requireAdmin(ctx);
      const status = ctx.query.get("status") || "PENDING";
      const rows = all<any>(
        `SELECT p.id, p.method, p.status, p.created_at, p.confirmed_at, p.confirmed_by,
                i.id AS invoice_id, i.kind, i.action, i.description, i.amount, i.status AS invoice_status, i.organization_id,
                o.name AS org_name, u.full_name AS confirmed_by_name
         FROM payments p
         JOIN invoices i ON i.id = p.invoice_id
         JOIN organizations o ON o.id = i.organization_id
         LEFT JOIN users u ON u.id = p.confirmed_by
         ${status !== "ALL" ? "WHERE p.status = ?" : ""}
         ORDER BY p.created_at DESC LIMIT 100`,
        ...(status !== "ALL" ? [status] : [])
      );
      const pendingCount = one<any>(`SELECT COUNT(*) AS c FROM payments WHERE status='PENDING'`);
      return json({ payments: rows, pending_count: pendingCount.c });
    },
  },
  {
    // تأكيد الدفع → تنفيذ الأثر المالي كاملاً (تفعيل الباقة / إضافة الرصيد)
    method: "POST",
    pattern: "/admin/payments/:id/confirm",
    handler: (ctx: Ctx) => {
      const admin = requireAdmin(ctx);
      const payment = one<any>(`SELECT * FROM payments WHERE id = ?`, ctx.params.id);
      if (!payment) throw errors.notFound("الدفع غير موجود.");
      if (payment.status === "CONFIRMED") throw new ApiError(409, "ALREADY_CONFIRMED", "تم تأكيد هذا الدفع مسبقاً — لا إضافة مزدوجة.");
      const invoice = one<any>(`SELECT * FROM invoices WHERE id = ?`, payment.invoice_id);
      if (!invoice || invoice.status !== "PENDING") throw new ApiError(409, "INVOICE_NOT_PENDING", "الفاتورة ليست في حالة انتظار.");

      const orgOwners = all<any>(`SELECT user_id FROM organization_members WHERE organization_id = ? AND can_message = 1`, invoice.organization_id);
      let effectNote = "";

      if (invoice.action === "RESERVE_PACK" && invoice.reference_id) {
        // إضافة الرصيد الاحتياطي بعد التحقق من الدفع (6.6)
        const pack = one<any>(`SELECT * FROM reserve_packs WHERE id = ?`, invoice.reference_id);
        if (!pack) throw errors.notFound("الحزمة غير موجودة.");
        grantReserve({
          organizationId: invoice.organization_id, units: pack.units, transactionType: "PURCHASE",
          source: "INVOICE", referenceId: invoice.id, reason: `تأكيد دفع فاتورة ${invoice.id} — ${pack.name}`,
          performedBy: admin.id, idempotencyKey: `invoice-${invoice.id}`,
        });
        effectNote = `أُضيف ${pack.units} رسالة احتياطية.`;
      } else if (invoice.action === "PLAN_CHANGE" && invoice.reference_id) {
        // تفعيل الباقة الجديدة بعد الدفع — لا تفعيل قبل الدفع (6.6)
        changePlan(invoice.organization_id, invoice.reference_id, admin.id);
        effectNote = "فُعّلت الباقة الجديدة.";
      } else if (invoice.action === "RENEWAL" && invoice.reference_id) {
        renewSubscriptionInternal(invoice.reference_id, "PAYMENT_CONFIRMED", admin.id);
        effectNote = "جُدّدت دورة الاشتراك.";
      }

      run(`UPDATE invoices SET status = 'PAID', paid_at = ? WHERE id = ?`, now(), invoice.id);
      run(`UPDATE payments SET status = 'CONFIRMED', confirmed_by = ?, confirmed_at = ? WHERE id = ?`, admin.id, now(), payment.id);
      audit(admin.id, invoice.organization_id, "PAYMENT_CONFIRMED",
        { entity_type: "invoice", entity_id: invoice.id, quantity: invoice.amount, reason: `تأكيد دفع — ${effectNote}` });
      for (const o of orgOwners) notify(o.user_id, "PAYMENT_CONFIRMED", "تم تأكيد الدفع", `${invoice.description}: ${effectNote}`, "/employer/billing");
      return ok({ confirmed: true, effect: effectNote });
    },
  },
  {
    method: "POST",
    pattern: "/admin/payments/:id/reject",
    handler: (ctx: Ctx) => {
      const admin = requireAdmin(ctx);
      const payment = one<any>(`SELECT * FROM payments WHERE id = ?`, ctx.params.id);
      if (!payment) throw errors.notFound("الدفع غير موجود.");
      if (payment.status === "CONFIRMED") throw new ApiError(409, "ALREADY_CONFIRMED", "لا يمكن رفض دفع مؤكد.");
      const reason = optStr(ctx, "reason", 500) || "رفض إداري";
      run(`UPDATE invoices SET status = 'CANCELLED', paid_at = NULL WHERE id = ?`, payment.invoice_id);
      run(`UPDATE payments SET status = 'FAILED', confirmed_by = ?, confirmed_at = ? WHERE id = ?`, admin.id, now(), payment.id);
      const invoice = one<any>(`SELECT organization_id, description FROM invoices WHERE id = ?`, payment.invoice_id);
      audit(admin.id, invoice?.organization_id || null, "PAYMENT_REJECTED", { entity_type: "invoice", entity_id: payment.invoice_id, reason });
      const orgOwners = all<any>(`SELECT user_id FROM organization_members WHERE organization_id = ? AND can_message = 1`, invoice?.organization_id);
      for (const o of orgOwners) notify(o.user_id, "PAYMENT_REJECTED", "رُفضت الفاتورة", `${invoice?.description} — ${reason}`, "/employer/billing");
      return ok({ rejected: true });
    },
  },

  // ====== 13. Invoices ======
  {
    method: "GET",
    pattern: "/admin/invoices",
    handler: (ctx: Ctx) => {
      requireAdmin(ctx);
      const status = ctx.query.get("status") || "ALL";
      const rows = all<any>(
        `SELECT i.*, o.name AS org_name,
                (SELECT status FROM payments p WHERE p.invoice_id = i.id ORDER BY p.created_at DESC LIMIT 1) AS payment_status
         FROM invoices i JOIN organizations o ON o.id = i.organization_id
         ${status !== "ALL" ? "WHERE i.status = ?" : ""}
         ORDER BY i.created_at DESC LIMIT 100`,
        ...(status !== "ALL" ? [status] : [])
      );
      const totals = one<any>(
        `SELECT COALESCE(SUM(CASE WHEN status='PAID' THEN amount ELSE 0 END),0) AS paid,
                COALESCE(SUM(CASE WHEN status='PENDING' THEN amount ELSE 0 END),0) AS pending FROM invoices`
      );
      return json({ invoices: rows, totals });
    },
  },

  // ====== 14. Complaints (الشكاوى والبلاغات) ======
  {
    method: "GET",
    pattern: "/admin/complaints",
    handler: (ctx: Ctx) => {
      requireAdmin(ctx);
      const status = ctx.query.get("status") || "ALL";
      const rows = all<any>(
        `SELECT r.id, r.target_type, r.target_id, r.reason, r.details, r.status, r.created_at, r.resolved_at,
                u.full_name AS reporter_name
         FROM moderation_reports r JOIN users u ON u.id = r.reporter_user_id
         ${status !== "ALL" ? "WHERE r.status = ?" : ""}
         ORDER BY r.created_at DESC LIMIT 100`,
        ...(status !== "ALL" ? [status] : [])
      );
      return json({ complaints: rows });
    },
  },
  {
    method: "PUT",
    pattern: "/admin/complaints/:id",
    handler: (ctx: Ctx) => {
      const admin = requireAdmin(ctx);
      const rep = one<any>(`SELECT * FROM moderation_reports WHERE id = ?`, ctx.params.id);
      if (!rep) throw errors.notFound("البلاغ غير موجود.");
      const status = String(ctx.body?.status || "");
      if (!["REVIEWING", "RESOLVED", "DISMISSED"].includes(status)) throw new ApiError(422, "BAD_STATUS", "الحالة غير صالحة.");
      run(`UPDATE moderation_reports SET status = ?, resolved_at = ?, resolved_by = ? WHERE id = ?`, status, now(), admin.id, ctx.params.id);
      // حظر المحادثة تلقائياً عند حل بلاغ محادثة بقرار حظر
      if (status === "RESOLVED" && rep.target_type === "CONVERSATION" && ctx.body?.block_conversation) {
        run(`UPDATE conversations SET status = 'BLOCKED_ADMIN' WHERE id = ?`, rep.target_id);
      }
      audit(admin.id, null, "COMPLAINT_HANDLED", { entity_type: "moderation_report", entity_id: ctx.params.id, reason: `معالجة بلاغ: ${status}` });
      return ok({ status });
    },
  },

  // ====== 15. Reviews ======
  {
    method: "GET",
    pattern: "/admin/reviews",
    handler: (ctx: Ctx) => {
      requireAdmin(ctx);
      const rows = all<any>(
        `SELECT r.id, r.direction, r.overall, r.comment, r.status, r.created_at,
                ru.full_name AS reviewer_name, wu.full_name AS worker_name, o.name AS org_name
         FROM reviews r
         LEFT JOIN users ru ON ru.id = r.reviewer_user_id
         LEFT JOIN users wu ON wu.id = r.reviewee_worker_id
         LEFT JOIN organizations o ON o.id = r.reviewee_organization_id
         ORDER BY r.created_at DESC LIMIT 100`
      );
      return json({ reviews: rows });
    },
  },
  {
    method: "PUT",
    pattern: "/admin/reviews/:id",
    handler: (ctx: Ctx) => {
      const admin = requireAdmin(ctx);
      const status = String(ctx.body?.status || "");
      if (!["PUBLISHED", "HIDDEN"].includes(status)) throw new ApiError(422, "BAD_STATUS", "الحالة PUBLISHED أو HIDDEN.");
      const review = one<any>(`SELECT * FROM reviews WHERE id = ?`, ctx.params.id);
      if (!review) throw errors.notFound("التقييم غير موجود.");
      run(`UPDATE reviews SET status = ? WHERE id = ?`, status, ctx.params.id);
      if (review.reviewee_worker_id) run(`UPDATE worker_profiles SET rating_avg = (SELECT AVG(overall) FROM reviews WHERE reviewee_worker_id = ? AND status='PUBLISHED'), rating_count = (SELECT COUNT(*) FROM reviews WHERE reviewee_worker_id = ? AND status='PUBLISHED') WHERE user_id = ?`, review.reviewee_worker_id, review.reviewee_worker_id, review.reviewee_worker_id);
      if (review.reviewee_organization_id) run(`UPDATE organizations SET rating_avg = (SELECT AVG(overall) FROM reviews WHERE reviewee_organization_id = ? AND status='PUBLISHED'), rating_count = (SELECT COUNT(*) FROM reviews WHERE reviewee_organization_id = ? AND status='PUBLISHED') WHERE id = ?`, review.reviewee_organization_id, review.reviewee_organization_id, review.reviewee_organization_id);
      audit(admin.id, null, "REVIEW_STATUS_CHANGED", { entity_type: "review", entity_id: ctx.params.id, reason: `إدارة تقييم: ${status}` });
      return ok({ status });
    },
  },

  // ====== 16. Verification (طلبات التوثيق) ======
  {
    method: "GET",
    pattern: "/admin/verification",
    handler: (ctx: Ctx) => {
      requireAdmin(ctx);
      const status = ctx.query.get("status") || "PENDING";
      const rows = all<any>(
        `SELECT v.id, v.doc_type, v.doc_url, v.notes, v.status, v.created_at, v.reviewed_at,
                o.name AS org_name, o.org_type, u.full_name AS submitted_by_name
         FROM organization_verifications v
         JOIN organizations o ON o.id = v.organization_id
         JOIN users u ON u.id = v.submitted_by
         ${status !== "ALL" ? "WHERE v.status = ?" : ""}
         ORDER BY v.created_at DESC LIMIT 100`,
        ...(status !== "ALL" ? [status] : [])
      );
      return json({ requests: rows });
    },
  },
  {
    method: "PUT",
    pattern: "/admin/verification/:id",
    handler: (ctx: Ctx) => {
      const admin = requireAdmin(ctx);
      const v = one<any>(`SELECT * FROM organization_verifications WHERE id = ?`, ctx.params.id);
      if (!v) throw errors.notFound("طلب التوثيق غير موجود.");
      const status = String(ctx.body?.status || "");
      if (!["APPROVED", "REJECTED"].includes(status)) throw new ApiError(422, "BAD_STATUS", "القرار APPROVED أو REJECTED.");
      run(`UPDATE organization_verifications SET status = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?`, status, admin.id, now(), ctx.params.id);
      if (status === "APPROVED") {
        run(`UPDATE organizations SET verification_status = 'APPROVED', updated_at = ? WHERE id = ?`, now(), v.organization_id);
        if (v.doc_type === "سجل تجاري" || true) run(`UPDATE organizations SET profile_level = CASE WHEN profile_level = 'BASIC' THEN 'PROFESSIONAL' ELSE profile_level END WHERE id = ?`, v.organization_id);
      } else {
        run(`UPDATE organizations SET verification_status = 'REJECTED', updated_at = ? WHERE id = ?`, now(), v.organization_id);
      }
      const owners = all<any>(`SELECT user_id FROM organization_members WHERE organization_id = ? AND role = 'OWNER'`, v.organization_id);
      for (const o of owners) notify(o.user_id, "VERIFICATION", status === "APPROVED" ? "تم توثيق منشأتك" : "طلب التوثيق مرفوض", status === "APPROVED" ? "منشأتك موثقة الآن — ظهور أعلى في نتائج البحث." : `طلب توثيق منشأتك مرفوض — راجع المستندات.`);
      audit(admin.id, v.organization_id, "ORG_VERIFICATION_DECIDED", { entity_type: "organization_verification", entity_id: ctx.params.id, reason: `قرار توثيق: ${status}` });
      return ok({ status });
    },
  },

  // ====== 17. Geographic Management ======
  {
    method: "GET",
    pattern: "/admin/geo",
    handler: () => {
      const governorates = all<any>(
        `SELECT g.id, g.name_ar, g.name_en, (SELECT COUNT(*) FROM cities c WHERE c.governorate_id = g.id) AS cities_count
         FROM governorates g ORDER BY g.id`
      );
      const govId = null;
      const cities = all<any>(`SELECT c.id, c.name_ar, g.name_ar AS governorate, c.governorate_id FROM cities c JOIN governorates g ON g.id = c.governorate_id ORDER BY c.governorate_id, c.id LIMIT 500`);
      return json({ governorates, cities });
    },
  },
  {
    method: "POST",
    pattern: "/admin/geo/governorates",
    handler: (ctx: Ctx) => {
      const admin = requireAdmin(ctx);
      const nameAr = String(ctx.body?.name_ar || "").trim();
      if (!nameAr) throw new ApiError(422, "MISSING_NAME", "اسم المحافظة مطلوب.");
      const dup = one<any>(`SELECT id FROM governorates WHERE name_ar = ?`, nameAr);
      if (dup) throw new ApiError(409, "ALREADY_EXISTS", "المحافظة موجودة.");
      run(`INSERT INTO governorates (name_ar, name_en) VALUES (?, ?)`, nameAr, optStr(ctx, "name_en", 100));
      audit(admin.id, null, "GOV_ADDED", { entity_type: "governorate", reason: `إضافة محافظة ${nameAr}` });
      return json({ created: true }, 201);
    },
  },
  {
    method: "POST",
    pattern: "/admin/geo/cities",
    handler: (ctx: Ctx) => {
      const admin = requireAdmin(ctx);
      const govId = optInt(ctx, "governorate_id", 1, 1000);
      const nameAr = String(ctx.body?.name_ar || "").trim();
      if (!govId || !nameAr) throw new ApiError(422, "MISSING_FIELDS", "المحافظة والمدينة مطلوبان.");
      const gov = one<any>(`SELECT id FROM governorates WHERE id = ?`, govId);
      if (!gov) throw errors.notFound("المحافظة غير موجودة.");
      run(`INSERT INTO cities (governorate_id, name_ar) VALUES (?, ?)`, govId, nameAr);
      audit(admin.id, null, "CITY_ADDED", { entity_type: "city", reason: `إضافة مدينة ${nameAr}` });
      return json({ created: true }, 201);
    },
  },
  {
    method: "DELETE",
    pattern: "/admin/geo/cities/:id",
    handler: (ctx: Ctx) => {
      const admin = requireAdmin(ctx);
      const c = one<any>(`SELECT id FROM cities WHERE id = ?`, ctx.params.id);
      if (!c) throw errors.notFound("المدينة غير موجودة.");
      run(`DELETE FROM cities WHERE id = ?`, ctx.params.id);
      audit(admin.id, null, "CITY_DELETED", { entity_type: "city", entity_id: ctx.params.id });
      return ok({ deleted: true });
    },
  },

  // ====== 18. Notifications (بث عام) ======
  {
    method: "POST",
    pattern: "/admin/notifications",
    handler: (ctx: Ctx) => {
      const admin = requireAdmin(ctx);
      const title = String(ctx.body?.title || "").trim();
      const body = String(ctx.body?.body || "").trim();
      const audience = String(ctx.body?.audience || "ALL");
      if (!title || !body) throw new ApiError(422, "MISSING_FIELDS", "العنوان والنص مطلوبان.");
      let users: any[] = [];
      if (audience === "WORKERS") users = all<any>(`SELECT id FROM users WHERE user_type='WORKER' AND status='ACTIVE'`);
      else if (audience === "EMPLOYERS") users = all<any>(`SELECT id FROM users WHERE user_type IN ('EMPLOYER','SERVICE_PROVIDER') AND status='ACTIVE'`);
      else users = all<any>(`SELECT id FROM users WHERE status='ACTIVE'`);
      for (const u of users) notify(u.id, "ADMIN_BROADCAST", title, body);
      audit(admin.id, null, "NOTIFICATION_BROADCAST", { reason: `بث إلى ${users.length} مستخدم: ${title}` });
      return ok({ sent: users.length });
    },
  },

  // ====== 19. Analytics ======
  {
    method: "GET",
    pattern: "/admin/analytics",
    handler: () => {
      const usersByType = all<any>(`SELECT user_type, COUNT(*) AS count FROM users GROUP BY user_type`);
      const orgsByType = all<any>(`SELECT org_type, COUNT(*) AS count FROM organizations GROUP BY org_type`);
      const jobsByStatus = all<any>(`SELECT status, COUNT(*) AS count FROM jobs GROUP BY status`);
      const ordersByStatus = all<any>(`SELECT status, COUNT(*) AS count FROM production_orders GROUP BY status`);
      const messagesByDay = all<any>(
        `SELECT date(created_at) AS day, COUNT(*) AS charged FROM message_usage
         WHERE created_at > datetime('now', '-14 day') GROUP BY date(created_at) ORDER BY day`
      );
      const usageBySource = all<any>(`SELECT credit_source, COUNT(*) AS count FROM message_usage GROUP BY credit_source`);
      const topSearchedSpecialties = all<any>(
        `SELECT sp.name_ar, COUNT(*) AS workers_count FROM worker_profiles wp JOIN specialties sp ON sp.id = wp.specialty_id GROUP BY sp.name_ar ORDER BY workers_count DESC LIMIT 10`
      );
      const revenueByKind = all<any>(`SELECT kind, COUNT(*) AS count, COALESCE(SUM(amount),0) AS total FROM invoices WHERE status='PAID' GROUP BY kind`);
      return json({
        users_by_type: usersByType, orgs_by_type: orgsByType, jobs_by_status: jobsByStatus,
        orders_by_status: ordersByStatus, messages_by_day: messagesByDay, usage_by_source: usageBySource,
        top_specialties: topSearchedSpecialties, revenue_by_kind: revenueByKind,
      });
    },
  },

  // ====== 20. Audit Logs (6.5) ======
  {
    method: "GET",
    pattern: "/admin/audit",
    handler: (ctx: Ctx) => {
      requireAdmin(ctx);
      const { page, limit, offset } = pageParams(ctx, 50, 200);
      const q = ctx.query.get("q");
      const action = ctx.query.get("action");
      const where: string[] = ["1=1"];
      const params: any[] = [];
      if (action) { where.push(`a.action = ?`); params.push(action); }
      if (q) { where.push(`(a.reason LIKE ? OR a.action LIKE ?)`); params.push(`%${q}%`, `%${q}%`); }
      const rows = all<any>(
        `SELECT a.id, a.action, a.entity_type, a.entity_id, a.quantity, a.balance_before, a.balance_after, a.reason, a.reference_id, a.created_at,
                u.full_name AS actor_name, o.name AS org_name
         FROM audit_logs a
         LEFT JOIN users u ON u.id = a.actor_user_id
         LEFT JOIN organizations o ON o.id = a.organization_id
         WHERE ${where.join(" AND ")}
         ORDER BY a.created_at DESC LIMIT ? OFFSET ?`,
        ...params, limit, offset
      );
      const total = one<any>(`SELECT COUNT(*) AS c FROM audit_logs a WHERE ${where.join(" AND ")}`, ...params);
      return json({ audit_logs: rows, page, limit, total: total.c });
    },
  },

  // Public marketing measurement configuration (IDs only; no visitor data)
  {
    method: "GET",
    pattern: "/public/tracking",
    handler: () => {
      const rows = all<any>("SELECT key, value FROM system_settings").filter((r: any) => String(r.key).startsWith("analytics_"));
      const get = (key: string, fallback = "") => rows.find((r: any) => r.key === key)?.value ?? fallback;
      const enabled = (key: string) => get(key, "false") === "true";
      return json({ google_enabled: enabled("analytics_google_enabled"), google_measurement_id: get("analytics_google_measurement_id"), meta_enabled: enabled("analytics_meta_enabled"), meta_pixel_id: get("analytics_meta_pixel_id"), consent_required: enabled("analytics_consent_required"), track_page_views: get("analytics_track_page_views", "true") === "true" });
    },
  },

  // ====== 21. System Settings ======
  {
    method: "GET",
    pattern: "/admin/settings",
    handler: (ctx: Ctx) => { requireAdmin(ctx); return json({ settings: all<any>(`SELECT key, value, description, updated_at FROM system_settings ORDER BY key`) }); },
  },
  {
    method: "PUT",
    pattern: "/admin/settings/:key",
    handler: (ctx: Ctx) => {
      const admin = requireAdmin(ctx);
      const value = String(ctx.body?.value ?? "");
      if (!value && !["analytics_google_measurement_id", "analytics_meta_pixel_id"].includes(ctx.params.key)) throw new ApiError(422, "MISSING_VALUE", "القيمة مطلوبة.");
      const setting = one<any>(`SELECT * FROM system_settings WHERE key = ?`, ctx.params.key);
      if (!setting) throw errors.notFound("الإعداد غير موجود.");
      // حماية سياسة العمولات: ممنوع تفعيل عمولة (القسم السابع — ثابتة في منطق الأعمال)
      if (setting.key === "commission_policy") {
        throw errors.forbidden("سياسة العمولات ثابتة (لا عمولات أبداً) — غير قابلة للتعديل من الإعدادات.");
      }
      if (setting.key === "search_weights") {
        try { JSON.parse(value); } catch { throw new ApiError(422, "BAD_JSON", "أوزان البحث يجب أن تكون JSON صالحاً."); }
      }
      if (["analytics_google_enabled", "analytics_meta_enabled", "analytics_consent_required", "analytics_track_page_views"].includes(setting.key) && !["true", "false"].includes(value)) {
        throw new ApiError(422, "BAD_ANALYTICS_FLAG", "قيمة إعداد التتبع يجب أن تكون true أو false.");
      }
      if (setting.key === "analytics_google_enabled" && value === "true" && !one<any>("SELECT value FROM system_settings WHERE key = ?", "analytics_google_measurement_id")?.value) throw new ApiError(422, "MISSING_GOOGLE_ID", "أدخل Measurement ID قبل تفعيل Google Analytics.");
      if (setting.key === "analytics_meta_enabled" && value === "true" && !one<any>("SELECT value FROM system_settings WHERE key = ?", "analytics_meta_pixel_id")?.value) throw new ApiError(422, "MISSING_META_ID", "أدخل Pixel ID قبل تفعيل Meta Pixel.");
      if (setting.key === "analytics_google_measurement_id" && value && !/^G-[A-Z0-9-]{1,30}$/i.test(value)) {
        throw new ApiError(422, "BAD_GOOGLE_ID", "معرّف Google Analytics غير صالح؛ يجب أن يبدأ بـ G-.");
      }
      if (setting.key === "analytics_meta_pixel_id" && value && !/^[0-9]{5,24}$/.test(value)) {
        throw new ApiError(422, "BAD_META_ID", "معرّف Meta Pixel يجب أن يتكون من 5 إلى 24 رقماً.");
      }
      run(`UPDATE system_settings SET value = ?, updated_at = ? WHERE key = ?`, value, now(), ctx.params.key);
      audit(admin.id, null, "SETTING_UPDATED", { entity_type: "system_setting", entity_id: ctx.params.key, reason: `تحديث ${ctx.params.key}` });
      return ok({ key: ctx.params.key, value });
    },
  },

  // ====== أدوات إضافية للإدارة ======
  {
    method: "GET",
    pattern: "/admin/organizations/:id/credits",
    handler: (ctx: Ctx) => {
      requireAdmin(ctx);
      const snapshot = getBalanceSnapshot(ctx.params.id);
      const org = one<any>(`SELECT name FROM organizations WHERE id = ?`, ctx.params.id);
      const transactions = all<any>(
        `SELECT * FROM reserve_transactions WHERE organization_id = ? ORDER BY created_at DESC LIMIT 50`,
        ctx.params.id
      );
      return json({ organization: org, balance: snapshot, reserve_transactions: transactions });
    },
  },
  {
    // مسح بيانات العرض التجريبية (مواقعة بالكل كبديل إعادة التهيئة)
    method: "POST",
    pattern: "/admin/reset-demo",
    handler: (ctx: Ctx) => {
      const admin = requireAdmin(ctx);
      if (String(ctx.body?.confirm || "") !== "RESET-DEMO") throw new ApiError(422, "CONFIRM_REQUIRED", "اكتب RESET-DEMO للتأكيد.");
      audit(admin.id, null, "DEMO_RESET_REQUESTED", { reason: "طلب مسح بيانات العرض" });
      return ok({ note: "استخدم سكربت npm run seed:reset على الخادم لإعادة التهيئة الكاملة." });
    },
  },
];
