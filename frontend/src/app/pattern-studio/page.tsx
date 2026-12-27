"use client";

import { useEffect, useMemo, useState } from "react";
import { PublicShell } from "@/components/shells";

type Category = "MEN" | "WOMEN" | "CHILDREN";
type Measurement = { key: string; label: string; required?: boolean };

const GARMENTS: Record<Category, { value: string; label: string }[]> = {
  MEN: [
    { value: "shirt", label: "قميص" },
    { value: "trousers", label: "بنطلون" },
    { value: "jalabiya", label: "جلابية / تونيك" },
    { value: "jacket", label: "جاكيت" },
    { value: "vest", label: "صديري" },
  ],
  WOMEN: [
    { value: "blouse", label: "بلوزة" },
    { value: "dress", label: "فستان" },
    { value: "skirt", label: "تنورة" },
    { value: "trousers", label: "بنطلون" },
    { value: "abaya", label: "عباءة / جلابية" },
    { value: "jacket", label: "جاكيت" },
  ],
  CHILDREN: [
    { value: "top", label: "قطعة علوية" },
    { value: "trousers", label: "بنطلون" },
    { value: "dress", label: "فستان" },
    { value: "shorts", label: "شورت" },
    { value: "jacket", label: "جاكيت" },
  ],
};

const MEASUREMENTS: Measurement[] = [
  { key: "chest", label: "محيط الصدر", required: true },
  { key: "waist", label: "محيط الوسط", required: true },
  { key: "hip", label: "محيط الأرداف" },
  { key: "shoulder", label: "عرض الكتفين", required: true },
  { key: "back_length", label: "طول الظهر" },
  { key: "sleeve_length", label: "طول الكم" },
  { key: "armhole", label: "عمق حردة الإبط" },
  { key: "neck", label: "محيط الرقبة" },
  { key: "garment_length", label: "طول القطعة", required: true },
  { key: "inseam", label: "طول الحجر الداخلي" },
  { key: "outseam", label: "الطول الخارجي" },
];

const CATEGORY_LABELS: Record<Category, string> = {
  MEN: "رجالي",
  WOMEN: "حريمي",
  CHILDREN: "أطفال",
};

