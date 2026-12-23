"use client";
// ====== مكونات واجهة أساسية مشتركة ======
import { ReactNode, useCallback, useEffect, useId, useRef, useState } from "react";

export function Badge({ tone = "slate", children }: { tone?: "navy" | "teal" | "green" | "amber" | "red" | "slate"; children: ReactNode }) {
  const tones: Record<string, string> = {
    navy: "bg-[#0e2035]/8 text-[#0e2035] border-[#0e2035]/12",
    teal: "bg-[#14a39d]/12 text-[#0d7d78] border-[#14a39d]/25",
    green: "bg-[#16a36a]/12 text-[#0e7a4f] border-[#16a36a]/25",
    amber: "bg-[#e9a23b]/14 text-[#8a5b12] border-[#e9a23b]/30",
    red: "bg-[#dc4545]/10 text-[#a32f2f] border-[#dc4545]/25",
    slate: "bg-white/55 text-slate-600 border-[#0e2035]/10",
  };
  return <span className={`kh-badge ${tones[tone]}`}>{children}</span>;
}

export const STATUS_TONES: Record<string, "navy" | "teal" | "green" | "amber" | "red" | "slate"> = {
  PUBLISHED: "teal", ACTIVE: "green", SENT: "navy", VIEWED: "slate", SHORTLISTED: "teal",
  ACCEPTED: "green", APPROVED: "green", CONFIRMED: "green", PAID: "green", DONE: "green",
  COMPLETED: "green", DELIVERED: "teal", IN_PROGRESS: "navy", REVIEWING: "amber",
  REVIEWING_OFFERS: "amber", RECEIVING_OFFERS: "teal", AWARDED: "navy", SUBMITTED: "navy",
  UNDER_REVIEW: "amber", DRAFT: "slate", PENDING: "amber", PENDING_PAYMENT: "amber",
  EXPIRED: "red", REJECTED: "red", FAILED: "red", CANCELLED: "red", DISPUTED: "red",
  CLOSED: "slate", ARCHIVED: "slate", WITHDRAWN: "slate", DECLINED: "red", OPEN: "amber",
  RESOLVED: "green", DISMISSED: "slate", HIDDEN: "slate", SUSPENDED: "red", AVAILABLE: "green",
  BUSY: "amber", SOON: "amber", BLOCKED_ADMIN: "red", BLOCKED_BY_WORKER: "red", TRIAL: "teal",
  PAST_DUE: "red", PUBLISHED2: "teal", QUALITY_REVIEW: "amber", LATE: "red", IN_PRODUCTION2: "navy",
};

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const tone = STATUS_TONES[status] || "slate";
  return <Badge tone={tone}>{label || status}</Badge>;
}

export const STATUS_AR: Record<string, string> = {
  DRAFT: "مسودة", PUBLISHED: "منشورة", REVIEWING: "قيد المراجعة", ACCEPTED: "مقبولة", CLOSED: "مغلقة",
  SENT: "مُرسل", VIEWED: "تمت المشاهدة", SHORTLISTED: "قائمة مختصرة", REJECTED: "مرفوض", WITHDRAWN: "مسحوب",
  PENDING: "قيد الانتظار", APPROVED: "معتمد", RESOLVED: "معالج", DISMISSED: "مرفوض (لا أساس)",
  OPEN: "مفتوح", REVIEWING_OFFERS: "مراجعة العروض", RECEIVING_OFFERS: "استقبال العروض", AWARDED: "مرسّاة",
  IN_PRODUCTION: "تحت التنفيذ", QUALITY_REVIEW: "فحص الجودة", DELIVERED: "تم التسليم", COMPLETED: "مكتملة",
  CANCELLED: "ملغاة", DISPUTED: "نزاع", SUBMITTED: "مُقدَّم", UNDER_REVIEW: "قيد التقييم",
  ACTIVE: "نشط", EXPIRED: "منتهي", PAST_DUE: "متأخر", TRIAL: "تجريبي",
  CONFIRMED: "مؤكد", FAILED: "فشل", PAID: "مدفوعة", PENDING_PAYMENT: "بانتظار الدفع",
  AVAILABLE: "متاح", BUSY: "مشغول", SOON: "قريباً", ARCHIVED: "مؤرشف",
  BLOCKED_ADMIN: "محظورة إدارياً", BLOCKED_BY_WORKER: "حظرها العامل",
};

