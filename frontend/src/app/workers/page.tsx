"use client";
import { useEffect, useState } from "react";
import { PublicShell } from "@/components/shells";
import { WorkerCard } from "@/components/cards";
import { ErrorNote, EmptyState, LoadMore, CardSkeleton, FilterChips, AnimatedCount, Badge } from "@/components/ui";
import type { FilterChip } from "@/components/ui";
import { api } from "@/lib/client";
import { usePagedList } from "@/lib/use-paged";
import { filtersToUrl, useUrlFilters } from "@/lib/filter-url";

const DEFAULTS = { q: "", governorate: "", specialty: "", skills: "", min_experience: "", max_wage: "", availability: "", verified: false, min_rating: "" };
const AVAIL_AR: Record<string, string> = { AVAILABLE: "متاح", BUSY: "مشغول", SOON: "قريباً" };
const arNum = (n: number) => new Intl.NumberFormat("ar-EG").format(n);

export default function WorkersPage() {
  const [govs, setGovs] = useState<any[]>([]);
  const [specs, setSpecs] = useState<any[]>([]);
  const [f, setF] = useState({ ...DEFAULTS });
  const [applied, setApplied] = useState({ ...DEFAULTS }); // آخر حالة دُفع للبحث فعلاً — الرقائق تعرضها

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

  // استرجاع فلاتر الرابط عند الوصول المباشر برابط مشارَك (يتبعها بحث واحد)
  useUrlFilters(() => {
    const p = new URLSearchParams(window.location.search);
    const restored = {
      q: p.get("q") ?? "",
      governorate: p.get("governorate") ?? "",
      specialty: p.get("specialty") ?? "",
      skills: p.get("skills") ?? "",
      min_experience: p.get("min_experience") ?? "",
      max_wage: p.get("max_wage") ?? "",
      availability: p.get("availability") ?? "",
      verified: p.get("verified") === "1",
      min_rating: p.get("min_rating") ?? "",
    };
    setF(restored);
    setApplied(restored);
  }, list.search);

  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });

  // تطبيق فلاتر: يكتب الحالة في الرابط (قابلة للمشاركة) ثم يبحث من الصفحة الأولى
  const applyWith = (patch: Partial<typeof f> = {}) => {
    const next = { ...f, ...patch };
    setF(next);
    setApplied(next);
    filtersToUrl(next);
    list.search();
  };
  const removeChip = (k: string) => applyWith({ [k]: (DEFAULTS as any)[k] } as Partial<typeof f>);
  const clearAll = () => applyWith({ ...DEFAULTS });

  const govName = (id: string) => govs.find((g: any) => String(g.id) === id)?.name_ar;
  const specName = (id: string) => specs.find((s: any) => String(s.id) === id)?.name_ar;
  // الرقائق من آخر حالة مطبّقة فعلاً — لا من مسودة النموذج قبل الضغط على «تطبيق»
  const chips: FilterChip[] = [];
  if (applied.q) chips.push({ key: "q", label: `بحث: ${applied.q}` });
  if (applied.governorate) chips.push({ key: "governorate", label: govName(applied.governorate) || "محافظة محددة" });
  if (applied.specialty) chips.push({ key: "specialty", label: specName(applied.specialty) || "تخصص محدد" });
  if (applied.skills) chips.push({ key: "skills", label: `مهارات: ${applied.skills}` });
  if (applied.min_experience) chips.push({ key: "min_experience", label: `خبرة ${arNum(Number(applied.min_experience) || 0)}+ سنوات` });
  if (applied.max_wage) chips.push({ key: "max_wage", label: `أجر حتى ${arNum(Number(applied.max_wage) || 0)}` });
  if (applied.availability) chips.push({ key: "availability", label: AVAIL_AR[applied.availability] || applied.availability });
  if (applied.verified) chips.push({ key: "verified", label: "موثّقون فقط" });
  if (applied.min_rating) chips.push({ key: "min_rating", label: `تقييم ${applied.min_rating}+` });

  return (
    <PublicShell>
      <div className="max-w-6xl mx-auto px-4 py-10">
        <h1 className="kh-section-title text-[1.35rem]">العمال والصنايعية</h1>
        <p className="text-sm text-slate-500 mt-1">
          محرك بحث حتمي بدرجة مطابقة قابلة للضبط — <b>بلا ذكاء اصطناعي</b>: كل النتائج مُرتّبة بمعادلة معلنة من مهارتك الفلاتر.
        </p>

        <details className="kh-card p-4 mt-5" open>
          <summary className="font-bold text-[#0e2035] cursor-pointer flex items-center gap-2 flex-wrap">
            فلاتر البحث المتقدمة
            {chips.length > 0 && <Badge tone="teal">{arNum(chips.length)} مطبّقة</Badge>}
          </summary>
          <form
            onSubmit={(e) => { e.preventDefault(); applyWith(); }}
            className="grid gap-3 md:grid-cols-3 mt-4"
          >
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
            <div className="md:col-span-3">
              <button type="submit" className="kh-btn kh-btn-teal mt-1" disabled={list.busy}>
                {list.busy && <span className="kh-btn-spin" aria-hidden />}
                {list.busy ? "جارٍ البحث…" : "تطبيق الفلاتر"}
              </button>
            </div>
          </form>
        </details>

        <FilterChips chips={chips} onRemove={removeChip} onClear={clearAll} />

        {list.error && <ErrorNote message={list.error} onRetry={() => (list.items.length ? list.loadMore() : list.search())} />}
        {list.initial && <CardSkeleton count={9} cols="md:grid-cols-2 lg:grid-cols-3" />}
        {list.items.length > 0 && (
          <>
            <div className="flex items-center justify-between my-4">
              <span className="text-sm text-slate-500"><AnimatedCount value={list.total} unit="عامل" /> · الترتيب: درجة المطابقة</span>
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
          <EmptyState
            title="لا نتائج مطابقة"
            hint="خفف الفلاتر — مثلاً أزل قيد المحافظة أو التقييم."
            action={chips.length > 0 && (
              <button className="kh-btn kh-btn-outline" onClick={clearAll}>إزالة كل الفلاتر ({arNum(chips.length)})</button>
            )}
          />
        )}
      </div>
    </PublicShell>
  );
}
