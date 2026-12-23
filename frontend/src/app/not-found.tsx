import Link from "next/link";

export const metadata = { title: "الصفحة غير موجودة" };

// صفحة ٤٠٤ برسالة عربية وروابط للأقسام الرئيسية
export default function NotFound() {
  const links: [string, string][] = [
    ["/jobs", "الوظائف"],
    ["/workers", "العمال"],
    ["/workshops", "الورش"],
    ["/production-orders", "طلبيات الإنتاج"],
    ["/services", "الخدمات الفنية"],
  ];
  return (
    <div className="min-h-[70vh] grid place-items-center px-4 py-16">
      <div className="kh-card p-8 max-w-md text-center kh-pop-in">
        <div className="mx-auto w-14 h-14 rounded-[18px] grid place-items-center text-2xl bg-[#14a39d]/10 border border-[#14a39d]/25" aria-hidden>🧵</div>
        <h1 className="mt-4 font-extrabold text-[#0e2035] text-[1.3rem]">الخيط ضلّ الطريق</h1>
        <p className="mt-2 text-sm text-slate-500 leading-relaxed">
          الصفحة التي تبحث عنها غير موجودة أو نُقلت. جرّب أحد الأقسام الرئيسية، أو ارجع للرئيسية.
        </p>
        <div className="kh-stat-value text-[2.2rem] font-extrabold text-[#0e2035]/15 mt-2 select-none" aria-hidden>٤٠٤</div>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {links.map(([href, label]) => (
            <Link key={href} href={href} className="kh-btn kh-btn-outline !text-[0.72rem]">{label}</Link>
          ))}
        </div>
        <Link href="/" className="kh-btn kh-btn-teal mt-4">العودة للرئيسية</Link>
      </div>
    </div>
  );
}
