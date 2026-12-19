"use client";
// ====== مكونات واجهة أساسية مشتركة ======
import { ReactNode } from "react";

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

export function LoadMore({ shown, total, busy, onClick }: { shown: number; total: number; busy?: boolean; onClick: () => void }) {
  if (busy) {
    return (
      <div className="text-center mt-6">
        <button className="kh-btn kh-btn-outline" disabled>جارٍ التحميل…</button>
      </div>
    );
  }
  if (shown >= total || total === 0) return null;
  const arNum = (n: number) => new Intl.NumberFormat("ar-EG").format(n);
  return (
    <div className="text-center mt-6">
      <button className="kh-btn kh-btn-outline" onClick={onClick}>
        تحميل المزيد — {arNum(shown)} من {arNum(total)}
      </button>
    </div>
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
  return (
    <div className="kh-card border-r-4 border-r-[#dc4545] p-4 my-4" role="alert">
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

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-[#0e2035]/45 backdrop-blur-sm" onClick={onClose} />
      <div className={`relative kh-card p-5 w-full ${wide ? "max-w-3xl" : "max-w-lg"} max-h-[88vh] overflow-y-auto kh-anim-in shadow-[var(--shadow-lg)]`}>
        <div className="flex items-center justify-between mb-4">
          <h2 className="kh-section-title !text-[1.05rem]">{title}</h2>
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

export function Toast({ message, tone = "green" }: { message: string; tone?: "green" | "red" }) {
  if (!message) return null;
  return (
    <div className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-[60] kh-card px-4 py-3 text-[0.85rem] font-bold ${tone === "green" ? "text-[#0e7a4f]" : "text-[#dc4545]"} shadow-[var(--shadow-lg)] kh-anim-in`} role="status">
      {message}
    </div>
  );
}
