// ====== الورش: البحث، الملف، الماكينات، الطاقة (4.3) ======
import { Ctx, RouteDef, json, ok, errors, ApiError, optStr, optInt, optNum, optBool, pageParams } from "@/server/route-types";
import { one, all, run, now, randomUUID, tx } from "@/server/core/db";
import { requireUser, requireOrgMember } from "@/server/core/auth";

export const workshopsRoutes: RouteDef[] = [
  {
    method: "GET",
    pattern: "/workshops/search",
    handler: (ctx: Ctx) => {
      const { page, limit, offset } = pageParams(ctx, 20);
      const gov = ctx.query.get("governorate");
      const city = ctx.query.get("city");
      const specialty = ctx.query.get("specialty");
      const minCapacity = Number(ctx.query.get("min_capacity") || 0);
      const accepting = ctx.query.get("accepting_orders");

      const where: string[] = ["o.status = 'ACTIVE'", "o.org_type = 'WORKSHOP'"];
      const params: any[] = [];
      if (gov) { where.push(`o.governorate_id = ?`); params.push(Number(gov)); }
      if (city) { where.push(`o.city LIKE ?`); params.push(`%${city}%`); }
      if (specialty) {
        where.push(`w.id IN (SELECT workshop_id FROM workshop_skills ws JOIN specialties s ON s.id = ws.specialty_id WHERE s.name_ar LIKE ?)`);
        params.push(`%${specialty}%`);
      }
      if (minCapacity > 0) { where.push(`w.capacity_per_day >= ?`); params.push(minCapacity); }
      if (accepting === "1") where.push(`w.accepting_orders = 1`);

      const rows = all<any>(
        `SELECT w.id, o.name, o.description, o.city, o.verification_status, o.rating_avg, o.rating_count, g.name_ar AS governorate,
                w.machines_count, w.workers_count, w.capacity_per_day, w.capacity_unit, w.min_order_qty, w.lead_time_days,
                w.accepting_orders, w.is_demo,
                (SELECT GROUP_CONCAT(s.name_ar) FROM workshop_skills ws JOIN specialties s ON s.id = ws.specialty_id WHERE ws.workshop_id = w.id) AS specialties
         FROM workshops w
         JOIN organizations o ON o.id = w.organization_id
         LEFT JOIN governorates g ON g.id = o.governorate_id
         WHERE ${where.join(" AND ")}
         ORDER BY w.accepting_orders DESC, o.rating_avg DESC, w.capacity_per_day DESC
         LIMIT ? OFFSET ?`,
        ...params, limit, offset
      );
      const totalQ = one<any>(
        `SELECT COUNT(*) AS c FROM workshops w JOIN organizations o ON o.id = w.organization_id WHERE ${where.join(" AND ")}`,
        ...params
      );
      return json({ workshops: rows, page, limit, total: totalQ.c });
    },
  },
  {
    method: "GET",
    pattern: "/workshops/current",
    handler: (ctx: Ctx) => {
      const oc = requireOrgMember(ctx);
      if (oc.org.org_type !== "WORKSHOP") throw errors.notFound("منشأتك ليست ورشة.");
      const w = one<any>(`SELECT * FROM workshops WHERE organization_id = ?`, oc.org.id);
      if (!w) throw errors.notFound("ملف الورشة غير موجود.");
      const machines = all<any>(`SELECT id, machine_type, brand, count, notes FROM workshop_machines WHERE workshop_id = ?`, w.id);
      const specialties = all<any>(
        `SELECT s.name_ar FROM workshop_skills ws JOIN specialties s ON s.id = ws.specialty_id WHERE ws.workshop_id = ?`, w.id
      );
      return json({ workshop: { ...w, accepting_orders: !!w.accepting_orders, machines, specialties: specialties.map((s: any) => s.name_ar) } });
    },
  },
  {
    method: "PUT",
    pattern: "/workshops/current",
    handler: (ctx: Ctx) => {
      const oc = requireOrgMember(ctx);
      if (oc.org.org_type !== "WORKSHOP") throw errors.forbidden("هذه الواجهة للورش فقط.");
      const w = one<any>(`SELECT * FROM workshops WHERE organization_id = ?`, oc.org.id);
      if (!w) throw errors.notFound("ملف الورشة غير موجود.");
      return tx(() => {
        run(
          `UPDATE workshops SET about = ?, governorate_id = ?, city = ?, address = ?, machines_count = ?, workers_count = ?,
            capacity_per_day = ?, capacity_unit = ?, min_order_qty = ?, lead_time_days = ?, accepting_orders = ?, updated_at = ?
          WHERE id = ?`,
          optStr(ctx, "about", 3000) ?? w.about,
          optInt(ctx, "governorate_id", 1, 40) ?? w.governorate_id,
          optStr(ctx, "city", 100) ?? w.city,
          optStr(ctx, "address", 300) ?? w.address,
          optInt(ctx, "machines_count", 0, 5000) ?? w.machines_count,
          optInt(ctx, "workers_count", 0, 5000) ?? w.workers_count,
          optInt(ctx, "capacity_per_day", 0, 1_000_000) ?? w.capacity_per_day,
          optStr(ctx, "capacity_unit", 40) ?? w.capacity_unit,
          optInt(ctx, "min_order_qty", 1, 100_000) ?? w.min_order_qty,
          optInt(ctx, "lead_time_days", 0, 365) ?? w.lead_time_days,
          optBool(ctx, "accepting_orders") === null ? w.accepting_orders : optBool(ctx, "accepting_orders") ? 1 : 0,
          now(), w.id
        );
        // الماكينات — قائمة كاملة تستبدل
        const machines = ctx.body?.machines;
        if (Array.isArray(machines)) {
          run(`DELETE FROM workshop_machines WHERE workshop_id = ?`, w.id);
          for (const m of machines.slice(0, 50)) {
            const type = String(m?.machine_type || "").trim();
            if (!type) continue;
            run(
              `INSERT INTO workshop_machines (id, workshop_id, machine_type, brand, count, notes) VALUES (?, ?, ?, ?, ?, ?)`,
              randomUUID(), w.id, type.slice(0, 100),
              m?.brand ? String(m.brand).slice(0, 100) : null,
              Math.max(1, Math.min(5000, Number(m?.count) || 1)),
              m?.notes ? String(m.notes).slice(0, 300) : null
            );
          }
          run(`UPDATE workshops SET machines_count = (SELECT COALESCE(SUM(count),0) FROM workshop_machines WHERE workshop_id = ?) WHERE id = ?`, w.id, w.id);
        }
        // التخصصات — بالاسم
        const specialties = ctx.body?.specialties;
        if (Array.isArray(specialties)) {
          run(`DELETE FROM workshop_skills WHERE workshop_id = ?`, w.id);
          for (const s of specialties.slice(0, 15)) {
            const sp = one<any>(`SELECT id FROM specialties WHERE name_ar = ? OR name_en = ?`, String(s).trim(), String(s).trim());
            if (sp) run(`INSERT INTO workshop_skills (workshop_id, specialty_id) VALUES (?, ?)`, w.id, sp.id);
          }
        }
        // الطاقة الإنتاجية
        const capacity = ctx.body?.capacity_list;
        if (Array.isArray(capacity)) {
          run(`DELETE FROM production_capacity WHERE workshop_id = ?`, w.id);
          for (const c of capacity.slice(0, 10)) {
            const pt = String(c?.product_type || "").trim();
            if (!pt) continue;
            run(
              `INSERT INTO production_capacity (workshop_id, product_type, daily_capacity, unit_price_min, unit_price_max, notes)
               VALUES (?, ?, ?, ?, ?, ?)`,
              w.id, pt.slice(0, 100), Math.max(0, Number(c?.daily_capacity) || 0),
              c?.unit_price_min ? Number(c.unit_price_min) : null,
              c?.unit_price_max ? Number(c.unit_price_max) : null,
              c?.notes ? String(c.notes).slice(0, 300) : null
            );
          }
        }
        return ok({ updated: true });
      });
    },
  },
  {
    method: "GET",
    pattern: "/workshops/:id",
    handler: (ctx: Ctx) => {
      const w = one<any>(
        `SELECT w.*, o.name, o.description, o.city, o.verification_status, o.rating_avg, o.rating_count, o.contact_phone, g.name_ar AS governorate, o.id AS organization_id, o.is_demo
         FROM workshops w JOIN organizations o ON o.id = w.organization_id
         LEFT JOIN governorates g ON g.id = o.governorate_id
         WHERE w.id = ?`,
        ctx.params.id
      );
      if (!w) throw errors.notFound("الورشة غير موجودة.");
      const machines = all<any>(`SELECT id, machine_type, brand, count, notes FROM workshop_machines WHERE workshop_id = ?`, ctx.params.id);
      const specialties = all<any>(
        `SELECT s.id, s.name_ar FROM workshop_skills ws JOIN specialties s ON s.id = ws.specialty_id WHERE ws.workshop_id = ?`,
        ctx.params.id
      );
      const products = all<any>(`SELECT id, product_type, image_url, note FROM workshop_products WHERE workshop_id = ?`, ctx.params.id);
      const capacity = all<any>(`SELECT id, product_type, daily_capacity, unit_price_min, unit_price_max, notes FROM production_capacity WHERE workshop_id = ?`, ctx.params.id);
      const portfolio = all<any>(`SELECT id, title, image_url, description FROM workshop_portfolio WHERE workshop_id = ?`, ctx.params.id);
      const reviews = all<any>(
        `SELECT r.overall, r.comment, r.quality_score, r.commitment_score, r.communication_score, r.skill_score, r.respect_score, r.created_at
         FROM reviews r WHERE r.reviewee_organization_id = ? AND r.status = 'PUBLISHED' ORDER BY r.created_at DESC LIMIT 10`,
        w.organization_id
      );
      return json({
        workshop: {
          ...w, machines, specialties, products, capacity, portfolio, reviews,
          accepting_orders: !!w.accepting_orders, is_demo: !!w.is_demo,
        },
      });
    },
  },
  {
    method: "POST",
    pattern: "/workshops/current/accepting-orders",
    handler: (ctx: Ctx) => {
      const oc = requireOrgMember(ctx);
      if (oc.org.org_type !== "WORKSHOP") throw errors.forbidden("هذه الواجهة للورش فقط.");
      const accepting = optBool(ctx, "accepting_orders");
      const w = one<any>(`SELECT id FROM workshops WHERE organization_id = ?`, oc.org.id);
      if (!w) throw errors.notFound("ملف الورشة غير موجود.");
      run(`UPDATE workshops SET accepting_orders = ?, updated_at = ? WHERE id = ?`, accepting ? 1 : 0, now(), w.id);
      return ok({ accepting_orders: !!accepting });
    },
  },
];
