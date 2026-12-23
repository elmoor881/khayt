"use client";
// حاجز أخطاء مسار الواجهة — يعرض رسالة عربية واضحة مع إعادة محاولة بدل شاشة انهيار

export default function RouteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="min-h-[70vh] grid place-items-center px-4 py-16" role="alert">
      <div className="kh-card p-8 max-w-lg text-center kh-pop-in">
        <div className="mx-auto w-14 h-14 rounded-[18px] grid place-items-center text-2xl bg-[#dc4545]/10 border border-[#dc4545]/25" aria-hidden>⚠️</div>
        <h1 className="mt-4 font-extrabold text-[#0e2035] text-[1.15rem]">حدث خطأ غير متوقع</h1>
        <p className="mt-2 text-sm text-slate-500 leading-relaxed">
          تعذّر إكمال هذا الجزء من الصفحة. عادة يكون سببه مؤقتاً — أعد المحاولة، وإن تكرر فهناك زر تواصل بالأسفل.
        </p>
        {error?.digest && (
          <p className="mt-2 text-[0.7rem] text-slate-400" dir="ltr">رمز الخطأ: {error.digest}</p>
        )}
        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          <button className="kh-btn kh-btn-teal" onClick={reset}>إعادة المحاولة</button>
          <a className="kh-btn kh-btn-outline" href="/">الرئيسية</a>
          <a className="kh-btn kh-btn-outline" href="/contact">تواصل معنا</a>
        </div>
      </div>
    </div>
  );
}
