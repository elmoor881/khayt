// ====== المصادقة وحسابات المستخدمين ======
import { Ctx, RouteDef, ok, created, json, errors, ApiError } from "@/server/route-types";
import { hashPassword, verifyPassword, assertPasswordStrength, createSession, applySessionCookies, destroySession, resolveUser, requireUser, switchSessionOrg, listMemberships } from "@/server/core/auth";
import { one, run, all, now, randomUUID } from "@/server/core/db";
import { notify } from "@/server/core/lib";

export const authRoutes: RouteDef[] = [
  {
    method: "POST",
    pattern: "/auth/register",
    handler: async (ctx: Ctx) => {
      const email = String(ctx.body?.email || "").trim().toLowerCase();
      const fullName = String(ctx.body?.full_name || "").trim();
      const userType = String(ctx.body?.user_type || "");
      const phone = ctx.body?.phone ? String(ctx.body.phone).trim() : null;
      const password = assertPasswordStrength(ctx.body?.password);
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new ApiError(422, "BAD_EMAIL", "البريد الإلكتروني غير صالح.");
      if (fullName.length < 3) throw new ApiError(422, "BAD_NAME", "الاسم مطلوب (3 أحرف على الأقل).");
      if (!["WORKER", "EMPLOYER", "SERVICE_PROVIDER"].includes(userType)) {
        throw new ApiError(422, "BAD_TYPE", "نوع الحساب يجب أن يكون WORKER أو EMPLOYER أو SERVICE_PROVIDER.");
      }
      const exists = one(`SELECT id FROM users WHERE email = ?`, email);
      if (exists) throw new ApiError(409, "EMAIL_TAKEN", "هذا البريد مسجل بالفعل — سجّل الدخول أو استخدم بريداً آخر.");
      const id = randomUUID();
      const hash = await hashPassword(password);
      run(
        `INSERT INTO users (id, email, phone, password_hash, full_name, user_type, status, is_demo, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', 0, ?, ?)`,
        id, email, phone, hash, fullName, userType, now(), now()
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
      return created({ user: { id, email, full_name: fullName, user_type: userType }, csrf_token: s.csrf });
    },
  },
  {
    method: "POST",
    pattern: "/auth/login",
    handler: async (ctx: Ctx) => {
      const email = String(ctx.body?.email || "").trim().toLowerCase();
      const password = String(ctx.body?.password || "");
      if (!email || !password) throw errors.badRequest("البريد وكلمة المرور مطلوبان.");
      const user = one<any>(`SELECT * FROM users WHERE email = ?`, email);
      if (!user) throw new ApiError(401, "BAD_CREDENTIALS", "بيانات الدخول غير صحيحة.");
      if (user.status === "SUSPENDED") throw errors.accountSuspended();
      const valid = await verifyPassword(password, user.password_hash);
      if (!valid) throw new ApiError(401, "BAD_CREDENTIALS", "بيانات الدخول غير صحيحة.");
      const firstOrg = one<any>(
        `SELECT organization_id FROM organization_members WHERE user_id = ? AND status = 'ACTIVE' ORDER BY created_at ASC LIMIT 1`,
        user.id
      );
      const s = createSession(user.id, firstOrg?.organization_id || null);
      applySessionCookies(ctx, s);
      return ok({ user: { id: user.id, email: user.email, full_name: user.full_name, user_type: user.user_type }, csrf_token: s.csrf });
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
