// ====== الوظائف (4.1): دورة Draft→Published→Applications→Reviewing→Accepted→Closed ======
import { Ctx, RouteDef, json, ok, errors, ApiError, optStr, optInt, optNum, pageParams } from "@/server/route-types";
import { one, all, run, now, randomUUID } from "@/server/core/db";
import { createHash } from "node:crypto";
import { requireUser, requireWorker, requireOrgMember, requireOrgEditor, isAdminRole } from "@/server/core/auth";
import { assertPlanLimit } from "@/server/core/engine";
import { notify, audit, listEnum } from "@/server/core/lib";

const EMPLOYMENT_TYPES = ["FULL_TIME", "PART_TIME", "DAILY", "PIECE", "TEMPORARY", "SEASONAL"];
const EMPLOYMENT_AR: Record<string, string> = {
  FULL_TIME: "دوام كامل", PART_TIME: "دوام جزئي", DAILY: "يومية", PIECE: "بالقطعة", TEMPORARY: "عمل مؤقت", SEASONAL: "عمل موسمي",
};

const jobCard = (j: any) => ({
  id: j.id, title: j.title, employment_type: j.employment_type, employment_type_ar: EMPLOYMENT_AR[j.employment_type] || j.employment_type,
  headcount: j.headcount, wage: j.wage, wage_type: j.wage_type, hours_per_day: j.hours_per_day, start_date: j.start_date,
  experience_required: j.experience_required, skills: listEnum(j.skills), status: j.status, views_count: j.views_count,
  applications_count: j.applications_count, is_demo: !!j.is_demo,
  organization: { id: j.organization_id, name: j.org_name, verification_status: j.org_verification, profile_level: j.org_level },
  location: { governorate: j.governorate, city: j.city },
});

