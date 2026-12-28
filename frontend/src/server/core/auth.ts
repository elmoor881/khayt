// ====== المصادقة: Argon2id + جلسات HttpOnly + حماية CSRF ======
// مطابق لمتطلبات القسم الثالث عشر من المواصفة.
import { hash, verify } from "@node-rs/argon2";
import { createHash, randomBytes } from "node:crypto";
import { one, run, now, nowPlusDays, randomUUID, all } from "./db";
import { ApiError, Ctx, errors } from "./http";

const SESSION_COOKIE = "khayt_session";
const CSRF_COOKIE = "khayt_csrf";
const SESSION_TTL_DAYS = 14;

// ====== كلمات المرور ======
export async function hashPassword(password: string): Promise<string> {
  // Argon2id (=2) بالمعاملات الافتراضية المعيارية 19MiB / مرتين
  return hash(password, { algorithm: 2 as any, memoryCost: 19456, timeCost: 2, parallelism: 1 });
}

export async function verifyPassword(password: string, hashStr: string): Promise<boolean> {
  try {
    return await verify(hashStr, password);
  } catch {
    return false;
  }
}

export function assertPasswordStrength(password: unknown): string {
  if (typeof password !== "string" || password.length < 8) {
    throw new ApiError(422, "WEAK_PASSWORD", "كلمة المرور يجب أن تكون 8 أحرف على الأقل.");
  }
  if (!/[A-Za-z0-9أ-ي]/.test(password)) {
    throw new ApiError(422, "WEAK_PASSWORD", "كلمة المرور تحتوي أحرفاً غير مدعومة.");
  }
  return password;
}

// ====== الجلسات ======
function sha256(s: string): string {
  return createHash("sha256").update(s).digest("hex");
}

