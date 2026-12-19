// ====== توحيد رقم الهاتف المصري (موبايل فقط) ======
// هوية المنصة: رقم الهاتف هو المعرّف الوحيد — لا بريد إلكتروني.
// صيغ مقبولة: 01012345678 | +20 10 1234 5678 | 00201012345678 | 201012345678 (المسافات والشرطات تُتجاهل)
// المخرج الموحد: 01[0/1/2/5] + 8 أرقام = 11 رقماً — فريد على مستوى المنصة.

export function normalizeEgyptPhone(raw: string | null | undefined): string | null {
  const digits = String(raw ?? "").replace(/\D+/g, "");
  if (!digits) return null;
  let national = digits;
  if (digits.startsWith("0020")) national = "0" + digits.slice(4);
  else if (digits.startsWith("20") && digits.length >= 12) national = "0" + digits.slice(2);
  return /^01[0125]\d{8}$/.test(national) ? national : null;
}

export const PHONE_HINT = "رقم موبايل مصري مثل 01012345678 — يُستخدم لتسجيل الدخول وهو مرجع التواصل الوحيد على المنصة.";
