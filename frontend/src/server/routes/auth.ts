// ====== المصادقة وحسابات المستخدمين — رقم الهاتف فقط ======
import { Ctx, RouteDef, ok, created, json, errors, ApiError } from "@/server/route-types";
import { hashPassword, verifyPassword, assertPasswordStrength, createSession, applySessionCookies, destroySession, revokeOtherSessions, resolveUser, requireUser, switchSessionOrg, listMemberships } from "@/server/core/auth";
import { one, run, all, now, randomUUID } from "@/server/core/db";
import { notify } from "@/server/core/lib";
import { normalizeEgyptPhone } from "@/lib/phone";
import { assertLoginAllowed, recordLoginOutcome } from "@/server/core/login-guard";

// آخر مدخل في X-Forwarded-For هو ما أضافه الوكيل الموثوق (Render) — لا يتحكم فيه العميل
function clientIp(ctx: Ctx): string {
  const xff = (ctx.request.headers.get("x-forwarded-for") || "").split(",").map((s) => s.trim()).filter(Boolean);
  return xff[xff.length - 1] || "local";
}

export const authRoutes: RouteDef[] = [
  {
    method: "POST",
    pattern: "/auth/register",
    handler: async (ctx: Ctx) => {
      const phone = normalizeEgyptPhone(ctx.body?.phone);
      const fullName = String(ctx.body?.full_name || "").trim();
      const userType = String(ctx.body?.user_type || "");
      const password = assertPasswordStrength(ctx.body?.password);
      if (!phone) throw new ApiError(422, "BAD_PHONE", "رقم الهاتف غير صالح — أدخل موبايل مصري مثل 01012345678.");
      if (fullName.length < 3) throw new ApiError(422, "BAD_NAME", "الاسم مطلوب (3 أحرف على الأقل).");
      if (!["WORKER", "EMPLOYER", "SERVICE_PROVIDER"].includes(userType)) {
        throw new ApiError(422, "BAD_TYPE", "نوع الحساب يجب أن يكون WORKER أو EMPLOYER أو SERVICE_PROVIDER.");
      }
      const exists = one(`SELECT id FROM users WHERE phone = ?`, phone);
      if (exists) throw new ApiError(409, "PHONE_TAKEN", "هذا الرقم مسجل بالفعل — سجّل الدخول أو استخدم رقماً آخر.");
      const id = randomUUID();
      const hash = await hashPassword(password);
      run(
        `INSERT INTO users (id, phone, password_hash, full_name, user_type, status, is_demo, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'ACTIVE', 0, ?, ?)`,
        id, phone, hash, fullName, userType, now(), now()
      );
      run(`INSERT INTO user_profiles (user_id) VALUES (?)`, id);
      // حساب عامل: ملف مهني مبدئي — يستكمله من /worker/profile
      if (userType === "WORKER") {
        const spec = one(`SELECT id FROM specialties ORDER BY id LIMIT 1`);
        run(
          `INSERT INTO worker_profiles (user_id, specialty_id, experience_years, availability, accepting_offers, is_demo, created_at, updated_at)
           VALUES (?, ?, 0, 'AVAILABLE', 1, 0, ?, ?)`,
          id, spec.id, now(), now()
        );
      }
      notify(id, "SYSTEM", "مرحباً بك في KHAYT", "كل مهارة تجد فرصتها — استكمل ملفك ليزيد ظهورك في نتائج البحث.");
      const s = createSession(id, null);
      applySessionCookies(ctx, s);
      return created({ user: { id, phone, full_name: fullName, user_type: userType }, csrf_token: s.csrf });
    },
  },
  {
    method: "POST",
    pattern: "/auth/login",
    handler: async (ctx: Ctx) => {
      const phone = normalizeEgyptPhone(ctx.body?.phone);
      const password = String(ctx.body?.password || "");
      if (!phone || !password) throw errors.badRequest("رقم الهاتف وكلمة المرور مطلوبان.");
      // حماية التخمين: تحقق الحدود قبل أي تنفيذ للتحقق (لا يكشف وجود الحساب)
      const ip = clientIp(ctx);
      assertLoginAllowed(phone, ip);
      const user = one<any>(`SELECT * FROM users WHERE phone = ?`, phone);
      if (!user) {
        recordLoginOutcome(phone, ip, false);
        throw new ApiError(401, "BAD_CREDENTIALS", "بيانات الدخول غير صحيحة.");
      }
      if (user.status === "SUSPENDED") throw errors.accountSuspended();
      const valid = await verifyPassword(password, user.password_hash);
      if (!valid) {
        recordLoginOutcome(phone, ip, false);
        throw new ApiError(401, "BAD_CREDENTIALS", "بيانات الدخول غير صحيحة.");
      }
      recordLoginOutcome(phone, ip, true);
      const firstOrg = one<any>(
        `SELECT organization_id FROM organization_members WHERE user_id = ? AND status = 'ACTIVE' ORDER BY created_at ASC LIMIT 1`,
        user.id
      );
      const s = createSession(user.id, firstOrg?.organization_id || null);
      applySessionCookies(ctx, s);
      return ok({ user: { id: user.id, phone: user.phone, full_name: user.full_name, user_type: user.user_type }, csrf_token: s.csrf });
    },
  },
  {
    method: "POST",
    pattern: "/auth/logout",
    handler: (ctx: Ctx) => {
      destroySession(ctx);
      return ok();
    },
  },
  {
    method: "POST",
    pattern: "/auth/change-password",
    handler: async (ctx: Ctx) => {
      // تغيير كلمة المرور للمستخدم المسجّل — يُبقي الجلسة الحالية ويغلق كل الجلسات الأخرى
      const user = requireUser(ctx);
      const current = String(ctx.body?.current_password || "");
      const next = assertPasswordStrength(ctx.body?.new_password);
      const row = one<any>(`SELECT password_hash FROM users WHERE id = ?`, user.id);
      if (!row || !(await verifyPassword(current, row.password_hash))) {
        throw new ApiError(403, "WRONG_PASSWORD", "كلمة المرور الحالية غير صحيحة.");
      }
      if (current === next) {
        throw new ApiError(422, "SAME_PASSWORD", "كلمة المرور الجديدة مطابقة للحالية — اختر كلمة مرور مختلفة.");
      }
      const hash = await hashPassword(next);
      run(`UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?`, hash, now(), user.id);
      // إغلاق كل جلساته الأخرى — الجلسة الحالية فقط تبقى (توكنها محفوظ في الكوكيز)
      revokeOtherSessions(user.id, ctx.cookies["khayt_session"]);
      notify(user.id, "SYSTEM", "تم تغيير كلمة المرور", "تم تحديث كلمة مرورك بنجاح — إن لم تقم بذلك بنفسك فتواصل مع الإدارة فوراً.");
      return ok({ changed: true });
    },
  },
  {
    method: "GET",
    pattern: "/auth/me",
    handler: (ctx: Ctx) => {
      const user = resolveUser(ctx);
      if (!user) return json({ user: null, memberships: [] });
      const memberships = listMemberships(user.id);
      const workerProfile = user.user_type === "WORKER"
        ? one<any>(`SELECT headline, specialty_id, verified, rating_avg, rating_count FROM worker_profiles WHERE user_id = ?`, user.id)
        : null;
      return json({ user, memberships, worker_profile: workerProfile });
    },
  },
  {
    method: "POST",
    pattern: "/auth/switch-org",
    handler: (ctx: Ctx) => {
      const user = requireUser(ctx);
      const orgId = String(ctx.body?.organization_id || "");
      const member = one<any>(
        `SELECT id FROM organization_members WHERE organization_id = ? AND user_id = ? AND status = 'ACTIVE'`,
        orgId, user.id
      );
      if (!member) throw errors.forbidden("أنت لست عضواً في هذه المنشأة.");
      switchSessionOrg(ctx, user.id, orgId);
      return ok({ organization_id: orgId });
    },
  },
];
