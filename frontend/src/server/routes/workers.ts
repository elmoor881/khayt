// ====== العمال: البحث الحتمي القابل للضبط (4.2) + الملفات ======
import { Ctx, RouteDef, json, ok, errors, ApiError, optInt, optStr, optNum, optBool, pageParams } from "@/server/route-types";
import { one, all, run, now, randomUUID } from "@/server/core/db";
import { requireUser, requireWorker } from "@/server/core/auth";

const DEFAULT_WEIGHTS = { specialty: 40, governorate: 20, city: 10, experience: 10, skills: 15, availability: 5, rating_factor: 4, verified: 6, machine: 8, wage: 5 };

function searchWeights() {
  try {
    const row = one<any>(`SELECT value FROM system_settings WHERE key = 'search_weights'`);
    return row ? { ...DEFAULT_WEIGHTS, ...JSON.parse(row.value) } : DEFAULT_WEIGHTS;
  } catch {
    return DEFAULT_WEIGHTS;
  }
}

const workerCard = (w: any) => ({
  user_id: w.user_id, full_name: w.full_name, headline: w.headline, specialty: w.specialty_name,
  specialty_id: w.specialty_id, experience_years: w.experience_years, expected_wage: w.expected_wage,
  wage_type: w.wage_type, governorate: w.governorate, city: w.city, availability: w.availability,
  rating_avg: w.rating_avg, rating_count: w.rating_count, verified: !!w.verified,
  machine_types: w.machine_types ? String(w.machine_types).split(",").map((s: string) => s.trim()).filter(Boolean) : [],
  skills: w.skills ? String(w.skills).split(",").map((s: string) => s.trim()).filter(Boolean) : [],
  score: w.score ?? undefined, is_demo: !!w.is_demo,
});

