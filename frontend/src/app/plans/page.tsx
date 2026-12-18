"use client";
import { useEffect, useState } from "react";
import { PublicShell } from "@/components/shells";
import { Badge, Spinner, Money } from "@/components/ui";
import { api } from "@/lib/client";
import { useSession } from "@/components/session";
import { Toast } from "@/components/ui";

const FAQ = [
  ["هل تقتطع KHAYT نسبة من أجور العمال أو قيمة الاتفاقات؟", "لا، ممنوع نهائياً — لا عمولة على أي تعامل. مصدر الدخل: اشتراكات الباقات وحزم الرسائل الاحتياطية فقط."],
  ["ما الفرق بين الرسائل المخصصة والرصيد الاحتياطي؟", "المخصصة تمنحها باقتك كل دورة وتصفّر عند التجديد. الاحتياطي مدفوع مسبقاً، ينتقل بين الدورات ولا يصفّر."],
  ["هل يخصم رد العامل على صاحب العمل؟", "أبداً — ردود العمال مجانية، ولا تُحسب ضمن حد رسائل صاحب العمل، ولا تفتح محادثة جديدة."],
  ["ماذا يحدث عند نفاد الرسائل المخصصة؟", "يُخصم تلقائياً من الرصيد الاحتياطي، وعند نفاده يمنع الإرسال مع تنبيه واضح — لا يصبح الرصيد سالباً أبداً."],
  ["ما الفرق بين حد الرسائل وحد العمال المستهدفين؟", "حدان منفصلان تماماً: عدد الرسائل المُرسلة، وعدد العمال المختلفين الذين بدأت معهم محادثة خلال الدورة."],
  ["هل تتكرر خصمة الرسالة نفسها عند ضعف الإنترنت؟", "لا — كل إرسال يحمل مفتاح Idempotency: إعادة الإرسال تُعيد الرسالة الأصلية دون خصم جديد."],
];

