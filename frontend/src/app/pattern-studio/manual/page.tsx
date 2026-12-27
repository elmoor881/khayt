"use client";

import { useRef, useState } from "react";
import type { PointerEvent } from "react";
import { PublicShell } from "@/components/shells";

type Tool = "select" | "point" | "line" | "rectangle" | "curve" | "notch" | "grainline";
type Shape =
  | { id: number; type: "point"; x: number; y: number }
  | { id: number; type: "line"; x1: number; y1: number; x2: number; y2: number }
  | { id: number; type: "grainline"; x1: number; y1: number; x2: number; y2: number }
  | { id: number; type: "rectangle"; x: number; y: number; width: number; height: number }
  | { id: number; type: "curve"; x1: number; y1: number; cx: number; cy: number; x2: number; y2: number }
  | { id: number; type: "notch"; x: number; y: number; angle: number };

const W = 1200;
const H = 760;
type WithoutId<T> = T extends unknown ? Omit<T, "id"> : never;
type ShapeInput = WithoutId<Shape>;

const TOOLS: { id: Tool; label: string; hint: string }[] = [
  { id: "select", label: "تحديد وتحريك", hint: "اسحب نقطة أو شكلاً لتحريكه." },
  { id: "point", label: "نقطة", hint: "انقر لإضافة نقطة إنشاء." },
  { id: "line", label: "خط مستقيم", hint: "انقر نقطتي البداية والنهاية." },
  { id: "rectangle", label: "مستطيل", hint: "انقر واسحب لتحديد المستطيل." },
  { id: "curve", label: "منحنى Bézier", hint: "ثلاث نقرات: بداية، نقطة تحكم، نهاية." },
  { id: "notch", label: "علامة تطابق", hint: "انقر لإضافة علامة تطابق." },
  { id: "grainline", label: "اتجاه النسيج", hint: "انقر نقطتي بداية ونهاية سهم النسيج." },
];

