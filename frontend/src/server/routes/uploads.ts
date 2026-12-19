// ====== رفع الصور (5.6): مخزن موحد بسياق وصلاحيات — multipart + تحقق بصمة الملف ======
// العقد: POST /uploads (multipart/form-data) — GET /images/:id — GET /images?context&ref_id — DELETE /images/:id
import { Ctx, RouteDef, json, ok, errors, ApiError } from "@/server/route-types";
import { one, all, run, now, randomUUID } from "@/server/core/db";
import { requireUser, requireOrgMember, isAdminRole } from "@/server/core/auth";

export const IMAGE_CONTEXTS = ["WORKER_PORTFOLIO", "WORKSHOP_GALLERY", "FACTORY_GALLERY", "PRODUCTION_ORDER", "GENERAL"] as const;
export type ImageContext = (typeof IMAGE_CONTEXTS)[number];

export const CONTEXT_AR: Record<string, string> = {
  WORKER_PORTFOLIO: "معرض أعمال العامل",
  WORKSHOP_GALLERY: "معرض الورشة",
  FACTORY_GALLERY: "معرض المصنع/العلامة",
  PRODUCTION_ORDER: "صور الطلبية",
  GENERAL: "صور عامة",
};

const MAX_BYTES = 4 * 1024 * 1024; // 4MB حد صارم — يُضغط الملف في المتصفح قبل الإرسال عادةً
const MAX_PER_CONTEXT = 24;
const ALLOWED_MIME = ["image/jpeg", "image/png", "image/webp"] as const;

// بصمة الملف (magic bytes) — لا نثق باسم الملف ولا بترويسة المرسل
function sniffMime(buf: Uint8Array): string | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "image/png";
  if (buf.length >= 12 && buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 && buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50) return "image/webp";
  return null;
}

export function imageUrl(id: string): string {
  return `/api/v1/images/${id}`;
}

function imageMeta(r: any) {
  return {
    id: r.id,
    url: imageUrl(r.id),
    context: r.context,
    context_ar: CONTEXT_AR[r.context] || r.context,
    ref_id: r.ref_id,
    caption: r.caption,
    mime: r.mime,
    bytes: r.bytes,
    owner_user_id: r.owner_user_id,
    owner_org_id: r.owner_org_id,
    created_at: r.created_at,
  };
}

