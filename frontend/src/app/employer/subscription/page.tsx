"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/shells";
import { PageHeader, Spinner, Badge, Money, STATUS_AR, StatusBadge } from "@/components/ui";
import { api, fmtDate, EGP } from "@/lib/client";

export default function EmployerSubscription() {
  const [data, setData] = useState<any>(null);
  const [plans, setPlans] = useState<any[]>([]);
  const [packs, setPacks] = useState<any[]>([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const load = () => {
    api.get("/subscriptions/current").then(setData).catch(() => setData(null));
    api.get("/plans").then((d: any) => setPlans(d.plans)).catch(() => {});
    api.get("/reserve-packs").then((d: any) => setPacks(d.packs)).catch(() => {});
  };
  useEffect(load, []);

  const subscribe = async (planId: string) => {
    setBusy(true); setMsg("");
    try {
      const d = await api.post("/subscriptions", { plan_id: planId });
      setMsg(d.status === "PENDING_PAYMENT"
        ? "أُنشئت فاتورة الباقة — تُفعَّل بعد تأكيد الدفع من الإدارة (شاهدها في الفوترة أو أكدها من لوحة الإدارة ← Payments)."
        : "فُعّلت الباقة المجانية فوراً.");
      load();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  const renew = async () => {
    setBusy(true); setMsg("");
    try {
      const d = await api.post("/subscriptions/renew");
      setMsg(d.status === "PENDING_PAYMENT" ? "أُنشئت فاتورة تجديد — الاستحقاق الجديد بعد تأكيد الدفع." : "جُددت الدورة — الرسائل المخصصة صُفّرت والاحتياطي محفوظ.");
      load();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  const buyPack = async (packId: string) => {
    setBusy(true); setMsg("");
    try {
      const d = await api.post("/reserve-credit/purchases", { pack_id: packId });
      setMsg(`أُنشئت فاتورة شراء الحزمة (${d.pack.units} رسالة) — تُضاف الوحدات بعد تأكيد الدفع فقط.`);
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (!data) return <AppShell role="employer"><Spinner /></AppShell>;

  return (
    <AppShell role="employer">
      <PageHeader title="الاشتراك والباقات" subtitle="إدارة باقتك ودورتك وشراء الرصيد الاحتياطي — بلا أي عمولة على التعاملات." />
      {msg && <div className="kh-card p-3 mb-4 text-sm font-semibold text-[#0d7d78] bg-[#14a39d]/10">{msg}</div>}

      <div className="kh-card p-5 mb-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="kh-section-title text-[1.05rem]">{data.subscription?.plan_name || "—"}</h2>
              <StatusBadge status={data.subscription?.status || "EXPIRED"} label={STATUS_AR[data.subscription?.status || "EXPIRED"]} />
            </div>
            <div className="text-sm text-slate-500 mt-1">
              الدورة: {fmtDate(data.subscription?.current_period_start)} → {fmtDate(data.subscription?.current_period_end)} · التجديد: {data.subscription?.renewal_mode === "AUTO" ? "تلقائي" : "يدوي"}
            </div>
          </div>
          <button className="kh-btn kh-btn-teal text-xs" onClick={renew} disabled={busy}>تجديد الدورة الآن</button>
        </div>
        <div className="grid sm:grid-cols-4 gap-3 mt-4 text-center">
          <div className="bg-white/55 border border-white/70 rounded-[14px] p-3"><div className="text-[1.35rem] font-extrabold kh-stat-value text-[#0e2035]">{data.included_messages.remaining}</div><div className="text-xs text-slate-400">رسائل مخصصة متبقية</div></div>
          <div className="bg-white/55 border border-white/70 rounded-[14px] p-3"><div className="text-[1.35rem] font-extrabold kh-stat-value text-[#0d7d78]">{data.worker_reach.limit - data.worker_reach.used}</div><div className="text-xs text-slate-400">عمال مستهدفون متبقون</div></div>
          <div className="bg-white/55 border border-white/70 rounded-[14px] p-3"><div className="text-[1.35rem] font-extrabold kh-stat-value text-[#8a5b12]">{data.reserve_balance}</div><div className="text-xs text-slate-400">رصيد احتياطي</div></div>
          <div className="bg-white/55 border border-white/70 rounded-[14px] p-3"><div className="text-[1.35rem] font-extrabold kh-stat-value text-[#0e2035]">{data.history?.length || 0}</div><div className="text-xs text-slate-400">دورات سابقة</div></div>
        </div>
        <div className="mt-4 text-xs text-slate-400 leading-relaxed">
          سياسة التجديد: الرسائل المخصصة غير المستخدمة لا تنتقل للدورة الجديدة، والرصيد الاحتياطي محفوظ ينتقل كما هو.
        </div>
      </div>

      <h2 className="font-bold text-lg text-[#0e2035] mb-3">تغيير الباقة</h2>
      <div className="grid md:grid-cols-3 gap-4">
        {plans.map((p: any) => {
          const isCurrent = data.subscription?.plan_name === p.name;
          return (
            <div key={p.id} className={`kh-card p-5 ${isCurrent ? "border-2 border-[#14a39d]" : ""}`}>
              <div className="flex items-center justify-between">
                <div className="font-extrabold text-[#0e2035]">{p.name}</div>
                {isCurrent && <Badge tone="teal">باقتك الحالية</Badge>}
              </div>
              <div className="text-[1.5rem] font-extrabold kh-stat-value text-[#0e2035] mt-2">{p.price === 0 ? "مجاني" : <Money value={p.price} />}</div>
              <ul className="mt-3 grid gap-1.5 text-sm text-slate-600">
                <li>• {new Intl.NumberFormat("ar-EG").format(p.included_messages)} رسالة مخصصة</li>
                <li>• {new Intl.NumberFormat("ar-EG").format(p.unique_worker_limit)} عامل مستهدف</li>
                <li>• {p.active_jobs_limit} وظيفة · {p.production_orders_limit} طلبية</li>
                <li>• {p.member_limit} عضو إدارة</li>
              </ul>
              {!isCurrent && (
                <button className="kh-btn kh-btn-primary w-full mt-4 text-xs" onClick={() => subscribe(p.id)} disabled={busy}>
                  {p.price === 0 ? "التحول للمجانية" : "الترقية لهذه الباقة"}
                </button>
              )}
              {p.price > 0 && <div className="text-[11px] text-slate-400 mt-2 text-center">تُفعَّل بعد تأكيد الدفع — لا منح مزدوج ولا فقدان للاحتياطي.</div>}
            </div>
          );
        })}
      </div>

      <h2 className="font-bold text-lg text-[#0e2035] mt-8 mb-3">شراء رصيد احتياطي</h2>
      <div className="grid sm:grid-cols-3 gap-4">
        {packs.map((p: any) => (
          <div key={p.id} className="kh-card p-4 text-center">
            <div className="font-bold text-[#0e2035]">{p.name}</div>
            <div className="text-[1.35rem] font-extrabold kh-stat-value text-[#0d7d78] mt-1">{new Intl.NumberFormat("ar-EG").format(p.units)} رسالة</div>
            <div className="text-sm text-slate-500"><Money value={p.price} /></div>
            <button className="kh-btn kh-btn-teal w-full mt-3 text-xs" onClick={() => buyPack(p.id)} disabled={busy}>شراء</button>
          </div>
        ))}
      </div>
      <div className="kh-card p-4 mt-5 text-sm text-slate-600 leading-relaxed">
        <b className="text-[#0e2035]">خصائص الرصيد الاحتياطي:</b> مدفوع مسبقاً · لا يرتبط بباقة · ينتقل بين الدورات · لا يتجدد تلقائياً · لا يُحوَّل لمستخدم آخر · لا يُسحب نقدياً · كل الشحن والخصم والاسترداد مسجّل.
        <Link href="/employer/message-balance" className="text-[#0d7d78] font-bold mr-2">سجل الحركات الكامل ←</Link>
      </div>
    </AppShell>
  );
}