export default function PatternStudioPage() {
  const [category, setCategory] = useState<Category>("MEN");
  const [garment, setGarment] = useState("shirt");
  const [fabric, setFabric] = useState("woven");
  const [fit, setFit] = useState("regular");
  const [unit, setUnit] = useState("cm");
  const [seamAllowance, setSeamAllowance] = useState("1");
  const [ease, setEase] = useState("6");
  const [measurements, setMeasurements] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState("");
  const [referenceName, setReferenceName] = useState("");
  const [previewUrl, setPreviewUrl] = useState("");
  const [fileError, setFileError] = useState("");
  const [exported, setExported] = useState(false);

  const garmentOptions = GARMENTS[category];
  const selectedGarment = garmentOptions.find((item) => item.value === garment) ?? garmentOptions[0];

  useEffect(() => {
    if (!garmentOptions.some((item) => item.value === garment)) {
      setGarment(garmentOptions[0].value);
    }
  }, [category, garment, garmentOptions]);

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const relevantMeasurements = useMemo(() => {
    const common = MEASUREMENTS.filter((m) => ["chest", "waist", "shoulder", "garment_length"].includes(m.key));
    if (["trousers", "shorts", "skirt"].includes(garment)) {
      return MEASUREMENTS.filter((m) => ["waist", "hip", "garment_length", "inseam", "outseam"].includes(m.key));
    }
    if (["shirt", "blouse", "top", "jacket", "vest", "dress", "jalabiya", "abaya"].includes(garment)) {
      return MEASUREMENTS.filter((m) => ["chest", "waist", "hip", "shoulder", "back_length", "sleeve_length", "armhole", "neck", "garment_length"].includes(m.key));
    }
    return common;
  }, [garment]);

  const missing = relevantMeasurements.filter((m) => m.required && !(Number(measurements[m.key]) > 0));

  function setMeasurement(key: string, value: string) {
    setMeasurements((current) => ({ ...current, [key]: value }));
    setExported(false);
  }

  function onFileChange(file?: File) {
    setFileError("");
    setExported(false);
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setFileError("الصيغ المدعومة: JPG وPNG وWebP.");
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setFileError("حجم الصورة يجب ألا يتجاوز 4 ميجابايت.");
      return;
    }
    setPreviewUrl(URL.createObjectURL(file));
    setReferenceName(file.name);
  }

  function exportBrief() {
    if (missing.length || !referenceName) return;
    const brief = {
      schema: "khayt.pattern-studio.brief.v1",
      createdAt: new Date().toISOString(),
      status: "INTAKE_READY_NOT_PATTERN_GENERATED",
      category: { code: category, label: CATEGORY_LABELS[category] },
      garment: { code: garment, label: selectedGarment.label },
      referenceImage: { fileName: referenceName, requiresUploadToProject: true },
      fabric: fabric === "woven" ? "non_stretch_woven" : fabric === "knit" ? "knit_stretch" : "stretch_woven",
      fit,
      unit,
      seamAllowance: Number(seamAllowance),
      ease: Number(ease),
      measurements: Object.fromEntries(
        relevantMeasurements.filter((m) => Number(measurements[m.key]) > 0)
          .map((m) => [m.key, Number(measurements[m.key])]),
      ),
      notes: notes.trim(),
      disclosure: "This file is a structured design brief. It is not a generated or validated sewing pattern.",
    };
    const blob = new Blob([JSON.stringify(brief, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "khayt-pattern-brief.json";
    anchor.click();
    URL.revokeObjectURL(url);
    setExported(true);
  }

  return (
    <PublicShell>
      <div className="max-w-6xl mx-auto px-4 py-8 md:py-11">
        <div className="rounded-[24px] p-6 md:p-8 text-white overflow-hidden relative" style={{ background: "linear-gradient(135deg,#0e2035 0%,#1b3a5c 65%,#0d7d78 130%)" }}>
          <div className="absolute -left-16 -top-24 w-64 h-64 rounded-full bg-[#14a39d]/20 blur-3xl" aria-hidden />
          <div className="relative">
            <div className="text-xs font-bold text-[#8ae8e3] tracking-wider">KHAYT AI · PATTERN STUDIO</div>
            <h1 className="text-2xl md:text-3xl font-extrabold mt-3">استوديو تصميم الباترون</h1>
            <p className="text-white/70 mt-2 max-w-2xl leading-relaxed">
              ابدأ بمرجع التصميم والمقاسات. ينظم خيط مواصفات القطعة تمهيداً لمحرك التحليل والرسم الهندسي.
            </p>
            <div className="flex flex-wrap gap-2 mt-5">
              <span className="kh-badge bg-white/10 text-white border-white/15">رجالي · حريمي · أطفال</span>
              <span className="kh-badge bg-white/10 text-white border-white/15">وحدات بالسنتيمتر</span>
              <span className="kh-badge bg-white/10 text-white border-white/15">نسخة تأسيسية</span>
            </div>
          </div>
        </div>

        <div className="mt-5 grid md:grid-cols-2 gap-3">
          <div className="kh-card p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-extrabold">مولّد البلوك الأساسي</div>
              <p className="text-sm text-slate-500 mt-1">حوّل القياسات إلى مسودة هندسية للجزء العلوي (أمام وخلف) مع تصدير SVG وJSON.</p>
            </div>
            <a href="/pattern-studio/block" className="kh-btn kh-btn-teal">فتح مولّد البلوك</a>
          </div>
          <div className="kh-card p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-extrabold">التصميم اليدوي CAD</div>
              <p className="text-sm text-slate-500 mt-1">ارسم النقاط والخطوط والمنحنيات وقطع الباترون بالماوس أو اللمس.</p>
            </div>
            <a href="/pattern-studio/manual" className="kh-btn kh-btn-teal">فتح التصميم اليدوي</a>
          </div>
        </div>

        <div className="mt-6 grid lg:grid-cols-[1fr_320px] gap-5 items-start">
          <section className="kh-card p-4 md:p-6">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-extrabold text-lg">1. مرجع التصميم</h2>
                <p className="text-xs text-slate-500 mt-1">ارفع صورة واضحة لقطعة واحدة، ويفضل صورة أمامية وخلفية في مشروعك النهائي.</p>
              </div>
              <span className="kh-badge bg-[#d9f4f3] text-[#0d7d78]">JPG / PNG / WebP</span>
            </div>
            <label className="mt-4 min-h-44 rounded-2xl border-2 border-dashed border-[#14a39d]/35 bg-white/45 flex flex-col items-center justify-center p-4 cursor-pointer hover:bg-white/70 transition">
              {previewUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={previewUrl} alt="معاينة صورة التصميم" className="max-h-64 max-w-full object-contain rounded-xl" />
              ) : (
                <>
                  <span className="text-4xl" aria-hidden>🖼️</span>
                  <span className="font-bold mt-2">اختر صورة التصميم</span>
                  <span className="text-xs text-slate-500 mt-1">الحد الأقصى 4 ميجابايت</span>
                </>
              )}
              <input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => onFileChange(e.target.files?.[0])} />
            </label>
            {referenceName && <p className="text-xs text-slate-500 mt-2">الملف المختار: {referenceName}</p>}
            {fileError && <p role="alert" className="text-xs text-red-600 mt-2">{fileError}</p>}
            <div className="kh-divider my-6" />

            <h2 className="font-extrabold text-lg">2. تصنيف القطعة</h2>
            <div className="grid sm:grid-cols-3 gap-2 mt-3">
              {(["MEN", "WOMEN", "CHILDREN"] as Category[]).map((item) => (
                <button key={item} type="button" onClick={() => { setCategory(item); setExported(false); }} className={`rounded-xl border p-3 text-sm font-bold transition ${category === item ? "border-[#14a39d] bg-[#d9f4f3] text-[#0d7d78]" : "border-slate-200 bg-white/55 text-slate-600 hover:bg-white"}`}>
                  {CATEGORY_LABELS[item]}
                </button>
              ))}
            </div>
            <div className="grid sm:grid-cols-2 gap-3 mt-3">
              <div>
                <label className="kh-label" htmlFor="garment">نوع القطعة</label>
                <select id="garment" className="kh-input" value={garment} onChange={(e) => { setGarment(e.target.value); setExported(false); }}>
                  {garmentOptions.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                </select>
              </div>
              <div>
                <label className="kh-label" htmlFor="fabric">نوع القماش</label>
                <select id="fabric" className="kh-input" value={fabric} onChange={(e) => setFabric(e.target.value)}>
                  <option value="woven">منسوج غير مطاطي</option>
                  <option value="knit">تريكو / مطاطي</option>
                  <option value="stretch">منسوج به نسبة مطاط</option>
                </select>
              </div>
              <div>
                <label className="kh-label" htmlFor="fit">قصة القطعة</label>
                <select id="fit" className="kh-input" value={fit} onChange={(e) => setFit(e.target.value)}>
                  <option value="slim">ضيقة (Slim)</option>
                  <option value="regular">عادية (Regular)</option>
                  <option value="loose">واسعة (Loose)</option>
                  <option value="oversized">واسعة جداً (Oversized)</option>
                </select>
              </div>
              <div>
                <label className="kh-label" htmlFor="unit">وحدة القياس</label>
                <select id="unit" className="kh-input" value={unit} onChange={(e) => setUnit(e.target.value)}>
                  <option value="cm">سنتيمتر</option>
                  <option value="in">بوصة</option>
                </select>
              </div>
            </div>

            <div className="kh-divider my-6" />
            <div className="flex items-end justify-between gap-3">
              <div>
                <h2 className="font-extrabold text-lg">3. قياسات الجسم</h2>
                <p className="text-xs text-slate-500 mt-1">أدخل القياسات الفعلية. لا تستنتج الأبعاد المخفية من الصورة.</p>
              </div>
              <span className="text-xs text-slate-500">* حقول إلزامية</span>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 mt-4">
              {relevantMeasurements.map((m) => (
                <div key={m.key}>
                  <label className="kh-label" htmlFor={m.key}>{m.label}{m.required ? " *" : ""}</label>
                  <div className="relative">
                    <input id={m.key} className="kh-input pl-12" type="number" min="1" max="300" step="0.1" inputMode="decimal" placeholder="0.0" value={measurements[m.key] ?? ""} onChange={(e) => setMeasurement(m.key, e.target.value)} />
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">{unit === "cm" ? "سم" : "in"}</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="kh-divider my-6" />
            <h2 className="font-extrabold text-lg">4. إعدادات التفصيل</h2>
            <div className="grid sm:grid-cols-2 gap-3 mt-3">
              <div>
                <label className="kh-label" htmlFor="ease">سماحية الراحة (Ease)</label>
                <input id="ease" className="kh-input" type="number" min="0" max="30" step="0.5" value={ease} onChange={(e) => setEase(e.target.value)} />
              </div>
              <div>
                <label className="kh-label" htmlFor="seam">بدل الخياطة</label>
                <input id="seam" className="kh-input" type="number" min="0" max="5" step="0.1" value={seamAllowance} onChange={(e) => setSeamAllowance(e.target.value)} />
              </div>
            </div>
            <div className="mt-3">
              <label className="kh-label" htmlFor="notes">تفاصيل إضافية (اختياري)</label>
              <textarea id="notes" className="kh-input min-h-24 resize-y" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="مثال: ياقة كلاسيكية، أكمام طويلة، جيبان أماميان، سحاب خلفي..." />
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button type="button" className="kh-btn kh-btn-teal" onClick={exportBrief} disabled={!referenceName || !!fileError || missing.length > 0}>
                تنزيل ملف مواصفات التصميم
              </button>
              {exported && <span role="status" className="text-sm text-[#0d7d78] font-bold">تم إنشاء ملف المواصفات.</span>}
            </div>
            {missing.length > 0 && <p className="text-xs text-amber-700 mt-3">أكمل القياسات الإلزامية: {missing.map((m) => m.label).join("، ")}.</p>}
          </section>

          <aside className="grid gap-4">
            <div className="kh-card p-4">
              <h3 className="font-extrabold">حالة الاستوديو</h3>
              <div className="mt-3 grid gap-2 text-xs">
                <StatusRow label="استقبال صورة مرجعية" done={!!referenceName && !fileError} />
                <StatusRow label="تحديد فئة ونوع القطعة" done={!!garment} />
                <StatusRow label="إدخال القياسات الأساسية" done={missing.length === 0} />
                <StatusRow label="ملف مواصفات منظم" done={exported} />
              </div>
            </div>
            <div className="kh-card p-4 border-r-[3px] !border-r-[#e9a23b]">
              <h3 className="font-extrabold text-sm">تنبيه الدقة</h3>
              <p className="text-xs text-slate-600 leading-relaxed mt-2">
                هذه مرحلة تجهيز المواصفات فقط. لم يتم بعد تحليل الصورة آلياً أو إنشاء قطع باترون هندسية. لا تستخدم ملف المواصفات كقالب قص أو خياطة.
              </p>
            </div>
            <div className="kh-card p-4">
              <h3 className="font-extrabold text-sm">الخطوات التالية</h3>
              <ol className="mt-2 grid gap-2 text-xs text-slate-500 list-decimal pr-4">
                <li>ربط تحليل الصورة بمحرك رؤية مجاني قابل للتشغيل محلياً.</li>
                <li>إضافة قوالب هندسية قابلة للتحقق.</li>
                <li>معاينة SVG وتصدير PDF بمقياس 1:1.</li>
                <li>اختبار عينات قماش قبل اعتماد الإنتاج.</li>
              </ol>
            </div>
          </aside>
        </div>
      </div>
    </PublicShell>
  );
}

function StatusRow({ label, done }: { label: string; done: boolean }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-slate-600">{label}</span>
      <span className={done ? "text-[#0d7d78] font-bold" : "text-slate-400"}>{done ? "مكتمل" : "بانتظار"}</span>
    </div>
  );
}
