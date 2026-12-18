import { PublicShell } from "@/components/shells";

export const metadata = { title: "عن KHAYT" };

export default function AboutPage() {
  return (
    <PublicShell>
      <div className="max-w-3xl mx-auto px-4 py-12">
        <h1 className="text-2xl md:text-3xl font-extrabold text-[#10243a]">عن KHAYT — خيط</h1>
        <div className="grid gap-6 mt-6 text-slate-700 leading-loose text-[0.95rem]">
          <p>
            <b>خيط</b> منصة رقمية متخصصة لقطاع صناعة الملابس والخياطة في مصر. ليست موقع وظائف تقليدياً، بل سوق متكامل لإدارة <b>فرص العمل والتعاقدات والطلبيات الإنتاجية</b> بين كل أطراف الصناعة.
          </p>
          <div className="kh-card p-5">
            <h2 className="font-bold text-lg text-[#10243a] mb-3">من نخدم؟</h2>
            <ul className="grid gap-2 text-sm">
              {[
                "مصانع الملابس الجاهزة والتريكو",
                "مشاغل وورش الخياطة المستقلة",
                "أصحاب العلامات التجارية للملابس",
                "العمال والصنايعية والفنيين",
                "مقدمو الخدمات الفنية: الباترون والقص والتطريز والتشطيب والصيانة والعينات",
              ].map((x) => <li key={x} className="flex gap-2"><span className="text-[#16a6a0]">●</span>{x}</li>)}
            </ul>
          </div>
          <div className="kh-card p-5">
            <h2 className="font-bold text-lg text-[#10243a] mb-3">نموذجنا التجاري — بشفافية كاملة</h2>
            <ul className="grid gap-2 text-sm">
              <li className="flex gap-2"><span className="text-[#16a6a0]">●</span><span><b>لا عمولات إطلاقاً</b> — لا نلمس رواتب العمال ولا اليوميات ولا أسعار القطعة ولا قيمة الطلبيات ولا الاتفاقات.</span></li>
              <li className="flex gap-2"><span className="text-[#16a6a0]">●</span><span>نبيع اشتراكات أدوات تمنح المنشآت رسائل ونشراً وفق حدود واضحة.</span></li>
              <li className="flex gap-2"><span className="text-[#16a6a0]">●</span><span>ردود العمال مجانية دائماً — لا يتحمل العامل أي تكلفة لاستقبال رسائل أصحاب العمل.</span></li>
              <li className="flex gap-2"><span className="text-[#16a6a0]">●</span><span>محاسبة رسائل مزدوجة الرصيد: مخصص من الباقة + احتياطي مدفوع مسبقاً، بمصدر واحد لكل رسالة.</span></li>
            </ul>
          </div>
          <div className="kh-card p-5">
            <h2 className="font-bold text-lg text-[#10243a] mb-3">قيمنا الهندسية</h2>
            <ul className="grid gap-2 text-sm">
              <li className="flex gap-2"><span className="text-[#16a6a0]">●</span>كل نظام يعمل فعلاً — لا واجهات شكلية ولا أزرار معطلة.</li>
              <li className="flex gap-2"><span className="text-[#16a6a0]">●</span>محرك رسائل محاسبي بمعاملات ذرية ومفاتيح Idempotency — لا خصم مزدوج ولا رصيد سالب.</li>
              <li className="flex gap-2"><span className="text-[#16a6a0]">●</span>فصل صارم بين المنشآت: لا يرى موظف أرصدة منشأة أخرى بلا تفويض.</li>
              <li className="flex gap-2"><span className="text-[#16a6a0]">●</span>تدقيق كامل: كل عملية مالية لها سجل — من، متى، كم، الرصيد قبل وبعد، ولماذا.</li>
            </ul>
          </div>
          <p className="text-sm text-slate-500">
            التموضع: <b>Garment Industry Marketplace</b>. الشعار: <b>كل مهارة تجد فرصتها</b>.
          </p>
        </div>
      </div>
    </PublicShell>
  );
}