export function StatCard({ title, value, hint, tone }: { title: string; value: ReactNode; hint?: string; tone?: "navy" | "teal" | "green" | "amber" }) {
  const colors: Record<string, string> = {
    navy: "text-[#0e2035]", teal: "text-[#0d7d78]", green: "text-[#0e7a4f]", amber: "text-[#8a5b12]",
  };
  return (
    <div className="kh-card kh-card-hover p-4">
      <div className="text-[0.74rem] text-slate-500 font-bold tracking-wide">{title}</div>
      <div className={`kh-stat-value text-[1.5rem] font-extrabold mt-1 ${colors[tone || "navy"]}`}>{value}</div>
      {hint && <div className="text-[0.68rem] text-slate-400 mt-1">{hint}</div>}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
      <div className="min-w-0">
        <h1 className="kh-section-title text-[1.2rem] md:text-[1.35rem]">{title}</h1>
        {subtitle && <p className="text-[0.8rem] text-slate-500 mt-1.5">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function LoadMore({ shown, total, busy, onClick, auto = true }: { shown: number; total: number; busy?: boolean; onClick: () => void; auto?: boolean }) {
  // الحركات قبل أي return مبكر (قواعد Hooks)
  const sentinel = useRef<HTMLDivElement>(null);
  const onClickRef = useRef(onClick);
  onClickRef.current = onClick;
  const done = shown >= total || total === 0;
  useEffect(() => {
    if (!auto || busy || done || !sentinel.current) return;
    const io = new IntersectionObserver(
      (es) => { if (es[0]?.isIntersecting) onClickRef.current(); },
      { rootMargin: "600px 0px" },
    );
    io.observe(sentinel.current);
    return () => io.disconnect();
  }, [auto, busy, done]);
  if (done) return null;
  const arNum = (n: number) => new Intl.NumberFormat("ar-EG").format(n);
  return (
    <div className="mt-6">
      <div ref={sentinel} aria-hidden className="h-px" />
      <div className="text-center">
        {busy ? (
          <div className="inline-flex items-center gap-2.5 text-slate-500 text-sm" role="status" aria-live="polite">
            <span className="inline-block w-4 h-4 border-[3px] border-[#0e2035]/12 border-t-[#14a39d] rounded-full animate-spin" aria-hidden />
            جارٍ جلب المزيد…
          </div>
        ) : (
          <button className="kh-btn kh-btn-outline" onClick={onClick} aria-label={`تحميل المزيد، المعروض ${shown} من ${total}`}>
            <span aria-hidden className="text-[0.7rem]">⌄</span>
            تحميل المزيد — {arNum(shown)} من {arNum(total)}
          </button>
        )}
      </div>
    </div>
  );
}

/* ── عدّاد نتائج متحرك — يعيد حركة الظهور عند كل تغيّر للقيمة (key=value) ── */
export function AnimatedCount({ value, unit }: { value: number; unit?: string }) {
  const arNum = (n: number) => new Intl.NumberFormat("ar-EG").format(n);
  return (
    <span key={value} className="kh-count-in" aria-live="polite">
      {arNum(value)}{unit ? ` ${unit}` : ""}
    </span>
  );
}

export interface FilterChip { key: string; label: string }

/* ── رقائق الفلاتر المطبقّة: رؤية فورية لما طُبّق + إزالة فردية + مسح الكل ── */
export function FilterChips({ chips, onRemove, onClear }: { chips: FilterChip[]; onRemove: (key: string) => void; onClear: () => void }) {
  if (!chips.length) return null;
  const arNum = (n: number) => new Intl.NumberFormat("ar-EG").format(n);
  return (
    <div className="flex flex-wrap items-center gap-2 my-3 kh-anim-in" role="group" aria-label="الفلاتر المطبقة">
      <span className="text-[0.72rem] font-extrabold text-slate-500">المطبَّق ({arNum(chips.length)}):</span>
      {chips.map((c) => (
        <span key={c.key} className="kh-chip">
          {c.label}
          <button type="button" onClick={() => onRemove(c.key)} className="kh-chip-x" aria-label={`إزالة فلتر: ${c.label}`} title={`إزالة: ${c.label}`}>×</button>
        </span>
      ))}
      <button type="button" onClick={onClear} className="text-[0.74rem] font-extrabold text-[#0d7d78] hover:text-[#0b5f5b] hover:underline underline-offset-4">مسح الكل</button>
    </div>
  );
}

/* ── بطاقات هيكل وامضة أثناء التحميل الأول — تحفذز إدراك سرعة الصفحة ── */
export function CardSkeleton({ count = 6, cols = "md:grid-cols-2" }: { count?: number; cols?: string }) {
  const lines = ["w-2/3", "w-1/2", "w-5/6"];
  return (
    <div className={`grid ${cols} gap-4`} aria-busy="true" aria-live="polite" role="status">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="kh-card p-4 kh-rise" style={{ "--d": i } as React.CSSProperties}>
          <div className="flex items-center gap-2.5">
            <span className="kh-skeleton w-9 h-9 rounded-[12px]" />
            <div className="flex-1">
              <span className="kh-skeleton block h-3.5 rounded-md w-2/3" />
              <span className="kh-skeleton block h-2.5 rounded-md w-1/2 mt-2" />
            </div>
          </div>
          <div className="flex gap-1.5 mt-3.5">
            {lines.map((w, k) => <span key={k} className={`kh-skeleton h-4.5 rounded-md ${w}`} style={{ height: "1.1rem" }} />)}
          </div>
          <span className="kh-skeleton block h-3 rounded-md mt-3.5 w-5/6" />
        </div>
      ))}
    </div>
  );
}

