"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/shells";
import { PageHeader, StatCard, Spinner, Badge } from "@/components/ui";
import { api, timeAgo, EGP } from "@/lib/client";

export default function AdminDashboard() {
  const [stats, setStats] = useState<any>(null);

  useEffect(() => {
    api.get("/admin/stats").then(setStats).catch(() => {});
  }, []);

  if (!stats) return <AppShell role="admin"><Spinner /></AppShell>;

  const c = stats.counts;
  const m = stats.message_stats;

  return (
    <AppShell role="admin">
      <PageHeader title="لوحة الإدارة" subtitle="نبض المنصة لحظياً: الكيانات، الاستخدام، الإيرادات، وقوائم العمل المعلقة." />

      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
        <StatCard title="العمال" value={c.workers} tone="navy" />
        <StatCard title="أصحاب الأعمال" value={c.employers} tone="teal" />
        <StatCard title="المصانع" value={c.factories} tone="navy" />
        <StatCard title="الورش" value={c.workshops} tone="teal" />
        <StatCard title="وظائف نشطة" value={c.active_jobs} tone="green" />
        <StatCard title="طلبيات جارية" value={c.active_orders} tone="amber" />
      </div>

      <div className="grid md:grid-cols-4 gap-4 mt-4">
        <StatCard title="محادثات" value={c.conversations} />
        <StatCard title="مستخدمون جدد (7 أيام)" value={c.new_users_7d} tone="green" />
        <StatCard title="اشتراكات نشطة" value={m.active_subscriptions} tone="teal" />
        <StatCard title="إيراد مدفوع" value={EGP(stats.revenue)} tone="green" />
      </div>

      <div className="grid md:grid-cols-4 gap-4 mt-4">
        <Link href="/admin/payments" className="kh-card kh-card-hover p-4 flex items-center justify-between">
          <span className="text-[0.82rem] font-bold text-[#0e2035]">مدفوعات بانتظار التأكيد</span>
          <Badge tone={c.pending_invoices ? "amber" : "slate"}>{c.pending_invoices}</Badge>
        </Link>
        <Link href="/admin/complaints" className="kh-card kh-card-hover p-4 flex items-center justify-between">
          <span className="text-[0.82rem] font-bold text-[#0e2035]">شكاوى مفتوحة</span>
          <Badge tone={c.open_complaints ? "red" : "slate"}>{c.open_complaints}</Badge>
        </Link>
        <Link href="/admin/verification" className="kh-card kh-card-hover p-4 flex items-center justify-between">
          <span className="text-[0.82rem] font-bold text-[#0e2035]">طلبات توثيق</span>
          <Badge tone={c.pending_verifications ? "amber" : "slate"}>{c.pending_verifications}</Badge>
        </Link>
        <div className="kh-card p-4 flex items-center justify-between">
          <span className="text-[0.82rem] font-bold text-[#0e2035]">حسابات عرض تجريبية</span>
          <Badge tone="slate">{c.demo_users}</Badge>
        </div>
      </div>

      <div className="kh-card p-5 mt-6">
        <h2 className="kh-section-title text-[1.05rem] mb-4">محرك الرسائل — المصادر</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
          <div className="bg-[#14a39d]/10 border border-[#14a39d]/25 rounded-[14px] p-4">
            <div className="text-[1.5rem] font-extrabold text-[#0d7d78] kh-stat-value">{m.from_package}</div>
            <div className="text-[0.68rem] text-slate-500 mt-1">رسائل من الباقة (PACKAGE)</div>
          </div>
          <div className="bg-[#e9a23b]/10 border border-[#e9a23b]/30 rounded-[14px] p-4">
            <div className="text-[1.5rem] font-extrabold text-[#8a5b12] kh-stat-value">{m.from_reserve}</div>
            <div className="text-[0.68rem] text-slate-500 mt-1">رسائل من الاحتياطي (RESERVE)</div>
          </div>
          <div className="bg-white/55 border border-white/70 rounded-[14px] p-4">
            <div className="text-[1.5rem] font-extrabold text-[#0e2035] kh-stat-value">{m.total_reserve_balance}</div>
            <div className="text-[0.68rem] text-slate-500 mt-1">إجمالي الأرصدة الاحتياطية</div>
          </div>
          <div className="bg-white/55 border border-white/70 rounded-[14px] p-4">
            <div className="text-[1.5rem] font-extrabold text-[#0e2035] kh-stat-value">{m.from_package + m.from_reserve}</div>
            <div className="text-[0.68rem] text-slate-500 mt-1">إجمالي الرسائل المحسوبة</div>
          </div>
        </div>
        <div className="mt-4 text-[0.7rem] text-slate-400 leading-relaxed">
          ملاحظة محاسبية: كل رسالة صاحب عمل لها مصدر واحد فقط (PACKAGE أو RESERVE) — لا خصم مزدوج ولا رصيد سالب في أي مسار.
        </div>
      </div>

      <div className="kh-card p-5 mt-4">
        <h2 className="kh-section-title text-[1.05rem] mb-3">أحدث العمليات (Audit)</h2>
        {!stats.recent_audit?.length ? (
          <div className="text-[0.82rem] text-slate-400 py-6 text-center leading-relaxed">لا عمليات مسجلة بعد — سيظهر هنا كل تدقيق نظامي (تسجيلات، إلغاء، توثيق، حظر...).</div>
        ) : (
          <div className="grid gap-2">
            {stats.recent_audit.map((a: any, i: number) => (
              <div key={i} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[0.8rem] border-b border-[#0e2035]/6 last:border-0 py-1.5">
                <span className="font-semibold text-[#0e2035]">{a.action}</span>
                <span className="text-slate-500 text-[0.72rem] truncate max-w-96">{a.reason}</span>
                <span className="text-[0.68rem] text-slate-400">{a.actor || "نظام"} · {timeAgo(a.created_at)}</span>
              </div>
            ))}
          </div>
        )}
        <Link href="/admin/audit" className="text-[0.72rem] font-bold text-[#0d7d78] mt-3 inline-block">سجل التدقيق الكامل ←</Link>
      </div>
    </AppShell>
  );
}