export const uploadsRoutes: RouteDef[] = [
  // ====== رفع صورة (multipart: file + context + ref_id? + caption?) ======
  {
    method: "POST",
    pattern: "/uploads",
    handler: async (ctx: Ctx) => {
      const user = requireUser(ctx);
      const contentType = ctx.request.headers.get("content-type") || "";
      if (!contentType.includes("multipart/form-data")) {
        throw new ApiError(400, "BAD_CONTENT_TYPE", "الرفع يتطلب multipart/form-data.");
      }
      let form: FormData;
      try {
        form = await ctx.request.formData();
      } catch {
        throw new ApiError(400, "BAD_MULTIPART", "تعذر قراءة بيانات الملف المرسل.");
      }
      const file = form.get("file");
      if (!(file instanceof File)) throw new ApiError(422, "NO_FILE", "الحقل «file» مطلوب.");
      if (file.size === 0) throw new ApiError(422, "EMPTY_FILE", "الملف فارغ.");
      if (file.size > MAX_BYTES) {
        throw new ApiError(422, "FILE_TOO_LARGE", `حجم الصورة يتجاوز ${Math.round(MAX_BYTES / 1024 / 1024)}MB — اضغط الصورة أو قلل دقتها.`);
      }
      const raw = new Uint8Array(await file.arrayBuffer());
      const sniffed = sniffMime(raw);
      if (!sniffed || !ALLOWED_MIME.includes(sniffed as any)) {
        throw new ApiError(422, "UNSUPPORTED_IMAGE", "الصيغ المدعومة: JPG وPNG وWebP فقط.");
      }

      const context = String(form.get("context") || "GENERAL").trim() as ImageContext;
      if (!IMAGE_CONTEXTS.includes(context)) throw new ApiError(422, "BAD_CONTEXT", "سياق الصورة غير معروف.");
      const caption = String(form.get("caption") || "").trim().slice(0, 300) || null;
      let refRaw = String(form.get("ref_id") || "").trim() || null;
      const ref = refRaw;
      // سياق المنشأة عبر حقل org عند غياب السياق النشط (متوفر أيضاً في الاستعلام)
      const orgField = String(form.get("org") || "").trim();
      if (orgField) ctx.query.set("org", orgField);

      let ownerOrgId: string | null = null;
      // ====== صلاحيات السياق ======
      if (context === "WORKER_PORTFOLIO") {
        if (user.user_type !== "WORKER") throw errors.forbidden("معرض الأعمال متاح لحسابات العمال.");
        refRaw = user.id; // العامل يملك معرضه — لا يقبل ref_id من العميل
      } else {
        const oc = requireOrgMember(ctx);
        ownerOrgId = oc.org.id;
        if (context === "FACTORY_GALLERY") {
          refRaw = ref || oc.org.id;
          if (refRaw !== oc.org.id) throw errors.forbidden("معرض المصنع يخص منشأتك فقط.");
        } else if (context === "WORKSHOP_GALLERY") {
          const ws = one<any>(`SELECT id, organization_id FROM workshops WHERE id = ?`, ref || "");
          if (!ws) throw errors.notFound("الورشة غير موجودة.");
          if (ws.organization_id !== oc.org.id) throw errors.forbidden("معرض الورشة يخص منشأتك فقط.");
          refRaw = ws.id;
        } else if (context === "PRODUCTION_ORDER") {
          if (ref) {
            const order = one<any>(`SELECT id, organization_id FROM production_orders WHERE id = ?`, ref);
            if (!order) throw errors.notFound("الطلبية غير موجودة.");
            if (order.organization_id !== oc.org.id) throw errors.forbidden("صور الطلبية تخص طلبيات منشأتك.");
          }
          refRaw = ref; // قد تكون فارغة أثناء الإنشاء ثم تُربط بالطلبية عند إنشائها
        }
      }

      // حد العد لكل سياق — منع تكدّس المعرض
      const count = one<any>(
        `SELECT COUNT(*) AS c FROM uploaded_images WHERE owner_user_id = ? AND context = ? ${refRaw ? "AND ref_id = ?" : "AND ref_id IS NULL"}`,
        ...(refRaw ? [user.id, context, refRaw] : [user.id, context])
      );
      if (count.c >= MAX_PER_CONTEXT) {
        throw new ApiError(422, "TOO_MANY_IMAGES", `الحد الأقصى ${MAX_PER_CONTEXT} صورة لكل معرض — احذف بعض الصور أولاً.`);
      }

      const id = randomUUID();
      run(
        `INSERT INTO uploaded_images (id, owner_user_id, owner_org_id, context, ref_id, caption, mime, bytes, data, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?)`,
        id, user.id, ownerOrgId, context, refRaw, caption, sniffed, raw.length, raw, now()
      );
      const row = one<any>(`SELECT * FROM uploaded_images WHERE id = ?`, id);
      return json({ image: imageMeta(row) }, 201);
    },
  },

  // ====== عرض الصورة (عام — تخزين مؤقت دائم لأن المعرّف غير قابل للتغيير) ======
  {
    method: "GET",
    pattern: "/images/:id",
    handler: (ctx: Ctx) => {
      const r = one<any>(`SELECT mime, data FROM uploaded_images WHERE id = ? AND status = 'ACTIVE'`, ctx.params.id);
      if (!r) throw errors.notFound("الصورة غير موجودة.");
      const bytes = new Uint8Array(r.data as ArrayBuffer ?? r.data);
      return new Response(bytes, {
        status: 200,
        headers: {
          "content-type": r.mime || "application/octet-stream",
          "content-length": String(bytes.byteLength),
          "cache-control": "public, max-age=31536000, immutable",
          "x-content-type-options": "nosniff",
        },
      });
    },
  },

  // ====== قائمة صور سياق (عام للمعارض) ======
  {
    method: "GET",
    pattern: "/images",
    handler: (ctx: Ctx) => {
      const context = ctx.query.get("context") || "";
      const ref = ctx.query.get("ref_id") || "";
      const owner = ctx.query.get("owner_user_id") || "";
      if (!context || !IMAGE_CONTEXTS.includes(context as ImageContext)) {
        throw new ApiError(422, "BAD_CONTEXT", "حدد سياق الصور المطلوب (context).");
      }
      const where: string[] = [`context = ?`, `status = 'ACTIVE'`];
      const params: any[] = [context];
      if (ref) { where.push(`ref_id = ?`); params.push(ref); }
      if (owner) { where.push(`owner_user_id = ?`); params.push(owner); }
      const rows = all<any>(
        `SELECT id, owner_user_id, owner_org_id, context, ref_id, caption, mime, bytes, created_at
         FROM uploaded_images WHERE ${where.join(" AND ")} ORDER BY created_at ASC LIMIT 100`,
        ...params
      );
      return json({ images: rows.map(imageMeta) });
    },
  },

  // ====== حذف (المالك أو مدير المنشأة أو الإدارة) ======
  {
    method: "DELETE",
    pattern: "/images/:id",
    handler: (ctx: Ctx) => {
      const user = requireUser(ctx);
      const img = one<any>(`SELECT * FROM uploaded_images WHERE id = ?`, ctx.params.id);
      if (!img) throw errors.notFound("الصورة غير موجودة.");
      let allowed = false;
      if (img.owner_user_id === user.id) allowed = true;
      else if (img.owner_org_id) {
        const member = one<any>(
          `SELECT m.role FROM organization_members m WHERE m.organization_id = ? AND m.user_id = ? AND m.status = 'ACTIVE'`,
          img.owner_org_id, user.id
        );
        if (member && isAdminRole(member.role)) allowed = true;
      }
      if (!allowed && user.user_type === "ADMIN") allowed = true;
      if (!allowed) throw errors.forbidden("لا تملك صلاحية حذف هذه الصورة.");
      // تنظيف مرتبط: بند معرض العامل الذي يستخدم الصورة
      run(`DELETE FROM uploaded_images WHERE id = ?`, ctx.params.id);
      if (img.context === "WORKER_PORTFOLIO") {
        run(`DELETE FROM worker_portfolio WHERE worker_user_id = ? AND image_url = ?`, img.owner_user_id, imageUrl(img.id));
      }
      return ok({ deleted: true });
    },
  },
];
