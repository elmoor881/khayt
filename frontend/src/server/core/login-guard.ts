// ====== تحديد محاولات الدخول (brute-force throttling) ======
// قفل مؤقت بعد 5 محاولات فاشلة لنفس الرقم خلال 15 دقيقة، أو 20 من نفس IP.
// الجدول login_attempts يبقى في قاعدة البيانات — الحماية تستمر عبر إعادة التشغيل.
import { one, run, now } from "./db";
import { ApiError } from "./http";

const PHONE_MAX_FAILURES = 5;
const IP_MAX_FAILURES = 20;
const WINDOW_MIN = 15; // نافذة الرصد
const LOCK_MIN = 15; // مدة القفل

function minutesAgoISO(min: number): string {
  return new Date(Date.now() - min * 60_000).toISOString();
}

function clientIp(ctx: any): string {
  const h = ctx.request?.headers;
  return (h?.get?.("x-forwarded-for") || "").split(",")[0].trim() || "local";
}

function lockRemaining(phone: string, ip: string): number {
  // آخر محاولة فاشلة + مدة القفل − الآن = المتبقي (دقائق)
  const lastFail = one<any>(
    `SELECT MAX(created_at) AS t FROM login_attempts
     WHERE phone = ? AND success = 0 AND created_at > ?`,
    phone, minutesAgoISO(WINDOW_MIN)
  );
  const t = lastFail?.t;
  if (!t) return 0;
  const remainMs = new Date(t).getTime() + LOCK_MIN * 60_000 - Date.now();
  return remainMs > 0 ? Math.ceil(remainMs / 60_000) : 0;
}

/** يُستدعى قبل التحقق من كلمة المرور — يرفع 429 عند تجاوز الحد */
export function assertLoginAllowed(phone: string, ip: string): void {
  // 1) قفل نفس الرقم: 5 محاولات فاشلة خلال النافذة
  const phoneFails = one<any>(
    `SELECT COUNT(*) AS c FROM login_attempts
     WHERE phone = ? AND success = 0 AND created_at > ?`,
    phone, minutesAgoISO(WINDOW_MIN)
  );
  if (phoneFails.c >= PHONE_MAX_FAILURES) {
    const wait = lockRemaining(phone, ip);
    if (wait > 0) {
      throw new ApiError(
        429,
        "LOGIN_LOCKED",
        `تم إيقاف الدخول مؤقتاً لهذا الرقم بعد محاولات فاشلة متكررة — انتظر ${wait} دقيقة ثم أعد المحاولة، أو استخدم «نسيت كلمة المرور؟».`
      );
    }
  }
  // 2) قفل عنوان IP: 20 فشلاً خلال النافذة (تخمين عبر أرقام مختلفة)
  const ipFails = one<any>(
    `SELECT COUNT(*) AS c FROM login_attempts
     WHERE ip = ? AND success = 0 AND created_at > ?`,
    ip, minutesAgoISO(WINDOW_MIN)
  );
  if (ipFails.c >= IP_MAX_FAILURES) {
    throw new ApiError(
      429,
      "LOGIN_LOCKED",
      "تم إيقاف الدخول مؤقتاً من هذا الجهاز بعد محاولات فاشلة متكررة — انتظر قليلاً ثم أعد المحاولة."
    );
  }
}

/** يُسجَّل بعد التحقق: نجاح يُصفّر الرصد، فشل يُضاف */
export function recordLoginOutcome(phone: string, ip: string, success: boolean): void {
  if (success) {
    // نجاح = تصفير رصيد الفشل للرقم (يبقى سجل النجاح نفسه للمراجعة)
    run(`DELETE FROM login_attempts WHERE phone = ? AND success = 0`, phone);
    run(`INSERT INTO login_attempts (phone, ip, success, created_at) VALUES (?, ?, 1, ?)`, phone, ip, now());
  } else {
    run(`INSERT INTO login_attempts (phone, ip, success, created_at) VALUES (?, ?, 0, ?)`, phone, ip, now());
  }
  // تنظيف دوري: أزيل ما تجاوز ساعة — الجدول يبقى صغيراً دائماً
  run(`DELETE FROM login_attempts WHERE created_at < ?`, minutesAgoISO(60));
}
