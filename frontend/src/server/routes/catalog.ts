// ====== الفهارس العامة: الباقات، المحافظ، التخصصات، الخدمات، الحزم ======
import { Ctx, RouteDef, json, pageParams } from "@/server/route-types";
import { one, all } from "@/server/core/db";

const publicPlan = (p: any) => ({
  id: p.id, code: p.code, name: p.name, price: p.price, currency: p.currency,
  billing_period: p.billing_period, included_messages: p.included_messages,
  unique_worker_limit: p.unique_worker_limit, active_jobs_limit: p.active_jobs_limit,
  production_orders_limit: p.production_orders_limit, member_limit: p.member_limit,
  search_features: p.search_features, visibility: p.visibility,
  reserve_pack_allowed: !!p.reserve_pack_allowed, active: !!p.active,
  promo_price: p.promo_price, promo_until: p.promo_until,
});

export const catalogRoutes: RouteDef[] = [
  {
    method: "GET",
    pattern: "/plans",
    handler: () => {
      const plans = all<any>(`SELECT * FROM message_plans WHERE active = 1 ORDER BY price ASC`);
      return json({ plans: plans.map(publicPlan) });
    },
  },
  {
    method: "GET",
    pattern: "/reserve-packs",
    handler: () => {
      const packs = all<any>(`SELECT id, code, name, units, price, currency FROM reserve_packs WHERE active = 1 ORDER BY units ASC`);
      return json({ packs });
    },
  },
  {
    method: "GET",
    pattern: "/governorates",
    handler: () => {
      const govs = all<any>(`SELECT id, name_ar, name_en FROM governorates ORDER BY id`);
      return json({ governorates: govs });
    },
  },
  {
    method: "GET",
    pattern: "/governorates/:id/cities",
    handler: (ctx: Ctx) => {
      const cities = all<any>(`SELECT id, name_ar FROM cities WHERE governorate_id = ? ORDER BY id`, Number(ctx.params.id));
      return json({ cities });
    },
  },
  {
    method: "GET",
    pattern: "/specialties",
    handler: () => json({ specialties: all<any>(`SELECT id, name_ar, name_en FROM specialties ORDER BY id`) }),
  },
  {
    method: "GET",
    pattern: "/services",
    handler: (ctx: Ctx) => {
      const { page, limit, offset } = pageParams(ctx, 24);
      const type = ctx.query.get("type");
      const where = type ? `AND s.service_type = ?` : "";
      const params: any[] = type ? [type] : [];
      const rows = all<any>(
        `SELECT s.id, s.service_type, s.title, s.description, s.price_from, s.unit, s.delivery_days,
                o.name AS org_name, o.verification_status, o.city, g.name_ar AS governorate
         FROM services s
         JOIN organizations o ON o.id = s.organization_id
         LEFT JOIN governorates g ON g.id = o.governorate_id
         WHERE s.active = 1 AND o.status = 'ACTIVE' ${where}
         ORDER BY s.price_from ASC LIMIT ? OFFSET ?`,
        ...params, limit, offset
      );
      const total = one<any>(`SELECT COUNT(*) AS c FROM services s JOIN organizations o ON o.id = s.organization_id WHERE s.active = 1 AND o.status='ACTIVE' ${where}`, ...params);
      return json({ services: rows, page, limit, total: total.c });
    },
  },
];