/* ── ظهور عند التمرير: يضبط data-vis عند دخول مجال الرؤية (مرة واحدة) ── */
export function Reveal({ children, d = 0, className = "" }: { children: ReactNode; d?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [vis, setVis] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const io = new IntersectionObserver(
      (es) => { if (es[0]?.isIntersecting) { setVis(true); io.disconnect(); } },
      { rootMargin: "-40px 0px" },
    );
    io.observe(ref.current);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className={`kh-reveal ${className}`} data-vis={vis ? "1" : "0"} style={{ "--d": d } as React.CSSProperties}>
      {children}
    </div>
  );
}

/* ── عدّاد حيّ يتصاعد من ٠ إلى القيمة — لأرقام البطل ولوحات الإحصاء ── */
export function CountUp({ value, suffix = "" }: { value: number; suffix?: string }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!value) { setN(0); return; }
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) { setN(value); return; }
    const t0 = performance.now();
    const dur = 900;
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / dur);
      // تخفيف خروج: بطيء في البداية والنهاية
      const eased = 1 - Math.pow(1 - p, 3);
      setN(Math.round(value * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <span className="kh-stat-value">{new Intl.NumberFormat("ar-EG").format(n)}{suffix}</span>;
}

/* ── زر العودة للأعلى — يظهر بعد التمرير ٦٠٠ بكسل ── */
export function ScrollTop() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const onScroll = () => setShow(window.scrollY > 600);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  if (!show) return null;
  return (
    <button className="kh-scrolltop" aria-label="العودة إلى أعلى الصفحة" title="العودة للأعلى"
      onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>
      <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M12 19V5M5 12l7-7 7 7" />
      </svg>
    </button>
  );
}

export function Spinner({ label = "جارٍ التحميل..." }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-16 text-slate-500" role="status" aria-live="polite">
      <span className="inline-block w-5 h-5 border-[3px] border-[#0e2035]/12 border-t-[#14a39d] rounded-full animate-spin" />
      <span className="text-sm">{label}</span>
    </div>
  );
}

