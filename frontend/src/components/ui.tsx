"use client";
// ====== مكونات واجهة أساسية مشتركة ======
import { ReactNode } from "react";

export function Badge({ tone = "slate", children }: { tone?: "navy" | "teal" | "green" | "amber" | "red" | "slate"; children: ReactNode }) {
  const tones: Record<string, string> = {
    navy: "bg-[#e8eef5] text-[#10243a]",
    teal: "bg-[#d9f4f3] text-[#0f7f7a]",
    green: "bg-[#dcf5e8] text-[#0e7a4f]",
    amber: "bg-[#fdf0dd] text-[#8a5b12]",
    red: "bg-[#fde8e8] text-[#a32f2f]",
    slate: "bg-slate-100 text-slate-600",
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
    navy: "text-[#10243a]", teal: "text-[#0f7f7a]", green: "text-[#0e7a4f]", amber: "text-[#8a5b12]",
  };
  return (
    <div className="kh-card p-4">
      <div className="text-[0.8rem] text-slate-500 font-medium">{title}</div>
      <div className={`text-2xl font-extrabold mt-1 ${colors[tone || "navy"]}`}>{value}</div>
      {hint && <div className="text-xs text-slate-400 mt-1">{hint}</div>}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
      <div>
        <h1 className="text-xl md:text-2xl font-extrabold text-[#10243a]">{title}</h1>
        {subtitle && <p className="text-sm text-slate-500 mt-1">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Spinner({ label = "جارٍ التحميل..." }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-16 text-slate-500" role="status" aria-live="polite">
      <span className="inline-block w-5 h-5 border-[3px] border-slate-200 border-t-[#16a6a0] rounded-full animate-spin" />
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
      <div className="mx-auto w-14 h-14 rounded-full bg-[#e8eef5] grid place-items-center text-2xl">🧵</div>
      <div className="mt-3 font-bold text-[#10243a]">{title}</div>
      {hint && <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">{hint}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function RatingStars({ value, count }: { value: number; count?: number }) {
  const stars = Math.round((value || 0) * 2) / 2;
  return (
    <span className="inline-flex items-center gap-1" dir="ltr">
      <span className="text-[#e9a23b] tracking-tight" aria-hidden>
        {[1, 2, 3, 4, 5].map((i) => (i <= stars ? "★" : i - 0.5 === stars ? "⯪" : "☆")).join("")}
      </span>
      <span className="text-xs text-slate-500">{(value || 0).toFixed(1)}{count !== undefined ? ` (${count})` : ""}</span>
    </span>
  );
}

export function ProgressBar({ used, total, tone = "teal", label }: { used: number; total: number; tone?: "teal" | "amber" | "red"; label?: string }) {
  const pct = total > 0 ? Math.min(100, Math.round((used / total) * 100)) : 0;
  const colors = { teal: "bg-[#16a6a0]", amber: "bg-[#e9a23b]", red: "bg-[#dc4545]" };
  return (
    <div>
      <div className="flex justify-between text-xs text-slate-500 mb-1">
        <span>{label}</span>
        <span dir="ltr">{used} / {total}</span>
      </div>
      <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
        <div className={`h-full rounded-full transition-all ${colors[tone]}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function Money({ value, currency = "ج.م" }: { value: number | null | undefined; currency?: string }) {
  if (value === null || value === undefined) return <span>—</span>;
  return <span dir="ltr">{new Intl.NumberFormat("ar-EG", { maximumFractionDigits: value < 100 ? 1 : 0 }).format(value)} {currency}</span>;
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-[#10243a]/50" onClick={onClose} />
      <div className={`relative kh-card p-5 w-full ${wide ? "max-w-3xl" : "max-w-lg"} max-h-[88vh] overflow-y-auto kh-anim-in`}>
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-bold text-lg text-[#10243a]">{title}</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 text-xl leading-none" aria-label="إغلاق">×</button>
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
    <div className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-[60] kh-card px-4 py-3 text-sm font-semibold ${tone === "green" ? "text-[#0e7a4f]" : "text-[#dc4545]"} shadow-lg kh-anim-in`} role="status">
      {message}
    </div>
  );
}
