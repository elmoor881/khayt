"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { PublicShell } from "@/components/shells";
import { api } from "@/lib/client";
import { Spinner } from "@/components/ui";

const FEATURES = [
  { icon: "💼", title: "وظائف بكل الأنواع", body: "دوام كامل وجزئي، يومية، بالقطعة، مؤقت وموسمي — لكل تخصص في الخياطة والملابس." },
  { icon: "🏭", title: "طلبيات إنتاج بين المصانع والورش", body: "انشر طلبية بمواصفاتها الفنية، استلم عروض الورش، قارن بالسعر والمدة والطاقة، وترسّ الأنسب." },
  { icon: "🧵", title: "ملفات ورش موثّقة", body: "ماكينات، طاقة إنتاجية يومية، تخصصات وأعمال سابقة — كل ما يحتاجه المصنع قبل التعاقد." },
  { icon: "💬", title: "مراسلات مُحاسبة بشفافية", body: "رصيد رسائل مخصص من باقتك + رصيد احتياطي مدفوع مسبقاً. ردود العمال مجانية دائماً." },
];

const STEPS = [
  { n: "1", title: "أنشئ ملفك", body: "عامل: تخصصك وخبرتك وأجرك المتوقع وأعمالك. منشأة: ملف المصنع أو الورشة وفريقك." },
  { n: "2", title: "ابحث وتعاقد", body: "فلاتر دقيقة: المحافظة والمدينة والخبرة والمهارة ونوع الماكينة والتقييم والتوثيق." },
  { n: "3", title: "تولّ حتى التسليم", body: "عروض واتفاقيات ومراحل تنفيذ وفحص جودة وتسليم موثق — ثم تقييم مبني على تعامل حقيقي." },
];