export default function PlansPage() {
  const [data, setData] = useState<any>(null);
  const [packs, setPacks] = useState<any[]>([]);
  const { user } = useSession();
  const [msg, setMsg] = useState("");

  useEffect(() => {
    api.get("/plans").then(setData).catch(() => {});
    api.get("/reserve-packs").then((d: any) => setPacks(d.packs)).catch(() => {});
  }, []);

  const subscribe = async (planId: number | string) => {
    if (!user) { window.location.href = "/auth/login"; return; }
    try {
      const d = await api.post("/subscriptions", { plan_id: planId });
      setMsg(d.status === "PENDING_PAYMENT"
        ? "أُنشئت فاتورة الاشتراك — تُفعَّل الباقة فور تأكيد الدفع من الإدارة (لتجربة التدفق: لوحة الإدارة ← Payments)."
        : "فُعّلت الباقة المجانية فوراً.");
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  return (
    <PublicShell>
      <div className="max-w-6xl mx-auto px-4 py-10 md:py-12">
        <div className="text-center">
          <span className="kh-badge bg-[#0e2035]/8 text-[#0e2035] border-[#0e2035]/12">أدوات تواصل فقط — بلا أي عمولات</span>
          <h1 className="kh-section-title !p-0 !before:hidden justify-center text-[1.5rem] md:text-[1.75rem] mt-3">باقات أدوات التواصل</h1>
          <p className="text-[0.85rem] text-slate-500 mt-2 max-w-2xl mx-auto leading-relaxed">
            لا نبيع فرص العمل ولا نلمس أجور العمال. الباقة تمنح منشأتك رسائل مخصصة وحدود نشر وحد عمال مستهدفين — والردود من العمال مجانية دائماً.
          </p>
        </div>

        {!data ? <Spinner /> : (
          <div className="grid md:grid-cols-3 gap-4 mt-8 md:items-stretch">
            {data.plans.map((p: any) => (
              <div key={p.id} className={`kh-card kh-card-hover p-6 relative flex flex-col ${p.code === "PROFESSIONAL" ? "!border-[#14a39d]/50 shadow-[var(--shadow-glow-teal)] md:-translate-y-2" : ""}`}>
                {p.code === "PROFESSIONAL" && (
                  <div className="absolute -top-3 right-1/2 translate-x-1/2 kh-badge !text-[0.68rem] text-white border-white/25 shadow-[0_4px_14px_rgba(20,163,157,0.4)]" style={{ background: "linear-gradient(180deg,#17b3ac,#0f8b86)" }}>الأكثر اختياراً</div>
                )}
                <div className="font-extrabold text-[1.05rem] text-[#0e2035]">{p.name}</div>
                <div className="mt-2.5">
                  {p.price === 0 ? (
                    <span className="text-[1.9rem] font-extrabold text-[#0e2035] kh-stat-value">مجاني</span>
                  ) : (
                    <span className="text-[1.9rem] font-extrabold text-[#0e2035] kh-stat-value"><Money value={p.price} /></span>
                  )}
                  <span className="text-slate-400 text-[0.8rem]"> / شهرياً</span>
                </div>
                <ul className="mt-5 grid gap-2.5 text-[0.85rem] flex-1">
                  <PlanRow value={`${new Intl.NumberFormat("ar-EG").format(p.included_messages)} رسالة مخصصة`} />
                  <PlanRow value={`${new Intl.NumberFormat("ar-EG").format(p.unique_worker_limit)} عامل مستهدف`} hint="حد التواصل مع عمال مختلفين" />
                  <PlanRow value={`${new Intl.NumberFormat("ar-EG").format(p.active_jobs_limit)} وظيفة نشطة`} />
                  <PlanRow value={`${new Intl.NumberFormat("ar-EG").format(p.production_orders_limit)} طلبية إنتاج`} />
                  <PlanRow value={`${new Intl.NumberFormat("ar-EG").format(p.member_limit)} عضو إدارة`} />
                  <PlanRow value={p.search_features} />
                  <PlanRow value="إمكانية شراء رصيد احتياطي" />
                </ul>
                <button className={`kh-btn w-full mt-6 ${p.code === "PROFESSIONAL" ? "kh-btn-teal" : "kh-btn-primary"}`} onClick={() => subscribe(p.id)}>
                  {p.price === 0 ? "ابدأ مجاناً" : "اشترك الآن"}
                </button>
                {p.price > 0 && <div className="text-[0.7rem] text-slate-400 text-center mt-2 leading-relaxed">الفاتورة تُنشأ وتُفعَّل بتأكيد الدفع — بلا بوابة خارجية في هذه النسخة.</div>}
              </div>
            ))}
          </div>
        )}

        {/* حزم الرصيد الاحتياطي */}
        <h2 className="kh-section-title text-[1.15rem] mt-12">حزم الرصيد الاحتياطي</h2>
        <p className="text-[0.82rem] text-slate-500 mt-2">رصيد مدفوع مسبقاً يُستخدم عند نفاد الرسائل المخصصة — ينتقل بين الدورات ولا يصفّر عند التجديد.</p>
        <div className="grid sm:grid-cols-3 gap-4 mt-5">
          {packs.map((p: any) => (
            <div key={p.id} className="kh-card kh-card-hover p-5 text-center">
              <div className="font-bold text-[#0e2035]">{p.name}</div>
              <div className="text-[1.6rem] font-extrabold text-[#0d7d78] mt-2 kh-stat-value">{new Intl.NumberFormat("ar-EG").format(p.units)} <span className="text-[0.8rem] font-medium">رسالة</span></div>
              <div className="text-[0.82rem] text-slate-500 mt-1"><Money value={p.price} /></div>
            </div>
          ))}
        </div>

        {/* الأسئلة */}
        <h2 className="kh-section-title text-[1.15rem] mt-12">أسئلة يهمك تحديد الإجابة عنها</h2>
        <div className="grid gap-2.5 mt-4">
          {FAQ.map(([q, a]) => (
            <details key={q} className="kh-card px-4 py-3 group">
              <summary className="font-bold text-[#0e2035] cursor-pointer text-[0.9rem] flex items-center justify-between gap-3">
                <span>{q}</span>
                <span className="text-[#0d7d78] font-extrabold transition-transform group-open:rotate-45 shrink-0" aria-hidden>+</span>
              </summary>
              <p className="text-[0.82rem] text-slate-600 mt-2 leading-relaxed">{a}</p>
            </details>
          ))}
        </div>

        <div className="kh-card p-4 mt-8 bg-[#14a39d]/10 border-[#14a39d]/25 text-[0.85rem] text-[#0d7d78] leading-relaxed font-semibold text-center">
          سياسة العمولات صفرية وثابتة في منطق الأعمال — لا يمكن تفعيل أي نسبة على أي تعامل عبر أي إعداد.
        </div>
      </div>
      {msg && <Toast message={msg} />}
    </PublicShell>
  );
}

function PlanRow({ value, hint }: { value: string; hint?: string }) {
  return (
    <li className="flex gap-2 text-slate-700">
      <span className="text-[#14a39d] font-bold shrink-0">✓</span>
      <span>
        {value}
        {hint && <span className="block text-[0.72rem] text-slate-400 mt-0.5">{hint}</span>}
      </span>
    </li>
  );
}
