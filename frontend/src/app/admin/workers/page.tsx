"use client";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/shells";
import { PageHeader, Badge, RatingStars } from "@/components/ui";
import { DataTable } from "@/components/DataTable";
import { api, fmtDate } from "@/lib/client";

export default function AdminWorkers() {
  const [rows, setRows] = useState<any[] | null>(null);
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState("");

  const load = () => {
    const p = q ? `?q=${encodeURIComponent(q)}` : "";
    api.get(`/admin/workers${p}`).then((d: any) => setRows(d.workers)).catch(() => setRows([]));
  };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const verify = async (id: string, verified: boolean, name: string) => {
    setMsg("");
    try {
      await api.put(`/admin/workers/${id}/verify`, { verified });
      setMsg(verified ? `وثّقت ملف «${name}» — ظهوره أعلى في نتائج البحث.` : `أُلغي توثيق «${name}».`);
      load();
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  return (
    <AppShell role="admin">
      <PageHeader title="Workers — العمال" subtitle="الملفات المهنية والتوثيق والتقييمات — التوثيق يرفع درجة المطابقة." />
      {msg && <div className="kh-card p-3 mb-4 text-sm font-semibold text-[#0d7d78] bg-[#14a39d]/10">{msg}</div>}
      <div className="kh-card p-3 mb-4 grid gap-2 sm:grid-cols-2">
        <input className="kh-input" placeholder="بحث بالاسم أو البريد..." value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && load()} />
        <button className="kh-btn kh-btn-teal" onClick={load}>بحث</button>
      </div>
      <DataTable
        loading={!rows}
        rows={rows || []}
        columns={[
          { key: "name", header: "العامل", render: (r) => <span className="font-bold text-sm text-[#0e2035]">{r.full_name}{r.is_demo ? <Badge tone="amber">عرض</Badge> : null}</span> },
          { key: "email", header: "البريد", render: (r) => <span className="text-xs text-slate-500" dir="ltr">{r.email}</span> },
          { key: "spec", header: "التخصص", render: (r) => <span className="text-sm text-slate-600">{r.specialty || "—"}</span> },
          { key: "exp", header: "الخبرة", render: (r) => <span dir="ltr">{r.experience_years} سنة</span> },
          { key: "loc", header: "الموقع", render: (r) => <span className="text-xs text-slate-500">{r.governorate || "—"}{r.city ? ` — ${r.city}` : ""}</span> },
          { key: "rating", header: "التقييم", render: (r) => <RatingStars value={r.rating_avg} count={r.rating_count} /> },
          { key: "verified", header: "التوثيق", render: (r) => <Badge tone={r.verified ? "green" : "slate"}>{r.verified ? "موثّق" : "غير موثّق"}</Badge> },
          { key: "actions", header: "إجراء", render: (r) => (
            <button className={`kh-btn text-xs !py-1 !px-2.5 ${r.verified ? "kh-btn-outline" : "kh-btn-teal"}`} onClick={() => verify(r.id, !r.verified, r.full_name)}>
              {r.verified ? "إلغاء التوثيق" : "توثيق"}
            </button>
          ) },
          { key: "date", header: "الانضمام", render: (r) => <span className="text-xs text-slate-400">{fmtDate(r.created_at)}</span> },
        ]}
      />
    </AppShell>
  );
}
