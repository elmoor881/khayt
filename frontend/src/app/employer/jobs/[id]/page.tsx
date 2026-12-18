"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/shells";
import { PageHeader, STATUS_AR, StatusBadge, Badge, Money, Spinner, ErrorNote } from "@/components/ui";
import { DataTable } from "@/components/DataTable";
import { api, fmtDate, EGP } from "@/lib/client";

export default function EmployerJobDetail() {
  const { id } = useParams<{ id: string }>();
  const [apps, setApps] = useState<any[] | null>(null);
  const [job, setJob] = useState<any>(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  const load = () => api.get(`/jobs/${id}/applications`).then((d: any) => { setApps(d.applications); setJob(d.job); }).catch((e: any) => setError(e.message));
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const decide = async (appId: string, status: string) => {
    setMsg("");
    try {
      await api.put(`/jobs/${id}/applications/${appId}`, { status });
      if (status === "ACCEPTED") setMsg("قُبل التقديم — باقي المتقدمين رُفضوا ووُقف الإعلان، ويمكنك الآن تقييم العامل بعد التعامل.");
      load();
    } catch (e: any) {
      setMsg((e as any).message);
    }
  };

  const sendOffer = async (workerId: string) => {
    setMsg("");
    try {
      await api.post(`/jobs/${id}/offers`, { worker_id: workerId });
      setMsg("أُرسل عرض عمل مباشر للعامل.");
    } catch (e: any) {
      setMsg((e as any).message);
    }
  };

  if (error) return <AppShell role="employer"><ErrorNote message={error} onRetry={load} /></AppShell>;

  return (
    <AppShell role="employer">
      <Link href="/employer/jobs" className="text-sm text-[#0d7d78] font-semibold">← كل الوظائف</Link>
      <PageHeader
        title={`تقديمات الوظيفة`}
        subtitle={job ? `${job.title} — ${STATUS_AR[job.status]}` : ""}
        actions={job && <StatusBadge status={job.status} label={STATUS_AR[job.status]} />}
      />
      {msg && <div className="kh-card p-3 mb-4 text-sm font-semibold text-[#0d7d78] bg-[#14a39d]/10">{msg}</div>}
      <DataTable
        loading={!apps}
        rows={apps || []}
        searchable
        searchKeys={["full_name", "specialty"]}
        emptyTitle="لا تقديمات بعد"
        emptyHint="الإعلانات النشطة تصل للعمال الباحثين تلقائياً."
        columns={[
          { key: "worker", header: "العامل", render: (r) => (
            <Link href={`/workers/${r.worker_user_id}`} className="font-bold text-[#0e2035] hover:text-[#0d7d78]">{r.full_name}</Link>
          ) },
          { key: "spec", header: "التخصص والخبرة", render: (r) => <span className="text-sm text-slate-600">{r.specialty || "—"} · {r.experience_years ?? "—"} سنة</span> },
          { key: "location", header: "الموقع", render: (r) => <span className="text-xs text-slate-500">{r.governorate || "—"}{r.city ? ` — ${r.city}` : ""}</span> },
          { key: "rating", header: "التقييم", render: (r) => r.rating_avg ? <Badge tone="teal">{r.rating_avg.toFixed(1)} ({r.rating_count})</Badge> : <span className="text-slate-400 text-xs">جديد</span> },
          { key: "wage", header: "أجره المتوقع", render: (r) => r.expected_wage ? <Money value={r.expected_wage} /> : <span className="text-xs text-slate-400">{r.cover_note ? "—" : "لم يحدد"}</span> },
          { key: "note", header: "رسالة التقديم", render: (r) => <span className="text-xs text-slate-500 line-clamp-2 max-w-56">{r.cover_note || "—"}</span> },
          { key: "status", header: "الحالة", render: (r) => <StatusBadge status={r.status} label={STATUS_AR[r.status]} /> },
          { key: "actions", header: "قرار", render: (r) => ["SENT", "VIEWED", "SHORTLISTED"].includes(r.status) ? (
            <span className="flex gap-1.5">
              <button className="kh-btn kh-btn-teal !py-1 !px-2.5 text-xs" onClick={() => decide(r.id, "SHORTLISTED")}>قائمة مختصرة</button>
              <button className="kh-btn kh-btn-primary !py-1 !px-2.5 text-xs" onClick={() => decide(r.id, "ACCEPTED")}>قبول</button>
              <button className="kh-btn kh-btn-outline !py-1 !px-2.5 text-xs" onClick={() => decide(r.id, "REJECTED")}>رفض</button>
              <button className="kh-btn kh-btn-outline !py-1 !px-2.5 text-xs" onClick={() => sendOffer(r.worker_user_id)} title="إرسال عرض عمل مباشر">عرض مباشر</button>
            </span>
          ) : <span className="text-xs text-slate-400">{fmtDate(r.updated_at)}</span> },
        ]}
      />
    </AppShell>
  );
}
