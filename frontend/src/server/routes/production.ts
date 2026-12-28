// ====== طلبيات الإنتاج (4.4 + 4.5): 11 حالة + عروض + ترسية + اتفاق + مراحل + تسليم ======
import { Ctx, RouteDef, json, ok, errors, ApiError, optStr, optInt, optNum, pageParams } from "@/server/route-types";
import { one, all, run, now, randomUUID, tx } from "@/server/core/db";
import { requireUser, requireOrgMember, requireOrgEditor, isAdminRole, resolveUser } from "@/server/core/auth";
import { assertPlanLimit } from "@/server/core/engine";
import { notify, audit } from "@/server/core/lib";

const ORDER_STATUSES_AR: Record<string, string> = {
  DRAFT: "مسودة", PUBLISHED: "منشورة", RECEIVING_OFFERS: "استقبال عروض", REVIEWING_OFFERS: "مراجعة عروض",
  AWARDED: "مرسّاة", IN_PRODUCTION: "تحت التنفيذ", QUALITY_REVIEW: "فحص جودة", DELIVERED: "تم التسليم",
  COMPLETED: "مكتملة", CANCELLED: "ملغاة", DISPUTED: "نزاع",
};

// حالات الطلبية المتاحة للعرض العام — المسودات والملغي تظهر ضمن «طلبياتي» فقط
const PUBLIC_ORDER_STATUSES = ["PUBLISHED", "RECEIVING_OFFERS", "REVIEWING_OFFERS", "AWARDED", "IN_PRODUCTION", "QUALITY_REVIEW", "DELIVERED", "COMPLETED", "DISPUTED"];

const orderCard = (o: any) => ({
  id: o.id, product_type: o.product_type, quantity: o.quantity, target_price: o.target_price,
  currency: o.currency, deadline: o.deadline, quality_terms: o.quality_terms, delivery_location: o.delivery_location,
  status: o.status, status_ar: ORDER_STATUSES_AR[o.status] || o.status, materials: o.materials, specs: o.specs,
  design_url: o.design_url, is_demo: !!o.is_demo,
  organization: { id: o.organization_id, name: o.org_name, verification_status: o.org_verification },
  location: { governorate: o.governorate, city: o.city },
  bids_count: o.bids_count ?? undefined,
});