export const workersRoutes: RouteDef[] = [
  {
    method: "GET",
    pattern: "/workers/search",
    handler: (ctx: Ctx) => {
      const { page, limit, offset } = pageParams(ctx, 20);
      const q = ctx.query.get("q");
      const specialty = ctx.query.get("specialty");
      const gov = ctx.query.get("governorate");
      const city = ctx.query.get("city");
      const skills = ctx.query.get("skills");
      const machine = ctx.query.get("machine");
      const minExp = Number(ctx.query.get("min_experience") || 0);
      const maxWage = ctx.query.get("max_wage") ? Number(ctx.query.get("max_wage")) : null;
      const availability = ctx.query.get("availability");
      const verifiedOnly = ctx.query.get("verified") === "1" || ctx.query.get("verified") === "true";
      const minRating = Number(ctx.query.get("min_rating") || 0);

      const where: string[] = ["u.status = 'ACTIVE'"];
      const params: any[] = [];
      if (q) {
        where.push(`(u.full_name LIKE ? OR wp.headline LIKE ?)`);
        params.push(`%${q}%`, `%${q}%`);
      }
      if (specialty) { where.push(`wp.specialty_id = ?`); params.push(Number(specialty)); }
      if (gov) { where.push(`wp.governorate_id = ?`); params.push(Number(gov)); }
      if (city) { where.push(`wp.city LIKE ?`); params.push(`%${city}%`); }
      if (machine) { where.push(`wp.machine_types LIKE ?`); params.push(`%${machine}%`); }
      if (minExp > 0) { where.push(`wp.experience_years >= ?`); params.push(minExp); }
      if (maxWage) { where.push(`(wp.expected_wage IS NULL OR wp.expected_wage <= ?)`); params.push(maxWage); }
      if (availability) { where.push(`wp.availability = ?`); params.push(availability); }
      if (verifiedOnly) { where.push(`wp.verified = 1`); }
      if (minRating > 0) { where.push(`wp.rating_avg >= ?`); params.push(minRating); }

      const rows = all<any>(
        `SELECT u.id AS user_id, u.full_name, u.status,
                wp.*, sp.name_ar AS specialty_name, g.name_ar AS governorate,
                (SELECT GROUP_CONCAT(skill) FROM worker_skills WHERE worker_user_id = u.id) AS skills
         FROM worker_profiles wp
         JOIN users u ON u.id = wp.user_id
         LEFT JOIN specialties sp ON sp.id = wp.specialty_id
         LEFT JOIN governorates g ON g.id = wp.governorate_id
         WHERE ${where.join(" AND ")}
           AND (wp.accepting_offers = 1 OR ${ctx.query.get("include_unavailable") === "1" ? 1 : 0} = 1)
         ORDER BY wp.rating_avg DESC, wp.experience_years DESC
         LIMIT 500`,
        ...params
      );

      // ====== درجة مطابقة حتمية قابلة للضبط (4.2 — بلا ذكاء اصطناعي) ======
      const W = searchWeights();
      const skillList = skills ? skills.split(",").map((s: string) => s.trim()).filter(Boolean) : [];
      const scored = rows.map((w) => {
        let score = 0;
        if (specialty && w.specialty_id === Number(specialty)) score += W.specialty;
        if (gov && w.governorate_id === Number(gov)) score += W.governorate;
        if (city && w.city && w.city.includes(city)) score += W.city;
        const expExcess = w.experience_years - minExp;
        if (w.experience_years >= minExp) score += W.experience + Math.min(Math.max(expExcess, 0), 5);
        if (skillList.length) {
          const mine = (w.skills ? String(w.skills).split(",") : []).map((s: string) => s.trim());
          const matched = skillList.filter((s) => mine.includes(s)).length;
          score += Math.round(W.skills * (matched / skillList.length));
        }
        if (machine && w.machine_types && String(w.machine_types).includes(machine)) score += W.machine;
        if (w.availability === "AVAILABLE") score += W.availability;
        if (verifiedOnly) score += W.verified;
        else if (w.verified) score += Math.round(W.verified / 2);
        if (maxWage && (w.expected_wage == null || w.expected_wage <= maxWage)) score += W.wage;
        score += Math.round((w.rating_avg || 0) * W.rating_factor);
        return { ...w, score };
      });

      scored.sort((a, b) => b.score - a.score || a.user_id.localeCompare(b.user_id));
      const total = scored.length;
      const paged = scored.slice(offset, offset + limit);
      return json({
        workers: paged.map(workerCard),
        page, limit, total,
        sort: "match_score_desc",
        weights: W,
      });
    },
  },
  {
    method: "GET",
    pattern: "/workers/:id",
    handler: (ctx: Ctx) => {
      const w = one<any>(
        `SELECT u.id AS user_id, u.full_name, u.created_at, wp.*, sp.name_ar AS specialty_name, g.name_ar AS governorate,
                (SELECT GROUP_CONCAT(skill) FROM worker_skills WHERE worker_user_id = u.id) AS skills
         FROM worker_profiles wp
         JOIN users u ON u.id = wp.user_id
         LEFT JOIN specialties sp ON sp.id = wp.specialty_id
         LEFT JOIN governorates g ON g.id = wp.governorate_id
         WHERE u.id = ?`,
        ctx.params.id
      );
      if (!w) throw errors.notFound("الملف غير موجود.");
      const portfolio = all<any>(
        `SELECT id, title, image_url, description, tags, created_at FROM worker_portfolio WHERE worker_user_id = ? ORDER BY created_at DESC`,
        ctx.params.id
      );
      const experience = all<any>(
        `SELECT id, org_name, position, years, description, started_at, ended_at FROM worker_experience WHERE worker_user_id = ? ORDER BY years DESC`,
        ctx.params.id
      );
      const reviews = all<any>(
        `SELECT r.overall, r.comment, r.created_at, r.quality_score, r.commitment_score, r.communication_score, r.skill_score, r.respect_score
         FROM reviews r WHERE r.reviewee_worker_id = ? AND r.status = 'PUBLISHED' ORDER BY r.created_at DESC LIMIT 10`,
        ctx.params.id
      );
      return json({ ...workerCard(w), bio: w.bio, portfolio, experience, reviews });
    },
  },
  {
    method: "PUT",
    pattern: "/worker/profile",
    handler: (ctx: Ctx) => {
      const user = requireWorker(ctx);
      const existing = one<any>(`SELECT * FROM worker_profiles WHERE user_id = ?`, user.id);
      if (!existing) throw errors.notFound("الملف المهني غير موجود.");
      const specialtyId = optInt(ctx, "specialty_id", 1, 9999) ?? existing.specialty_id;
      const spec = one(`SELECT id FROM specialties WHERE id = ?`, specialtyId);
      if (!spec) throw new ApiError(422, "BAD_SPECIALTY", "التخصص غير معروف.");
      run(
        `UPDATE worker_profiles SET headline = ?, specialty_id = ?, bio = ?, experience_years = ?, expected_wage = ?,
          wage_type = ?, governorate_id = ?, city = ?, machine_types = ?, availability = ?, accepting_offers = ?, updated_at = ?
        WHERE user_id = ?`,
        optStr(ctx, "headline", 200) ?? existing.headline,
        specialtyId,
        optStr(ctx, "bio", 4000) ?? existing.bio,
        optInt(ctx, "experience_years", 0, 60) ?? existing.experience_years,
        optNum(ctx, "expected_wage", 0, 1_000_000) ?? existing.expected_wage,
        optStr(ctx, "wage_type", 20) ?? existing.wage_type,
        optInt(ctx, "governorate_id", 1, 40) ?? existing.governorate_id,
        optStr(ctx, "city", 100) ?? existing.city,
        optStr(ctx, "machine_types", 400) ?? existing.machine_types,
        optStr(ctx, "availability", 20) ?? existing.availability,
        optBool(ctx, "accepting_offers") === null ? existing.accepting_offers : (optBool(ctx, "accepting_offers") ? 1 : 0),
        now(), user.id
      );
      // المهارات — قائمة كاملة تستبدل القديمة
      const skills = ctx.body?.skills;
      if (Array.isArray(skills)) {
        run(`DELETE FROM worker_skills WHERE worker_user_id = ?`, user.id);
        for (const s of skills.slice(0, 20)) {
          const name = String(s || "").trim();
          if (name) run(`INSERT INTO worker_skills (worker_user_id, skill, level) VALUES (?, ?, 3)`, user.id, name.slice(0, 80));
        }
      }
      if (typeof ctx.body?.full_name === "string" && ctx.body.full_name.trim().length >= 3) {
        run(`UPDATE users SET full_name = ?, updated_at = ? WHERE id = ?`, ctx.body.full_name.trim(), now(), user.id);
      }
      return ok({ updated: true });
    },
  },
  {
    method: "POST",
    pattern: "/worker/portfolio",
    handler: (ctx: Ctx) => {
      const user = requireWorker(ctx);
      const title = String(ctx.body?.title || "").trim();
      const imageUrl = String(ctx.body?.image_url || "").trim();
      if (!title || !imageUrl) throw new ApiError(422, "MISSING_FIELDS", "العنوان ورابط الصورة مطلوبان.");
      const id = randomUUID();
      run(
        `INSERT INTO worker_portfolio (id, worker_user_id, title, image_url, description, tags, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        id, user.id, title.slice(0, 200), imageUrl.slice(0, 500),
        ctx.body?.description ? String(ctx.body.description).slice(0, 2000) : null,
        ctx.body?.tags ? String(ctx.body.tags).slice(0, 300) : null, now()
      );
      return json({ id }, 201);
    },
  },
  {
    method: "DELETE",
    pattern: "/worker/portfolio/:id",
    handler: (ctx: Ctx) => {
      const user = requireWorker(ctx);
      const item = one<any>(`SELECT id FROM worker_portfolio WHERE id = ? AND worker_user_id = ?`, ctx.params.id, user.id);
      if (!item) throw errors.notFound("العنصر غير موجود.");
      run(`DELETE FROM worker_portfolio WHERE id = ?`, ctx.params.id);
      return ok({ deleted: true });
    },
  },
];
