"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/shells";
import { PageHeader, STATUS_AR, StatusBadge, Badge, Modal, Toast } from "@/components/ui";
import { DataTable } from "@/components/DataTable";
import { api, fmtDate, EGP } from "@/lib/client";

const EMPLOYMENT_TYPES = [["FULL_TIME", "دوام كامل"], ["PART_TIME", "دوام جزئي"], ["DAILY", "يومية"], ["PIECE", "بالقطعة"], ["TEMPORARY", "مؤقت"], ["SEASONAL", "موسمي"]];
const WAGE_TYPES = EMPLOYMENT_TYPES;

export default function EmployerJobs() {
  const [rows, setRows] = useState<any[] | null>(null);
  const [govs, setGovs] = useState<any[]>([]);
  const [specs, setSpecs] = useState<any[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<any>({
    title: "", specialty_id: "", skills: "", employment_type: "FULL_TIME", headcount: 1,
    governorate_id: "", city: "", experience_required: 0, wage: "", wage_type: "FULL_TIME",
    hours_per_day: 8, start_date: "", conditions: "", requirements: "", publish: true,
  });

  const load = () => api.get("/employer/jobs").then((d: any) => setRows(d.jobs)).catch(() => setRows([]));
  useEffect(() => {
    load();
    api.get("/governorates").then((d: any) => setGovs(d.governorates)).catch(() => {});
    api.get("/specialties").then((d: any) => setSpecs(d.specialties)).catch(() => {});
  }, []);

  const create = async () => {
    setBusy(true); setMsg("");
    try {
      await api.post("/jobs", {
        title: form.title,
        specialty_id: form.specialty_id ? Number(form.specialty_id) : null,
        skills: form.skills ? form.skills.split(",").map((s: string) => s.trim()).filter(Boolean) : [],
        employment_type: form.employment_type,
        headcount: Number(form.headcount) || 1,
        governorate_id: form.governorate_id ? Number(form.governorate_id) : null,
        city: form.city || null,
        experience_required: Number(form.experience_required) || 0,
        wage: form.wage ? Number(form.wage) : null,
        wage_type: form.wage_type,
        hours_per_day: Number(form.hours_per_day) || null,
        start_date: form.start_date || null,
        conditions: form.conditions || null,
        requirements: form.requirements ? form.requirements.split("\n").filter(Boolean) : [],
        status: form.publish ? "PUBLISHED" : "DRAFT",
      });
      setCreateOpen(false);
      setForm({ ...form, title: "", conditions: "", requirements: "" });
      setMsg("نُشرت الوظيفة — ستصل إشعارات التقديمات فور وصولها.");
      load();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  const closeJob = async (id: string) => {
    setMsg("");
    try {
      await api.post(`/jobs/${id}/close`);
      setMsg("أُغلقت الوظيفة وأُبلغ المتقدمون.");
      load();
    } catch (e: any) {
      setMsg((e as any).message);
    }
  };

  return (
    <AppShell role="employer">
      <PageHeader
        title="وظائف المنشأة"
        subtitle="كل إعلاناتك وحالاتها وتقديماتها — حد الوظائف النشطة من باقتك."
        actions={<button className="kh-btn kh-btn-teal text-xs" onClick={() => setCreateOpen(true)}>إعلان وظيفة جديد</button>}
      />
      {msg && <div className="kh-card p-3 mb-4 text-sm font-semibold text-[#0d7d78] bg-[#14a39d]/10">{msg}</div>}
      <DataTable
        loading={!rows}
        rows={rows || []}
        searchable
        searchKeys={["title", "governorate", "specialty_name"]}
        emptyTitle="لا وظائف بعد"
        emptyHint="انشر أول إعلان وظيفي — العمال يبحثون يومياً بتخصصاتهم."
        columns={[
          { key: "title", header: "المسمى", render: (r) => <span className="font-bold text-[#0e2035]">{r.title}</span> },
          { key: "specialty", header: "التخصص", render: (r) => <span className="text-slate-600 text-sm">{r.specialty_name || "—"}</span> },
          { key: "location", header: "الموقع", render: (r) => <span className="text-xs text-slate-500">{r.governorate || "—"}{r.city ? ` — ${r.city}` : ""}</span> },
          { key: "wage", header: "الأجر", render: (r) => r.wage ? <span className="font-semibold text-[#0d7d78] text-sm">{EGP(r.wage)}</span> : <span className="text-slate-400 text-xs">تفاوض</span> },
          { key: "apps", header: "التقديمات", render: (r) => <Badge tone={r.new_applications ? "teal" : "slate"}><span dir="ltr">{r.applications_count} ({r.new_applications} جديد)</span></Badge> },
          { key: "status", header: "الحالة", render: (r) => <StatusBadge status={r.status} label={STATUS_AR[r.status]} /> },
          { key: "actions", header: "إجراءات", render: (r) => (
            <span className="flex gap-1.5">
              <Link href={`/employer/jobs/${r.id}`} className="kh-btn kh-btn-outline !py-1 !px-2.5 text-xs">التقديمات</Link>
              {["DRAFT", "PUBLISHED", "REVIEWING"].includes(r.status) && (
                <button className="kh-btn kh-btn-outline !py-1 !px-2.5 text-xs" onClick={() => closeJob(r.id)}>إغلاق</button>
              )}
            </span>
          ) },
          { key: "date", header: "النشر", render: (r) => <span className="text-xs text-slate-400">{fmtDate(r.created_at)}</span> },
        ]}
      />

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="إعلان وظيفة جديد" wide>
        <div className="grid gap-3">
          <div><label className="kh-label">المسمى الوظيفي *</label><input className="kh-input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="مثال: مشغلة ماكينة مستقيمة — خط تيشيرت" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="kh-label">التخصص</label>
              <select className="kh-input" value={form.specialty_id} onChange={(e) => setForm({ ...form, specialty_id: e.target.value })}>
                <option value="">اختر</option>
                {specs.map((s: any) => <option key={s.id} value={s.id}>{s.name_ar}</option>)}
              </select>
            </div>
            <div>
              <label className="kh-label">نوع الدوام *</label>
              <select className="kh-input" value={form.employment_type} onChange={(e) => setForm({ ...form, employment_type: e.target.value })}>
                {EMPLOYMENT_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div><label className="kh-label">العدد المطلوب</label><input className="kh-input" type="number" min="1" value={form.headcount} onChange={(e) => setForm({ ...form, headcount: e.target.value })} /></div>
            <div><label className="kh-label">سنوات الخبرة</label><input className="kh-input" type="number" min="0" value={form.experience_required} onChange={(e) => setForm({ ...form, experience_required: e.target.value })} /></div>
            <div><label className="kh-label">ساعات/يوم</label><input className="kh-input" type="number" min="0" max="24" value={form.hours_per_day} onChange={(e) => setForm({ ...form, hours_per_day: e.target.value })} /></div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="kh-label">المحافظة</label>
              <select className="kh-input" value={form.governorate_id} onChange={(e) => setForm({ ...form, governorate_id: e.target.value })}>
                <option value="">اختر</option>
                {govs.map((g: any) => <option key={g.id} value={g.id}>{g.name_ar}</option>)}
              </select>
            </div>
            <div><label className="kh-label">المدينة</label><input className="kh-input" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></div>
            <div><label className="kh-label">البدء (يوم-شهر-سنة)</label><input className="kh-input" type="date" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="kh-label">الأجر</label><input className="kh-input" type="number" min="0" value={form.wage} onChange={(e) => setForm({ ...form, wage: e.target.value })} /></div>
            <div>
              <label className="kh-label">نوع الأجر</label>
              <select className="kh-input" value={form.wage_type} onChange={(e) => setForm({ ...form, wage_type: e.target.value })}>
                {WAGE_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
          </div>
          <div><label className="kh-label">المهارات (مفصولة بفاصلة)</label><input className="kh-input" value={form.skills} onChange={(e) => setForm({ ...form, skills: e.target.value })} placeholder="خياطة ماكينة, تشطيب" /></div>
          <div><label className="kh-label">شروط العمل</label><textarea className="kh-input min-h-20" value={form.conditions} onChange={(e) => setForm({ ...form, conditions: e.target.value })} placeholder="تأمين، انتقال، بدلة عمل..." /></div>
          <div><label className="kh-label">متطلبات إضافية (كل سطر متطلب)</label><textarea className="kh-input min-h-20" value={form.requirements} onChange={(e) => setForm({ ...form, requirements: e.target.value })} /></div>
          <label className="flex items-center gap-2 text-sm font-semibold text-[#0e2035]">
            <input type="checkbox" checked={form.publish} onChange={(e) => setForm({ ...form, publish: e.target.checked })} className="w-4 h-4 accent-[#14a39d]" />
            نشر مباشر (بدون نشر: يُحفظ كمسودة)
          </label>
          {msg && <div className="text-sm text-[#dc4545] font-semibold">{msg}</div>}
          <button className="kh-btn kh-btn-teal w-full" onClick={create} disabled={busy || !form.title.trim()}>{busy ? "جارٍ النشر..." : "نشر الوظيفة"}</button>
        </div>
      </Modal>
    </AppShell>
  );
}
