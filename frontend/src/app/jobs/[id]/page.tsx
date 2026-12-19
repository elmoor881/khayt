"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PublicShell } from "@/components/shells";
import { Badge, ErrorNote, Money, Spinner, STATUS_AR, StatusBadge, Modal, Toast } from "@/components/ui";
import { api, timeAgo, fmtDate } from "@/lib/client";
import { useSession } from "@/components/session";

const ETYPE_AR: Record<string, string> = {
  FULL_TIME: "دوام كامل", PART_TIME: "دوام جزئي", DAILY: "يومية", PIECE: "بالقطعة", TEMPORARY: "عمل مؤقت", SEASONAL: "عمل موسمي",
};

export default function JobDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user, loading } = useSession();
  const [job, setJob] = useState<any>(null);
  const [error, setError] = useState("");
  const [applyOpen, setApplyOpen] = useState(false);
  const [coverNote, setCoverNote] = useState("");
  const [expectedWage, setExpectedWage] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get(`/jobs/${id}`).then((d: any) => setJob(d.job)).catch((e: any) => setError(e.message));
  }, [id]);

  const apply = async () => {
    setBusy(true); setMsg("");
    try {
      await api.post(`/jobs/${id}/applications`, {
        cover_note: coverNote || null,
        expected_wage: expectedWage ? Number(expectedWage) : null,
      });
      setApplyOpen(false);
      setMsg("تم إرسال تقديمك — ستصلك الإشعارات عند تحديث حالته.");
      const d = await api.get(`/jobs/${id}`);
      setJob(d.job);
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (error) return <PublicShell><ErrorNote message={error} onRetry={() => location.reload()} /></PublicShell>;
  if (!job) return <PublicShell><Spinner /></PublicShell>;

  const isWorker = user?.user_type === "WORKER";
  const isOwner = user && job.organization.id && user.active_org_id === job.organization.id;

  return (
    <PublicShell>
      <div className="max-w-4xl mx-auto px-4 py-10">
        <Link href="/jobs" className="text-sm text-[#0d7d78] font-semibold">← عودة للوظائف</Link>

        <div className="kh-card p-6 mt-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="kh-section-title text-[1.3rem] md:text-[1.45rem]">{job.title}</h1>
              <div className="text-sm text-slate-500 mt-1">{job.organization.name} · {job.location.governorate}{job.location.city ? ` — ${job.location.city}` : ""}</div>
            </div>
            <StatusBadge status={job.status} label={STATUS_AR[job.status]} />
          </div>

          <div className="flex flex-wrap gap-2 mt-4">
            <Badge tone="navy">{ETYPE_AR[job.employment_type]}</Badge>
            {job.specialty && <Badge tone="teal">{job.specialty}</Badge>}
            {job.experience_required > 0 && <Badge tone="slate">{job.experience_required}+ سنوات</Badge>}
            {job.headcount > 1 && <Badge tone="teal">{job.headcount} مطلوب</Badge>}
            {job.hours_per_day ? <Badge tone="slate">{job.hours_per_day} ساعة/يوم</Badge> : null}
            {job.start_date ? <Badge tone="amber">البدء: {fmtDate(job.start_date)}</Badge> : null}
          </div>

          <div className="grid sm:grid-cols-2 gap-3 mt-5">
            <div className="bg-white/55 border border-white/70 rounded-[14px] p-4">
              <div className="text-xs text-slate-400 font-semibold">الأجر</div>
              <div className="text-lg font-extrabold text-[#0d7d78] mt-1">{job.wage != null ? <Money value={job.wage} /> : "بالتفاوض"} <span className="text-sm text-slate-400 font-medium">{job.wage_type ? ETYPE_AR[job.wage_type] || "" : ""}</span></div>
            </div>
            <div className="bg-white/55 border border-white/70 rounded-[14px] p-4">
              <div className="text-xs text-slate-400 font-semibold">التقديمات والزيارات</div>
              <div className="text-lg font-extrabold text-[#0e2035] mt-1 kh-stat-value">
                {new Intl.NumberFormat("ar-EG").format(job.applications_count || 0)} تقديم
                <span className="text-sm text-slate-400 font-medium"> · {new Intl.NumberFormat("ar-EG").format(job.views_count || 0)} مشاهدة</span>
              </div>
            </div>
          </div>

          {job.conditions && (
            <div className="mt-5">
              <h2 className="font-bold text-[#0e2035]">شروط العمل</h2>
              <p className="text-sm text-slate-600 leading-relaxed mt-1 whitespace-pre-line">{job.conditions}</p>
            </div>
          )}

          {!!job.skills?.length && (
            <div className="mt-5">
              <h2 className="font-bold text-[#0e2035]">المهارات المطلوبة</h2>
              <div className="flex flex-wrap gap-1.5 mt-2">
                {job.skills.map((s: string) => <span key={s} className="text-xs bg-white/55 border border-[#0e2035]/12 rounded-md px-2 py-0.5 text-slate-600">{s}</span>)}
              </div>
            </div>
          )}

          {!!job.requirements?.length && (
            <div className="mt-5">
              <h2 className="font-bold text-[#0e2035]">متطلبات إضافية</h2>
              <ul className="mt-2 grid gap-1.5 text-sm text-slate-600">
                {job.requirements.map((r: string, i: number) => <li key={i} className="flex gap-2"><span className="text-[#0d7d78]">●</span>{r}</li>)}
              </ul>
            </div>
          )}

          <div className="mt-6 flex flex-wrap gap-3">
            {loading ? null : isWorker && job.status === "PUBLISHED" ? (
              job.my_application ? (
                <div className="kh-card w-full p-3 flex items-center justify-between bg-[#14a39d]/10">
                  <span className="text-sm font-semibold text-[#0d7d78]">قدّمت لهذه الوظيفة — الحالة: {STATUS_AR[job.my_application.status]}</span>
                  <Link href="/worker/applications" className="text-xs font-bold text-[#0d7d78]">متابعة التقديم ←</Link>
                </div>
              ) : (
                <button className="kh-btn kh-btn-teal" onClick={() => setApplyOpen(true)}>التقديم على الوظيفة</button>
              )
            ) : !user ? (
              <Link href="/auth/login" className="kh-btn kh-btn-primary">سجّل الدخول للتقديم</Link>
            ) : isOwner ? (
              <Link href="/employer/jobs" className="kh-btn kh-btn-primary">إدارة الوظيفة من لوحة المنشأة</Link>
            ) : null}
            <span className="text-xs text-slate-400 self-center">نُشرت {timeAgo(job.created_at as string)}</span>
          </div>
        </div>

        <div className="kh-card p-4 mt-4 bg-white/45 border-dashed">
          <div className="text-xs text-slate-500 leading-relaxed">
            <b className="text-[#0e2035]">ملاحظة:</b> KHAYT لا يتخذ أي عمولة من أجرك أو من قيمة الاتفاق — التواصل والأجر بينك وبين صاحب العمل مباشر تماماً.
          </div>
        </div>
      </div>

      <Modal open={applyOpen} onClose={() => setApplyOpen(false)} title="التقديم على الوظيفة">
        <div className="grid gap-3">
          <div>
            <label className="kh-label">الأجر الذي تتوقعه (اختياري)</label>
            <input className="kh-input" type="number" min="0" value={expectedWage} onChange={(e) => setExpectedWage(e.target.value)} />
          </div>
          <div>
            <label className="kh-label">رسالة التقديم</label>
            <textarea className="kh-input min-h-28" value={coverNote} onChange={(e) => setCoverNote(e.target.value)}
              placeholder="مثال: خبرة 6 سنوات على خطوط التيشيرت القطني، عملت مع مصنّعين للتصدير، متاح للبدء فوراً." />
          </div>
          {msg && <div className="text-sm text-[#dc4545] font-semibold">{msg}</div>}
          <button className="kh-btn kh-btn-teal w-full" onClick={apply} disabled={busy}>{busy ? "جارٍ الإرسال..." : "إرسال التقديم"}</button>
        </div>
      </Modal>
      {msg && !applyOpen && <Toast message={msg} />}
    </PublicShell>
  );
}
