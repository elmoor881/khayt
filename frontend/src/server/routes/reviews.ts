// ====== التقييمات (4.6): مسموحة فقط بعد تعامل موثق ومكتمل ======
import { Ctx, RouteDef, json, ok, errors, ApiError, optStr, pageParams } from "@/server/route-types";
import { one, all, run, now, randomUUID } from "@/server/core/db";
import { requireUser } from "@/server/core/auth";
import { notify, recomputeWorkerRating, recomputeOrgRating } from "@/server/core/lib";

export const reviewsRoutes: RouteDef[] = [
  {
    method: "POST",
    pattern: "/reviews",
    handler: (ctx: Ctx) => {
      const user = requireUser(ctx);
      const agreementId = ctx.body?.agreement_id ? String(ctx.body.agreement_id) : null;
      const jobId = ctx.body?.job_id ? String(ctx.body.job_id) : null;
      if (!agreementId && !jobId) throw errors.badRequest("التقييم يتطلب اتفاقية أو وظيفة مكتملة موثقة.");
      const scores = {
        quality: Number(ctx.body?.quality_score || 0),
        commitment: Number(ctx.body?.commitment_score || 0),
        communication: Number(ctx.body?.communication_score || 0),
        skill: Number(ctx.body?.skill_score || 0),
        respect: Number(ctx.body?.respect_score || 0),
      };
      for (const [k, v] of Object.entries(scores)) {
        if (!Number.isInteger(v) || v < 1 || v > 5) {
          throw new ApiError(422, "BAD_SCORE", `درجة ${k} يجب أن تكون بين 1 و 5.`);
        }
      }
      const overall = Number(((scores.quality + scores.commitment + scores.communication + scores.skill + scores.respect) / 5).toFixed(2));

      if (agreementId) {
        // تقييم تبادلي مصنع ↔ ورشة — بعد اكتمال موثق فقط
        const agr = one<any>(
          `SELECT a.*, po.organization_id AS factory_org FROM production_agreements a JOIN production_orders o ON o.id = a.order_id WHERE a.id = ?`,
          agreementId
        );
        if (!agr) throw errors.notFound("الاتفاقية غير موجودة.");
        if (agr.status !== "COMPLETED") {
          throw errors.forbidden("التقييم متاح فقط بعد تعامل موثق ومكتمل (4.6).");
        }
        const memberships = all<any>(`SELECT organization_id FROM organization_members WHERE user_id = ? AND status='ACTIVE'`, user.id).map((r: any) => r.organization_id);
        const isFactory = memberships.includes(agr.factory_organization_id);
        const isWorkshop = memberships.includes(agr.workshop_organization_id);
        if (!isFactory && !isWorkshop) throw errors.forbidden("الاتفاقية ليست ضمن منشأتك.");
        const direction = isFactory ? "FACTORY_TO_WORKSHOP" : "WORKSHOP_TO_FACTORY";
        const revieweeOrg = isFactory ? agr.workshop_organization_id : agr.factory_organization_id;
        // ط双向 تقييم واحد لكل اتجاه
        const dup = one<any>(`SELECT id FROM reviews WHERE agreement_id = ? AND direction = ?`, agreementId, direction);
        if (dup) throw new ApiError(409, "ALREADY_REVIEWED", "تم تقييم هذه الاتفاقية من جهتك بالفعل.");
        const id = randomUUID();
        run(
          `INSERT INTO reviews (id, agreement_id, job_id, reviewer_user_id, reviewee_user_id, reviewee_organization_id, reviewee_worker_id,
            direction, quality_score, commitment_score, communication_score, skill_score, respect_score, overall, comment, status, created_at)
           VALUES (?, ?, NULL, ?, NULL, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, 'PUBLISHED', ?)`,
          id, agreementId, user.id, revieweeOrg, direction,
          scores.quality, scores.commitment, scores.communication, scores.skill, scores.respect, overall,
          optStr(ctx, "comment", 1000), now()
        );
        recomputeOrgRating(revieweeOrg);
        const targetOwners = all<any>(`SELECT user_id FROM organization_members WHERE organization_id = ? AND can_message = 1`, revieweeOrg);
        for (const t of targetOwners) notify(t.user_id, "REVIEW_RECEIVED", "تقييم جديد", `وصلك تقييم (${overall}/5) بتعامل مكتمل.`);
        return json({ review: { id, overall } }, 201);
      }

      // تقييم عامل من صاحب عمل بعد وظيفة مقبولة (تعامل موثق)
      const job = one<any>(`SELECT * FROM jobs WHERE id = ?`, jobId);
      if (!job) throw errors.notFound("الوظيفة غير موجودة.");
      if (!["ACCEPTED", "CLOSED"].includes(job.status)) throw errors.forbidden("تقييم العامل متاح بعد قبول موثق للوظيفة.");
      const memberships = all<any>(`SELECT organization_id FROM organization_members WHERE user_id = ? AND status='ACTIVE'`, user.id).map((r: any) => r.organization_id);
      if (!memberships.includes(job.organization_id)) throw errors.forbidden("الوظيفة ليست ضمن منشأتك.");
      const app = one<any>(`SELECT * FROM job_applications WHERE job_id = ? AND status = 'ACCEPTED'`, jobId);
      if (!app) throw errors.notFound("لا يوجد تعيين مقبول موثق لهذه الوظيفة.");
      const dup = one<any>(`SELECT id FROM reviews WHERE job_id = ? AND direction = 'EMPLOYER_TO_WORKER'`, jobId);
      if (dup) throw new ApiError(409, "ALREADY_REVIEWED", "تم تقييم هذه الوظيفة بالفعل.");
      const id = randomUUID();
      run(
        `INSERT INTO reviews (id, agreement_id, job_id, reviewer_user_id, reviewee_user_id, reviewee_organization_id, reviewee_worker_id,
          direction, quality_score, commitment_score, communication_score, skill_score, respect_score, overall, comment, status, created_at)
         VALUES (?, NULL, ?, ?, ?, NULL, ?, 'EMPLOYER_TO_WORKER', ?, ?, ?, ?, ?, ?, ?, 'PUBLISHED', ?)`,
        id, jobId, user.id, app.worker_user_id, app.worker_user_id,
        scores.quality, scores.commitment, scores.communication, scores.skill, scores.respect, overall,
        optStr(ctx, "comment", 1000), now()
      );
      recomputeWorkerRating(app.worker_user_id);
      notify(app.worker_user_id, "REVIEW_RECEIVED", "تقييم جديد", `وصلك تقييم (${overall}/5) من تعامل مكتمل.`);
      return json({ review: { id, overall } }, 201);
    },
  },
  {
    method: "GET",
    pattern: "/reviews/worker/:id",
    handler: (ctx: Ctx) => {
      const { limit } = pageParams(ctx, 20, 50);
      const rows = all<any>(
        `SELECT r.overall, r.comment, r.quality_score, r.commitment_score, r.communication_score, r.skill_score, r.respect_score, r.created_at
         FROM reviews r WHERE r.reviewee_worker_id = ? AND r.status='PUBLISHED' ORDER BY r.created_at DESC LIMIT ?`,
        ctx.params.id, limit
      );
      const agg = one<any>(`SELECT AVG(overall) AS avg, COUNT(*) AS cnt FROM reviews WHERE reviewee_worker_id = ? AND status='PUBLISHED'`, ctx.params.id);
      return json({ reviews: rows, average: agg.avg, count: agg.cnt });
    },
  },
  {
    method: "GET",
    pattern: "/reviews/organization/:id",
    handler: (ctx: Ctx) => {
      const { limit } = pageParams(ctx, 20, 50);
      const rows = all<any>(
        `SELECT r.overall, r.comment, r.quality_score, r.commitment_score, r.communication_score, r.skill_score, r.respect_score, r.created_at
         FROM reviews r WHERE r.reviewee_organization_id = ? AND r.status='PUBLISHED' ORDER BY r.created_at DESC LIMIT ?`,
        ctx.params.id, limit
      );
      const agg = one<any>(`SELECT AVG(overall) AS avg, COUNT(*) AS cnt FROM reviews WHERE reviewee_organization_id = ? AND status='PUBLISHED'`, ctx.params.id);
      return json({ reviews: rows, average: agg.avg, count: agg.cnt });
    },
  },
];
