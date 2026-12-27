"use client";

import { useMemo, useState } from "react";
import { PublicShell } from "@/components/shells";

type Inputs = {
  chest: string;
  waist: string;
  shoulder: string;
  neck: string;
  backLength: string;
  garmentLength: string;
  armholeDepth: string;
  ease: string;
  seamAllowance: string;
};

type Piece = { name: string; path: string; x: number; width: number; grainX: number };

const initial: Inputs = {
  chest: "96",
  waist: "82",
  shoulder: "42",
  neck: "38",
  backLength: "42",
  garmentLength: "60",
  armholeDepth: "22",
  ease: "8",
  seamAllowance: "1",
};

const numericKeys: (keyof Inputs)[] = [
  "chest", "waist", "shoulder", "neck", "backLength", "garmentLength", "armholeDepth", "ease", "seamAllowance",
];

function cleanNumber(value: string) {
  return Number(value.replace(",", "."));
}

function makePiece(name: string, x: number, width: number, waistWidth: number, neckWidth: number,
  neckDepth: number, shoulderX: number, shoulderDrop: number, armhole: number,
  waistY: number, hemY: number, front: boolean): Piece {
  const curveStart = shoulderX;
  const control1 = curveStart + Math.max(1, (width - curveStart) * 0.18);
  const control2 = width + Math.max(1, (curveStart - width) * 0.12);
  const path = [
    `M ${x} ${neckDepth}`,
    `Q ${x} 0 ${x + neckWidth} 0`,
    `L ${x + shoulderX} ${shoulderDrop}`,
    `C ${x + control1} ${shoulderDrop + armhole * 0.18} ${x + control2} ${armhole * 0.62} ${x + width} ${armhole}`,
    `L ${x + waistWidth} ${waistY}`,
    `L ${x + width} ${hemY}`,
    `L ${x} ${hemY} Z`,
  ].join(" ");
  return { name, path, x, width, grainX: x + width * 0.52 };
}

