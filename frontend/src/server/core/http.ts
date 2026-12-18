// ====== أدوات HTTP لعقد REST v1 (طبقة المعاينة) ======
// نفس عقد الـAPI المعرّف في المواصفة (القسم الرابع عشر) — الإنتاج يشغّله Rust/Axum.

export type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, messageAr: string, details?: unknown) {
    super(messageAr);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const errors = {
  badRequest: (msg = "طلب غير صالح — تحقق من الحقول المدخلة.") =>
    new ApiError(400, "BAD_REQUEST", msg),
  unauthorized: (msg = "الجلسة غير صالحة أو منتهية — سجّل الدخول من جديد.") =>
    new ApiError(401, "UNAUTHORIZED", msg),
  forbidden: (msg = "لا تملك صلاحية تنفيذ هذا الإجراء.") =>
    new ApiError(403, "FORBIDDEN", msg),
  notFound: (msg = "العنصر المطلوب غير موجود.") =>
    new ApiError(404, "NOT_FOUND", msg),
  conflict: (msg = "تعارض في البيانات — تحقق ثم أعد المحاولة.") =>
    new ApiError(409, "CONFLICT", msg),
  unprocessable: (msg = "قيم الحقول غير مقبولة.") =>
    new ApiError(422, "UNPROCESSABLE", msg),
  rateLimited: (msg = "عدد كبير من المحاولات — انتظر قليلاً ثم أعد.") =>
    new ApiError(429, "RATE_LIMITED", msg),
  // أخطاء محرك الرسائل المحاسبية (المواصفة 5.14)
  noSubscription: () =>
    new ApiError(403, "NO_ACTIVE_SUBSCRIPTION", "لا يوجد اشتراك صالح أو باقة مجانية فعّالة — يجب الاشتراك أولاً."),
  reachLimit: () =>
    new ApiError(403, "WORKER_REACH_LIMIT_EXCEEDED", "استنفدت حد العمال المستهدفين في الباقة. رقّ الباقة أو راسِب العمال الحاليين فقط."),
  noCredit: () =>
    new ApiError(402, "NO_MESSAGE_CREDIT", "انتهت الرسائل المخصصة ولا يوجد رصيد احتياطي كافٍ. اشترِ رصيداً إضافياً أو جدّد الباقة."),
  insufficientReserve: () =>
    new ApiError(402, "INSUFFICIENT_RESERVE", "الرصيد الاحتياطي غير كافٍ لإتمام الإرسال."),
  accountSuspended: () =>
    new ApiError(403, "ACCOUNT_SUSPENDED", "الحساب موقوف — تواصل مع الدعم."),
  noMessagingPermission: () =>
    new ApiError(403, "NO_MESSAGING_PERMISSION", "عضويتك في المنشأة لا تمنح صلاحية المراسلة."),
  blockedByWorker: () =>
    new ApiError(403, "BLOCKED_BY_WORKER", "لا يمكن إرسال الرسالة — العامل حظر التواصل مع منشأتك."),
  conversationBlocked: () =>
    new ApiError(403, "CONVERSATION_BLOCKED", "المحادثة محظورة إدارياً."),
};

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

export function ok(data: unknown = { ok: true }): Response {
  return json(data, 200);
}

export function created(data: unknown): Response {
  return json(data, 201);
}

export function errorResponse(e: unknown): Response {
  if (e instanceof ApiError) {
    return json({ error: { code: e.code, message: e.message, details: e.details ?? null } }, e.status);
  }
  console.error("[api] unhandled error:", e);
  return json(
    { error: { code: "INTERNAL", message: "حدث خطأ غير متوقع في الخادم. حاول مرة أخرى." } },
    500
  );
}

// ====== سياق الطلب ======
export interface Ctx {
  method: Method;
  path: string;
  params: Record<string, string>;
  query: URLSearchParams;
  body: any;
  cookies: Record<string, string>;
  cookieJar: string[]; // Set-Cookie الراكمة للرد
  setCookie(cookie: string): void;
  request: Request;
}

// قيم الحقول النصية الإلزامية
export function requiredStr(ctx: Ctx, field: string, max = 500): string {
  const v = ctx.body?.[field];
  if (typeof v !== "string" || !v.trim()) {
    throw new ApiError(422, `MISSING_${field.toUpperCase()}`, `الحقل «${field}» مطلوب.`);
  }
  if (v.length > max) {
    throw new ApiError(422, `TOO_LONG_${field.toUpperCase()}`, `الحقل «${field}» أطول من الحد المسموح (${max}).`);
  }
  return v.trim();
}

export function optStr(ctx: Ctx, field: string, max = 2000): string | null {
  const v = ctx.body?.[field];
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  if (!s) return null;
  if (s.length > max) throw new ApiError(422, `TOO_LONG_${field.toUpperCase()}`, `الحقل «${field}» أطول من الحد المسموح.`);
  return s;
}

export function optInt(ctx: Ctx, field: string, min = 0, max = 1_000_000): number | null {
  const v = ctx.body?.[field];
  if (v === undefined || v === null || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < min || n > max) {
    throw new ApiError(422, `BAD_${field.toUpperCase()}`, `قيمة «${field}» يجب أن تكون عدداً صحيحاً بين ${min} و ${max}.`);
  }
  return n;
}

export function optNum(ctx: Ctx, field: string, min = 0, max = 10_000_000): number | null {
  const v = ctx.body?.[field];
  if (v === undefined || v === null || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) {
    throw new ApiError(422, `BAD_${field.toUpperCase()}`, `قيمة «${field}» خارج النطاق المسموح.`);
  }
  return n;
}

export function optBool(ctx: Ctx, field: string): boolean | null {
  const v = ctx.body?.[field];
  if (v === undefined || v === null) return null;
  return v === true || v === 1 || v === "1" || v === "true";
}

export function pageParams(ctx: Ctx, defaultLimit = 20, maxLimit = 100): { page: number; limit: number; offset: number } {
  const page = Math.max(1, Number(ctx.query.get("page") || 1) || 1);
  const limit = Math.min(maxLimit, Math.max(1, Number(ctx.query.get("limit") || defaultLimit) || defaultLimit));
  return { page, limit, offset: (page - 1) * limit };
}
