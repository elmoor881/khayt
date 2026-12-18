"use client";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/shells";
import { PageHeader, Spinner, Badge } from "@/components/ui";
import { api, EGP } from "@/lib/client";

export default function AdminAnalytics() {
  const [d, setD] = useState<any>(null);

  useEffect(() => {
    api.get("/admin/analytics").then(setD).catch(() => {});
  }, []);

  if (!d) return <AppShell role="admin"><Spinner /></AppShell>;

  const TYPE_AR: Record<string, string> = { WORKER: "عمال", EMPLOYER: "أصحاب عمل", SERVICE_PROVIDER: "مقدمو خدمات", ADMIN: "إدارة" };
  const ORG_AR: Record<string, string> = { FACTORY: "مصانع", WORKSHOP: "ورش", BRAND: "علامات", SERVICE_PROVIDER: "مقدمو خدمات" };
  const SRC_AR: Record<string, string> = { PACKAGE: "من الباقة", RESERVE: "من الاحتياطي" };
  const KIND_AR: Record<string, string> = { SUBSCRIPTION: "اشتراكات", RESERVE_PACK: "حزم احتياطية" };

  const Bar = ({ label, value, max, tone = "teal" }: { label: string; value: number; max: number; tone?: string }) => (
    <div className="flex items-center gap-3">
      <span className="text-xs text-slate-600 w-28 shrink-0 text-left">{label}</span>
      <div className="flex-1 h-5 bg-white/60 rounded-md overflow-hidden" role="img" aria-label={`${label}: ${value}`}>
        <div className={`h-full ${tone === "teal" ? "bg-[#14a39d]" : tone === "navy" ? "bg-[#0e2035]" : "bg-[#e9a23b]"}`} style={{ width: `${max > 0 ? Math.max(2, (value / max) * 100) : 0}%` }} />
      </div>
      <span className="text-xs font-bold text-[#0e2035] w-10 text-center" dir="ltr">{value}</span>
    </div>
  );

  const maxU = Math.max(1, ...(d.users_by_type || []).map((r: any) => r.count));
  const maxO = Math.max(1, ...(d.orgs_by_type || []).map((r: any) => r.count));
  const maxMsg = Math.max(1, ...(d.messages_by_day || []).map((r: any) => r.charged));
  const maxSpec = Math.max(1, ...(d.top_specialties || []).map((r: any) => r.workers_count));

  return (
    <AppShell role="admin">
      <PageHeader title="Analytics — التحليلات" subtitle="توزيعات الكيانات ومصادر الاستهلاك والإيرادات — بلا تقديرات: أرقام فعلية من قاعدة البيانات." />

      <div className="grid md:grid-cols-2 gap-5">
        <div className="kh-card p-5">
          <h2 className="font-bold text-[#0e2035] mb-4">المستخدمون حسب النوع</h2>
          <div className="grid gap-2.5">
            {d.users_by_type.map((r: any) => <Bar key={r.user_type} label={TYPE_AR[r.user_type] || r.user_type} value={r.count} max={maxU} />)}
          </div>
        </div>

        <div className="kh-card p-5">
          <h2 className="font-bold text-[#0e2035] mb-4">المنشآت حسب النوع</h2>
          <div className="grid gap-2.5">
            {d.orgs_by_type.map((r: any) => <Bar key={r.org_type} label={ORG_AR[r.org_type] || r.org_type} value={r.count} max={maxO} tone="navy" />)}
          </div>
        </div>

        <div className="kh-card p-5">
          <h2 className="font-bold text-[#0e2035] mb-4">الرسائل المحسوبة — آخر 14 يوماً</h2>
          {d.messages_by_day.length ? (
            <div className="grid gap-2">
              {d.messages_by_day.map((r: any) => <Bar key={r.day} label={String(r.day).slice(5)} value={r.charged} max={maxMsg} />)}
            </div>
          ) : <div className="text-sm text-slate-400 py-4 text-center">لا بيانات في آخر 14 يوماً.</div>}
        </div>

        <div className="kh-card p-5">
          <h2 className="font-bold text-[#0e2035] mb-4">مصدر خصم الرسائل</h2>
          <div className="grid gap-2.5">
            {d.usage_by_source.map((r: any) => <Bar key={r.credit_source} label={SRC_AR[r.credit_source] || r.credit_source} value={r.count} max={Math.max(1, ...d.usage_by_source.map((x: any) => x.count))} tone={r.credit_source === "PACKAGE" ? "teal" : "amber"} />)}
          </div>
          <div className="text-xs text-slate-400 mt-4 leading-relaxed">مصدر واحد لكل رسالة — لا خصم مزدوج في أي وقت.</div>
        </div>

        <div className="kh-card p-5">
          <h2 className="font-bold text-[#0e2035] mb-4">أكثر التخصصات تمثيلاً بين العمال</h2>
          <div className="grid gap-2.5">
            {d.top_specialties.map((r: any) => <Bar key={r.name_ar} label={r.name_ar} value={r.workers_count} max={maxSpec} tone="navy" />)}
          </div>
        </div>

        <div className="kh-card p-5">
          <h2 className="font-bold text-[#0e2035] mb-4">الإيرادات المحصلة حسب النوع</h2>
          {d.revenue_by_kind.length ? (
            <div className="grid gap-3">
              {d.revenue_by_kind.map((r: any) => (
                <div key={r.kind} className="flex items-center justify-between bg-white/55 border border-white/70 rounded-[14px] p-3">
                  <span className="text-sm font-semibold text-[#0e2035]">{KIND_AR[r.kind] || r.kind}</span>
                  <span className="text-sm">{EGP(r.total)} <span className="text-xs text-slate-400">({r.count} فاتورة)</span></span>
                </div>
              ))}
            </div>
          ) : <div className="text-sm text-slate-400 py-4 text-center">لا فواتير مدفوعة بعد.</div>}
        </div>
      </div>
    </AppShell>
  );
}