export default function ManualPatternPage() {
  const [tool, setTool] = useState<Tool>("point");
  const [shapes, setShapes] = useState<Shape[]>([]);
  const [pending, setPending] = useState<{ x: number; y: number }[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const [draft, setDraft] = useState<{ x: number; y: number } | null>(null);
  const [draftEnd, setDraftEnd] = useState<{ x: number; y: number } | null>(null);
  const [scale, setScale] = useState(1);
  const [pieceName, setPieceName] = useState("قطعة أمامية");
  const [seam, setSeam] = useState(10);
  const [status, setStatus] = useState("جاهز للرسم");
  const svgRef = useRef<SVGSVGElement>(null);
  const dragStart = useRef<{ x: number; y: number; shape: Shape } | null>(null);
  const nextId = useRef(1);

  const activeTool = TOOLS.find((item) => item.id === tool)!;
  const selectedShape = shapes.find((shape) => shape.id === selected) ?? null;
  const pointCount = shapes.filter((shape) => shape.type === "point").length;

  function coords(event: PointerEvent<SVGSVGElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(W, ((event.clientX - rect.left) / rect.width) * W)),
      y: Math.max(0, Math.min(H, ((event.clientY - rect.top) / rect.height) * H)),
    };
  }

  function add(shape: ShapeInput) {
    setShapes((current) => [...current, { ...shape, id: nextId.current++ } as Shape]);
  }

  function pointerDown(event: PointerEvent<SVGSVGElement>) {
    const p = coords(event);
    if (tool === "select") {
      const target = event.target as Element;
      const hit = target.closest("[data-shape-id]");
      const id = Number(hit?.getAttribute("data-shape-id"));
      const shape = shapes.find((item) => item.id === id);
      if (shape) {
        setSelected(id);
        dragStart.current = { x: p.x, y: p.y, shape };
        setDragging(true);
        event.currentTarget.setPointerCapture(event.pointerId);
      } else {
        setSelected(null);
        dragStart.current = null;
      }
      return;
    }
    if (tool === "rectangle") {
      setDraft(p);
      setDragging(true);
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    if (tool === "point") {
      add({ type: "point", ...p });
      return;
    }
    if (tool === "notch") {
      add({ type: "notch", ...p, angle: 0 });
      return;
    }
    const next = [...pending, p];
    const needed = tool === "curve" ? 3 : 2;
    if (next.length === needed) {
      if (tool === "line") add({ type: "line", x1: next[0].x, y1: next[0].y, x2: next[1].x, y2: next[1].y });
      if (tool === "grainline") add({ type: "grainline", x1: next[0].x, y1: next[0].y, x2: next[1].x, y2: next[1].y });
      if (tool === "curve") add({ type: "curve", x1: next[0].x, y1: next[0].y, cx: next[1].x, cy: next[1].y, x2: next[2].x, y2: next[2].y });
      setPending([]);
    } else {
      setPending(next);
    }
  }

  function pointerMove(event: PointerEvent<SVGSVGElement>) {
    const p = coords(event);
    if (tool === "rectangle" && dragging && draft) {
      setDraftEnd(p);
      setStatus(`العرض ${Math.abs(p.x - draft.x).toFixed(0)} مم · الارتفاع ${Math.abs(p.y - draft.y).toFixed(0)} مم`);
    }
    if (tool === "select" && dragging && selected !== null && dragStart.current) {
      const { x, y, shape: original } = dragStart.current;
      const dx = p.x - x;
      const dy = p.y - y;
      const moved: Shape = original.type === "point" || original.type === "notch"
        ? { ...original, x: original.x + dx, y: original.y + dy }
        : original.type === "rectangle"
          ? { ...original, x: original.x + dx, y: original.y + dy }
          : original.type === "line" || original.type === "grainline"
            ? { ...original, x1: original.x1 + dx, y1: original.y1 + dy, x2: original.x2 + dx, y2: original.y2 + dy }
            : { ...original, x1: original.x1 + dx, y1: original.y1 + dy, cx: original.cx + dx, cy: original.cy + dy, x2: original.x2 + dx, y2: original.y2 + dy };
      setShapes((current) => current.map((shape) => shape.id === selected ? moved : shape));
    }
  }

  function pointerUp(event: PointerEvent<SVGSVGElement>) {
    if (tool === "rectangle" && dragging && draft) {
      const p = coords(event);
      const x = Math.min(draft.x, p.x);
      const y = Math.min(draft.y, p.y);
      const width = Math.abs(p.x - draft.x);
      const height = Math.abs(p.y - draft.y);
      if (width > 2 && height > 2) add({ type: "rectangle", x, y, width, height });
      setDraft(null);
      setDraftEnd(null);
      setStatus("تم إنشاء المستطيل");
    }
    setDragging(false);
    dragStart.current = null;
  }

  function undo() {
    setShapes((current) => current.slice(0, -1));
    setSelected(null);
    setStatus("تم التراجع عن آخر عنصر");
  }

  function removeSelected() {
    if (selected === null) return;
    setShapes((current) => current.filter((shape) => shape.id !== selected));
    setSelected(null);
    setStatus("تم حذف العنصر المحدد");
  }

  function exportSvg() {
    const content = shapes.map((s) => {
      const id = `data-shape-id="${s.id}"`;
      if (s.type === "point") return `<circle ${id} cx="${s.x}" cy="${s.y}" r="3" fill="#0f766e"/>`;
      if (s.type === "line") return `<line ${id} x1="${s.x1}" y1="${s.y1}" x2="${s.x2}" y2="${s.y2}" stroke="#172b45" stroke-width="1.5"/>`;
      if (s.type === "grainline") return `<line ${id} x1="${s.x1}" y1="${s.y1}" x2="${s.x2}" y2="${s.y2}" stroke="#0f766e" stroke-width="1.5" marker-end="url(#arrow)"/>`;
      if (s.type === "rectangle") return `<rect ${id} x="${s.x}" y="${s.y}" width="${s.width}" height="${s.height}" fill="none" stroke="#172b45" stroke-width="1.5"/>`;
      if (s.type === "curve") return `<path ${id} d="M ${s.x1} ${s.y1} Q ${s.cx} ${s.cy} ${s.x2} ${s.y2}" fill="none" stroke="#172b45" stroke-width="1.5"/>`;
      return `<path ${id} d="M ${s.x - 5} ${s.y - 7} L ${s.x + 5} ${s.y + 7}" stroke="#d97706" stroke-width="2"/>`;
    }).join("\n");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200mm" height="760mm" viewBox="0 0 1200 760"><defs><marker id="arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L6,3 z" fill="#0f766e"/></marker></defs><title>${pieceName.replace(/[<>&"]/g, "")}</title>${content}</svg>`;
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "khayt-manual-pattern.svg";
    a.click();
    URL.revokeObjectURL(url);
    setStatus("تم تصدير ملف SVG");
  }

  function renderShape(shape: Shape) {
    const common = { "data-shape-id": shape.id, style: { cursor: tool === "select" ? "move" : "crosshair" } };
    const isSelected = selected === shape.id;
    if (shape.type === "point") return <g key={shape.id} {...common}><circle cx={shape.x} cy={shape.y} r={isSelected ? 7 : 4} fill={isSelected ? "#d97706" : "#0f766e"} /><circle cx={shape.x} cy={shape.y} r="12" fill="transparent" /></g>;
    if (shape.type === "line") return <line key={shape.id} {...common} x1={shape.x1} y1={shape.y1} x2={shape.x2} y2={shape.y2} stroke={isSelected ? "#d97706" : "#172b45"} strokeWidth="2" />;
    if (shape.type === "grainline") return <g key={shape.id} {...common}><line x1={shape.x1} y1={shape.y1} x2={shape.x2} y2={shape.y2} stroke="#0f766e" strokeWidth="2" markerEnd="url(#grain-arrow)" /><text x={shape.x1 + 8} y={shape.y1 - 8} fontSize="12" fill="#0f766e">اتجاه النسيج</text></g>;
    if (shape.type === "rectangle") return <rect key={shape.id} {...common} x={shape.x} y={shape.y} width={shape.width} height={shape.height} fill="rgba(15,118,110,.04)" stroke={isSelected ? "#d97706" : "#172b45"} strokeWidth="2" />;
    if (shape.type === "curve") return <path key={shape.id} {...common} d={`M ${shape.x1} ${shape.y1} Q ${shape.cx} ${shape.cy} ${shape.x2} ${shape.y2}`} fill="none" stroke={isSelected ? "#d97706" : "#172b45"} strokeWidth="2" />;
    return <g key={shape.id} {...common}><path d={`M ${shape.x - 6} ${shape.y - 8} L ${shape.x + 6} ${shape.y + 8}`} stroke="#d97706" strokeWidth="3" /><circle cx={shape.x} cy={shape.y} r="13" fill="transparent" /></g>;
  }

  return (
    <PublicShell>
      <div className="max-w-[1500px] mx-auto px-3 md:px-6 py-6" dir="rtl">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <div className="text-xs font-bold tracking-wider text-[#0f766e]">KHAYT · MANUAL PATTERN CAD</div>
            <h1 className="text-2xl md:text-3xl font-extrabold mt-1">التصميم اليدوي للباترون</h1>
            <p className="text-sm text-slate-500 mt-1">مساحة رسم هندسية تعمل بالماوس، مع أدوات إنشاء وتحديد وتصدير SVG.</p>
          </div>
          <a href="/pattern-studio" className="kh-btn kh-btn-glass-light">العودة إلى استوديو AI</a>
        </div>

        <div className="grid xl:grid-cols-[230px_1fr_250px] gap-4 items-start">
          <aside className="kh-card p-3">
            <h2 className="font-extrabold mb-3">أدوات الرسم</h2>
            <div className="grid grid-cols-2 xl:grid-cols-1 gap-2">
              {TOOLS.map((item) => (
                <button key={item.id} type="button" onClick={() => { setTool(item.id); setPending([]); setStatus(item.hint); }} className={`text-right rounded-xl border p-2.5 text-sm font-bold ${tool === item.id ? "border-[#0f766e] bg-[#e1f5f2] text-[#0f766e]" : "border-slate-200 hover:bg-slate-50"}`}>
                  {item.label}
                </button>
              ))}
            </div>
            <div className="kh-divider my-4" />
            <h3 className="font-bold text-sm">إجراءات</h3>
            <div className="grid grid-cols-2 xl:grid-cols-1 gap-2 mt-2">
              <button className="kh-btn kh-btn-glass-light" type="button" onClick={undo} disabled={!shapes.length}>تراجع</button>
              <button className="kh-btn kh-btn-glass-light" type="button" onClick={removeSelected} disabled={selected === null}>حذف المحدد</button>
              <button className="kh-btn kh-btn-glass-light" type="button" onClick={() => { setShapes([]); setPending([]); setSelected(null); }}>مسح اللوحة</button>
              <button className="kh-btn kh-btn-teal" type="button" onClick={exportSvg} disabled={!shapes.length}>تصدير SVG</button>
            </div>
          </aside>

          <section className="kh-card p-3 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <div>
                <div className="font-extrabold">{pieceName}</div>
                <div className="text-xs text-slate-500 mt-1">{status}</div>
              </div>
              <div className="flex items-center gap-2">
                <label className="text-xs text-slate-500" htmlFor="cad-scale">تكبير</label>
                <input id="cad-scale" type="range" min="0.65" max="1.4" step="0.05" value={scale} onChange={(e) => setScale(Number(e.target.value))} />
                <span className="text-xs tabular-nums">{Math.round(scale * 100)}%</span>
              </div>
            </div>
            <div className="overflow-auto rounded-xl border border-slate-200 bg-[#f8fafc]">
              <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} style={{ width: `${scale * 100}%`, minWidth: "600px", touchAction: "none" }} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp} role="application" aria-label="لوحة رسم الباترون">
                <defs>
                  <pattern id="cad-grid" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M 10 0 L 0 0 0 10" fill="none" stroke="#e2e8f0" strokeWidth=".8" /></pattern>
                  <pattern id="cad-major-grid" width="50" height="50" patternUnits="userSpaceOnUse"><rect width="50" height="50" fill="url(#cad-grid)" /><path d="M 50 0 L 0 0 0 50" fill="none" stroke="#cbd5e1" strokeWidth="1.2" /></pattern>
                  <marker id="grain-arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L6,3 z" fill="#0f766e" /></marker>
                </defs>
                <rect width={W} height={H} fill="url(#cad-major-grid)" />
                {shapes.map(renderShape)}
                {pending.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r="5" fill="#d97706" />)}
                {draft && draftEnd && <rect x={Math.min(draft.x, draftEnd.x)} y={Math.min(draft.y, draftEnd.y)} width={Math.abs(draftEnd.x - draft.x)} height={Math.abs(draftEnd.y - draft.y)} fill="rgba(217,119,6,.06)" stroke="#d97706" strokeDasharray="5 4" />}
                <text x="1180" y="735" textAnchor="end" fontSize="12" fill="#94a3b8">KHAYT CAD · 1 GRID = 10 mm (مرجع رسم مبدئي)</text>
              </svg>
            </div>
            <div className="flex flex-wrap justify-between gap-2 mt-3 text-xs text-slate-500">
              <span>العناصر: {shapes.length}</span>
              <span>نقاط إنشاء: {pointCount}</span>
              <span>الوحدة الهندسية: mm (مساحة رسم مبدئية)</span>
            </div>
          </section>

          <aside className="kh-card p-3">
            <h2 className="font-extrabold mb-3">خصائص القطعة</h2>
            <label className="kh-label" htmlFor="piece-name">اسم القطعة</label>
            <input id="piece-name" className="kh-input" value={pieceName} onChange={(e) => setPieceName(e.target.value)} />
            <label className="kh-label mt-3" htmlFor="seam-allowance">بدل الخياطة (mm)</label>
            <input id="seam-allowance" className="kh-input" type="number" min="0" max="50" value={seam} onChange={(e) => setSeam(Number(e.target.value))} />
            <div className="kh-divider my-4" />
            <h3 className="font-bold text-sm">العنصر المحدد</h3>
            {selectedShape ? <div className="text-xs text-slate-600 mt-2">نوع العنصر: {selectedShape.type}<br />المعرف: {selectedShape.id}</div> : <p className="text-xs text-slate-500 mt-2">اختر عنصراً من اللوحة باستخدام أداة التحديد.</p>}
            <div className="kh-divider my-4" />
            <p className="text-xs leading-relaxed text-amber-700">تنبيه: هذه نسخة تأسيسية للرسم الهندسي. بدل الخياطة محفوظ كإعداد فقط ولا يُطبّق بعد على حدود القطع. لا تعتمد الملف للقص قبل إضافة محرك التحقق والتعويض الهندسي.</p>
          </aside>
        </div>
      </div>
    </PublicShell>
  );
}
