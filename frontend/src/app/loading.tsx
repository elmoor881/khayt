// حالة تحميل على مستوى المسار — علامة خيط وامضة خفيفة قبل وصول محتوى الخادم
export default function Loading() {
  return (
    <div className="min-h-[60vh] grid place-items-center" role="status" aria-live="polite" aria-label="جارٍ التحميل">
      <div className="flex flex-col items-center gap-4">
        <span className="relative inline-flex w-12 h-12">
          <span className="absolute inset-0 rounded-full border-[3px] border-[#0e2035]/10 border-t-[#14a39d] animate-spin" aria-hidden />
        </span>
        <span className="text-sm font-bold text-slate-500">جارٍ تحميل خيط…</span>
        <span className="kh-skeleton block w-40 h-2 rounded-full" aria-hidden />
      </div>
    </div>
  );
}
