"use client";
import { useEffect, useState } from "react";
import { PublicShell } from "@/components/shells";
import { JobCard } from "@/components/cards";
import { ErrorNote, EmptyState, LoadMore, CardSkeleton, FilterChips, AnimatedCount } from "@/components/ui";
import type { FilterChip } from "@/components/ui";
import { api } from "@/lib/client";
import { usePagedList } from "@/lib/use-paged";
import { filtersToUrl, useUrlFilters } from "@/lib/filter-url";

const EMPLOYMENT_TYPES = [
  ["", "كل الأنواع"], ["FULL_TIME", "دوام كامل"], ["PART_TIME", "دوام جزئي"],
  ["DAILY", "يومية"], ["PIECE", "بالقطعة"], ["TEMPORARY", "مؤقت"], ["SEASONAL", "موسمي"],
];
const ETYPES_AR: Record<string, string> = Object.fromEntries(EMPLOYMENT_TYPES.filter(([v]) => v));
const arNum = (n: number) => new Intl.NumberFormat("ar-EG").format(n);

export default function JobsPage() {
  const [q, setQ] = useState("");
  const [gov, setGov] = useState("");
  const [etype, setEtype] = useState("");
  const [spec, setSpec] = useState("");
  // آخر حالة دُفعت للبحث فعلاً — الرقائق تعرضها لا مسودة النموذج
  const [applied, setApplied] = useState({ q: "", gov: "", etype: "", spec: "" });
  const [govs, setGovs] = useState<any[]>([]);
  const [specs, setSpecs] = useState<any[]>([]);

  useEffect(() => {
    api.get("/governorates").then((d: any) => setGovs(d.governorates)).catch(() => {});
    api.get("/specialties").then((d: any) => setSpecs(d.specialties)).catch(() => {});
  }, []);

  const list = usePagedList<any>(
    (page) => {
      const params = new URLSearchParams();
      if (q) params.set("q", q);
      if (gov) params.set("governorate", gov);
      if (etype) params.set("employment_type", etype);
      if (spec) params.set("specialty", spec);
      params.set("page", String(page));
      return `/jobs?${params}`;
    },
    (d) => d.jobs,
    [gov, etype, spec], // القوائم المنسدلة تبحث فوراً؛ النص بزر البحث/Enter
  );

  // استرجاع فلاتر الرابط عند الوصول المباشر برابط مشارَك
  useUrlFilters(() => {
    const p = new URLSearchParams(window.location.search);
    const r = {
      q: p.get("q") ?? "",
      gov: p.get("governorate") ?? "",
      etype: p.get("employment_type") ?? "",
      spec: p.get("specialty") ?? "",
    };
    setQ(r.q); setGov(r.gov); setEtype(r.etype); setSpec(r.spec);
    setApplied(r);
  }, list.search);

  // مزامنة الرابط مع الفلاتر المطبقّة (النص عند البحث، والقوائم فور اختيارها)
  const syncUrl = (over?: Partial<{ q: string; governorate: string; employment_type: string; specialty: string }>) => {
    filtersToUrl({
      q: (over?.q ?? q),
      governorate: (over?.governorate ?? gov),
      employment_type: (over?.employment_type ?? etype),
      specialty: (over?.specialty ?? spec),
    });
  };
  const doSearch = () => {
    setApplied({ q, gov, etype, spec });
    syncUrl();
    list.search();
  };
  // القوائم المنسدلة تُطبّق فوراً (deps في الخط المشترك) — حدّث الرقائق والرابط معها
  const pickGov = (v: string) => { setGov(v); setApplied((a) => ({ ...a, gov: v })); syncUrl({ governorate: v }); };
  const pickSpec = (v: string) => { setSpec(v); setApplied((a) => ({ ...a, spec: v })); syncUrl({ specialty: v }); };
  const pickEtype = (v: string) => { setEtype(v); setApplied((a) => ({ ...a, etype: v })); syncUrl({ employment_type: v }); };
  const removeChip = (k: string) => {
    const patch: any = { q, governorate: gov, employment_type: etype, specialty: spec };
    patch[k] = "";
    syncUrl(patch);
    setApplied((a) => ({ ...a, [k === "governorate" ? "gov" : k === "employment_type" ? "etype" : k === "specialty" ? "spec" : "q"]: "" }));
    if (k === "q") { setQ(""); list.search(); } // القوائم تبحث تلقائياً بتغيّر deps؛ النص يحتاج nonce
    if (k === "governorate") setGov("");
    if (k === "employment_type") setEtype("");
    if (k === "specialty") setSpec("");
  };
  const clearAll = () => {
    filtersToUrl({}); // لا معاملات ⇒ رابط نظيف بلا استعلام
    setQ(""); setGov(""); setEtype(""); setSpec("");
    setApplied({ q: "", gov: "", etype: "", spec: "" });
    list.search();
  };

  const govName = (id: string) => govs.find((g: any) => String(g.id) === id)?.name_ar;
  const specName = (id: string) => specs.find((s: any) => String(s.id) === id)?.name_ar;
  const chips: FilterChip[] = [];
  if (applied.q) chips.push({ key: "q", label: `بحث: ${applied.q}` });
  if (applied.gov) chips.push({ key: "governorate", label: govName(applied.gov) || "محافظة محددة" });
  if (applied.spec) chips.push({ key: "specialty", label: specName(applied.spec) || "تخصص محدد" });
  if (applied.etype) chips.push({ key: "employment_type", label: ETYPES_AR[applied.etype] || applied.etype });

  return (
    <PublicShell>
      <div className="max-w-6xl mx-auto px-4 py-10">
        <h1 className="kh-section-title text-[1.35rem]">الوظائف في صناعة الملابس</h1>
        <p className="text-sm text-slate-500 mt-1">فرص حقيقية من مصانع وورش وعلامات — بلا وسيط وبلا عمولة على أجرك.</p>

        <form className="kh-card p-3 mt-5 grid gap-2 md:grid-cols-5" onSubmit={(e) => { e.preventDefault(); doSearch(); }}>
          <input className="kh-input" placeholder="ابحث: مسمى أو مهارة..." value={q} onChange={(e) => setQ(e.target.value)} aria-label="بحث" />
          <select className="kh-input" value={gov} onChange={(e) => pickGov(e.target.value)} aria-label="المحافظة">
            <option value="">كل المحافظات</option>
            {govs.map((g: any) => <option key={g.id} value={g.id}>{g.name_ar}</option>)}
          </select>
          <select className="kh-input" value={spec} onChange={(e) => pickSpec(e.target.value)} aria-label="التخصص">
            <option value="">كل التخصصات</option>
            {specs.map((s: any) => <option key={s.id} value={s.id}>{s.name_ar}</option>)}
          </select>
          <select className="kh-input" value={etype} onChange={(e) => pickEtype(e.target.value)} aria-label="نوع الدوام">
            {EMPLOYMENT_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <button type="submit" className="kh-btn kh-btn-teal" disabled={list.busy && list.items.length === 0}>
            {list.busy && list.items.length === 0 && <span className="kh-btn-spin" aria-hidden />}
            بحث
          </button>
        </form>

        <FilterChips chips={chips} onRemove={removeChip} onClear={clearAll} />

        {list.error && <ErrorNote message={list.error} onRetry={() => (list.items.length ? list.loadMore() : list.search())} />}
        {list.initial && <CardSkeleton count={6} />}
        {list.items.length > 0 && (
          <>
            <div className="text-sm text-slate-500 my-4"><AnimatedCount value={list.total} unit="وظيفة" /></div>
            <div className="grid md:grid-cols-2 gap-4">
              {list.items.map((j: any, i: number) => (
                <div key={j.id} className="kh-rise" style={{ "--d": Math.min(i, 12) } as React.CSSProperties}>
                  <JobCard job={j} />
                </div>
              ))}
            </div>
            <LoadMore shown={list.items.length} total={list.total} busy={list.busy && !list.initial} onClick={list.loadMore} />
          </>
        )}
        {list.items.length === 0 && !list.initial && !list.error && (
          <EmptyState
            title="لا وظائف مطابقة حالياً"
            hint="جرّب توسيع الفلاتر أو عد لاحقاً — إعلانات جديدة تُنشر يومياً."
            action={chips.length > 0 && (
              <button className="kh-btn kh-btn-outline" onClick={clearAll}>إزالة كل الفلاتر ({arNum(chips.length)})</button>
            )}
          />
        )}
      </div>
    </PublicShell>
  );
}
