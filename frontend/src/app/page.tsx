"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { PublicShell } from "@/components/shells";
import { api } from "@/lib/client";
import { Spinner, Reveal, CountUp } from "@/components/ui";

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
  // بيانات الدخول التجريبية تظهر فقط في وضع العرض (NEXT_PUBLIC_DEMO_MODE=1 وقت البناء)
  const showDemo = process.env.NEXT_PUBLIC_DEMO_MODE === "1";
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
      {/* ═══ البطل — سطح داكن عميق مع هالات ضوئية ═══ */}
      <section className="relative overflow-hidden text-white" style={{ background: "linear-gradient(150deg, #0b1a2c 0%, #0e2035 45%, #12314e 100%)" }}>
        {/* هالات ضوئية زخرفية */}
        <div className="absolute inset-0 pointer-events-none" aria-hidden>
          <div className="absolute -top-20 -right-24 w-[26rem] h-[26rem] rounded-full bg-[#14a39d]/25 blur-[110px] kh-float-slow" />
          <div className="absolute top-40 -left-28 w-[22rem] h-[22rem] rounded-full bg-[#234f78]/40 blur-[100px] kh-float" />
          <div className="absolute -bottom-32 left-1/3 w-[20rem] h-[20rem] rounded-full bg-[#e9a23b]/10 blur-[90px]" />
          {/* شبكة خيط دقيقة */}
          <div className="absolute inset-0 opacity-[0.13]" style={{ backgroundImage: "linear-gradient(rgba(255,255,255,0.16) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.16) 1px, transparent 1px)", backgroundSize: "56px 56px", maskImage: "radial-gradient(ellipse 75% 65% at 40% 35%, black, transparent)" }} />
        </div>

        <div className="relative max-w-6xl mx-auto px-4 py-14 md:py-20">
          <div className="grid lg:grid-cols-[1.2fr_0.8fr] gap-10 items-center">
            <div className="max-w-2xl">
              <div className="kh-glass-on-dark !rounded-full !px-4 !py-1.5 text-[0.72rem] font-bold text-white/85 w-fit tracking-wide">
                سوق صناعة الملابس في مصر — Garment Industry Marketplace
              </div>
              <h1 className="mt-5 text-[1.7rem] md:text-[2.6rem] font-extrabold leading-[1.25]">
                كل مهارة تجد فرصتها
                <span className="block mt-2 text-[1.05rem] md:text-[1.35rem] font-bold text-white/70">
                  ومن كل مصنع يجد ورشته المثالية
                </span>
              </h1>
              <p className="mt-4 text-white/70 text-[0.92rem] md:text-base leading-relaxed">
                <b className="text-white">KHAYT — خيط</b> سوق رقمي متخصص يربط مصانع الملابس ومشاغل الخياطة والورش والعمال والصنايعية وأصحاب العلامات ومقدمي الخدمات الفنية: فرص عمل وطلبيات إنتاج وتعاقدات مباشرة.
              </p>
              <div className="mt-6 flex flex-wrap gap-2.5">
                <Link href="/auth/register" className="kh-btn kh-btn-teal !px-5 !py-[0.68rem] !text-[0.84rem]">ابدأ مجاناً — إنشاء حساب</Link>
                <Link href="/jobs" className="kh-btn kh-btn-glass-light !px-5 !py-[0.68rem] !text-[0.84rem]">تصفح الوظائف</Link>
                <Link href="/production-orders" className="kh-btn kh-btn-glass-light !px-5 !py-[0.68rem] !text-[0.84rem]">طلبيات الإنتاج</Link>
                <Link href="/pattern-studio" className="kh-btn kh-btn-glass-light !px-5 !py-[0.68rem] !text-[0.84rem]">استوديو الباترون الذكي</Link>
              </div>
              <p className="mt-5 text-[0.78rem] text-white/50 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#14a39d] shadow-[0_0_8px_#14a39d]" aria-hidden />
                بلا عمولات على أي تعامل — نبيع أدوات الاشتراك فقط، ولا نلمس أجور العمال.
              </p>
            </div>

            {/* بطاقة زجاجية عائمة — أرقام حية داخل البطل */}
            <div className="kh-glass-on-dark p-5 rounded-[22px] shadow-[0_24px_60px_rgba(0,0,0,0.35)] kh-float-slow hidden lg:block">
              <div className="flex items-center justify-between mb-4">
                <span className="text-[0.72rem] font-bold text-white/60 tracking-wide">نبض المنصة الآن</span>
                <span className="flex items-center gap-1.5 text-[0.68rem] text-[#8ae8e3] font-bold">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#8ae8e3] kh-typing-dot" aria-hidden /> مباشر
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {(stats
                  ? [
                      { v: stats.jobs, l: "وظيفة", h: "/jobs" },
                      { v: stats.workers, l: "ملف عامل", h: "/workers" },
                      { v: stats.workshops, l: "ورشة", h: "/workshops" },
                      { v: stats.factories, l: "مصنع", h: "/factories" },
                    ]
                  : Array.from({ length: 4 }, () => ({ v: null as number | null, l: "…", h: "#" }))
                ).map(({ v, l, h }, i) => (
                  <Link key={i} href={h} className="kh-glass-on-dark !rounded-[14px] px-3.5 py-3 hover:bg-white/20 transition group">
                    <div className="text-[1.35rem] font-extrabold text-white group-hover:text-[#8ae8e3] transition">
                      {v === null ? "—" : <CountUp value={v} />}
                    </div>
                    <div className="text-[0.68rem] text-white/55 mt-0.5">{l}</div>
                  </Link>
                ))}
              </div>
              <div className="mt-4 pt-3 border-t border-white/10 grid grid-cols-3 gap-2 text-center">
                {[{ v: "جنيه", l: "العملة" }, { v: "محافظة", l: "التغطية" }, { v: "%", l: "تعاقد مباشر" }].map(({ v, l }) => (
                  <div key={l}>
                    <div className="text-[0.78rem] font-extrabold text-white/90">{v}</div>
                    <div className="text-[0.62rem] text-white/45">{l}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ═══ الأرقام الحية (جوال) — شريط زجاجي واحد ═══ */}
      <section className="max-w-6xl mx-auto px-4 -mt-7 relative z-10 lg:hidden">
        <div className="kh-card p-3 grid grid-cols-4 gap-1 text-center">
          {!stats ? <div className="col-span-4"><Spinner label="جارٍ تحميل أرقام المنصة..." /></div> : (
            <>
              <StatCell value={stats.jobs} label="وظيفة" href="/jobs" />
              <StatCell value={stats.workers} label="عامل" href="/workers" />
              <StatCell value={stats.workshops} label="ورشة" href="/workshops" />
              <StatCell value={stats.factories} label="مصنع" href="/factories" />
            </>
          )}
        </div>
      </section>

      {/* ═══ القيمة ═══ */}
      <section className="max-w-6xl mx-auto px-4 py-12">
        <h2 className="kh-section-title text-[1.3rem]">ماذا تجد على خيط؟</h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3.5 mt-6">
          {FEATURES.map((f, i) => (
            <Reveal key={f.title} d={i}>
              <div className="kh-card kh-card-hover !p-[1.1rem] h-full">
                <div className="w-10 h-10 rounded-[13px] grid place-items-center text-xl bg-white/70 border border-white/60 shadow-[var(--shadow-sm)]" aria-hidden>{f.icon}</div>
                <h3 className="font-extrabold text-[#0e2035] mt-3 text-[0.92rem]">{f.title}</h3>
                <p className="text-[0.8rem] text-slate-500 leading-relaxed mt-1.5 kh-truncate-2">{f.body}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ═══ كيف تعمل ═══ */}
      <section className="relative">
        <div className="absolute inset-0 bg-white/45 backdrop-blur-sm border-y border-white/40" aria-hidden />
        <div className="relative max-w-6xl mx-auto px-4 py-12">
          <h2 className="kh-section-title text-[1.3rem]">ثلاث خطوات فقط</h2>
          <div className="grid md:grid-cols-3 gap-3.5 mt-6">
            {STEPS.map((s, i) => (
              <Reveal key={s.n} d={i}>
                <div className="kh-card kh-card-hover p-5 text-center h-full">
                  <div className="mx-auto w-9 h-9 rounded-full grid place-items-center text-[0.82rem] font-extrabold text-white shadow-[var(--shadow-glow-teal)]" style={{ background: "linear-gradient(180deg,#17b3ac,#0f8b86)" }}>{s.n}</div>
                  <h3 className="font-extrabold mt-3 text-[#0e2035] text-[0.92rem]">{s.title}</h3>
                  <p className="text-[0.8rem] text-slate-500 mt-1.5 leading-relaxed">{s.body}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ═══ حسابات التجربة — وضع العرض فقط ═══ */}
      {showDemo && (
      <section className="max-w-6xl mx-auto px-4 py-12">
        <div className="kh-card p-5 border-r-[3.5px] !border-r-[#14a39d]">
          <h2 className="kh-section-title !text-[1.05rem]">جرّب المنصة الآن بحسابات عرض</h2>
          <p className="text-[0.8rem] text-slate-500 mt-2.5 leading-relaxed">
            هذه حسابات تجريبية موسومة داخل النظام (<span dir="ltr">is_demo</span>) لاستعراض المسارات كاملة — قابلة للمسح، وليست بيانات حقيقية. كلمة المرور لكل الحسابات: <code className="bg-white/80 border border-[#0e2035]/10 px-1.5 py-0.5 rounded-md text-[0.72rem] font-semibold" dir="ltr">Demo!2026</code>
          </p>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-4 text-[0.8rem]">
            <DemoAccount role="مصنع" phone="01000000001" note="باقة Professional + رصيد احتياطي 50" href="/auth/login" />
            <DemoAccount role="عامل" phone="01000000002" note="خياطة ماكينة — 8 سنوات خبرة" href="/auth/login" />
            <DemoAccount role="ورشة" phone="01000000010" note="ورشة تفصيل — 25 ماكينة" href="/auth/login" />
            <DemoAccount role="إدارة" phone="01000000000" note="لوحة الإدارة كاملة" href="/auth/login" />
          </div>
        </div>
      </section>
      )}

      {/* ═══ دعوة أخيرة ═══ */}
      <section className="max-w-6xl mx-auto px-4 pb-14">
        <div className="relative overflow-hidden rounded-[22px] p-8 md:p-10 text-center text-white shadow-[var(--shadow-lg)]" style={{ background: "var(--khayt-gradient)" }}>
          <div className="absolute inset-0 pointer-events-none" aria-hidden>
            <div className="absolute -top-16 right-10 w-56 h-56 rounded-full bg-white/10 blur-3xl" />
            <div className="absolute -bottom-20 left-16 w-56 h-56 rounded-full bg-[#14a39d]/25 blur-3xl" />
          </div>
          <div className="relative">
            <h2 className="text-[1.35rem] md:text-[1.55rem] font-extrabold">مهارتك تستحق سوقاً يعرف قيمتها</h2>
            <p className="text-white/70 mt-2.5 text-[0.85rem]">سجّل ملفك المهني في دقيقتين وابدأ استقبال فرص حقيقية من مصانع وورش وماركات في كل محافظات مصر.</p>
            <Link href="/auth/register" className="kh-btn bg-white text-[#0e2035] hover:bg-white/90 !px-6 !py-[0.68rem] !text-[0.86rem] mt-6 shadow-[0_10px_30px_rgba(0,0,0,0.25)]">إنشاء ملفك الآن</Link>
          </div>
        </div>
      </section>
    </PublicShell>
  );
}

function StatCell({ value, label, href }: { value: number; label: string; href: string }) {
  return (
    <Link href={href} className="rounded-[13px] py-2.5 px-1 hover:bg-white/60 transition">
      <div className="text-[1.15rem] font-extrabold text-[#0e2035]"><CountUp value={value} /></div>
      <div className="text-[0.66rem] text-slate-500 mt-0.5">{label}</div>
    </Link>
  );
}

function DemoAccount({ role, phone, note, href }: { role: string; phone: string; note: string; href: string }) {
  return (
    <Link href={href} className="block p-3.5 rounded-[13px] bg-white/55 border border-white/50 hover:border-[#14a39d]/60 hover:bg-white/80 hover:-translate-y-0.5 transition-all shadow-[var(--shadow-sm)]">
      <div className="flex items-center gap-2">
        <span className="w-6 h-6 rounded-lg grid place-items-center text-[0.62rem] font-extrabold text-white" style={{ background: "var(--khayt-gradient)" }}>{role[0]}</span>
        <div className="font-extrabold text-[#0e2035] text-[0.82rem]">{role}</div>
      </div>
      <div className="text-[0.7rem] text-slate-500 mt-1.5 font-mono" dir="ltr">{phone}</div>
      <div className="text-[0.68rem] text-slate-400 mt-1">{note}</div>
    </Link>
  );
}
