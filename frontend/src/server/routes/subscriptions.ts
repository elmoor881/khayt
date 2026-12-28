// ====== الاشتراكات + شراء الرصيد الاحتياطي + الفواتير (5 + 6.6 + القسم السابع) ======
import { Ctx, RouteDef, json, ok, errors, ApiError, optStr } from "@/server/route-types";
import { one, all, run, now, randomUUID } from "@/server/core/db";
import { requireUser, requireOrgMember, isAdminRole } from "@/server/core/auth";
import { getBalanceSnapshot, changePlan, createInvoiceInternal, grantReserve, renewSubscriptionInternal } from "@/server/core/engine";
import { notify, audit } from "@/server/core/lib";

export const subscriptionsRoutes: RouteDef[] = [
  {
    // الاشتراك في باقة (أو ترقية) — فاتورة PENDING تُفعَّل بتأكيد الدفع من الإدارة (5/6.6)
    method: "POST",
    pattern: "/subscriptions",
    handler: (ctx: Ctx) => {
      const user = requireUser(ctx);
      const oc = requireOrgMember(ctx);
      if (!isAdminRole(oc.member.role)) throw errors.forbidden("إدارة الاشتراك من صلاحيات مالك/مدير المنشأة.");
      const planId = String(ctx.body?.plan_id || "");
      const plan = one<any>(`SELECT * FROM message_plans WHERE id = ? AND active = 1`, planId);
      if (!plan) throw errors.notFound("الباقة غير متاحة.");
      const renewalMode = ["AUTO", "MANUAL"].includes(String(ctx.body?.renewal_mode)) ? String(ctx.body.renewal_mode) : "MANUAL";

      if (plan.price === 0) {
        // الباقة المجانية: تفعيل فوري — لكن لا إعادة تفعيل لنفس الباقة المجانية القائمة (منع تصفير الرصيد)
        const currentSub = one<any>(
          `SELECT s.*, p.price AS plan_price FROM subscriptions s JOIN message_plans p ON p.id = s.plan_id
           WHERE s.organization_id = ? AND s.status IN ('ACTIVE','TRIAL') ORDER BY s.created_at DESC LIMIT 1`,
          oc.org.id
        );
        if (currentSub && currentSub.plan_id === plan.id && currentSub.plan_price === 0 && currentSub.current_period_end > now()) {
          throw new ApiError(409, "FREE_PLAN_ACTIVE", "الباقة المجانية تعمل حالياً — تُجدد تلقائياً عند انتهاء الدورة، ولا يمكن إعادة تفعيلها لتصفير الرصيد.");
        }
        const result = changePlan(oc.org.id, plan.id, user.id);
        run(`UPDATE subscriptions SET renewal_mode = ? WHERE id = ?`, renewalMode, result.subscription_id);
        return json({ subscription_id: result.subscription_id, status: "ACTIVE", plan: plan.name, invoice_id: null }, 201);
      }
      // الباقة المدفوعة: فاتورة PENDING — لا تفعيل قبل تأكيد الدفع (6.6)
      const invId = createInvoiceInternal(
        oc.org.id, "SUBSCRIPTION", "PLAN_CHANGE", plan.id,
        `اشتراك باقة ${plan.name}`, plan.price
      );
      notify(user.id, "SUBSCRIPTION", "طلب اشتراك مُنشأ", `فاتورة اشتراك ${plan.name} بانتظار تأكيد الدفع — تُفعّل الباقة بعد التأكيد.`);
      return json({ status: "PENDING_PAYMENT", plan: plan.name, invoice_id: invId }, 201);
    },
  },
  {
    method: "GET",
    pattern: "/subscriptions/current",
    handler: (ctx: Ctx) => {
      const oc = requireOrgMember(ctx);
      const snapshot = getBalanceSnapshot(oc.org.id);
      const history = all<any>(
        `SELECT s.id, s.status, s.current_period_start, s.current_period_end, s.renewal_mode, s.created_at, p.name AS plan_name, p.price
         FROM subscriptions s JOIN message_plans p ON p.id = s.plan_id
         WHERE s.organization_id = ? ORDER BY s.created_at DESC LIMIT 20`,
        oc.org.id
      );
      return json({ ...snapshot, history });
    },
  },
  {
    // تجديد يدوي للدورة الحالية (فوري للباقة المجانية، بفاتورة للمدفوعة)
    method: "POST",
    pattern: "/subscriptions/renew",
    handler: (ctx: Ctx) => {
      const user = requireUser(ctx);
      const oc = requireOrgMember(ctx);
      if (!isAdminRole(oc.member.role)) throw errors.forbidden("تجديد الاشتراك من صلاحيات مالك/مدير المنشأة.");
      const sub = one<any>(
        `SELECT s.*, p.price, p.name AS plan_name FROM subscriptions s JOIN message_plans p ON p.id = s.plan_id
         WHERE s.organization_id = ? AND s.status IN ('ACTIVE','TRIAL','EXPIRED','PAST_DUE') ORDER BY s.created_at DESC LIMIT 1`,
        oc.org.id
      );
      if (!sub) throw errors.noSubscription();
      if (sub.price === 0) {
        renewSubscriptionInternal(sub.id, "SELF_RENEWAL_FREE", user.id);
        return ok({ status: "ACTIVE", invoice_id: null });
      }
      // تجديد مدفوع: فاتورة RENEWAL — الاستحقاق الجديد بعد تأكيد الدفع فقط (6.6)
      const invId = createInvoiceInternal(
        oc.org.id, "SUBSCRIPTION", "RENEWAL", sub.id,
        `تجديد باقة ${sub.plan_name} — دورة جديدة`, sub.price
      );
      notify(user.id, "SUBSCRIPTION", "فاتورة تجديد", "فاتورة التجديد بانتظار تأكيد الدفع — يُجدَّد الاستحقاق بعد التأكيد.");
      return ok({ status: "PENDING_PAYMENT", invoice_id: invId });
    },
  },
  {
    // شراء حزمة رصيد احتياطي — لا تضاف الوحدات قبل تأكيد الدفع (6.6)
    method: "POST",
    pattern: "/reserve-credit/purchases",
    handler: (ctx: Ctx) => {
      const user = requireUser(ctx);
      const oc = requireOrgMember(ctx);
      if (!isAdminRole(oc.member.role)) throw errors.forbidden("شراء الرصيد من صلاحيات مالك/مدير المنشأة.");
      const packId = String(ctx.body?.pack_id || "");
      const pack = one<any>(`SELECT * FROM reserve_packs WHERE id = ? AND active = 1`, packId);
      if (!pack) throw errors.notFound("الحزمة غير متاحة.");
      const invId = createInvoiceInternal(
        oc.org.id, "RESERVE_PACK", "RESERVE_PACK", pack.id,
        `شراء ${pack.name} (${pack.units} رسالة احتياطية)`, pack.price
      );
      audit(user.id, oc.org.id, "RESERVE_PURCHASE_CREATED", { entity_type: "invoice", entity_id: invId, reason: `طلب شراء ${pack.units} رسالة` });
      notify(user.id, "RESERVE", "طلب شراء رصيد", `فاتورة ${pack.name} بانتظار تأكيد الدفع — تُضاف الوحدات بعد التأكيد فقط.`);
      return json({ invoice_id: invId, status: "PENDING_PAYMENT", pack: { name: pack.name, units: pack.units, price: pack.price } }, 201);
    },
  },
  {
    method: "GET",
    pattern: "/invoices",
    handler: (ctx: Ctx) => {
      const oc = requireOrgMember(ctx);
      const invoices = all<any>(
        `SELECT i.id, i.kind, i.description, i.amount, i.currency, i.status, i.created_at, i.paid_at, i.due_at,
                (SELECT status FROM payments p WHERE p.invoice_id = i.id ORDER BY p.created_at DESC LIMIT 1) AS payment_status
         FROM invoices i WHERE i.organization_id = ? ORDER BY i.created_at DESC LIMIT 50`,
        oc.org.id
      );
      return json({ invoices });
    },
  },
  {
    // لوحة الفوترة
    method: "GET",
    pattern: "/employer/billing",
    handler: (ctx: Ctx) => {
      const oc = requireOrgMember(ctx);
      const invoices = all<any>(
        `SELECT i.*, (SELECT status FROM payments p WHERE p.invoice_id = i.id ORDER BY p.created_at DESC LIMIT 1) AS payment_status
         FROM invoices i WHERE i.organization_id = ? ORDER BY i.created_at DESC LIMIT 100`,
        oc.org.id
      );
      const totals = one<any>(
        `SELECT
          (SELECT COALESCE(SUM(amount),0) FROM invoices WHERE organization_id = ? AND status='PAID') AS total_paid,
          (SELECT COALESCE(SUM(amount),0) FROM invoices WHERE organization_id = ? AND status='PENDING') AS total_pending`,
        oc.org.id, oc.org.id
      );
      return json({ invoices, totals });
    },
  },
  {
    // نقطة Webhook لمزود الدفع — تُنشط عند تفعيل المزود (القسم السابع): التحقق من التوقيع إلزامي قبل أي إضافة
    method: "POST",
    pattern: "/payments/webhooks/provider",
    handler: (ctx: Ctx) => {
      const signature = ctx.request.headers.get("x-khayt-pay-signature");
      const secret = process.env.KHAYT_PAY_WEBHOOK_SECRET;
      if (!secret) {
        return json({ error: { code: "PROVIDER_NOT_CONFIGURED", message: "مزود الدفع غير مفعّل بعد — الدفع الحالي بتأكيد الإدارة (متاح في المواصفة)." } }, 501);
      }
      if (!signature) {
        return json({ error: { code: "MISSING_SIGNATURE", message: "توقيع Webhook مفقود." } }, 400);
      }
      // عند تفعيل المزود: التحقق من HMAC ثم نفس مسار تأكيد الدفع — الإضافة بعد التحقق فقط
      return json({ received: true, note: "قناة الاستقبال تعمل — منطق التوقيع يُفعّل بمفاتيح المزود." });
    },
  },
];