export default function HomePage() {
  const [stats, setStats] = useState<{ jobs: number; workers: number; workshops: number; factories: number } | null>(null);
  useEffect(() => {
    Promise.all([
      api.get("/jobs?limit=1").then(d => d.total).catch(() => 0),
      api.get("/workers/search?limit=1").then(d => d.total).catch(() => 0),
      api.get("/workshops/search?limit=1").then(d => d.total).catch(() => 0),
      api.get("/factories?limit=1").then(d => d.total).catch(() => 0),
    ]).then(([jobs, workers, workshops, factories]) => setStats({ jobs, workers, workshops, factories }));
  }, []);

  return (
    <PublicShell>
      {/* البطل */}
      <section className="relative overflow-hidden text-white" style={{ background: "var(--khayt-gradient)" }}>
        <div className="max-w-6xl mx-auto px-4 py-16 md:py-24">
          <div className="max-w-2xl">
            <div className="kh-badge bg-white/10 text-white mb-4">Garment Industry Marketplace — مصر</div>
            <h1 className="text-3xl md:text-5xl font-extrabold leading-tight">
              كل مهارة تجد فرصتها
            </h1>
            <p className="mt-4 text-slate-200 text-base md:text-lg leading-relaxed">
              <b className="text-white">KHAYT — خيط</b> سوق رقمي متخصص يربط مصانع الملابس ومشاغل الخياطة والورش والعمال والصنايعية وأصحاب العلامات ومقدمي الخدمات الفنية: فرص عمل وطلبيات إنتاج وتعاقدات مباشرة.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/auth/register" className="kh-btn bg-white text-[#10243a] hover:bg-slate-100">ابدأ مجاناً — إنشاء حساب</Link>
              <Link href="/jobs" className="kh-btn bg-white/10 text-white border border-white/30 hover:bg-white/20">تصفح الوظائف</Link>
              <Link href="/production-orders" className="kh-btn bg-white/10 text-white border border-white/30 hover:bg-white/20">طلبيات الإنتاج</Link>
            </div>
            <p className="mt-5 text-sm text-slate-300">
              بلا عمولات على أي تعامل — نبيع أدوات الاشتراك فقط، ولا نلمس أجور العمال ولا قيمة الاتفاقات.
            </p>
          </div>
        </div>
      </section>

      {/* الأرقام الحية */}
      <section className="max-w-6xl mx-auto px-4 -mt-8 relative z-10">
        <div className="kh-card grid grid-cols-2 md:grid-cols-4 divide-x divide-x-reverse divide-slate-100 py-4">
          {!stats ? <div className="col-span-4"><Spinner label="جارٍ تحميل أرقام المنصة..." /></div> : (
            <>
              <StatCell value={stats.jobs} label="وظيفة منشورة" href="/jobs" />
              <StatCell value={stats.workers} label="ملف عامل مهني" href="/workers" />
              <StatCell value={stats.workshops} label="ورشة تصنيع" href="/workshops" />
              <StatCell value={stats.factories} label="مصنع وعلامة" href="/factories" />
            </>
          )}
        </div>
      </section>

      {/* القيمة */}
      <section className="max-w-6xl mx-auto px-4 py-14">
        <h2 className="text-2xl font-extrabold text-[#10243a] text-center">ماذا تجد على خيط؟</h2>
        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4 mt-8">
          {FEATURES.map((f) => (
            <div key={f.title} className="kh-card p-5">
              <div className="text-3xl" aria-hidden>{f.icon}</div>
              <h3 className="font-bold text-[#10243a] mt-3">{f.title}</h3>
              <p className="text-sm text-slate-500 leading-relaxed mt-2">{f.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* كيف تعمل */}
      <section className="bg-white border-y border-slate-100">
        <div className="max-w-6xl mx-auto px-4 py-14">
          <h2 className="text-2xl font-extrabold text-[#10243a] text-center">ثلاث خطوات فقط</h2>
          <div className="grid md:grid-cols-3 gap-4 mt-8">
            {STEPS.map((s) => (
              <div key={s.n} className="text-center p-5 kh-card">
                <div className="mx-auto w-10 h-10 rounded-full bg-[#d9f4f3] text-[#0f7f7a] font-extrabold grid place-items-center">{s.n}</div>
                <h3 className="font-bold mt-3 text-[#10243a]">{s.title}</h3>
                <p className="text-sm text-slate-500 mt-2 leading-relaxed">{s.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* حسابات التجربة */}
      <section className="max-w-6xl mx-auto px-4 py-14">
        <div className="kh-card border-r-4 border-r-[#16a6a0] p-5">
          <h2 className="font-bold text-[#10243a]">جرّب المنصة الآن بحسابات عرض</h2>
          <p className="text-sm text-slate-500 mt-1 leading-relaxed">
            هذه حسابات تجريبية موسومة داخل النظام (<span dir="ltr">is_demo</span>) لاستعراض المسارات كاملة — قابلة للمسح، وليست بيانات حقيقية. كلمة المرور لكل الحسابات: <code className="bg-slate-100 px-1.5 py-0.5 rounded text-xs" dir="ltr">Demo!2026</code>
          </p>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-4 text-sm">
            <DemoAccount role="مصنع" email="factory@khayt.demo" note="باقة Professional + رصيد احتياطي 50" href="/auth/login" />
            <DemoAccount role="عامل" email="worker@khayt.demo" note="خياطة ماكينة — 8 سنوات خبرة" href="/auth/login" />
            <DemoAccount role="ورشة" email="workshop@khayt.demo" note="ورشة تفصيل — 25 ماكينة" href="/auth/login" />
            <DemoAccount role="إدارة" email="admin@khayt.demo" note="لوحة الإدارة كاملة" href="/auth/login" />
          </div>
        </div>
      </section>

      {/* دعوة أخيرة */}
      <section className="max-w-6xl mx-auto px-4 pb-14">
        <div className="rounded-2xl p-8 text-center text-white" style={{ background: "var(--khayt-gradient)" }}>
          <h2 className="text-2xl font-extrabold">مهارتك تستحق سوقاً يعرف قيمتها</h2>
          <p className="text-slate-200 mt-2 text-sm">سجّل ملفك المهني في دقيقتين وابدأ استقبال فرص حقيقية من مصانع وورش وماركات في كل محافظات مصر.</p>
          <Link href="/auth/register" className="kh-btn bg-white text-[#10243a] hover:bg-slate-100 mt-5">إنشاء ملفك الآن</Link>
        </div>
      </section>
    </PublicShell>
  );
}

function StatCell({ value, label, href }: { value: number; label: string; href: string }) {
  return (
    <Link href={href} className="text-center py-3 px-2 hover:bg-slate-50 rounded-lg transition">
      <div className="text-2xl font-extrabold text-[#10243a]">{new Intl.NumberFormat("ar-EG").format(value || 0)}</div>
      <div className="text-xs text-slate-500 mt-1">{label}</div>
    </Link>
  );
}

function DemoAccount({ role, email, note, href }: { role: string; email: string; note: string; href: string }) {
  return (
    <Link href={href} className="block p-3 rounded-lg border border-slate-200 hover:border-[#16a6a0] transition">
      <div className="font-bold text-[#10243a] text-sm">{role}</div>
      <div className="text-xs text-slate-500 mt-1" dir="ltr">{email}</div>
      <div className="text-xs text-slate-400 mt-1">{note}</div>
    </Link>
  );
}