export const jobsRoutes: RouteDef[] = [
  {
    method: "POST",
    pattern: "/jobs",
    handler: (ctx: Ctx) => {
      const oc = requireOrgMember(ctx);
      if (!isAdminRole(oc.member.role) && !oc.member.can_message) {
        throw errors.forbidden("نشر الوظائف يتطلب صلاحية إدارية أو إدارية تنفيذية في المنشأة.");
      }
      assertPlanLimit(oc.org.id, "active_jobs", "أغلق وظيفة قائمة أو رقّ الباقة.");
      const title = String(ctx.body?.title || "").trim();
      const employmentType = String(ctx.body?.employment_type || "");
      if (title.length < 5) throw new ApiError(422, "BAD_TITLE", "المسمى الوظيفي مطلوب (5 أحرف على الأقل).");
      if (!EMPLOYMENT_TYPES.includes(employmentType)) throw new ApiError(422, "BAD_EMPLOYMENT_TYPE", "نوع الدوام غير صالح.");
      const skills = Array.isArray(ctx.body?.skills) ? ctx.body.skills.map((s: any) => String(s).trim()).filter(Boolean).join(",") : null;
      const specId = optInt(ctx, "specialty_id", 1, 9999);
      const conditions = optStr(ctx, "conditions", 2000);
      const id = randomUUID();
      const status = ctx.body?.status === "PUBLISHED" ? "PUBLISHED" : "DRAFT";
      run(
        `INSERT INTO jobs (id, organization_id, title, specialty_id, skills, employment_type, headcount, governorate_id, city,
          experience_required, wage, wage_type, hours_per_day, start_date, conditions, status, views_count, applications_count, is_demo, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?)`,
        id, oc.org.id, title, specId, skills, employmentType,
        optInt(ctx, "headcount", 1, 1000) ?? 1,
        optInt(ctx, "governorate_id", 1, 40), optStr(ctx, "city", 100),
        optInt(ctx, "experience_required", 0, 50) ?? 0,
        optNum(ctx, "wage", 0, 10_000_000), optStr(ctx, "wage_type", 20),
        optNum(ctx, "hours_per_day", 0, 24), optStr(ctx, "start_date", 10),
        conditions,
        status, now(), now()
      );
      if (Array.isArray(ctx.body?.requirements)) {
        for (const r of ctx.body.requirements.slice(0, 15)) {
          const s = String(r || "").trim();
          if (s) run(`INSERT INTO job_requirements (job_id, requirement) VALUES (?, ?)`, id, s.slice(0, 300));
        }
      }
      audit(oc.member.user_id || null, oc.org.id, "JOB_CREATED", { entity_type: "job", entity_id: id, reason: `نشر وظيفة: ${title}` });
      return json({ job: { id, status } }, 201);
    },
  },
  {
    method: "GET",
    pattern: "/jobs",
    handler: (ctx: Ctx) => {
      const { page, limit, offset } = pageParams(ctx, 20);
      const status = ctx.query.get("status") || "PUBLISHED";
      // حالات العرض للعامة — المسودات تظهر ضمن وظائف المنشأة فقط
      const PUBLIC_JOB_STATUSES = ["PUBLISHED", "REVIEWING", "ACCEPTED"];
      if (status !== "ALL" && !PUBLIC_JOB_STATUSES.includes(status)) {
        throw new ApiError(422, "BAD_STATUS", "حالة الوظيفة غير متاحة للعرض العام — استخدم قائمة وظائف منشأتك.");
      }
      const gov = ctx.query.get("governorate");
      const etype = ctx.query.get("employment_type");
      const q = ctx.query.get("q");
      const specialty = ctx.query.get("specialty");
      const where: string[] = [`j.status IN ('PUBLISHED','REVIEWING','ACCEPTED')`];
      const params: any[] = [];
      if (status !== "ALL") { where[0] = `j.status = ?`; params.unshift(status); }
      if (gov) { where.push(`j.governorate_id = ?`); params.push(Number(gov)); }
      if (etype) { where.push(`j.employment_type = ?`); params.push(etype); }
      if (specialty) { where.push(`j.specialty_id = ?`); params.push(Number(specialty)); }
      if (q) { where.push(`(j.title LIKE ? OR j.skills LIKE ?)`); params.push(`%${q}%`, `%${q}%`); }
      const rows = all<any>(
        `SELECT j.*, o.name AS org_name, o.verification_status AS org_verification, o.profile_level AS org_level, g.name_ar AS governorate
         FROM jobs j JOIN organizations o ON o.id = j.organization_id
         LEFT JOIN governorates g ON g.id = j.governorate_id
         WHERE ${where.join(" AND ")}
         ORDER BY o.profile_level DESC, j.created_at DESC
         LIMIT ? OFFSET ?`,
        ...params, limit, offset
      );
      const total = one<any>(
        `SELECT COUNT(*) AS c FROM jobs j WHERE ${where.join(" AND ")}`,
        ...params
      );
      return json({ jobs: rows.map(jobCard), page, limit, total: total.c });
    },
  },
  {
    method: "GET",
    pattern: "/jobs/:id",
    handler: (ctx: Ctx) => {
      const j = one<any>(
        `SELECT j.*, o.name AS org_name, o.description AS org_description, o.verification_status AS org_verification, o.profile_level AS org_level,
                g.name_ar AS governorate, sp.name_ar AS specialty_name
         FROM jobs j JOIN organizations o ON o.id = j.organization_id
         LEFT JOIN governorates g ON g.id = j.governorate_id
         LEFT JOIN specialties sp ON sp.id = j.specialty_id
         WHERE j.id = ?`,
        ctx.params.id
      );
      if (!j) throw errors.notFound("الوظيفة غير موجودة.");
      // المسودات: أصحاب المنشأة فقط — لا تُكشف للزوار
      if (j.status === "DRAFT") {
        const viewer = ctx.cookies["khayt_session"] ? one<any>(`SELECT u.id, u.user_type FROM user_sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`, requireHash(ctx)) : null;
        const viewerOrgs = viewer ? all<any>(`SELECT organization_id FROM organization_members WHERE user_id = ? AND status='ACTIVE'`, viewer.id).map((r: any) => r.organization_id) : [];
        if (!viewer || (!viewerOrgs.includes(j.organization_id) && viewer.user_type !== "ADMIN")) {
          throw errors.notFound("الوظيفة غير موجودة.");
        }
      } else {
        run(`UPDATE jobs SET views_count = views_count + 1 WHERE id = ? AND status IN ('PUBLISHED','REVIEWING','ACCEPTED')`, ctx.params.id);
      }
      const requirements = all<any>(`SELECT requirement FROM job_requirements WHERE job_id = ?`, ctx.params.id);
      const myApplication = ctx.cookies["khayt_session"]
        ? ((): any => {
            const user = one<any>(
              `SELECT u.id FROM user_sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`,
              requireHash(ctx)
            );
            if (!user) return null;
            return one<any>(`SELECT id, status, created_at FROM job_applications WHERE job_id = ? AND worker_user_id = ?`, ctx.params.id, user.id) || null;
          })()
        : null;
      return json({
        job: {
          ...jobCard(j), created_at: j.created_at, conditions: j.conditions, specialty: j.specialty_name,
          org_description: j.org_description, requirements: requirements.map((r: any) => r.requirement),
          my_application: myApplication,
        },
      });
    },
  },
  {
    method: "PUT",
    pattern: "/jobs/:id",
    handler: (ctx: Ctx) => {
      const oc = requireOrgEditor(ctx);
      const j = one<any>(`SELECT * FROM jobs WHERE id = ?`, ctx.params.id);
      if (!j) throw errors.notFound("الوظيفة غير موجودة.");
      if (j.organization_id !== oc.org.id) throw errors.forbidden("الوظيفة ليست ضمن منشأتك.");
      if (["ACCEPTED", "CLOSED"].includes(j.status)) throw errors.forbidden("لا يمكن تعديل وظيفة مغلقة أو مقبولة.");
      const skills = Array.isArray(ctx.body?.skills) ? ctx.body.skills.map((s: any) => String(s).trim()).filter(Boolean).join(",") : j.skills;
      run(
        `UPDATE jobs SET title = ?, specialty_id = ?, skills = ?, employment_type = ?, headcount = ?, governorate_id = ?, city = ?,
          experience_required = ?, wage = ?, wage_type = ?, hours_per_day = ?, start_date = ?, conditions = ?, updated_at = ?
        WHERE id = ?`,
        optStr(ctx, "title", 200) ?? j.title,
        optInt(ctx, "specialty_id", 1, 9999) ?? j.specialty_id,
        skills,
        optStr(ctx, "employment_type", 20) ?? j.employment_type,
        optInt(ctx, "headcount", 1, 1000) ?? j.headcount,
        optInt(ctx, "governorate_id", 1, 40) ?? j.governorate_id,
        optStr(ctx, "city", 100) ?? j.city,
        optInt(ctx, "experience_required", 0, 50) ?? j.experience_required,
        optNum(ctx, "wage", 0, 10_000_000) ?? j.wage,
        optStr(ctx, "wage_type", 20) ?? j.wage_type,
        optNum(ctx, "hours_per_day", 0, 24) ?? j.hours_per_day,
        optStr(ctx, "start_date", 10) ?? j.start_date,
        optStr(ctx, "conditions", 2000) ?? j.conditions,
        now(), ctx.params.id
      );
      return ok({ updated: true });
    },
  },
  {
    method: "POST",
    pattern: "/jobs/:id/publish",
    handler: (ctx: Ctx) => {
      const oc = requireOrgEditor(ctx);
      const j = one<any>(`SELECT * FROM jobs WHERE id = ?`, ctx.params.id);
      if (!j) throw errors.notFound("الوظيفة غير موجودة.");
      if (j.organization_id !== oc.org.id) throw errors.forbidden("الوظيفة ليست ضمن منشأتك.");
      if (j.status !== "DRAFT") throw errors.forbidden("النشر متاح من حالة المسودة فقط.");
      assertPlanLimit(oc.org.id, "active_jobs", "هذه الوظيفة إضافية على حد الباقة.");
      run(`UPDATE jobs SET status = 'PUBLISHED', updated_at = ? WHERE id = ?`, now(), ctx.params.id);
      return ok({ status: "PUBLISHED" });
    },
  },
  {
    method: "POST",
    pattern: "/jobs/:id/close",
    handler: (ctx: Ctx) => {
      const oc = requireOrgEditor(ctx);
      const j = one<any>(`SELECT * FROM jobs WHERE id = ?`, ctx.params.id);
      if (!j || j.organization_id !== oc.org.id) throw errors.notFound("الوظيفة غير موجودة ضمن منشأتك.");
      run(`UPDATE jobs SET status = 'CLOSED', closed_at = ?, updated_at = ? WHERE id = ?`, now(), now(), ctx.params.id);
      // إشعار المتقدمين
      const apps = all<any>(`SELECT worker_user_id FROM job_applications WHERE job_id = ? AND status NOT IN ('REJECTED','WITHDRAWN')`, ctx.params.id);
      for (const a of apps) notify(a.worker_user_id, "JOB_CLOSED", "أُغلقت الوظيفة", `أُغلقت الوظيفة «${j.title}» التي تقدمت إليها.`);
      return ok({ status: "CLOSED" });
    },
  },
  {
    // تقديم العامل (دورة: Applications)
    method: "POST",
    pattern: "/jobs/:id/applications",
    handler: (ctx: Ctx) => {
      const worker = requireWorker(ctx);
      const j = one<any>(`SELECT * FROM jobs WHERE id = ?`, ctx.params.id);
      if (!j) throw errors.notFound("الوظيفة غير موجودة.");
      if (j.status !== "PUBLISHED") throw errors.forbidden("التقديم متاح للوظائف المنشورة فقط.");
      const dup = one<any>(`SELECT id FROM job_applications WHERE job_id = ? AND worker_user_id = ?`, ctx.params.id, worker.id);
      if (dup) throw new ApiError(409, "ALREADY_APPLIED", "سبق أن تقدمت لهذه الوظيفة.");
      const profile = one<any>(`SELECT accepting_offers FROM worker_profiles WHERE user_id = ?`, worker.id);
      if (profile && !profile.accepting_offers) throw errors.forbidden("ملفك مغلق أمام التقديمات — فعّل استقبال العروض من ملفك.");
      const id = randomUUID();
      run(
        `INSERT INTO job_applications (id, job_id, worker_user_id, status, cover_note, expected_wage, created_at, updated_at)
         VALUES (?, ?, ?, 'SENT', ?, ?, ?, ?)`,
        id, ctx.params.id, worker.id,
        optStr(ctx, "cover_note", 2000), optNum(ctx, "expected_wage", 0, 10_000_000), now(), now()
      );
      run(`UPDATE jobs SET applications_count = applications_count + 1, updated_at = ? WHERE id = ?`, now(), ctx.params.id);
      // إشعار صاحب العمل (إشعار نظام مجاني)
      const owners = all<any>(`SELECT user_id FROM organization_members WHERE organization_id = ? AND can_message = 1 AND status='ACTIVE'`, j.organization_id);
      for (const o of owners) notify(o.user_id, "JOB_APPLICATION", "تقديم جديد على وظيفة", `وصلك تقديم جديد على «${j.title}».`, `/employer/jobs/${ctx.params.id}`);
      return json({ application: { id, status: "SENT" } }, 201);
    },
  },
  {
    method: "GET",
    pattern: "/jobs/:id/applications",
    handler: (ctx: Ctx) => {
      const oc = requireOrgEditor(ctx);
      const j = one<any>(`SELECT * FROM jobs WHERE id = ?`, ctx.params.id);
      if (!j || j.organization_id !== oc.org.id) throw errors.notFound("الوظيفة غير موجودة ضمن منشأتك.");
      // فتح التقديمات يحول الحالة إلى Reviewing
      if (j.status === "PUBLISHED") run(`UPDATE jobs SET status = 'REVIEWING', updated_at = ? WHERE id = ?`, now(), ctx.params.id);
      const apps = all<any>(
        `SELECT a.*, u.full_name, wp.headline, wp.experience_years, wp.expected_wage, wp.rating_avg, wp.rating_count, wp.verified,
                sp.name_ar AS specialty, g.name_ar AS governorate, wp.city,
                (SELECT GROUP_CONCAT(skill) FROM worker_skills WHERE worker_user_id = a.worker_user_id) AS skills
         FROM job_applications a
         JOIN users u ON u.id = a.worker_user_id
         LEFT JOIN worker_profiles wp ON wp.user_id = a.worker_user_id
         LEFT JOIN specialties sp ON sp.id = wp.specialty_id
         LEFT JOIN governorates g ON g.id = wp.governorate_id
         WHERE a.job_id = ?
         ORDER BY CASE a.status WHEN 'SHORTLISTED' THEN 0 WHEN 'SENT' THEN 1 WHEN 'VIEWED' THEN 2 ELSE 3 END, a.created_at DESC`,
        ctx.params.id
      );
      return json({ applications: apps, job: { id: j.id, title: j.title, status: j.status === "PUBLISHED" ? "REVIEWING" : j.status } });
    },
  },
  {
    method: "PUT",
    pattern: "/jobs/:id/applications/:appId",
    handler: (ctx: Ctx) => {
      const oc = requireOrgEditor(ctx);
      const j = one<any>(`SELECT * FROM jobs WHERE id = ?`, ctx.params.id);
      if (!j || j.organization_id !== oc.org.id) throw errors.notFound("الوظيفة غير موجودة ضمن منشأتك.");
      const app = one<any>(`SELECT * FROM job_applications WHERE id = ? AND job_id = ?`, ctx.params.appId, ctx.params.id);
      if (!app) throw errors.notFound("التقديم غير موجود.");
      const status = String(ctx.body?.status || "");
      if (!["VIEWED", "SHORTLISTED", "ACCEPTED", "REJECTED"].includes(status)) throw new ApiError(422, "BAD_STATUS", "حالة التقديم غير صالحة.");
      if (status === "ACCEPTED") {
        // حد القبول = العدد المطلوب (headcount) — لا قبول يتجاوز المطلوب
        const already = one<any>(`SELECT COUNT(*) AS c FROM job_applications WHERE job_id = ? AND status = 'ACCEPTED' AND id != ?`, ctx.params.id, app.id);
        if (already.c >= j.headcount) {
          throw new ApiError(409, "HEADCOUNT_FULL", `استُكمل العدد المطلوب من القبولات (${j.headcount}) — لا يمكن قبول المزيد.`);
        }
      }
      run(`UPDATE job_applications SET status = ?, updated_at = ? WHERE id = ?`, status, now(), app.id);
      if (status === "ACCEPTED") {
        // إغلاق بقية التقديمات عند استيفاء العدد المطلوب فقط
        const acceptedNow = one<any>(`SELECT COUNT(*) AS c FROM job_applications WHERE job_id = ? AND status = 'ACCEPTED'`, ctx.params.id);
        if (acceptedNow.c >= j.headcount) {
          run(`UPDATE jobs SET status = 'ACCEPTED', updated_at = ? WHERE id = ?`, now(), ctx.params.id);
          run(`UPDATE job_applications SET status = 'REJECTED', updated_at = ? WHERE job_id = ? AND id != ? AND status IN ('SENT','VIEWED','SHORTLISTED')`, now(), ctx.params.id, app.id);
        }
      }
      const statusAr: Record<string, string> = { VIEWED: "تمت المشاهدة", SHORTLISTED: "القائمة المختصرة", ACCEPTED: "قبول", REJECTED: "رفض" };
      notify(app.worker_user_id, "APPLICATION_STATUS", "تحديث تقديمك", `${statusAr[status]} — وظيفة «${j.title}».`, `/worker/applications`);
      return ok({ status });
    },
  },
  {
    // عروض العمل المباشرة من صاحب العمل لعامل (job_offers)
    method: "POST",
    pattern: "/jobs/:id/offers",
    handler: (ctx: Ctx) => {
      const oc = requireOrgEditor(ctx);
      const j = one<any>(`SELECT * FROM jobs WHERE id = ?`, ctx.params.id);
      if (!j || j.organization_id !== oc.org.id) throw errors.notFound("الوظيفة غير موجودة ضمن منشأتك.");
      if (!["PUBLISHED", "REVIEWING"].includes(j.status)) throw errors.forbidden("إرسال العروض متاح للوظائف المنشورة فقط.");
      const workerId = String(ctx.body?.worker_user_id || "");
      const dupOffer = one<any>(`SELECT id FROM job_offers WHERE job_id = ? AND worker_user_id = ? AND status = 'PENDING'`, ctx.params.id, workerId);
      if (dupOffer) throw new ApiError(409, "ALREADY_OFFERED", "هناك عرض قائم لنفس العامل على هذه الوظيفة.");
      const profile = one<any>(`SELECT headline FROM worker_profiles WHERE user_id = ?`, workerId);
      if (!profile) throw errors.notFound("الملف غير موجود.");
      const id = randomUUID();
      run(
        `INSERT INTO job_offers (id, job_id, worker_user_id, status, wage, wage_type, start_date, message, created_at)
         VALUES (?, ?, ?, 'PENDING', ?, ?, ?, ?)`,
        id, ctx.params.id, workerId,
        optNum(ctx, "wage", 0, 10_000_000), optStr(ctx, "wage_type", 20), optStr(ctx, "start_date", 10), optStr(ctx, "message", 2000), now()
      );
      notify(workerId, "JOB_OFFER", "عرض عمل جديد", `وصلك عرض عمل لوظيفة «${j.title}».`, `/worker/offers`);
      return json({ offer: { id, status: "PENDING" } }, 201);
    },
  },
  {
    method: "GET",
    pattern: "/worker/applications",
    handler: (ctx: Ctx) => {
      const worker = requireWorker(ctx);
      const apps = all<any>(
        `SELECT a.id, a.status, a.expected_wage, a.cover_note, a.created_at, j.id AS job_id, j.title, j.status AS job_status,
                o.name AS org_name, o.verification_status, g.name_ar AS governorate, j.city, j.wage, j.wage_type, j.employment_type
         FROM job_applications a
         JOIN jobs j ON j.id = a.job_id
         JOIN organizations o ON o.id = j.organization_id
         LEFT JOIN governorates g ON g.id = j.governorate_id
         WHERE a.worker_user_id = ?
         ORDER BY a.created_at DESC`,
        worker.id
      );
      return json({ applications: apps });
    },
  },
  {
    method: "GET",
    pattern: "/worker/offers",
    handler: (ctx: Ctx) => {
      const worker = requireWorker(ctx);
      const offers = all<any>(
        `SELECT of.id, of.status, of.wage, of.wage_type, of.start_date, of.message, of.created_at, of.responded_at,
                j.id AS job_id, j.title, o.name AS org_name, o.verification_status
         FROM job_offers of
         JOIN jobs j ON j.id = of.job_id
         JOIN organizations o ON o.id = j.organization_id
         WHERE of.worker_user_id = ?
         ORDER BY of.created_at DESC`,
        worker.id
      );
      return json({ offers });
    },
  },
  {
    method: "PUT",
    pattern: "/worker/offers/:id",
    handler: (ctx: Ctx) => {
      const worker = requireWorker(ctx);
      const offer = one<any>(`SELECT * FROM job_offers WHERE id = ? AND worker_user_id = ?`, ctx.params.id, worker.id);
      if (!offer) throw errors.notFound("العرض غير موجود.");
      const status = String(ctx.body?.status || "");
      if (!["ACCEPTED", "DECLINED"].includes(status)) throw new ApiError(422, "BAD_STATUS", "الرد يكون ACCEPTED أو DECLINED.");
      run(`UPDATE job_offers SET status = ?, responded_at = ? WHERE id = ?`, status, now(), offer.id);
      return ok({ status });
    },
  },
  {
    method: "GET",
    pattern: "/employer/jobs",
    handler: (ctx: Ctx) => {
      const oc = requireOrgMember(ctx);
      const rows = all<any>(
        `SELECT j.*, g.name_ar AS governorate, sp.name_ar AS specialty_name,
                (SELECT COUNT(*) FROM job_applications a WHERE a.job_id = j.id AND a.status NOT IN ('REJECTED','WITHDRAWN')) AS new_applications
         FROM jobs j
         LEFT JOIN governorates g ON g.id = j.governorate_id
         LEFT JOIN specialties sp ON sp.id = j.specialty_id
         WHERE j.organization_id = ?
         ORDER BY j.created_at DESC`,
        oc.org.id
      );
      return json({ jobs: rows });
    },
  },
];

function requireHash(ctx: Ctx): string {
  return createHash("sha256").update(ctx.cookies["khayt_session"] || "").digest("hex");
}
