"use client";
// ====== رفع الصور: ضغط في المتصفح + سحب وإفلات + معرض عرض ======
// الصور تُقدَّم من /api/v1/images/{id} ديناميكياً فتُعرض بوسم img مباشر لا next/image
import { useRef, useState } from "react";
import { api } from "@/lib/client";

export interface UploadedImageMeta {
  id: string;
  url: string;
  context: string;
  ref_id: string | null;
  caption: string | null;
  bytes: number;
  created_at: string;
}

const MAX_EDGE = 1600; // أقصى ضلع بعد الضغط
const JPEG_QUALITY = 0.85;
const MAX_FILES_AT_ONCE = 8;

function fmtKB(bytes: number): string {
  return bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)}MB` : `${Math.round(bytes / 1024)}KB`;
}

// ضغط الصورة الكبيرة في المتصفح قبل الإرسال — يوفر الباقة والحجم ويحافظ على الحد الصارم
export async function compressImage(file: File): Promise<File> {
  if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) return file;
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file;
  const { width, height } = bitmap;
  const scale = Math.min(1, MAX_EDGE / Math.max(width, height));
  if (scale >= 1 && file.size <= 300 * 1024) return file; // صغيرة أصلاً
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return file;
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
  if (!blob || blob.size >= file.size) return file;
  const name = (file.name || "image").replace(/\.[^.]+$/, "") + ".jpg";
  return new File([blob], name, { type: "image/jpeg" });
}

/* ── رافع صور: سحب وإفلات أو اختيار — يضغط ثم يرفع ويبلّغ بالصورة الجديدة ── */
export function ImageUploader({
  context,
  refId,
  onUploaded,
  label = "اسحب الصور هنا أو اضغط للاختيار",
  hint = "JPG / PNG / WebP — تُضغط تلقائياً قبل الرفع (حتى 4MB للصورة)",
  compact,
}: {
  context: string;
  refId?: string | null;
  onUploaded: (image: UploadedImageMeta) => void;
  label?: string;
  hint?: string;
  compact?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [err, setErr] = useState("");

  const uploadFiles = async (files: FileList | File[]) => {
    const list = Array.from(files).slice(0, MAX_FILES_AT_ONCE);
    if (!list.length) return;
    setBusy(true); setErr(""); setProgress({ done: 0, total: list.length });
    let done = 0;
    for (const f of list) {
      try {
        const compressed = await compressImage(f);
        const form = new FormData();
        form.append("file", compressed);
        form.append("context", context);
        if (refId) form.append("ref_id", refId);
        form.append("caption", (f.name || "").replace(/\.[^.]+$/, "").slice(0, 120));
        const d = await api.upload<{ image: UploadedImageMeta }>("/uploads", form);
        onUploaded(d.image);
      } catch (e: any) {
        setErr(e.message || "تعذر رفع إحدى الصور.");
      } finally {
        done += 1;
        setProgress({ done, total: list.length });
      }
    }
    setBusy(false);
    setTimeout(() => setProgress(null), 2500);
  };

  return (
    <div>
      <div
        role="button"
        tabIndex={0}
        aria-label={label}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); inputRef.current?.click(); } }}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); if (!busy) uploadFiles(e.dataTransfer.files); }}
        className={`rounded-[16px] border-2 border-dashed cursor-pointer transition text-center ${compact ? "p-3" : "p-6"} ${
          drag ? "border-[#14a39d] bg-[#14a39d]/8" : "border-[#0e2035]/15 bg-white/50 hover:border-[#14a39d]/50"
        }`}
      >
        <div className="text-2xl select-none" aria-hidden>🖼️</div>
        <div className="text-sm font-bold text-[#0e2035] mt-1">{busy ? "جارٍ الرفع..." : label}</div>
        {!compact && <div className="text-[0.7rem] text-slate-400 mt-1">{hint}</div>}
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          className="hidden"
          onChange={(e) => { if (e.target.files) uploadFiles(e.target.files); e.target.value = ""; }}
          disabled={busy}
        />
      </div>
      {progress && progress.total > 1 && (
        <div className="mt-2 text-[0.72rem] text-slate-500 font-semibold" dir="ltr">⇪ {progress.done} / {progress.total}</div>
      )}
      {err && <div className="mt-2 text-[0.78rem] font-semibold text-[#dc4545]" role="alert">{err}</div>}
    </div>
  );
}

/* ── شبكة معرض: مصغرات بحدّ دائري + فتح بالحجم الكامل + حذف اختياري ── */
export function GalleryGrid({
  images,
  onDelete,
  emptyText,
  cols = 3,
}: {
  images: { id: string; url: string; caption?: string | null; bytes?: number }[];
  onDelete?: (id: string) => void;
  emptyText?: string;
  cols?: 3 | 4;
}) {
  if (!images.length) {
    return emptyText ? (
      <div className="text-[0.8rem] text-slate-400 bg-white/45 border border-dashed border-[#0e2035]/12 rounded-[14px] p-4 text-center">{emptyText}</div>
    ) : null;
  }
  return (
    <div className={`grid gap-3 ${cols === 4 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-2 sm:grid-cols-3"}`}>
      {images.map((im) => (
        <figure key={im.id} className="kh-card overflow-hidden group relative">
          <a href={im.url} target="_blank" rel="noopener noreferrer" className="block aspect-square relative bg-[#e8eef5]" title={im.caption || "عرض بالحجم الكامل"}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={im.url} alt={im.caption || "صورة من معرض الأعمال"} className="w-full h-full object-cover transition group-hover:scale-[1.03]" loading="lazy" />
          </a>
          {onDelete && (
            <button
              onClick={() => onDelete(im.id)}
              className="absolute top-1.5 left-1.5 w-7 h-7 rounded-full bg-[#0e2035]/70 text-white text-sm grid place-items-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition"
              aria-label="حذف الصورة"
            >✕</button>
          )}
          <figcaption className="px-2.5 py-2 text-[0.72rem] text-slate-600 truncate">
            {im.caption || fmtKB(im.bytes || 0)}
          </figcaption>
        </figure>
      ))}
    </div>
  );
}
