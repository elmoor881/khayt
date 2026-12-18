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
      <PageHeader title="Dashboard — الإدارة" subtitle="نبض المنصة لحظياً: الكيانات، الاستخدام، الإيرادات، وقوائم العمل المعلقة." />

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
        <Link href="/admin/payments" className="kh-card p-4 flex items-center justify-between hover:border-[#16a6a0]">
          <span className="text-sm font-bold text-[#10243a]">مدفوعات بانتظار التأكيد</span>
          <Badge tone={c.pending_invoices ? "amber" : "slate"}>{c.pending_invoices}</Badge>
        </Link>
        <Link href="/admin/complaints" className="kh-card p-4 flex items-center justify-between hover:border-[#16a6a0]">
          <span className="text-sm font-bold text-[#10243a]">شكاوى مفتوحة</span>
          <Badge tone={c.open_complaints ? "red" : "slate"}>{c.open_complaints}</Badge>
        </Link>
        <Link href="/admin/verification" className="kh-card p-4 flex items-center justify-between hover:border-[#16a6a0]">
          <span className="text-sm font-bold text-[#10243a]">طلبات توثيق</span>
          <Badge tone={c.pending_verifications ? "amber" : "slate"}>{c.pending_verifications}</Badge>
        </Link>
        <div className="kh-card p-4 flex items-center justify-between">
          <span className="text-sm font-bold text-[#10243a]">حسابات عرض تجريبية</span>
          <Badge tone="slate">{c.demo_users}</Badge>
        </div>
      </div>

      <div className="kh-card p-5 mt-6">
        <h2 className="font-bold text-lg text-[#10243a] mb-4">محرك الرسائل — المصادر</h2>
        <div className="grid sm:grid-cols-4 gap-4 text-center">
          <div className="bg-slate-50 rounded-lg p-4">
            <div className="text-2xl font-extrabold text-[#0f7f7a]">{m.from_package}</div>
            <div className="text-xs text-slate-400 mt-1">رسائل من الباقة (PACKAGE)</div>
          </div>
          <div className="bg-slate-50 rounded-lg p-4">
            <div className="text-2xl font-extrabold text-[#8a5b12]">{m.from_reserve}</div>
            <div className="text-xs text-slate-400 mt-1">رسائل من الاحتياطي (RESERVE)</div>
          </div>
          <div className="bg-slate-50 rounded-lg p-4">
            <div className="text-2xl font-extrabold text-[#10243a]">{m.total_reserve_balance}</div>
            <div className="text-xs text-slate-400 mt-1">إجمالي الأرصدة الاحتياطية</div>
          </div>
          <div className="bg-slate-50 rounded-lg p-4">
            <div className="text-2xl font-extrabold text-[#10243a]">{m.from_package + m.from_reserve}</div>
            <div className="text-xs text-slate-400 mt-1">إجمالي الرسائل المحسوبة</div>
          </div>
        </div>
        <div className="mt-4 text-xs text-slate-400 leading-relaxed">
          ملاحظة محاسبية: كل رسالة صاحب عمل لها مصدر واحد فقط (PACKAGE أو RESERVE) — لا خصم مزدوج ولا رصيد سالب في أي مسار.
        </div>
      </div>

      <div className="kh-card p-5 mt-4">
        <h2 className="font-bold text-lg text-[#10243a] mb-3">أحدث العمليات (Audit)</h2>
        <div className="grid gap-2">
          {stats.recent_audit.map((a: any, i: number) => (
            <div key={i} className="flex items-center justify-between text-sm border-b border-slate-100 last:border-0 py-1.5">
              <span className="font-semibold text-[#10243a]">{a.action}</span>
              <span className="text-slate-500 text-xs truncate max-w-96">{a.reason}</span>
              <span className="text-xs text-slate-400">{a.actor || "نظام"} · {timeAgo(a.created_at)}</span>
            </div>
          ))}
        </div>
        <Link href="/admin/audit" className="text-xs font-bold text-[#0f7f7a] mt-3 inline-block">سجل التدقيق الكامل ←</Link>
      </div>
    </AppShell>
  );
}