export function createSession(userId: string, activeOrgId: string | null): { token: string; csrf: string; expiresAt: string } {
  const token = randomBytes(32).toString("hex");
  const csrf = randomBytes(24).toString("hex");
  const id = randomUUID();
  const expiresAt = nowPlusDays(SESSION_TTL_DAYS);
  run(
    `INSERT INTO user_sessions (id, user_id, token_hash, csrf_token, active_org_id, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    id, userId, sha256(token), csrf, activeOrgId, expiresAt, now()
  );
  return { token, csrf, expiresAt };
}

export function destroySession(ctx: Ctx): void {
  const token = ctx.cookies[SESSION_COOKIE];
  if (token) run(`DELETE FROM user_sessions WHERE token_hash = ?`, sha256(token));
  const secure = secureCookieSuffix(ctx);
  ctx.setCookie(`${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax;${secure} Max-Age=0`);
  ctx.setCookie(`${CSRF_COOKIE}=; Path=/; SameSite=Lax;${secure} Max-Age=0`);
}

// إغلاق كل جلسات المستخدم عدا الجارية (بعد تغيير كلمة المرور مثلاً)
export function revokeOtherSessions(userId: string, keepToken: string | undefined): void {
  if (keepToken) run(`DELETE FROM user_sessions WHERE user_id = ? AND token_hash != ?`, userId, sha256(keepToken));
  else run(`DELETE FROM user_sessions WHERE user_id = ?`, userId);
}

// إغلاق كل جلسات المستخدم بلا استثناء (إعادة تعيين كلمة المرور من الإدارة مثلاً)
export function revokeAllSessions(userId: string): void {
  run(`DELETE FROM user_sessions WHERE user_id = ?`, userId);
}

// كلمة مرور مؤقتة: أحرف/أرقام بلا رموز ملتبسة (0/O/1/I) — قابلة للقراءة هاتفياً
export function randomBytesBase(len: number): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(len * 2);
  let out = "";
  for (let i = 0; out.length < len && i < bytes.length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out.slice(0, len);
}

// علامة Secure على كوكيز الجلسة عند التقديم عبر HTTPS (خلف وكلاء مثل Render)
function secureCookieSuffix(ctx: Ctx): string {
  try {
    const proto = ctx.request?.headers?.get("x-forwarded-proto");
    const url = ctx.request?.url || "";
    if (proto === "https" || url.startsWith("https://")) return " Secure;";
  } catch {
    /* تُركت فارغة عمداً — الفشل يعني كوكي بدون Secure */
  }
  return "";
}

export function applySessionCookies(ctx: Ctx, s: { token: string; csrf: string }): void {
  const secure = secureCookieSuffix(ctx);
  ctx.setCookie(`${SESSION_COOKIE}=${s.token}; Path=/; HttpOnly; SameSite=Lax;${secure} Max-Age=${SESSION_TTL_DAYS * 86400}`);
  ctx.setCookie(`${CSRF_COOKIE}=${s.csrf}; Path=/; SameSite=Lax;${secure} Max-Age=${SESSION_TTL_DAYS * 86400}`);
}

export function switchSessionOrg(ctx: Ctx, userId: string, orgId: string | null): void {
  const token = ctx.cookies[SESSION_COOKIE];
  if (!token) throw errors.unauthorized();
  run(`UPDATE user_sessions SET active_org_id = ? WHERE token_hash = ?`, orgId, sha256(token));
}

// ====== حلّ الطلب إلى مستخدم ======
export interface SessionUser {
  id: string;
  phone: string;
  full_name: string;
  user_type: string;
  status: string;
  is_demo: number;
  active_org_id: string | null;
}

export function resolveUser(ctx: Ctx): SessionUser | null {
  const token = ctx.cookies[SESSION_COOKIE];
  if (!token) return null;
  const row = one<any>(
    `SELECT u.id, u.phone, u.full_name, u.user_type, u.status, u.is_demo, s.active_org_id, s.expires_at, s.csrf_token
     FROM user_sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?`,
    sha256(token)
  );
  if (!row) return null;
  if (row.expires_at < now()) {
    run(`DELETE FROM user_sessions WHERE token_hash = ?`, sha256(token));
    return null;
  }
  if (row.status === "SUSPENDED") return null;
  return {
    id: row.id, phone: row.phone, full_name: row.full_name,
    user_type: row.user_type, status: row.status, is_demo: row.is_demo,
    active_org_id: row.active_org_id,
  };
}

// CSRF: طلبات التعديل تتطلب ترويسة x-csrf-token مطابقة لقيمة الكوكيز
export function assertCsrf(ctx: Ctx): void {
  if (["GET", "HEAD", "OPTIONS"].includes(ctx.method)) return;
  const headerToken = ctx.request.headers.get("x-csrf-token");
  const cookieToken = ctx.cookies[CSRF_COOKIE];
  // الجلسات المجهولة (تسجيل/دخول) لا تملك توكن بعد — يُطبق على المسارات المحمية فقط
  if (!cookieToken) {
    if (PROTECTED_PUBLIC_MUTATIONS.some((p) => ctx.path === p || p.startsWith(ctx.path.replace(/\/$/, "") + "/"))) {
      // مسارات عامة مسموحة بدون CSRF مؤقتاً (register/login/logout فقط)
      return;
    }
    throw new ApiError(403, "CSRF_MISSING", "طلب التعديل ينقصه توكن الحماية (CSRF).");
  }
  if (!headerToken || headerToken !== cookieToken) {
    throw new ApiError(403, "CSRF_INVALID", "توكن الحماية (CSRF) غير صالح — أعد تحميل الصفحة.");
  }
}

const PROTECTED_PUBLIC_MUTATIONS = [
  "/api/v1/auth/register",
  "/api/v1/auth/login",
  "/api/v1/auth/logout",
];

export function requireUser(ctx: Ctx): SessionUser {
  const u = resolveUser(ctx);
  if (!u) throw errors.unauthorized();
  if (u.status === "SUSPENDED") throw errors.accountSuspended();
  return u;
}

export function requireAdmin(ctx: Ctx): SessionUser {
  const u = requireUser(ctx);
  if (u.user_type !== "ADMIN") throw errors.forbidden("هذه الواجهة مخصصة للإدارة فقط.");
  return u;
}

export function requireWorker(ctx: Ctx): SessionUser {
  const u = requireUser(ctx);
  if (u.user_type !== "WORKER") throw errors.forbidden("هذه الواجهة مخصصة لحسابات العمال.");
  return u;
}

// ====== عضوية المنشآت ======
export interface OrgMembership {
  member_id: string;
  organization_id: string;
  org_name: string;
  org_type: string;
  role: string;
  can_message: number;
}

export function listMemberships(userId: string): OrgMembership[] {
  return all<any>(
    `SELECT m.id AS member_id, m.organization_id, o.name AS org_name, o.org_type, m.role, m.can_message
     FROM organization_members m JOIN organizations o ON o.id = m.organization_id
     WHERE m.user_id = ? AND m.status = 'ACTIVE' AND o.status = 'ACTIVE'
     ORDER BY m.created_at ASC`,
    userId
  );
}

export interface OrgContext {
  member: { id: string; role: string; can_message: number; user_id: string };
  org: {
    id: string; name: string; org_type: string; status: string;
    verification_status: string; profile_level: string;
  };
}

export function requireOrgMember(ctx: Ctx, opts: { requireMessagePermission?: boolean } = {}): OrgContext {
  const user = requireUser(ctx);
  let orgId = user.active_org_id || ctx.query.get("org") || ctx.body?.organization_id;
  if (!orgId) {
    // مطابقة سلوك الخادم الإنتاجي (Rust): العضوية النشطة الأولى عند غياب السياق — لا يعمل الطلب بلا منشأة أبداً
    const first = one<any>(
      `SELECT organization_id FROM organization_members WHERE user_id = ? AND status = 'ACTIVE' ORDER BY created_at ASC LIMIT 1`,
      user.id
    );
    if (first) orgId = first.organization_id;
  }
  if (!orgId) {
    throw new ApiError(400, "NO_ORG_CONTEXT", "لا يوجد سياق منشأة نشط — أنشئ أو انضم لمنشأة أولاً.");
  }
  const member = one<any>(
    `SELECT id, role, can_message, user_id FROM organization_members WHERE organization_id = ? AND user_id = ? AND status = 'ACTIVE'`,
    orgId, user.id
  );
  if (!member) throw errors.forbidden("أنت لست عضواً في هذه المنشأة.");
  const org = one<any>(
    `SELECT id, name, org_type, status, verification_status, profile_level FROM organizations WHERE id = ?`,
    orgId
  );
  if (!org) throw errors.notFound("المنشأة غير موجودة.");
  if (org.status !== "ACTIVE") throw errors.forbidden("المنشأة موقوفة.");
  if (opts.requireMessagePermission && !member.can_message && member.role === "MEMBER") {
    throw errors.noMessagingPermission();
  }
  return { member, org };
}

// عضوية بصلاحية مراسلة (تُستخدم مع محرك الرسائل)
export function requireMessagingMember(ctx: Ctx): OrgContext {
  const c = requireOrgMember(ctx);
  if (!c.member.can_message) throw errors.noMessagingPermission();
  return c;
}

export function isAdminRole(role: string): boolean {
  return role === "OWNER" || role === "ADMIN";
}

// صلاحية التعديل داخل المنشأة (وظائف/طلبيات/تعاقدات) — مالك/مدير أو عضو تنفيذي (can_message)
export function requireOrgEditor(ctx: Ctx): OrgContext {
  const c = requireOrgMember(ctx);
  if (!isAdminRole(c.member.role) && !c.member.can_message) {
    throw errors.forbidden("هذا الإجراء يتطلب صلاحية مالك أو مدير أو عضواً تنفيذياً في المنشأة.");
  }
  return c;
}
