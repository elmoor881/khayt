// ====== المنشآت: إنشاء، عرض عام، أعضاء، تعدد المنشآت (3.5) ======
import { Ctx, RouteDef, json, ok, errors, ApiError, optStr, optInt, pageParams } from "@/server/route-types";
import { one, all, run, now, randomUUID } from "@/server/core/db";
import { requireUser, requireOrgMember, isAdminRole } from "@/server/core/auth";
import { notify, audit } from "@/server/core/lib";

const publicOrg = (o: any) => ({
  id: o.id, name: o.name, org_type: o.org_type, description: o.description, logo_url: o.logo_url,
  governorate: o.governorate, city: o.city, verification_status: o.verification_status,
  profile_level: o.profile_level, rating_avg: o.rating_avg, rating_count: o.rating_count,
  contact_phone: o.public_phone ? o.contact_phone : null, is_demo: !!o.is_demo,
});

export const organizationsRoutes: RouteDef[] = [
  {
    method: "POST",
    pattern: "/organizations",
    handler: (ctx: Ctx) => {
      const user = requireUser(ctx);
      if (user.user_type !== "EMPLOYER" && user.user_type !== "SERVICE_PROVIDER") {
        throw errors.forbidden("إنشاء المنشآات متاح لحسابات أصحاب الأعمال ومقدمي الخدمات.");
      }
      const name = String(ctx.body?.name || "").trim();
      const orgType = String(ctx.body?.org_type || "");
      if (name.length < 3) throw new ApiError(422, "BAD_NAME", "اسم المنشأة مطلوب (3 أحرف على الأقل).");
      if (!["FACTORY", "WORKSHOP", "BRAND", "SERVICE_PROVIDER"].includes(orgType)) {
        throw new ApiError(422, "BAD_ORG_TYPE", "نوع المنشأة غير صالح.");
      }
      // اشتراك Starter (الباقة المجانية) يُنشأ تلقائياً — لا توجد منشأة بلا باقة فعالة (5.14)
      const starter = one<any>(`SELECT * FROM message_plans WHERE code = 'STARTER' AND active = 1`);
      const orgId = randomUUID();
      run(
        `INSERT INTO organizations (id, name, org_type, description, governorate_id, city, address, contact_phone, contact_email, website, status, verification_status, profile_level, is_demo, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', 'PENDING', 'BASIC', 0, ?, ?)`,
        orgId, name, orgType,
        optStr(ctx, "description", 3000), optInt(ctx, "governorate_id", 1, 40), optStr(ctx, "city", 100),
        optStr(ctx, "address", 300), optStr(ctx, "contact_phone", 30), optStr(ctx, "contact_email", 200),
        optStr(ctx, "website", 200), now(), now()
      );
      run(
        `INSERT INTO organization_members (id, organization_id, user_id, role, can_message, status, created_at)
         VALUES (?, ?, ?, 'OWNER', 1, 'ACTIVE', ?)`,
        randomUUID(), orgId, user.id, now()
      );
      // ملف الورشة عند نوع WORKSHOP
      if (orgType === "WORKSHOP") {
        run(`INSERT INTO workshops (id, organization_id, governorate_id, city, is_demo, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?)`,
          randomUUID(), orgId, optInt(ctx, "governorate_id", 1, 40), optStr(ctx, "city", 100), now(), now());
      }
      // الاشتراك المجاني + المحفظة الاحتياطية
      const subId = randomUUID();
      run(
        `INSERT INTO subscriptions (id, organization_id, plan_id, status, started_at, current_period_start, current_period_end, renewal_mode, created_at, updated_at)
         VALUES (?, ?, ?, 'ACTIVE', ?, ?, ?, 'MANUAL', ?, ?)`,
        subId, orgId, starter.id, now(), now(), new Date(Date.now() + 30 * 86400_000).toISOString(), now(), now()
      );
      run(
        `INSERT INTO message_entitlements (id, subscription_id, organization_id, allocated_messages, used_messages, unique_worker_limit, created_at)
         VALUES (?, ?, ?, ?, 0, ?, ?)`,
        randomUUID(), subId, orgId, starter.included_messages, starter.unique_worker_limit, now()
      );
      run(`INSERT INTO reserve_wallets (id, organization_id, balance, updated_at) VALUES (?, ?, 0, ?)`, randomUUID(), orgId, now());
      audit(user.id, orgId, "ORGANIZATION_CREATED", { entity_type: "organization", entity_id: orgId, reason: `إنشاء منشأة ${name}` });
      notify(user.id, "ORGANIZATION", "تم إنشاء المنشأة", `منشأة «${name}» جاهزة — باقة Starter المجانية مفعّلة (${starter.included_messages} رسالة، ${starter.unique_worker_limit} عامل مستهدف).`, `/employer/subscription`);
      return json({ organization: { id: orgId, name, org_type: orgType }, subscription: { plan: "STARTER", included_messages: starter.included_messages } }, 201);
    },
  },
  {
    method: "GET",
    pattern: "/organizations",
    handler: (ctx: Ctx) => {
      const user = requireUser(ctx);
      const memberships = all<any>(
        `SELECT m.id AS member_id, m.role, m.can_message, m.organization_id, o.name, o.org_type, o.status, o.verification_status, o.profile_level
         FROM organization_members m JOIN organizations o ON o.id = m.organization_id
         WHERE m.user_id = ? AND m.status = 'ACTIVE'`,
        user.id
      );
      return json({ memberships, active_org_id: user.active_org_id });
    },
  },
  {
    method: "GET",
    pattern: "/organizations/:id",
    handler: (ctx: Ctx) => {
      const o = one<any>(
        `SELECT o.*, g.name_ar AS governorate FROM organizations o LEFT JOIN governorates g ON g.id = o.governorate_id WHERE o.id = ?`,
        ctx.params.id
      );
      if (!o) throw errors.notFound("المنشأة غير موجودة.");
      const members = one<any>(`SELECT COUNT(*) AS c FROM organization_members WHERE organization_id = ? AND status='ACTIVE'`, ctx.params.id);
      const branches = all<any>(`SELECT id, name, city, is_main FROM organization_branches WHERE organization_id = ?`, ctx.params.id);
      const jobs = ctx.query.get("with_jobs") === "1"
        ? all<any>(`SELECT id, title, status, wage, wage_type, employment_type, city FROM jobs WHERE organization_id = ? AND status = 'PUBLISHED' LIMIT 10`, ctx.params.id)
        : [];
      const workshop = o.org_type === "WORKSHOP"
        ? one<any>(`SELECT * FROM workshops WHERE organization_id = ?`, ctx.params.id)
        : null;
      return json({
        organization: {
          ...publicOrg(o), address: o.address, website: o.website, contact_email: o.contact_email,
          members_count: members.c, branches, jobs, workshop,
        },
      });
    },
  },
  {
    method: "PUT",
    pattern: "/organizations/:id",
    handler: (ctx: Ctx) => {
      const user = requireUser(ctx);
      const member = one<any>(`SELECT role FROM organization_members WHERE organization_id = ? AND user_id = ? AND status='ACTIVE'`, ctx.params.id, user.id);
      if (!member || !isAdminRole(member.role)) throw errors.forbidden("تعديل بيانات المنشأة يتطلب صلاحية مالك أو مدير.");
      const o = one<any>(`SELECT * FROM organizations WHERE id = ?`, ctx.params.id);
      if (!o) throw errors.notFound("المنشأة غير موجودة.");
      run(
        `UPDATE organizations SET name = ?, description = ?, governorate_id = ?, city = ?, address = ?, contact_phone = ?, contact_email = ?, website = ?, updated_at = ? WHERE id = ?`,
        optStr(ctx, "name", 200) ?? o.name,
        optStr(ctx, "description", 3000) ?? o.description,
        optInt(ctx, "governorate_id", 1, 40) ?? o.governorate_id,
        optStr(ctx, "city", 100) ?? o.city,
        optStr(ctx, "address", 300) ?? o.address,
        optStr(ctx, "contact_phone", 30) ?? o.contact_phone,
        optStr(ctx, "contact_email", 200) ?? o.contact_email,
        optStr(ctx, "website", 200) ?? o.website,
        now(), ctx.params.id
      );
      return ok({ updated: true });
    },
  },
  {
    method: "GET",
    pattern: "/organizations/:id/members",
    handler: (ctx: Ctx) => {
      const oc = requireOrgMember(ctx);
      const members = all<any>(
        `SELECT m.id AS member_id, m.role, m.can_message, u.id AS user_id, u.full_name, u.email, u.status
         FROM organization_members m JOIN users u ON u.id = m.user_id
         WHERE m.organization_id = ? AND m.status = 'ACTIVE'
         ORDER BY CASE m.role WHEN 'OWNER' THEN 0 WHEN 'ADMIN' THEN 1 WHEN 'MANAGER' THEN 2 ELSE 3 END`,
        oc.org.id
      );
      return json({ members });
    },
  },
  {
    method: "POST",
    pattern: "/organizations/:id/members",
    handler: (ctx: Ctx) => {
      const user = requireUser(ctx);
      const member = one<any>(`SELECT role FROM organization_members WHERE organization_id = ? AND user_id = ? AND status='ACTIVE'`, ctx.params.id, user.id);
      if (!member || !isAdminRole(member.role)) throw errors.forbidden("إضافة الأعضاء تتطلب صلاحية مالك أو مدير.");
      // حد أعضاء الإدارة وفق الباقة (عنصر من 5.2)
      const sub = one<any>(
        `SELECT p.member_limit FROM subscriptions s JOIN message_plans p ON p.id = s.plan_id
         WHERE s.organization_id = ? AND s.status IN ('ACTIVE','TRIAL') ORDER BY s.created_at DESC LIMIT 1`, ctx.params.id);
      if (!sub) throw errors.noSubscription();
      const count = one<any>(`SELECT COUNT(*) AS c FROM organization_members WHERE organization_id = ? AND status='ACTIVE'`, ctx.params.id);
      if (count.c >= sub.member_limit) {
        throw errors.forbidden(`حد أعضاء المنشأة في باقتك (${sub.member_limit}) مستنفد — رقّ الباقة لإضافة فريق.`);
      }
      const email = String(ctx.body?.email || "").trim().toLowerCase();
      const role = String(ctx.body?.role || "MEMBER");
      if (!["ADMIN", "MANAGER", "MEMBER"].includes(role)) throw new ApiError(422, "BAD_ROLE", "الدور غير صالح (ADMIN/MANAGER/MEMBER).");
      const target = one<any>(`SELECT id, full_name FROM users WHERE email = ?`, email);
      if (!target) throw errors.notFound("لا يوجد مستخدم بهذا البريد — يجب أن يسجل أولاً.");
      const exists = one<any>(`SELECT id FROM organization_members WHERE organization_id = ? AND user_id = ?`, ctx.params.id, target.id);
      if (exists) throw new ApiError(409, "ALREADY_MEMBER", "المستخدم عضو بالفعل في هذه المنشأة.");
      const canMessage = role !== "MEMBER" ? 1 : 0;
      run(
        `INSERT INTO organization_members (id, organization_id, user_id, role, can_message, status, created_at)
         VALUES (?, ?, ?, ?, ?, 'ACTIVE', ?)`,
        randomUUID(), ctx.params.id, target.id, role, canMessage, now()
      );
      audit(user.id, ctx.params.id, "MEMBER_ADDED", { entity_type: "organization_member", entity_id: target.id, reason: `إضافة عضو بدور ${role}` });
      notify(target.id, "ORGANIZATION", "تمت إضافتك إلى منشأة", `أُضفت كعضو (${role}) في منشأة على KHAYT.`);
      return json({ member: { user_id: target.id, full_name: target.full_name, role, can_message: !!canMessage } }, 201);
    },
  },
  {
    method: "DELETE",
    pattern: "/organizations/:id/members/:memberId",
    handler: (ctx: Ctx) => {
      const user = requireUser(ctx);
      const member = one<any>(`SELECT role FROM organization_members WHERE organization_id = ? AND user_id = ? AND status='ACTIVE'`, ctx.params.id, user.id);
      if (!member || member.role !== "OWNER") throw errors.forbidden("إزالة الأعضاء من صلاحيات المالك.");
      const target = one<any>(`SELECT * FROM organization_members WHERE id = ? AND organization_id = ?`, ctx.params.memberId, ctx.params.id);
      if (!target) throw errors.notFound("العضو غير موجود.");
      if (target.role === "OWNER") throw errors.forbidden("لا يمكن إزالة المالك.");
      run(`UPDATE organization_members SET status = 'REMOVED' WHERE id = ?`, ctx.params.memberId);
      return ok({ removed: true });
    },
  },
  {
    // البحث العام عن مصانع/علامات (لصفحة /factories)
    method: "GET",
    pattern: "/factories",
    handler: (ctx: Ctx) => {
      const { page, limit, offset } = pageParams(ctx, 20);
      const rows = all<any>(
        `SELECT o.id, o.name, o.org_type, o.description, o.city, o.profile_level, o.verification_status, o.rating_avg, o.rating_count,
                g.name_ar AS governorate, o.is_demo
         FROM organizations o LEFT JOIN governorates g ON g.id = o.governorate_id
         WHERE o.org_type IN ('FACTORY','BRAND') AND o.status = 'ACTIVE'
         ORDER BY o.verification_status = 'APPROVED' DESC, o.rating_avg DESC
         LIMIT ? OFFSET ?`,
        limit, offset
      );
      const total = one<any>(`SELECT COUNT(*) AS c FROM organizations WHERE org_type IN ('FACTORY','BRAND') AND status='ACTIVE'`);
      return json({ organizations: rows, page, limit, total: total.c });
    },
  },
];
