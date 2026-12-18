"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/shells";
import { PageHeader, StatCard, Spinner, Badge, Money } from "@/components/ui";
import { BalanceMini } from "@/components/chat";
import { api, timeAgo } from "@/lib/client";
import { useSession } from "@/components/session";
import { CreateOrganization } from "@/components/org-create";

export default function EmployerDashboard() {
  const { user, memberships, loading } = useSession();
  const [balance, setBalance] = useState<any>(null);
  const [jobs, setJobs] = useState<any[]>([]);
  const [notifs, setNotifs] = useState<any[]>([]);
  const [bids, setBids] = useState<any[]>([]);
  const [invoices, setInvoices] = useState<any[]>([]);

  useEffect(() => {
    if (!user?.active_org_id) return;
    api.get("/employer/message-balance").then(setBalance).catch(() => {});
    api.get("/employer/jobs").then((d: any) => setJobs(d.jobs || [])).catch(() => {});
    api.get("/notifications?limit=6").then((d: any) => setNotifs(d.notifications || [])).catch(() => {});
    api.get("/workshop/bids").then((d: any) => setBids(d.bids || [])).catch(() => {});
    api.get("/invoices").then((d: any) => setInvoices(d.invoices || [])).catch(() => {});
  }, [user?.active_org_id]);

  if (loading) return <AppShell role="employer"><Spinner /></AppShell>;

  if (!user) return <AppShell role="employer"><Spinner /></AppShell>;

  if (!user.active_org_id) {
    return (
      <AppShell role="employer">
        <CreateOrganization />
      </AppShell>
    );
  }

  const activeOrg = memberships.find((m) => m.organization_id === user.active_org_id);

  return (
    <AppShell role="employer">
      <PageHeader
        title={`لوحة التحكم — ${activeOrg?.org_name || "منشأتي"}`}
        subtitle="نظرة شاملة على الاستهلاك والوظائف والطلبيات والعروض."
        actions={<Link href="/employer/jobs" className="kh-btn kh-btn-teal text-xs">نشر وظيفة</Link>}
      />

      {balance ? (
        <>
          <BalanceMini balance={balance} />
          {balance.subscription?.expired && (
            <div className="kh-card p-3 mb-4 bg-[#e9a23b]/10 border border-[#e9a23b]/30 text-[0.82rem] font-semibold text-[#8a5b12]">
              دورة الاشتراك انتهت — جدّد من صفحة الاشتراك لاستعادة الرسائل المخصصة (رصيدك الاحتياطي محفوظ كما هو).
            </div>
          )}
        </>
      ) : <Spinner label="جارٍ تحميل الرصيد..." />}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard title="وظائفي النشطة" value={jobs.filter((j) => ["DRAFT", "PUBLISHED", "REVIEWING"].includes(j.status)).length} tone="navy" />
        <StatCard title="تقديمات جديدة" value={jobs.reduce((s: any, j: any) => s + (j.new_applications || 0), 0)} tone="teal" />
        <StatCard title="عروض الورش (كمُقدِّم)" value={bids.length} tone="amber" />
        <StatCard title="فواتير بانتظار الدفع" value={invoices.filter((i) => i.status === "PENDING").length} tone="green" />
      </div>

      <div className="grid lg:grid-cols-2 gap-5 mt-5">
        <div className="kh-card p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-bold text-[#0e2035]">وظائفي</h2>
            <Link href="/employer/jobs" className="text-xs font-bold text-[#0d7d78]">الكل ←</Link>
          </div>
          {!jobs.length ? (
            <div className="text-sm text-slate-400 text-center py-8 leading-relaxed">
              لم تنشر وظائف بعد — <Link href="/employer/jobs" className="text-[#0d7d78] font-bold">انشر أول وظيفة</Link> (حد باقتك: {balance?.subscription ? "وفق الخطة" : "—"})
            </div>
          ) : jobs.slice(0, 5).map((j: any) => (
            <div key={j.id} className="py-2.5 border-b border-[#0e2035]/6 last:border-0">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-sm text-[#0e2035] truncate">{j.title}</span>
                <Badge tone={j.status === "PUBLISHED" ? "teal" : j.status === "REVIEWING" ? "amber" : "slate"}>{j.status}</Badge>
              </div>
              <div className="text-xs text-slate-400 mt-0.5">{j.applications_count} تقديم · {j.new_applications} جديد · {timeAgo(j.created_at as string)}</div>
            </div>
          ))}
        </div>

        <div className="kh-card p-4">
          <h2 className="font-bold text-[#0e2035] mb-3">آخر الإشعارات</h2>
          {!notifs.length ? <div className="text-sm text-slate-400 text-center py-8">لا إشعارات بعد.</div> : notifs.map((n: any) => (
            <div key={n.id} className="py-2.5 border-b border-[#0e2035]/6 last:border-0">
              <div className="text-sm font-semibold text-[#0e2035]">{n.title}</div>
              <div className="text-xs text-slate-500 mt-0.5">{n.body}</div>
              <div className="text-[10px] text-slate-400 mt-1">{timeAgo(n.created_at)}</div>
            </div>
          ))}
        </div>
      </div>

      {invoices.filter((i) => i.status === "PENDING").length > 0 && (
        <div className="kh-card p-4 mt-5 border-r-4 border-r-[#e9a23b]">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div className="text-sm text-slate-600">
              لديك <b>{invoices.filter((i) => i.status === "PENDING").length}</b> فاتورة بانتظار تأكيد الدفع — أولها: {invoices.find((i) => i.status === "PENDING")?.description}
            </div>
            <Link href="/employer/billing" className="kh-btn kh-btn-primary text-xs">عرض الفواتير</Link>
          </div>
        </div>
      )}
    </AppShell>
  );
}
