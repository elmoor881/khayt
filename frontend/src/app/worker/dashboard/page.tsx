"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/shells";
import { PageHeader, StatCard, Spinner, Badge } from "@/components/ui";
import { api, timeAgo } from "@/lib/client";
import { useSession } from "@/components/session";

export default function WorkerDashboard() {
  const { user } = useSession();
  const [d, setD] = useState<any>(null);
  const [notifs, setNotifs] = useState<any[]>([]);

  useEffect(() => {
    api.get("/worker/applications").then((r: any) => setD((p: any) => ({ ...p, apps: r.applications }))).catch(() => {});
    api.get("/worker/offers").then((r: any) => setD((p: any) => ({ ...p, offers: r.offers }))).catch(() => {});
    api.get("/notifications?limit=8").then((r: any) => setNotifs(r.notifications)).catch(() => {});
  }, []);

  return (
    <AppShell role="worker">
      <PageHeader
        title={`أهلاً ${user?.full_name?.split(" ")[0] || ""} 👋`}
        subtitle="لوحة العامل — فرصك وتقديماتك ورسائلك في مكان واحد."
        actions={<Link href="/worker/profile" className="kh-btn kh-btn-teal text-xs">استكمال ملفي المهني</Link>}
      />
      {!d ? <Spinner /> : (
        <div className="grid gap-5">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <StatCard title="تقديماتي" value={d.apps?.length ?? "—"} tone="navy" />
            <StatCard title="عروض العمل" value={d.offers?.filter((o: any) => o.status === "PENDING").length ?? "—"} tone="teal" />
            <StatCard title="مقبولة" value={d.apps?.filter((a: any) => a.status === "ACCEPTED").length ?? 0} tone="green" />
            <StatCard title="قيد المراجعة" value={d.apps?.filter((a: any) => ["SENT", "VIEWED", "SHORTLISTED"].includes(a.status)).length ?? 0} tone="amber" />
          </div>

          <div className="grid lg:grid-cols-2 gap-5">
            <div className="kh-card p-4">
              <div className="flex items-center justify-between mb-3">
                <h2 className="font-bold text-[#0e2035]">أحدث التقديمات</h2>
                <Link href="/worker/applications" className="text-xs font-bold text-[#0d7d78]">الكل ←</Link>
              </div>
              {!d.apps?.length ? (
                <div className="text-sm text-slate-400 text-center py-8 leading-relaxed">
                  لم تقدم على وظائف بعد — <Link href="/worker/jobs" className="text-[#0d7d78] font-bold">تصفح الوظائف الآن</Link>
                </div>
              ) : d.apps.slice(0, 5).map((a: any) => (
                <div key={a.id} className="py-2.5 border-b border-[#0e2035]/6 last:border-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-[#0e2035] truncate">{a.title}</span>
                    <Badge tone={["ACCEPTED"].includes(a.status) ? "green" : ["SENT", "VIEWED", "SHORTLISTED"].includes(a.status) ? "amber" : "slate"}>{a.status}</Badge>
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">{a.org_name} · {timeAgo(a.created_at)}</div>
                </div>
              ))}
            </div>

            <div className="kh-card p-4">
              <h2 className="font-bold text-[#0e2035] mb-3">الإشعارات</h2>
              {!notifs.length ? (
                <div className="text-sm text-slate-400 text-center py-8">لا إشعارات بعد.</div>
              ) : notifs.map((n: any) => (
                <div key={n.id} className="py-2.5 border-b border-[#0e2035]/6 last:border-0">
                  <div className="text-sm font-semibold text-[#0e2035]">{n.title}</div>
                  <div className="text-xs text-slate-500 mt-0.5">{n.body}</div>
                  <div className="text-[10px] text-slate-400 mt-1">{timeAgo(n.created_at)}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="kh-card p-4 bg-[#14a39d]/10 border-[#14a39d]/25">
            <div className="text-sm text-[#0d7d78] leading-relaxed font-semibold">
              ردودك على أصحاب العمل مجانية تماماً — لا يُخصم منك أي شيء مقابل استقبال أو رد على الرسائل، أبداً.
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