export const productionRoutes: RouteDef[] = [
  {
    method: "POST",
    pattern: "/production-orders",
    handler: (ctx: Ctx) => {
      const oc = requireOrgEditor(ctx);
      if (oc.org.org_type !== "FACTORY" && oc.org.org_type !== "BRAND") {
        throw errors.forbidden("نشر طلبيات الإنتاج متاح للمصانع والعلامات التجارية.");
      }
      assertPlanLimit(oc.org.id, "production_orders", "أغجز طلبية قائمة أو رقّ الباقة.");
      const productType = String(ctx.body?.product_type || "").trim();
      const quantity = optInt(ctx, "quantity", 1, 1_000_000);
      if (productType.length < 3) throw new ApiError(422, "BAD_PRODUCT", "نوع المنتج مطلوب.");
      if (!quantity) throw new ApiError(422, "BAD_QUANTITY", "الكمية مطلوبة (> 0).");
      const id = randomUUID();
      const publish = ctx.body?.publish === true;
      const designUrlProvided = optStr(ctx, "design_url", 500);
      run(
        `INSERT INTO production_orders (id, organization_id, product_type, quantity, design_url, specs, materials, target_price,
          currency, deadline, quality_terms, delivery_location, status, is_demo, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'EGP', ?, ?, ?, ?, 0, ?, ?)`,
        id, oc.org.id, productType, quantity, designUrlProvided, optStr(ctx, "specs", 4000),
        optStr(ctx, "materials", 2000), optNum(ctx, "target_price", 0, 100_000_000),
        optStr(ctx, "deadline", 10), optStr(ctx, "quality_terms", 2000), optStr(ctx, "delivery_location", 300),
        publish ? "PUBLISHED" : "DRAFT", now(), now()
      );
      const specsList = ctx.body?.specs_list;
      if (Array.isArray(specsList)) {
        for (const s of specsList.slice(0, 20)) {
          const k = String(s?.key || "").trim(), v = String(s?.value || "").trim();
          if (k && v) run(`INSERT INTO production_specs (order_id, spec_key, spec_value) VALUES (?, ?, ?)`, id, k.slice(0, 100), v.slice(0, 500));
        }
      }
      audit(null, oc.org.id, "PRODUCTION_ORDER_CREATED", { entity_type: "production_order", entity_id: id, quantity, reason: `طلبية ${productType} ×${quantity}` });
      // ====== ربط صور التصميم المرفوعة مسبقاً بالطلبية الجديدة (5.6) ======
      const imageIds = Array.isArray(ctx.body?.image_ids) ? ctx.body.image_ids.map((x: any) => String(x)).slice(0, 8) : [];
      let firstImageUrl: string | null = null;
      for (const imgId of imageIds) {
        const img = one<any>(`SELECT id FROM uploaded_images WHERE id = ? AND owner_org_id = ? AND context = 'PRODUCTION_ORDER' AND status = 'ACTIVE'`, imgId, oc.org.id);
        if (!img) continue;
        const upd = run(`UPDATE uploaded_images SET ref_id = ? WHERE id = ? AND ref_id IS NULL`, id, imgId);
        if (upd.changes > 0 && !firstImageUrl) firstImageUrl = `/api/v1/images/${imgId}`;
      }
      if (firstImageUrl && !designUrlProvided) {
        run(`UPDATE production_orders SET design_url = ? WHERE id = ?`, firstImageUrl, id);
      }
      return json({ order: { id, status: publish ? "PUBLISHED" : "DRAFT" } }, 201);
    },
  },
  {
    method: "GET",
    pattern: "/production-orders",
    handler: (ctx: Ctx) => {
      const { page, limit, offset } = pageParams(ctx, 20);
      const status = ctx.query.get("status");
      const where: string[] = [`po.status IN ('PUBLISHED','RECEIVING_OFFERS','REVIEWING_OFFERS')`];
      const params: any[] = [];
      if (status && status !== "ALL") {
        if (!PUBLIC_ORDER_STATUSES.includes(status)) throw new ApiError(422, "BAD_STATUS", "حالة الطلبية غير متاحة للعرض العام — استخدم «طلبياتي».");
        where[0] = `po.status = ?`; params.push(status);
      }
      if (ctx.query.get("mine") === "1") {
        const oc = requireOrgMember(ctx);
        where.length = 0;
        params.length = 0;
        where.push(`po.organization_id = ?`);
        params.push(oc.org.id);
      }
      const rows = all<any>(
        `SELECT po.*, o.name AS org_name, o.verification_status AS org_verification, g.name_ar AS governorate,
                (SELECT COUNT(*) FROM production_bids b WHERE b.order_id = po.id) AS bids_count
         FROM production_orders po
         JOIN organizations o ON o.id = po.organization_id
         LEFT JOIN governorates g ON g.id = o.governorate_id
         WHERE ${where.join(" AND ")}
         ORDER BY po.created_at DESC
         LIMIT ? OFFSET ?`,
        ...params, limit, offset
      );
      const total = one<any>(
        `SELECT COUNT(*) AS c FROM production_orders po WHERE ${where.join(" AND ")}`,
        ...params
      );
      return json({ orders: rows.map(orderCard), page, limit, total: total.c });
    },
  },
  {
    method: "GET",
    pattern: "/production-orders/:id",
    handler: (ctx: Ctx) => {
      const o = one<any>(
        `SELECT po.*, o.name AS org_name, o.verification_status AS org_verification, o.profile_level AS org_level,
                g.name_ar AS governorate, o.city, po.delivery_location
         FROM production_orders po
         JOIN organizations o ON o.id = po.organization_id
         LEFT JOIN governorates g ON g.id = o.governorate_id
         WHERE po.id = ?`,
        ctx.params.id
      );
      if (!o) throw errors.notFound("الطلبية غير موجودة.");
      // المسودات وغير المنشور: أصحاب المنشأة فقط — لا تُكشف للزوار
      const detailUser = ctx.cookies["khayt_session"] ? safeResolveUser(ctx) : null;
      const detailMyOrgs = detailUser
        ? all<any>(`SELECT organization_id FROM organization_members WHERE user_id = ? AND status='ACTIVE'`, detailUser.id).map((r: any) => r.organization_id)
        : [];
      if (!PUBLIC_ORDER_STATUSES.includes(o.status)) {
        if (!detailUser || (!detailMyOrgs.includes(o.organization_id) && detailUser.user_type !== "ADMIN")) {
          throw errors.notFound("الطلبية غير موجودة.");
        }
      }
      const specs = all<any>(`SELECT spec_key, spec_value FROM production_specs WHERE order_id = ?`, ctx.params.id);
      const images = all<any>(
        `SELECT id, caption, mime, bytes, created_at FROM uploaded_images WHERE context = 'PRODUCTION_ORDER' AND ref_id = ? AND status = 'ACTIVE' ORDER BY created_at ASC`,
        ctx.params.id
      ).map((r: any) => ({ id: r.id, url: `/api/v1/images/${r.id}`, caption: r.caption, bytes: r.bytes, created_at: r.created_at }));
      // العروض: المصنع يرى الكل، الورشة ترى عرضها فقط، غير المسجلين لا يروا الأسعار
      const user = detailUser;
      let bids: any[] = [];
      if (user) {
        const myOrgs = detailMyOrgs;
        if (myOrgs.includes(o.organization_id)) {
          bids = all<any>(
            `SELECT b.*, w.name AS bidder_name, w2.machines_count, w2.capacity_per_day, w2.lead_time_days, org2.city, org2.verification_status AS bidder_verification, org2.rating_avg AS bidder_rating, org2.rating_count AS bidder_rating_count
             FROM production_bids b
             JOIN organizations w ON w.id = b.bidder_organization_id
             LEFT JOIN workshops w2 ON w2.organization_id = w.id
             LEFT JOIN organizations org2 ON org2.id = b.bidder_organization_id
             WHERE b.order_id = ? ORDER BY b.total_price ASC`,
            ctx.params.id
          );
        } else {
          bids = all<any>(
            `SELECT b.id, b.bidder_organization_id, b.duration_days, b.status, b.created_at, w.name AS bidder_name,
                    (SELECT capacity_per_day FROM workshops WHERE organization_id = b.bidder_organization_id) AS capacity_per_day
             FROM production_bids b JOIN organizations w ON w.id = b.bidder_organization_id
             WHERE b.order_id = ? AND b.bidder_organization_id IN (${myOrgs.map(() => "?").join(",") || "''"})`,
            ctx.params.id, ...myOrgs
          );
        }
      }
      const agreement = one<any>(`SELECT id FROM production_agreements WHERE order_id = ?`, ctx.params.id);
      return json({
        order: { ...orderCard(o), specs_list: specs, deadline: o.deadline, images },
        bids,
        has_agreement: !!agreement,
      });
    },
  },
  {
    method: "POST",
    pattern: "/production-orders/:id/publish",
    handler: (ctx: Ctx) => {
      const oc = requireOrgEditor(ctx);
      const o = one<any>(`SELECT * FROM production_orders WHERE id = ?`, ctx.params.id);
      if (!o || o.organization_id !== oc.org.id) throw errors.notFound("الطلبية غير موجودة ضمن منشأتك.");
      if (o.status !== "DRAFT") throw errors.forbidden("النشر متاح من المسودة فقط.");
      run(`UPDATE production_orders SET status = 'RECEIVING_OFFERS', updated_at = ? WHERE id = ?`, now(), ctx.params.id);
      return ok({ status: "RECEIVING_OFFERS" });
    },
  },
  {
    method: "PUT",
    pattern: "/production-orders/:id",
    handler: (ctx: Ctx) => {
      const oc = requireOrgEditor(ctx);
      const o = one<any>(`SELECT * FROM production_orders WHERE id = ?`, ctx.params.id);
      if (!o || o.organization_id !== oc.org.id) throw errors.notFound("الطلبية غير موجودة ضمن منشأتك.");
      if (o.status !== "DRAFT") throw errors.forbidden("التعديل متاح للمسودات فقط (يُسجَّل كل تعديل لاحقاً بموافقة الأطراف — 4.5).");
      run(
        `UPDATE production_orders SET product_type = ?, quantity = ?, design_url = ?, specs = ?, materials = ?, target_price = ?,
          deadline = ?, quality_terms = ?, delivery_location = ?, updated_at = ? WHERE id = ?`,
        optStr(ctx, "product_type", 300) ?? o.product_type,
        optInt(ctx, "quantity", 1, 1_000_000) ?? o.quantity,
        optStr(ctx, "design_url", 500) ?? o.design_url,
        optStr(ctx, "specs", 4000) ?? o.specs,
        optStr(ctx, "materials", 2000) ?? o.materials,
        optNum(ctx, "target_price", 0, 100_000_000) ?? o.target_price,
        optStr(ctx, "deadline", 10) ?? o.deadline,
        optStr(ctx, "quality_terms", 2000) ?? o.quality_terms,
        optStr(ctx, "delivery_location", 300) ?? o.delivery_location,
        now(), ctx.params.id
      );
      return ok({ updated: true });
    },
  },
  {
    // عرض الورشة (4.4)
    method: "POST",
    pattern: "/production-orders/:id/bids",
    handler: (ctx: Ctx) => {
      const oc = requireOrgEditor(ctx);
      if (oc.org.org_type !== "WORKSHOP") throw errors.forbidden("تقديم العروض متاح للورش.");
      const o = one<any>(`SELECT * FROM production_orders WHERE id = ?`, ctx.params.id);
      if (!o) throw errors.notFound("الطلبية غير موجودة.");
      if (o.status !== "RECEIVING_OFFERS" && o.status !== "PUBLISHED") {
        throw errors.forbidden("الطلبية ليست في مرحلة استقبال العروض.");
      }
      const workshop = one<any>(`SELECT * FROM workshops WHERE organization_id = ?`, oc.org.id);
      if (workshop && !workshop.accepting_orders) throw errors.forbidden("ورشتك مغلقة أمام الطلبيات — فعّل استقبال الطلبيات أولاً.");
      const unitPrice = optNum(ctx, "unit_price", 0.01, 100_000);
      const totalPrice = optNum(ctx, "total_price", 0.01, 100_000_000);
      const durationDays = optInt(ctx, "duration_days", 1, 365);
      if (!unitPrice || !totalPrice || !durationDays) {
        throw new ApiError(422, "MISSING_BID_FIELDS", "سعر الوحدة والسعر الإجمالي ومدة التنفيذ إلزامية.");
      }
      const dup = one<any>(`SELECT id FROM production_bids WHERE order_id = ? AND bidder_organization_id = ?`, ctx.params.id, oc.org.id);
      if (dup) throw new ApiError(409, "ALREADY_BID", "ورشتك قدّمت عرضاً لهذه الطلبية بالفعل — عدّله من قائمة عروضك.");
      const id = randomUUID();
      run(
        `INSERT INTO production_bids (id, order_id, bidder_organization_id, unit_price, total_price, duration_days, monthly_capacity, conditions, notes, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'SUBMITTED', ?)`,
        id, ctx.params.id, oc.org.id, unitPrice, totalPrice, durationDays,
        optInt(ctx, "monthly_capacity", 0, 1_000_000), optStr(ctx, "conditions", 1000), optStr(ctx, "notes", 2000), now()
      );
      // إشعار المصنع (مجاني)
      const owners = all<any>(`SELECT user_id FROM organization_members WHERE organization_id = ? AND can_message = 1 AND status='ACTIVE'`, o.organization_id);
      for (const ow of owners) notify(ow.user_id, "BID_RECEIVED", "عرض سعر جديد", `قدّمت ورشة عرضاً على طلبية «${o.product_type}».`, `/employer/production/${ctx.params.id}`);
      audit(null, oc.org.id, "BID_SUBMITTED", { entity_type: "production_bid", entity_id: id, reason: `عرض ${totalPrice} ج.م / ${durationDays} يوم` });
      return json({ bid: { id, status: "SUBMITTED" } }, 201);
    },
  },
  {
    // مراجعة العروض → مقارنة + الترسية
    method: "POST",
    pattern: "/production-orders/:id/award",
    handler: (ctx: Ctx) => {
      const oc = requireOrgEditor(ctx);
      const o = one<any>(`SELECT * FROM production_orders WHERE id = ?`, ctx.params.id);
      if (!o || o.organization_id !== oc.org.id) throw errors.notFound("الطلبية غير موجودة ضمن منشأتك.");
      if (!["RECEIVING_OFFERS", "REVIEWING_OFFERS", "PUBLISHED"].includes(o.status)) {
        throw errors.forbidden("الترسية متاحة قبل بدء التنفيذ فقط.");
      }
      const bidId = String(ctx.body?.bid_id || "");
      const bid = one<any>(`SELECT * FROM production_bids WHERE id = ? AND order_id = ?`, bidId, ctx.params.id);
      if (!bid) throw errors.notFound("العرض غير موجود لهذه الطلبية.");
      if (bid.status !== "SUBMITTED" && bid.status !== "UNDER_REVIEW") throw errors.forbidden("العرض غير متاح للترسية.");
      return tx(() => {
        const agrId = randomUUID();
        const termsSnapshot = JSON.stringify({
          order_id: o.id, product_type: o.product_type, quantity: o.quantity, specs: o.specs, materials: o.materials,
          quality_terms: o.quality_terms, deadline: o.deadline, delivery_location: o.delivery_location,
          unit_price: bid.unit_price, total_price: bid.total_price, duration_days: bid.duration_days,
          conditions: bid.conditions, notes: bid.notes, awarded_at: now(),
        });
        run(
          `INSERT INTO production_agreements (id, order_id, bid_id, factory_organization_id, workshop_organization_id,
            unit_price, total_price, duration_days, deadline, terms_snapshot, status, created_at, signed_factory_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?)`,
          agrId, o.id, bid.id, o.organization_id, bid.bidder_organization_id,
          bid.unit_price, bid.total_price, bid.duration_days, o.deadline, termsSnapshot, now(), now()
        );
        run(`UPDATE production_orders SET status = 'AWARDED', awarded_bid_id = ?, updated_at = ? WHERE id = ?`, bid.id, now(), o.id);
        run(`UPDATE production_bids SET status = 'ACCEPTED' WHERE id = ?`, bid.id);
        run(`UPDATE production_bids SET status = 'REJECTED' WHERE order_id = ? AND id != ? AND status = 'SUBMITTED'`, o.id, bid.id);
        // مراحل التنفيذ الافتراضية (قابلة للتعديل)
        const milestones: [string, number, string][] = [
          ["تجهيز الخامات والباترون", 5, "إعداد القماش والباترونات وفق المواصفات"],
          ["قص وتجميع الدفعات", Math.floor(bid.duration_days * 0.4), "قص الطبقات وبدء التجميع"],
          ["خياطة وتشطيب", Math.floor(bid.duration_days * 0.7), "التنفيذ الكامل وفق خطة السعة"],
          ["فحص الجودة والتغليف", Math.max(1, bid.duration_days - 2), "فحص 2% عشوائي + تغليف"],
          ["التسليم النهائي", bid.duration_days, "التسليم لموقع الاستلام المتفق"],
        ];
        let seq = 0;
        for (const [title, due, desc] of milestones) {
          seq++;
          run(
            `INSERT INTO production_milestones (id, agreement_id, seq, title, description, due_date, status)
             VALUES (?, ?, ?, ?, ?, ?, 'PENDING')`,
            randomUUID(), agrId, seq, title, desc,
            new Date(Date.now() + due * 86400_000).toISOString().slice(0, 10)
          );
        }
        audit(null, oc.org.id, "BID_AWARDED", { entity_type: "production_agreement", entity_id: agrId, reference_id: bid.id, reason: `ترسية عرض بقيمة ${bid.total_price} ج.م — لا عمولة (القسم السابع)` });
        // إشعار الورشة
        const wsOwners = all<any>(`SELECT user_id FROM organization_members WHERE organization_id = ? AND can_message = 1 AND status='ACTIVE'`, bid.bidder_organization_id);
        for (const w of wsOwners) notify(w.user_id, "BID_AWARDED", "تمت ترسية عرضكم", `فاز عرضكم بطلبية «${o.product_type}» — افتح الاتفاقية ومراحل التنفيذ.`, `/employer/production`);
        return json({ agreement_id: agrId, status: "AWARDED" });
      });
    },
  },
  {
    method: "POST",
    pattern: "/production-orders/:id/review-offers",
    handler: (ctx: Ctx) => {
      const oc = requireOrgEditor(ctx);
      const o = one<any>(`SELECT * FROM production_orders WHERE id = ?`, ctx.params.id);
      if (!o || o.organization_id !== oc.org.id) throw errors.notFound("الطلبية غير موجودة ضمن منشأتك.");
      if (o.status !== "RECEIVING_OFFERS") throw errors.forbidden("الطلبية ليست في مرحلة استقبال العروض.");
      run(`UPDATE production_orders SET status = 'REVIEWING_OFFERS', updated_at = ? WHERE id = ?`, now(), ctx.params.id);
      run(`UPDATE production_bids SET status = 'UNDER_REVIEW' WHERE order_id = ? AND status = 'SUBMITTED'`, ctx.params.id);
      return ok({ status: "REVIEWING_OFFERS" });
    },
  },
  {
    method: "POST",
    pattern: "/production-orders/:id/start-production",
    handler: (ctx: Ctx) => {
      // بدء التنفيذ (اتفاقية موقعة من الطرفين)
      const oc = requireOrgEditor(ctx);
      const agr = one<any>(`SELECT a.*, po.organization_id AS factory_org, po.status AS order_status FROM production_agreements a JOIN production_orders po ON po.id = a.order_id WHERE a.order_id = ?`, ctx.params.id);
      if (!agr) throw errors.notFound("لا توجد اتفاقية لهذه الطلبية.");
      const myOrgs = [agr.factory_organization_id, agr.workshop_organization_id];
      if (!myOrgs.includes(oc.org.id)) throw errors.forbidden("الطلبية ليست ضمن تعاقدات منشأتك.");
      if (agr.status !== "ACTIVE" || !agr.signed_factory_at || !agr.signed_workshop_at) {
        throw errors.forbidden("بدء الإنتاج يتطلب توقيع الاتفاقية من الطرفين.");
      }
      if (agr.order_status !== "AWARDED") throw errors.forbidden("بدء التنفيذ متاح للطلبيات المرسّاة فقط (AWARDED) — الطلبية في حالة " + agr.order_status + ".");
      run(`UPDATE production_orders SET status = 'IN_PRODUCTION', updated_at = ? WHERE id = ?`, now(), ctx.params.id);
      run(`UPDATE production_milestones SET status = 'IN_PROGRESS' WHERE agreement_id = ? AND seq = 1`, agr.id);
      return ok({ status: "IN_PRODUCTION" });
    },
  },
  {
    // الاتفاقية لطلبية معينة — لصفحة إدارة الطلبية
    method: "GET",
    pattern: "/agreements/of-order/:id",
    handler: (ctx: Ctx) => {
      const user = requireUser(ctx);
      const agr = one<any>(
        `SELECT a.*, po.product_type, po.quantity FROM production_agreements a JOIN production_orders po ON po.id = a.order_id WHERE a.order_id = ?`,
        ctx.params.id
      );
      if (!agr) return json({ agreement: null });
      const myOrgs = all<any>(`SELECT organization_id FROM organization_members WHERE user_id = ? AND status='ACTIVE'`, user.id).map((r: any) => r.organization_id);
      if (!myOrgs.includes(agr.factory_organization_id) && !myOrgs.includes(agr.workshop_organization_id) && user.user_type !== "ADMIN") {
        throw errors.forbidden("الاتفاقية ليست ضمن منشأتك.");
      }
      const milestones = all<any>(`SELECT * FROM production_milestones WHERE agreement_id = ? ORDER BY seq`, agr.id);
      const deliveries = all<any>(`SELECT * FROM production_deliveries WHERE agreement_id = ? ORDER BY delivered_at DESC`, agr.id);
      return json({ agreement: { ...agr, milestones, deliveries, terms: JSON.parse(agr.terms_snapshot) } });
    },
  },
  {
    // اتفاقيات منشأتي (مصنع أو ورشة)
    method: "GET",
    pattern: "/agreements/mine",
    handler: (ctx: Ctx) => {
      const oc = requireOrgMember(ctx);
      const rows = all<any>(
        `SELECT a.*, po.product_type, po.quantity, po.status AS order_status,
                fo.name AS factory_name, wo.name AS workshop_name
         FROM production_agreements a
         JOIN production_orders po ON po.id = a.order_id
         LEFT JOIN organizations fo ON fo.id = a.factory_organization_id
         LEFT JOIN organizations wo ON wo.id = a.workshop_organization_id
         WHERE a.factory_organization_id = ? OR a.workshop_organization_id = ?
         ORDER BY a.created_at DESC`,
        oc.org.id, oc.org.id
      );
      return json({ agreements: rows });
    },
  },
  {
    method: "GET",
    pattern: "/agreements/:id",
    handler: (ctx: Ctx) => {
      const user = requireUser(ctx);
      const agr = one<any>(
        `SELECT a.*, o.product_type, o.quantity, o.deadline AS order_deadline, po.org AS factory_name
         FROM production_agreements a
         JOIN production_orders o ON o.id = a.order_id
         LEFT JOIN (SELECT name AS org, id FROM organizations) po ON po.id = a.factory_organization_id
         WHERE a.id = ?`,
        ctx.params.id
      );
      if (!agr) throw errors.notFound("الاتفاقية غير موجودة.");
      const myOrgs = all<any>(`SELECT organization_id FROM organization_members WHERE user_id = ? AND status='ACTIVE'`, user.id).map((r: any) => r.organization_id);
      if (!myOrgs.includes(agr.factory_organization_id) && !myOrgs.includes(agr.workshop_organization_id) && user.user_type !== "ADMIN") {
        throw errors.forbidden("الاتفاقية ليست ضمن منشأتك.");
      }
      const milestones = all<any>(`SELECT * FROM production_milestones WHERE agreement_id = ? ORDER BY seq`, ctx.params.id);
      const deliveries = all<any>(`SELECT * FROM production_deliveries WHERE agreement_id = ? ORDER BY delivered_at DESC`, ctx.params.id);
      const workshop = one<any>(`SELECT name FROM organizations WHERE id = ?`, agr.workshop_organization_id);
      return json({
        agreement: { ...agr, terms: JSON.parse(agr.terms_snapshot), factory_name: agr.factory_name, workshop_name: workshop.name },
        milestones, deliveries,
      });
    },
  },
  {
    // توقيع الاتفاقية (كل طرف يوقع من جهته — تسجيل التعديلات بموافقة الأطراف 4.5)
    method: "POST",
    pattern: "/agreements/:id/sign",
    handler: (ctx: Ctx) => {
      const oc = requireOrgEditor(ctx);
      const agr = one<any>(`SELECT * FROM production_agreements WHERE id = ?`, ctx.params.id);
      if (!agr) throw errors.notFound("الاتفاقية غير موجودة.");
      if (agr.status !== "ACTIVE") throw errors.forbidden("توقيع اتفاقية غير نشطة غير ممكن.");
      if (agr.factory_organization_id === oc.org.id) {
        if (agr.signed_factory_at) throw new ApiError(409, "ALREADY_SIGNED", "وقّعت منشأتك هذه الاتفاقية مسبقاً.");
        run(`UPDATE production_agreements SET signed_factory_at = ? WHERE id = ?`, now(), agr.id);
      } else if (agr.workshop_organization_id === oc.org.id) {
        if (agr.signed_workshop_at) throw new ApiError(409, "ALREADY_SIGNED", "وقّعت منشأتك هذه الاتفاقية مسبقاً.");
        run(`UPDATE production_agreements SET signed_workshop_at = ? WHERE id = ?`, now(), agr.id);
      } else {
        throw errors.forbidden("الاتفاقية ليست ضمن منشأتك.");
      }
      return ok({ signed: true });
    },
  },
  {
    method: "PUT",
    pattern: "/agreements/:id/milestones/:mid",
    handler: (ctx: Ctx) => {
      const oc = requireOrgEditor(ctx);
      const agr = one<any>(`SELECT * FROM production_agreements WHERE id = ?`, ctx.params.id);
      if (!agr) throw errors.notFound("الاتفاقية غير موجودة.");
      if (agr.workshop_organization_id !== oc.org.id) throw errors.forbidden("تحديث المراحل من صلاحيات الورشة المنفذة.");
      const m = one<any>(`SELECT * FROM production_milestones WHERE id = ? AND agreement_id = ?`, ctx.params.mid, ctx.params.id);
      if (!m) throw errors.notFound("المرحلة غير موجودة.");
      const status = String(ctx.body?.status || "");
      if (!["IN_PROGRESS", "DONE", "LATE", "CANCELLED"].includes(status)) throw new ApiError(422, "BAD_STATUS", "حالة المرحلة غير صالحة.");
      // انتقالات أحادية الاتجاه — لا رجوع بعد الإنجاز
      const msOrder: Record<string, number> = { PENDING: 0, IN_PROGRESS: 1, DONE: 2, LATE: 2 };
      if ((msOrder[status] ?? 99) <= (msOrder[m.status] ?? 99)) {
        throw errors.forbidden("انتقال حالة المرحلة غير صالح — لا رجوع بعد الإنجاز.");
      }
      if (status === "CANCELLED" && !["PENDING", "IN_PROGRESS"].includes(m.status)) {
        throw errors.forbidden("لا يمكن إلغاء مرحلة منجزة.");
      }
      run(`UPDATE production_milestones SET status = ?, done_at = ? WHERE id = ?`, status, status === "DONE" ? now() : m.done_at, m.id);
      return ok({ status });
    },
  },
  {
    method: "POST",
    pattern: "/agreements/:id/deliveries",
    handler: (ctx: Ctx) => {
      const oc = requireOrgEditor(ctx);
      const agr = one<any>(`SELECT * FROM production_agreements WHERE id = ?`, ctx.params.id);
      if (!agr || agr.workshop_organization_id !== oc.org.id) throw errors.forbidden("تسجيل التسليمات من صلاحيات الورشة.");
      const quantity = optInt(ctx, "quantity", 1, 1_000_000);
      if (!quantity) throw new ApiError(422, "BAD_QUANTITY", "كمية التسليم مطلوبة.");
      const id = randomUUID();
      run(
        `INSERT INTO production_deliveries (id, agreement_id, milestone_id, quantity, notes, status, delivered_at)
         VALUES (?, ?, ?, ?, ?, 'PENDING', ?)`,
        id, ctx.params.id, optStr(ctx, "milestone_id", 50), quantity, optStr(ctx, "notes", 1000), now()
      );
      return json({ delivery: { id, status: "PENDING" } }, 201);
    },
  },
  {
    method: "PUT",
    pattern: "/agreements/:id/deliveries/:did",
    handler: (ctx: Ctx) => {
      const oc = requireOrgEditor(ctx);
      const agr = one<any>(`SELECT * FROM production_agreements WHERE id = ?`, ctx.params.id);
      if (!agr || agr.factory_organization_id !== oc.org.id) throw errors.forbidden("مراجعة التسليمات من صلاحيات المصنع (فحص الجودة).");
      const d = one<any>(`SELECT * FROM production_deliveries WHERE id = ? AND agreement_id = ?`, ctx.params.did, ctx.params.id);
      if (!d) throw errors.notFound("التسليم غير موجود.");
      const status = String(ctx.body?.status || "");
      if (!["APPROVED", "REJECTED"].includes(status)) throw new ApiError(422, "BAD_STATUS", "الحالة APPROVED أو REJECTED.");
      run(`UPDATE production_deliveries SET status = ?, reviewed_at = ? WHERE id = ?`, status, now(), d.id);
      if (status === "APPROVED") {
        const total = one<any>(`SELECT COALESCE(SUM(quantity),0) AS s FROM production_deliveries WHERE agreement_id = ? AND status='APPROVED'`, ctx.params.id);
        const order = one<any>(`SELECT quantity FROM production_orders WHERE id = ?`, agr.order_id);
        if (total.s >= order.quantity) {
          run(`UPDATE production_orders SET status = 'DELIVERED', updated_at = ? WHERE id = ?`, now(), agr.order_id);
        } else {
          run(`UPDATE production_orders SET status = 'IN_PRODUCTION', updated_at = ? WHERE id = ? AND status != 'IN_PRODUCTION'`, now(), agr.order_id);
        }
      }
      return ok({ status });
    },
  },
  {
    method: "POST",
    pattern: "/production-orders/:id/complete",
    handler: (ctx: Ctx) => {
      const oc = requireOrgEditor(ctx);
      const o = one<any>(`SELECT * FROM production_orders WHERE id = ?`, ctx.params.id);
      if (!o || o.organization_id !== oc.org.id) throw errors.notFound("الطلبية غير موجودة ضمن منشأتك.");
      if (!["DELIVERED", "QUALITY_REVIEW"].includes(o.status)) throw errors.forbidden("الإكمال متاح بعد التسليم أو فحص الجودة.");
      const agr = one<any>(`SELECT * FROM production_agreements WHERE order_id = ?`, o.id);
      run(`UPDATE production_orders SET status = 'COMPLETED', updated_at = ? WHERE id = ?`, now(), o.id);
      if (agr) run(`UPDATE production_agreements SET status = 'COMPLETED', completed_at = ? WHERE id = ?`, now(), agr.id);
      if (agr) {
        const wsOwners = all<any>(`SELECT user_id FROM organization_members WHERE organization_id = ? AND can_message = 1 AND status='ACTIVE'`, agr.workshop_organization_id);
        for (const w of wsOwners) notify(w.user_id, "ORDER_COMPLETED", "اكتملت الاتفاقية", "يمكنكم الآن تقييم التعامل — التقييم متاح بعد اكتمال موثق.", `/employer/production`);
      }
      audit(null, oc.org.id, "ORDER_COMPLETED", { entity_type: "production_order", entity_id: o.id, reason: "إكمال موثق — يفتح التقييم المتبادل" });
      return ok({ status: "COMPLETED" });
    },
  },
  {
    method: "POST",
    pattern: "/production-orders/:id/cancel",
    handler: (ctx: Ctx) => {
      const oc = requireOrgEditor(ctx);
      const o = one<any>(`SELECT * FROM production_orders WHERE id = ?`, ctx.params.id);
      if (!o || o.organization_id !== oc.org.id) throw errors.notFound("الطلبية غير موجودة ضمن منشأتك.");
      if (["COMPLETED", "CANCELLED"].includes(o.status)) throw errors.forbidden("لا يمكن إلغاء طلبية مكتملة أو ملغاة.");
      run(`UPDATE production_orders SET status = 'CANCELLED', updated_at = ? WHERE id = ?`, now(), o.id);
      // إلغاء الاتفاقية المرتبطة أيضاً — لا تبقى نشطة على طلبية ملغاة
      run(`UPDATE production_agreements SET status = 'CANCELLED' WHERE order_id = ? AND status IN ('ACTIVE','DISPUTED')`, o.id);
      return ok({ status: "CANCELLED" });
    },
  },
  {
    method: "POST",
    pattern: "/production-orders/:id/dispute",
    handler: (ctx: Ctx) => {
      const user = requireUser(ctx);
      const oc = requireOrgEditor(ctx);
      const o = one<any>(`SELECT * FROM production_orders WHERE id = ?`, ctx.params.id);
      if (!o) throw errors.notFound("الطلبية غير موجودة.");
      const agr = one<any>(`SELECT * FROM production_agreements WHERE order_id = ?`, o.id);
      const involved = agr ? [o.organization_id, agr.workshop_organization_id] : [o.organization_id];
      if (!involved.includes(oc.org.id)) throw errors.forbidden("الطلبية ليست ضمن تعاقدات منشأتك.");
      if (!agr) throw errors.forbidden("النزاع يتطلب اتفاقية قائمة.");
      run(`UPDATE production_orders SET status = 'DISPUTED', updated_at = ? WHERE id = ?`, now(), o.id);
      run(`UPDATE production_agreements SET status = 'DISPUTED' WHERE id = ?`, agr.id);
      run(
        `INSERT INTO moderation_reports (id, reporter_user_id, target_type, target_id, conversation_id, reason, details, status, created_at)
         VALUES (?, ?, 'ORDER', ?, NULL, 'نزاع على طلبية إنتاج', ?, 'OPEN', ?)`,
        randomUUID(), user.id, o.id, optStr(ctx, "reason", 2000) || "نزاع مفتوح من أحد الأطراف", now()
      );
      return ok({ status: "DISPUTED" });
    },
  },
  // ====== لوحة الورشة: الطلبيات والعروض الخاصة بها ======
  {
    method: "GET",
    pattern: "/workshop/bids",
    handler: (ctx: Ctx) => {
      const oc = requireOrgMember(ctx);
      const rows = all<any>(
        `SELECT b.*, po.product_type, po.quantity, po.deadline, po.status AS order_status, po.target_price,
                o.name AS factory_name, o.verification_status AS factory_verification, g.name_ar AS governorate, o.city
         FROM production_bids b
         JOIN production_orders po ON po.id = b.order_id
         JOIN organizations o ON o.id = po.organization_id
         LEFT JOIN governorates g ON g.id = o.governorate_id
         WHERE b.bidder_organization_id = ?
         ORDER BY b.created_at DESC`,
        oc.org.id
      );
      return json({ bids: rows });
    },
  },
  {
    method: "PUT",
    pattern: "/workshop/bids/:id",
    handler: (ctx: Ctx) => {
      const oc = requireOrgEditor(ctx);
      const b = one<any>(`SELECT * FROM production_bids WHERE id = ? AND bidder_organization_id = ?`, ctx.params.id, oc.org.id);
      if (!b) throw errors.notFound("العرض غير موجود.");
      if (b.status !== "SUBMITTED") throw errors.forbidden("التعديل متاح للعروض غير المحسومة فقط.");
      const order = one<any>(`SELECT status FROM production_orders WHERE id = ?`, b.order_id);
      if (order && !["RECEIVING_OFFERS", "PUBLISHED"].includes(order.status)) throw errors.forbidden("الطلبية خرجت من مرحلة العروض.");
      run(
        `UPDATE production_bids SET unit_price = ?, total_price = ?, duration_days = ?, monthly_capacity = ?, conditions = ?, notes = ? WHERE id = ?`,
        optNum(ctx, "unit_price", 0.01, 100_000) ?? b.unit_price,
        optNum(ctx, "total_price", 0.01, 100_000_000) ?? b.total_price,
        optInt(ctx, "duration_days", 1, 365) ?? b.duration_days,
        optInt(ctx, "monthly_capacity", 0, 1_000_000) ?? b.monthly_capacity,
        optStr(ctx, "conditions", 1000) ?? b.conditions,
        optStr(ctx, "notes", 2000) ?? b.notes,
        b.id
      );
      return ok({ updated: true });
    },
  },
];

function safeResolveUser(ctx: Ctx): any {
  return resolveUser(ctx);
}
