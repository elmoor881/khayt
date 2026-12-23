"use client";
import { useEffect, useState } from "react";
import { PublicShell } from "@/components/shells";
import { WorkerCard } from "@/components/cards";
import { ErrorNote, EmptyState, LoadMore, CardSkeleton } from "@/components/ui";
import { api } from "@/lib/client";
import { usePagedList } from "@/lib/use-paged";

export default function WorkersPage() {
  const [govs, setGovs] = useState<any[]>([]);
  const [specs, setSpecs] = useState<any[]>([]);
  const [f, setF] = useState({ q: "", governorate: "", specialty: "", skills: "", min_experience: "", max_wage: "", availability: "", verified: false, min_rating: "" });

  useEffect(() => {
    api.get("/governorates").then((d: any) => setGovs(d.governorates)).catch(() => {});
    api.get("/specialties").then((d: any) => setSpecs(d.specialties)).catch(() => {});
  }, []);

  const list = usePagedList<any>(
    (page) => {
      const p = new URLSearchParams();
      Object.entries(f).forEach(([k, v]) => {
        if (v === "" || v === false) return;
        p.set(k, k === "verified" ? "1" : String(v));
      });
      p.set("page", String(page));
      return `/workers/search?${p}`;
    },
    (d) => d.workers,
    [], // البحث بزر «تطبيق الفلاتر» — لا تلقائياً عند كل ضغطة
  );

  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });

  return (
    <PublicShell>
      <div className="max-w-6xl mx-auto px-4 py-10">
        <h1 className="kh-section-title text-[1.35rem]">العمال والصنايعية</h1>
        <p className="text-sm text-slate-500 mt-1">
          محرك بحث حتمي بدرجة مطابقة قابلة للضبط — <b>بلا ذكاء اصطناعي</b>: كل النتائج مُرتّبة بمعادلة معلنة من مهارتك الفلاتر.
        </p>

        <details className="kh-card p-4 mt-5" open>
          <summary className="font-bold text-[#0e2035] cursor-pointer">فلاتر البحث المتقدمة</summary>
          <div className="grid gap-3 md:grid-cols-3 mt-4">
            <div>
              <label className="kh-label">بحث بالاسم</label>
              <input className="kh-input" value={f.q} onChange={set("q")} placeholder="مثال: محمود" />
            </div>
            <div>
              <label className="kh-label">المحافظة</label>
              <select className="kh-input" value={f.governorate} onChange={set("governorate")}>
                <option value="">كل المحافظات</option>
                {govs.map((g: any) => <option key={g.id} value={g.id}>{g.name_ar}</option>)}
              </select>
            </div>
            <div>
              <label className="kh-label">التخصص</label>
              <select className="kh-input" value={f.specialty} onChange={set("specialty")}>
                <option value="">كل التخصصات</option>
                {specs.map((s: any) => <option key={s.id} value={s.id}>{s.name_ar}</option>)}
              </select>
            </div>
            <div>
              <label className="kh-label">المهارات (مفصولة بفاصلة)</label>
              <input className="kh-input" value={f.skills} onChange={set("skills")} placeholder="مثال: خياطة ماكينة,تشطيب" />
            </div>
            <div>
              <label className="kh-label">أقل خبرة (سنوات)</label>
              <input className="kh-input" type="number" min="0" value={f.min_experience} onChange={set("min_experience")} />
            </div>
            <div>
              <label className="kh-label">أقصى أجر متوقع</label>
              <input className="kh-input" type="number" min="0" value={f.max_wage} onChange={set("max_wage")} />
            </div>
            <div>
              <label className="kh-label">الحالة</label>
              <select className="kh-input" value={f.availability} onChange={set("availability")}>
                <option value="">كل الحالات</option>
                <option value="AVAILABLE">متاح</option>
                <option value="BUSY">مشغول</option>
                <option value="SOON">قريباً</option>
              </select>
            </div>
            <div>
              <label className="kh-label">أقل تقييم</label>
              <select className="kh-input" value={f.min_rating} onChange={set("min_rating")}>
                <option value="">أي تقييم</option>
                {[3, 3.5, 4, 4.5].map((r) => <option key={r} value={r}>{r}+</option>)}
              </select>
            </div>
            <label className="flex items-center gap-2 text-sm font-semibold text-[#0e2035] self-end pb-1">
              <input type="checkbox" checked={f.verified} onChange={set("verified")} className="w-4 h-4 accent-[#14a39d]" />
              الموثّقون فقط
            </label>
          </div>
          <button className="kh-btn kh-btn-teal mt-4" onClick={() => list.search()}>تطبيق الفلاتر</button>
        </details>

        {list.error && <ErrorNote message={list.error} onRetry={() => (list.items.length ? list.loadMore() : list.search())} />}
        {list.initial && <CardSkeleton count={9} cols="md:grid-cols-2 lg:grid-cols-3" />}
        {list.items.length > 0 && (
          <>
            <div className="flex items-center justify-between my-4">
              <span className="text-sm text-slate-500">{new Intl.NumberFormat("ar-EG").format(list.total)} عامل · الترتيب: درجة المطابقة</span>
            </div>
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
              {list.items.map((w: any, i: number) => (
                <div key={w.user_id} className="kh-rise" style={{ "--d": Math.min(i, 12) } as React.CSSProperties}>
                  <WorkerCard worker={w} score={w.score} />
                </div>
              ))}
            </div>
            <LoadMore shown={list.items.length} total={list.total} busy={list.busy && !list.initial} onClick={list.loadMore} />
          </>
        )}
        {list.items.length === 0 && !list.initial && !list.error && (
          <EmptyState title="لا نتائج مطابقة" hint="خفف الفلاتر — مثلاً أزل قيد المحافظة أو التقييم." />
        )}
      </div>
    </PublicShell>
  );
}