export function ErrorNote({ message, onRetry }: { message: string; onRetry?: () => void }) {
  // kh-shake: هزة انتباه لطيفة مرة واحدة عند الظهور (تعطّل تلقائياً مع prefers-reduced-motion)
  return (
    <div className="kh-card border-r-4 border-r-[#dc4545] p-4 my-4 kh-shake" role="alert">
      <div className="text-sm font-semibold text-[#dc4545]">{message}</div>
      {onRetry && <button onClick={onRetry} className="kh-btn kh-btn-outline mt-3 text-xs">إعادة المحاولة</button>}
    </div>
  );
}

export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="text-center py-14 px-4">
      <div className="mx-auto w-14 h-14 rounded-[18px] bg-white/70 border border-white/60 grid place-items-center text-2xl shadow-[var(--shadow-sm)]">🧵</div>
      <div className="mt-3 font-extrabold text-[#0e2035]">{title}</div>
      {hint && <p className="text-[0.82rem] text-slate-500 mt-1.5 max-w-md mx-auto">{hint}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function RatingStars({ value, count }: { value: number; count?: number }) {
  const stars = Math.round((value || 0) * 2) / 2;
  const arNum = (n: number) => new Intl.NumberFormat("ar-EG", { maximumFractionDigits: 1 }).format(n);
  return (
    <span className="inline-flex items-center gap-1">
      <span className="text-[#e9a23b] tracking-tight" dir="ltr" aria-hidden>
        {[1, 2, 3, 4, 5].map((i) => (i <= stars ? "★" : i - 0.5 === stars ? "⯪" : "☆")).join("")}
      </span>
      <span className="text-xs text-slate-500">{arNum(value || 0)}{count !== undefined ? ` (${arNum(count)})` : ""}</span>
    </span>
  );
}

export function ProgressBar({ used, total, tone = "teal", label }: { used: number; total: number; tone?: "teal" | "amber" | "red"; label?: string }) {
  const pct = total > 0 ? Math.min(100, Math.round((used / total) * 100)) : 0;
  const colors = { teal: "bg-gradient-to-l from-[#17b3ac] to-[#0f8b86]", amber: "bg-[#e9a23b]", red: "bg-[#dc4545]" };
  return (
    <div>
      <div className="flex justify-between text-[0.72rem] text-slate-500 mb-1 font-semibold">
        <span>{label}</span>
        <span dir="ltr" className="kh-stat-value">{used} / {total}</span>
      </div>
      <div className="h-2 bg-white/60 border border-white/70 rounded-full overflow-hidden shadow-[inset_0_1px_2px_rgba(14,32,53,0.08)]">
        <div className={`h-full rounded-full transition-all ${colors[tone]}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function Money({ value, currency = "ج.م" }: { value: number | null | undefined; currency?: string }) {
  if (value === null || value === undefined) return <span>—</span>;
  // أرقام عربية هندية + عملة عربية داخل تدفق RTL طبيعي — بلا قسر اتجاه يكسر ثنائية الاتجاه
  return (
    <span className="whitespace-nowrap">
      {new Intl.NumberFormat("ar-EG", { maximumFractionDigits: value < 100 ? 1 : 0 }).format(value)}
      <span className="ms-1">{currency}</span>
    </span>
  );
}

/* ── نافذة حوارية يمكن الوصول إليها: Escape يغلق، مصيدة تركيز كاملة، ──
   استعادة التركيز لمن افتتحها، aria-labelledby، وقفل تمرير الخلفية. */
export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const prevFocus = useRef<Element | null>(null);

  useEffect(() => {
    if (!open) return;
    prevFocus.current = document.activeElement;
    panelRef.current?.focus({ preventScroll: true });

    const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); onClose(); return; }
      if (e.key === "Tab" && panelRef.current) {
        const items = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        const active = document.activeElement;
        if (e.shiftKey) {
          if (active === first || !panelRef.current.contains(active)) { e.preventDefault(); last.focus(); }
        } else {
          if (active === last || !panelRef.current.contains(active)) { e.preventDefault(); first.focus(); }
        }
      }
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      (prevFocus.current as HTMLElement | null)?.focus?.({ preventScroll: true });
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <div className="absolute inset-0 bg-[#0e2035]/45 backdrop-blur-sm kh-anim-in" onClick={onClose} />
      <div ref={panelRef} tabIndex={-1} className={`relative kh-card p-5 w-full ${wide ? "max-w-3xl" : "max-w-lg"} max-h-[88vh] overflow-y-auto kh-pop-in shadow-[var(--shadow-lg)] outline-none`}>
        <div className="flex items-center justify-between mb-4">
          <h2 id={titleId} className="kh-section-title !text-[1.05rem]">{title}</h2>
          <button onClick={onClose} className="kh-icon-btn" aria-label="إغلاق">×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function ConfirmBar({ message, onConfirm, onCancel, busy, danger }: { message: string; onConfirm: () => void; onCancel: () => void; busy?: boolean; danger?: boolean }) {
  return (
    <div className="kh-card p-3 flex items-center justify-between gap-3 my-3">
      <span className="text-sm text-slate-600">{message}</span>
      <span className="flex gap-2">
        <button onClick={onCancel} className="kh-btn kh-btn-outline text-xs" disabled={busy}>إلغاء</button>
        <button onClick={onConfirm} className={`kh-btn text-xs ${danger ? "kh-btn-danger" : "kh-btn-teal"}`} disabled={busy}>{busy ? "جارٍ..." : "تأكيد"}</button>
      </span>
    </div>
  );
}

/* ── توست ذكي: يخفي نفسه تلقائياً (4.2 ث) وينزلق خارجاً، يتوقف عند التحويم/التركيز، ──
   ودور alert للخطأ بدل status. «nonce» يعيد إطلاق نفس الرسالة عند التكرار (مثال: فشل إرسال متكرر). */
export function Toast({
  message, tone = "green", nonce, duration = 4200,
}: {
  message: string; tone?: "green" | "red" | "info"; nonce?: string | number; duration?: number;
}) {
  const [phase, setPhase] = useState<"in" | "out" | "hidden">("hidden");
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const outTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const arm = useCallback(() => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => {
      setPhase("out");
      if (outTimer.current) clearTimeout(outTimer.current);
      outTimer.current = setTimeout(() => setPhase("hidden"), 280);
    }, duration);
  }, [duration]);

  useEffect(() => {
    if (!message) { setPhase("hidden"); return; }
    setPhase("in");
    arm();
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
      if (outTimer.current) clearTimeout(outTimer.current);
    };
  }, [message, nonce, arm]);

  // إيقاف العدّ عند التحويم/التركيز — المستخدم الذي يقرأ لا يُقطع، والاستئناف يبدأ مدة كاملة
  const pause = () => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    if (outTimer.current) clearTimeout(outTimer.current);
  };

  if (!message || phase === "hidden") return null;
  const exiting = phase === "out";
  const isErr = tone === "red";
  const toneText = isErr ? "text-[#dc4545]" : tone === "info" ? "text-[#0d7d78]" : "text-[#0e7a4f]";
  const dot = isErr ? "bg-[#dc4545]" : tone === "info" ? "bg-[#14a39d]" : "bg-[#0e7a4f]";
  return (
    <div
      key={`${message}|${nonce ?? ""}`}
      className={`kh-toast kh-card px-4 py-3 text-[0.85rem] font-bold ${toneText} shadow-[var(--shadow-lg)]`}
      style={{ animation: `kh-toast-${exiting ? "out 0.26s cubic-bezier(0.22,1,0.36,1) forwards" : "in 0.3s cubic-bezier(0.22,1,0.36,1)"}` }}
      role={isErr ? "alert" : "status"}
      aria-live={isErr ? "assertive" : "polite"}
      onMouseEnter={pause}
      onMouseLeave={() => { if (phase === "in") arm(); }}
      onFocus={pause}
      onBlur={() => { if (phase === "in") arm(); }}
    >
      <span className="inline-flex items-center gap-2">
        <span aria-hidden className={`inline-block w-1.5 h-1.5 rounded-full ${dot}`} />
        {message}
      </span>
    </div>
  );
}
