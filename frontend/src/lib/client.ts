"use client";
// ====== عميل API موحد — نفس الأصل (/api/v1) + CSRF + معالجة أخطاء مفهومة ======
// الإنتاج يقرأ NEXT_PUBLIC_API_URL (خادم Rust) — المعاينة تستخدم المسار النسبي نفسه.

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "/api/v1";

function getCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const m = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return m ? decodeURIComponent(m[1]) : null;
}

export class ApiClientError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request<T = any>(method: string, path: string, body?: unknown, retry = true): Promise<T> {
  const headers: Record<string, string> = { "Accept": "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const csrf = getCookie("khayt_csrf");
  if (csrf) headers["x-csrf-token"] = csrf;
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      credentials: "same-origin",
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
  } catch (e: any) {
    // انقطاع/بطء الاتصال — رسالة مفهومة بدل تعليق الواجهة
    if (e?.name === "TimeoutError" || e?.name === "AbortError") {
      throw new ApiClientError(0, "NETWORK_TIMEOUT", "استغرق الطلب وقتاً أطول من المتوقع — تحقق من الاتصال وأعد المحاولة.");
    }
    throw new ApiClientError(0, "NETWORK_ERROR", "تعذر الاتصال بالخادم — تحقق من الإنترنت وأعد المحاولة.");
  }
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    /* ردود غير JSON */
  }
  if (!res.ok) {
    // انتهاء الجلسة: إعادة توجيه لصفحة الدخول مرة واحدة
    if (res.status === 401 && retry && typeof window !== "undefined" && !window.location.pathname.startsWith("/auth")) {
      window.location.href = "/auth/login?next=" + encodeURIComponent(window.location.pathname);
      throw new ApiClientError(401, "UNAUTHORIZED", "الجلسة منتهية — جارٍ تحويلك لتسجيل الدخول.");
    }
    throw new ApiClientError(res.status, data?.error?.code || "ERROR", data?.error?.message || "تعذر تنفيذ الطلب — تحقق من الاتصال وحاول مرة أخرى.");
  }
  return data as T;
}

export const api = {
  get: <T = any>(path: string) => request<T>("GET", path),
  post: <T = any>(path: string, body?: unknown) => request<T>("POST", path, body ?? {}),
  put: <T = any>(path: string, body?: unknown) => request<T>("PUT", path, body ?? {}),
  del: <T = any>(path: string, body?: unknown) => request<T>("DELETE", path, body),
  // رفع ملف (multipart) — المتصفح يضع حدود multipart تلقائياً فلا نضبط Content-Type
  upload: async <T = any>(path: string, form: FormData): Promise<T> => {
    const headers: Record<string, string> = { "Accept": "application/json" };
    const csrf = getCookie("khayt_csrf");
    if (csrf) headers["x-csrf-token"] = csrf;
    let res: Response;
    try {
      res = await fetch(`${API_BASE}${path}`, {
        method: "POST",
        headers,
        credentials: "same-origin",
        body: form,
        signal: AbortSignal.timeout(60_000), // الرفع يحتاج مهلة أطول
      });
    } catch (e: any) {
      if (e?.name === "TimeoutError" || e?.name === "AbortError") {
        throw new ApiClientError(0, "NETWORK_TIMEOUT", "استغرق رفع الملف وقتاً طويلاً — أعد المحاولة.");
      }
      throw new ApiClientError(0, "NETWORK_ERROR", "تعذر رفع الملف — تحقق من الإنترنت وأعد المحاولة.");
    }
    let data: any = null;
    try { data = await res.json(); } catch { /* ردود غير JSON */ }
    if (!res.ok) {
      throw new ApiClientError(res.status, data?.error?.code || "ERROR", data?.error?.message || "تعذر رفع الملف — حاول مرة أخرى.");
    }
    return data as T;
  },
};

// Idempotency Key لكل عملية إرسال رسالة (6.4)
export function newIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

// تنسيقات عرض
export const EGP = (n: number | null | undefined): string =>
  n === null || n === undefined ? "—" : `${new Intl.NumberFormat("ar-EG", { maximumFractionDigits: 0 }).format(n)} ج.م`;

export const fmtDate = (iso: string | null | undefined): string => {
  if (!iso) return "—";
  try {
    // الصيغة الطويلة بالعربية (٧ يناير ٢٠٢٧) — أوضح من الرقمية وآمنة من ثنائية الاتجاه
    return new Intl.DateTimeFormat("ar-EG", { dateStyle: "long" }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
};

export const fmtDateTime = (iso: string | null | undefined): string => {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat("ar-EG", { dateStyle: "short", timeStyle: "short" }).format(new Date(iso));
  } catch {
    return iso;
  }
};

export const timeAgo = (iso: string | null | undefined): string => {
  if (!iso) return "—";
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return "الآن";
  if (mins < 60) return `قبل ${mins} دقيقة`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `قبل ${hours} ساعة`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `قبل ${days} يوم`;
  return fmtDate(iso);
};