export default function ParametricBlockPage() {
  const [values, setValues] = useState<Inputs>(initial);
  const [generated, setGenerated] = useState(false);
  const [unit, setUnit] = useState<"cm" | "in">("cm");
  const [message, setMessage] = useState("");

  const parsed = useMemo(() => Object.fromEntries(
    numericKeys.map((key) => [key, cleanNumber(values[key]) * (unit === "in" ? 2.54 : 1)]),
  ) as Record<keyof Inputs, number>, [values, unit]);

  const issues = useMemo(() => {
    const errors: string[] = [];
    for (const key of numericKeys) {
      const raw = cleanNumber(values[key]);
      if (!Number.isFinite(raw) || raw < 0) errors.push("جميع القيم يجب أن تكون أرقاماً موجبة.");
    }
    if (parsed.chest < 50 || parsed.chest > 180) errors.push("محيط الصدر خارج النطاق المبدئي (50–180 سم).");
    if (parsed.waist < 40 || parsed.waist > 180) errors.push("محيط الوسط خارج النطاق المبدئي (40–180 سم).");
    if (parsed.shoulder < 25 || parsed.shoulder > 65) errors.push("عرض الكتفين خارج النطاق المبدئي (25–65 سم).");
    if (parsed.neck < 20 || parsed.neck > 60) errors.push("محيط الرقبة خارج النطاق المبدئي (20–60 سم).");
    if (parsed.armholeDepth < 12 || parsed.armholeDepth > 40) errors.push("عمق حردة الإبط خارج النطاق المبدئي (12–40 سم).");
    if (parsed.backLength <= 0 || parsed.garmentLength <= parsed.backLength) errors.push("طول القطعة يجب أن يكون أكبر من طول الظهر.");
    if (parsed.ease > 30 || parsed.seamAllowance > 5) errors.push("راجع سماحية الراحة أو بدل الخياطة.");
    const neckWidth = parsed.neck / 6 + 0.5;
    if (parsed.shoulder / 2 - neckWidth <= 1) errors.push("عرض الكتف لا يسمح ببناء خط كتف منطقي؛ راجع القياسات.");
    return [...new Set(errors)];
  }, [parsed, values]);

  const geometry = useMemo(() => {
    const chestWidth = (parsed.chest + parsed.ease) / 4;
    const waistWidth = (parsed.waist + parsed.ease * 0.5) / 4;
    const width = Math.max(chestWidth, waistWidth);
    const neckWidth = parsed.neck / 6 + 0.5;
    const shoulderX = parsed.shoulder / 2;
    const shoulderDrop = 2;
    const waistY = parsed.backLength;
    const hemY = parsed.garmentLength;
    const armhole = parsed.armholeDepth;
    const gap = 16;
    const front = makePiece("الأمام - نصف باترون", 0, width, waistWidth, neckWidth,
      parsed.neck / 20 + 0.5, shoulderX, shoulderDrop, armhole, waistY, hemY, true);
    const back = makePiece("الخلف - نصف باترون", width + gap, width, waistWidth, neckWidth,
      parsed.neck / 20 + 0.5, shoulderX, shoulderDrop, armhole, waistY, hemY, false);
    const viewWidth = width * 2 + gap + 20;
    return { front, back, width, waistWidth, viewWidth, viewHeight: hemY + 14, chestWidth, neckWidth };
  }, [parsed]);

  function update(key: keyof Inputs, value: string) {
    setValues((current) => ({ ...current, [key]: value }));
    setGenerated(false);
    setMessage("");
  }

  function exportSvg() {
    if (issues.length) return;
    const { front, back, viewWidth, viewHeight } = geometry;
    const labels = [front, back].map((piece) => `
      <text x="${piece.x + piece.width / 2}" y="${viewHeight - 4}" text-anchor="middle" font-size="3.5" fill="#334155">${piece.name}</text>
      <line x1="${piece.grainX}" y1="8" x2="${piece.grainX}" y2="${parsed.garmentLength - 5}" stroke="#0f766e" stroke-width=".35" stroke-dasharray="2 1"/>
      <path d="M ${piece.grainX - 1.5} 11 L ${piece.grainX} 7 L ${piece.grainX + 1.5} 11" fill="none" stroke="#0f766e" stroke-width=".35"/>
    `).join("");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${viewWidth}cm" height="${viewHeight}cm" viewBox="0 0 ${viewWidth} ${viewHeight}">
      <title>Khayt parametric bodice block - draft only</title>
      <rect x=".5" y=".5" width="10" height="10" fill="none" stroke="#64748b" stroke-width=".25"/>
      <text x=".5" y="13" font-size="2.5" fill="#64748b">مربع معايرة 10×10 سم</text>
      <path d="${front.path}" fill="#d9f4f3" fill-opacity=".35" stroke="#0f172a" stroke-width=".45"/>
      <path d="${back.path}" fill="#fef3c7" fill-opacity=".25" stroke="#0f172a" stroke-width=".45"/>
      ${labels}
    </svg>`;
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "khayt-basic-bodice-block-draft.svg";
    anchor.click();
    URL.revokeObjectURL(url);
    setGenerated(true);
    setMessage("تم تصدير مسودة SVG بمقياس وحدات السنتيمتر.");
  }

  function exportJson() {
    if (issues.length) return;
    const payload = {
      schema: "khayt.pattern.block.bodice.v1",
      status: "DRAFT_REQUIRES_FITTING",
      unit: "cm",
      measurements: parsed,
      geometry: { front: geometry.front, back: geometry.back },
      notes: [
        "قالب تعليمي أولي لنصف الأمام ونصف الخلف.",
        "بدل الخياطة محفوظ كقيمة إعداد ولا يطبق كإزاحة هندسية في هذه النسخة.",
        "يجب مراجعة القالب وتجربة عينة قماش قبل القص الإنتاجي.",
      ],
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "khayt-bodice-block-draft.json";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <PublicShell>
      <main className="max-w-7xl mx-auto px-4 py-7 md:py-10" dir="rtl">
        <div className="flex flex-wrap justify-between items-start gap-4 mb-5">
          <div>
            <div className="text-xs font-bold tracking-wider text-[#0f766e]">KHAYT · PARAMETRIC DRAFTING</div>
            <h1 className="text-2xl md:text-3xl font-extrabold mt-2">مولّد البلوك الأساسي للجزء العلوي</h1>
            <p className="text-sm text-slate-500 mt-2 max-w-3xl">حوّل مجموعة قياسات مؤكدة إلى مسودة هندسية أولية لنصف الأمام ونصف الخلف، مع معاينة وتصدير متجهي.</p>
          </div>
          <a href="/pattern-studio" className="kh-btn kh-btn-glass-light">العودة للاستوديو</a>
        </div>

        <div className="grid xl:grid-cols-[340px_1fr] gap-5 items-start">
          <section className="kh-card p-4 md:p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-extrabold">قياسات الجسم</h2>
              <select className="kh-input !w-auto" value={unit} onChange={(e) => {\n                const nextUnit = e.target.value as "cm" | "in";\n                if (nextUnit !== unit) {\n                  const factor = nextUnit === "in" ? 1 / 2.54 : 2.54;\n                  setValues((current) => Object.fromEntries(numericKeys.map((key) => [key, (cleanNumber(current[key]) * factor).toFixed(1)])) as Inputs);\n                  setUnit(nextUnit);\n                  setGenerated(false);\n                }\n              }}>
                <option value="cm">سم</option><option value="in">بوصة</option>
              </select>
            </div>
            <p className="text-xs text-slate-500 mt-1">أدخل قياسات الجسم الفعلية. الحساب الداخلي يحوّلها إلى سم.</p>
            <div className="grid grid-cols-2 gap-3 mt-4">
              {([
                ["chest", "محيط الصدر"], ["waist", "محيط الوسط"], ["shoulder", "عرض الكتفين"],
                ["neck", "محيط الرقبة"], ["backLength", "طول الظهر"], ["armholeDepth", "عمق حردة الإبط"],
                ["garmentLength", "طول القطعة"], ["ease", "سماحية الراحة"], ["seamAllowance", "بدل الخياطة"],
              ] as [keyof Inputs, string][]).map(([key, label]) => (
                <div key={key}>
                  <label className="kh-label" htmlFor={key}>{label} {key !== "ease" && key !== "seamAllowance" ? "*" : ""}</label>
                  <input id={key} className="kh-input" type="number" min="0" max="300" step="0.1" inputMode="decimal"
                    value={values[key]} onChange={(e) => update(key, e.target.value)} />
                </div>
              ))}
            </div>
            {issues.length > 0 && (
              <div className="mt-4 rounded-xl bg-amber-50 border border-amber-200 p-3" role="alert">
                <div className="font-bold text-sm text-amber-800">راجع المدخلات</div>
                <ul className="list-disc pr-5 mt-2 text-xs text-amber-800 space-y-1">{issues.map((issue) => <li key={issue}>{issue}</li>)}</ul>
              </div>
            )}
            <div className="flex flex-wrap gap-2 mt-4">
              <button type="button" className="kh-btn kh-btn-teal" disabled={issues.length > 0} onClick={() => { setGenerated(true); setMessage("تم تحديث المسودة الهندسية وفق القياسات الحالية."); }}>توليد / تحديث الباترون</button>
              <button type="button" className="kh-btn kh-btn-glass-light" disabled={issues.length > 0} onClick={exportSvg}>تصدير SVG</button>
              <button type="button" className="kh-btn kh-btn-glass-light" disabled={issues.length > 0} onClick={exportJson}>تصدير JSON</button>
            </div>
            {message && <p className="text-xs text-[#0f766e] font-bold mt-3" role="status">{message}</p>}
          </section>

          <section className="kh-card p-4 min-w-0">
            <div className="flex flex-wrap justify-between gap-2 items-center mb-3">
              <div><h2 className="font-extrabold">معاينة الباترون</h2><p className="text-xs text-slate-500 mt-1">المقياس الهندسي: 1 وحدة = 1 سم</p></div>
              <div className="flex items-center gap-2"><span className="kh-badge bg-amber-100 text-amber-800">مسودة تحتاج اختبار عينة</span>{generated && <span className="kh-badge bg-[#d9f4f3] text-[#0d7d78]">تم تحديث الهندسة</span>}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 overflow-auto">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox={`-2 -4 ${geometry.viewWidth + 4} ${geometry.viewHeight + 4}`} style={{ width: "100%", minWidth: 520, maxHeight: 760 }} role="img" aria-label="معاينة هندسية لنصف الأمام والخلف">
                <defs><pattern id="draft-grid" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M1 0H0V1" fill="none" stroke="#e2e8f0" strokeWidth=".035" /></pattern></defs>
                <rect x="-2" y="-4" width={geometry.viewWidth + 4} height={geometry.viewHeight + 4} fill="url(#draft-grid)" />
                <path d={geometry.front.path} fill="#d9f4f3" stroke="#0f172a" strokeWidth=".12" />
                <path d={geometry.back.path} fill="#fef3c7" fillOpacity=".75" stroke="#0f172a" strokeWidth=".12" />
                {[geometry.front, geometry.back].map((piece) => (
                  <g key={piece.name}>
                    <line x1={piece.grainX} y1="8" x2={piece.grainX} y2={parsed.garmentLength - 5} stroke="#0f766e" strokeWidth=".1" strokeDasharray=".8 .4" />
                    <path d={`M ${piece.grainX - .5} 10 L ${piece.grainX} 8 L ${piece.grainX + .5} 10`} fill="none" stroke="#0f766e" strokeWidth=".1" />
                    <text x={piece.x + piece.width / 2} y={geometry.viewHeight - 4} textAnchor="middle" fontSize="1.5" fill="#334155">{piece.name}</text>
                  </g>
                ))}
                <rect x="0" y="0" width="10" height="10" fill="none" stroke="#64748b" strokeWidth=".1" />
              </svg>
            </div>
            <div className="grid sm:grid-cols-3 gap-3 mt-4 text-xs">
              <div className="rounded-xl bg-slate-50 p-3"><div className="text-slate-500">عرض ربع الصدر مع الراحة</div><strong className="text-base">{geometry.chestWidth.toFixed(1)} سم</strong></div>
              <div className="rounded-xl bg-slate-50 p-3"><div className="text-slate-500">عرض ربع الوسط</div><strong className="text-base">{geometry.waistWidth.toFixed(1)} سم</strong></div>
              <div className="rounded-xl bg-slate-50 p-3"><div className="text-slate-500">بدل الخياطة المطلوب</div><strong className="text-base">{parsed.seamAllowance.toFixed(1)} سم</strong></div>
            </div>
            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 leading-relaxed">
              <strong>حدود هذه النسخة:</strong> هذه خوارزمية بلوك تأسيسية وليست قاعدة تفصيل معتمدة لكل الأجسام أو أنواع الملابس. لا تطبق بدل الخياطة كإزاحة هندسية، ولا تنشئ بنسات أو تشكيل صدر أو تدرج مقاسات. مربع المعايرة 10×10 سم موجود في ملف SVG؛ اطبع بنسبة 100% دون ملاءمة الصفحة ثم قِسه قبل استخدام أي مخرجات.
            </div>
          </section>
        </div>
      </main>
    </PublicShell>
  );
}
