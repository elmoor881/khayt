"use client";
// ====== الهياكل: عام + لوحة عامل/صاحب عمل + لوحة إدارة — نظام زجاجي متجاوب ======
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, ReactNode } from "react";
import { useSession } from "./session";
import { api, timeAgo } from "@/lib/client";
import { Badge, ScrollTop } from "./ui";

/* ── الشعار الرسمي — علامة خيط من أصول الهوية المعتمدة ── */
export function KhaytLogo({ light, compact }: { light?: boolean; compact?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-2.5 font-extrabold text-[1.05rem]" aria-label="KHAYT خيط — الرئيسية">
      <Image
        src={light ? "/brand/mark-light.png" : "/brand/mark.png"}
        alt=""
        width={34}
        height={34}
        priority
        className={light ? "drop-shadow-[0_4px_12px_rgba(0,0,0,0.4)]" : "shadow-[0_4px_14px_rgba(20,163,157,0.3)]"}
      />
      {!compact && (
        <span className={light ? "text-white" : "text-[#0e2035]"}>
          KHAYT <span className="text-[#14a39d]">خيط</span>
        </span>
      )}
    </Link>
  );
}

const PUBLIC_NAV: [string, string][] = [
  ["/jobs", "الوظائف"], ["/workers", "العمال"], ["/workshops", "الورش"],
  ["/factories", "المصانع"], ["/production-orders", "طلبيات الإنتاج"], ["/services", "الخدمات"], ["/plans", "الباقات"],
];

/* أيقونات SVG خطّية موحّدة */
const Icon = {
  home: <path d="M3 10.5L12 3l9 7.5M5 9.5V21h5.5v-6h3v6H19V9.5" />,
  briefcase: <path d="M8 7V5a2 2 0 012-2h4a2 2 0 012 2v2m4 0H4a2 2 0 00-2 2v10a2 2 0 002 2h16a2 2 0 002-2V9a2 2 0 00-2-2zM8 13h.01M16 13h.01" />,
  needle: <path d="M4 20l12-12m0 0a4.5 4.5 0 003-7.5 4.5 4.5 0 00-7.5 3m4.5 4.5L20 4M6 14l4 4" />,
  package: <path d="M21 8l-9-5-9 5v8l9 5 9-5V8zM3 8l9 5 9-5M12 13v8" />,
  grid: <path d="M4 4h7v7H4V4zm9 0h7v7h-7V4zM4 13h7v7H4v-7zm9 0h7v7h-7v-7z" />,
};

function IconSvg({ d, size = 20 }: { d: React.ReactNode; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {d}
    </svg>
  );
}

/* ── شريط التنقل السفلي (جوال) بأسلوب التطبيقات ── */
const BOTTOM_NAV: [string, string, React.ReactNode][] = [
  ["/", "الرئيسية", Icon.home],
  ["/jobs", "الوظائف", Icon.briefcase],
  ["/workshops", "الورش", Icon.needle],
  ["/production-orders", "الطلبيات", Icon.package],
];

function BottomNav({ moreOpen, setMoreOpen }: { moreOpen: boolean; setMoreOpen: (v: boolean) => void }) {
  const pathname = usePathname();
  return (
    <nav className="kh-bottom-nav grid grid-cols-5" aria-label="التنقل السفلي للجوال">
      {BOTTOM_NAV.map(([href, label, icon]) => (
        <Link key={href} href={href} className="kh-bottom-nav-item" data-active={pathname === href}>
          <IconSvg d={icon} size={21} />
          <span>{label}</span>
        </Link>
      ))}
      <button
        className="kh-bottom-nav-item"
        onClick={() => setMoreOpen(!moreOpen)}
        aria-label="المزيد"
        aria-expanded={moreOpen}
        data-active={moreOpen}
      >
        <IconSvg d={Icon.grid} size={21} />
        <span>المزيد</span>
      </button>
    </nav>
  );
}

/* ── لوحة "المزيد" المنزلقة للجوال — Escape/قفل تمرير/تركيز قابل للاستعادة ── */
function MobileMoreSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user, loading } = useSession();
  const sheetRef = useRef<HTMLDivElement>(null);
  const prevFocus = useRef<Element | null>(null);
  useEffect(() => {
    if (!open) return;
    prevFocus.current = document.activeElement;
    sheetRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      (prevFocus.current as HTMLElement | null)?.focus?.({ preventScroll: true });
    };
  }, [open, onClose]);
  if (!open) return null;
  const dashboardHref = user?.user_type === "ADMIN" ? "/admin/dashboard" : user?.user_type === "WORKER" ? "/worker/dashboard" : "/employer/dashboard";
  return (
    <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="قائمة التنقل الكاملة">
      <button className="absolute inset-0 bg-[#0e2035]/40 backdrop-blur-sm" onClick={onClose} aria-label="إغلاق" />
      <div ref={sheetRef} tabIndex={-1} className="absolute inset-x-0 bottom-0 kh-glass-dark rounded-t-[26px] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0))] kh-sheet-in shadow-[0_-12px_48px_rgba(14,32,53,0.35)] max-h-[82vh] overflow-y-auto outline-none">
        <div className="mx-auto w-10 h-1.5 rounded-full bg-white/25 mb-4" aria-hidden />
        <div className="grid grid-cols-2 gap-2.5">
          {PUBLIC_NAV.map(([href, label]) => (
            <Link
              key={href} href={href} onClick={onClose}
              className="kh-glass-on-dark px-4 py-3.5 text-sm font-bold text-white/90 hover:bg-white/20 transition text-center"
            >
              {label}
            </Link>
          ))}
        </div>
        <div className="kh-divider bg-white/10 my-4" />
        <div className="grid gap-2.5">
          {!loading && user ? (
            <Link href={dashboardHref} onClick={onClose} className="kh-btn kh-btn-teal w-full">لوحة التحكم</Link>
          ) : (
            <div className="grid grid-cols-2 gap-2.5">
              <Link href="/auth/login" onClick={onClose} className="kh-btn kh-btn-glass-light">دخول</Link>
              <Link href="/auth/register" onClick={onClose} className="kh-btn kh-btn-teal">إنشاء حساب</Link>
            </div>
          )}
          <Link href="/about" onClick={onClose} className="kh-btn kh-btn-glass-light w-full">عن KHAYT</Link>
        </div>
      </div>
    </div>
  );
}

export function PublicShell({ children }: { children: ReactNode }) {
  const { user, loading } = useSession();
  const [moreOpen, setMoreOpen] = useState(false);
  const pathname = usePathname();
  const dashboardHref = user?.user_type === "ADMIN" ? "/admin/dashboard" : user?.user_type === "WORKER" ? "/worker/dashboard" : "/employer/dashboard";
  return (
    <div className="min-h-screen flex flex-col">
      <a href="#main-content" className="kh-skip-link">تخطَّ إلى المحتوى الرئيسي</a>
      <header className="kh-header sticky top-0 z-40">
        <div className="max-w-6xl mx-auto px-4 h-[3.6rem] flex items-center justify-between gap-3">
          <KhaytLogo />
          <nav className="hidden md:flex items-center gap-0.5" aria-label="التنقل العام">
            {PUBLIC_NAV.map(([href, label]) => (
              <Link key={href} href={href} className="kh-nav-link" data-active={pathname === href}>
                {label}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-1.5">
            {!loading && user && (
              <Link href={dashboardHref} className="kh-btn kh-btn-teal !py-1.5 !px-3 !text-[0.72rem] hidden sm:inline-flex">لوحة التحكم</Link>
            )}
            {!loading && !user && (
              <>
                <Link href="/auth/login" className="kh-btn kh-btn-outline !py-1.5 !px-3 !text-[0.72rem]">دخول</Link>
                <Link href="/auth/register" className="kh-btn kh-btn-primary !py-1.5 !px-3 !text-[0.72rem] hidden sm:inline-flex">إنشاء حساب</Link>
              </>
            )}
          </div>
        </div>
      </header>
      <main id="main-content" className="flex-1">{children}</main>
      <footer className="kh-glass-dark relative !rounded-none border-x-0 border-b-0 mt-12">
        <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden>
          <div className="absolute -top-24 -left-16 w-72 h-72 rounded-full bg-[#14a39d]/15 blur-3xl" />
        </div>
        <div className="relative max-w-6xl mx-auto px-4 py-9 grid gap-7 md:grid-cols-4 text-[0.82rem]">
          <div>
            <Link href="/" aria-label="KHAYT خيط — الرئيسية" className="inline-block">
              <Image
                src="/brand/logo-white.png"
                alt="KHAYT — خيط"
                width={176}
                height={64}
                priority
                className="drop-shadow-[0_6px_18px_rgba(20,163,157,0.35)]"
              />
            </Link>
            <p className="mt-3 text-white/55 leading-relaxed">سوق صناعة الملابس والخياطة في مصر — وظائف وطلبيات إنتاج وتعاقدات مباشرة، بلا عمولات على أي تعامل.</p>
          </div>
          <div>
            <div className="font-bold text-white/95 mb-2.5 text-[0.8rem]">المنصة</div>
            <div className="grid gap-1.5">
              <Link href="/jobs" className="text-white/60 hover:text-white transition w-fit">الوظائف</Link>
              <Link href="/workers" className="text-white/60 hover:text-white transition w-fit">العمال</Link>
              <Link href="/workshops" className="text-white/60 hover:text-white transition w-fit">الورش</Link>
              <Link href="/production-orders" className="text-white/60 hover:text-white transition w-fit">طلبيات الإنتاج</Link>
              <Link href="/services" className="text-white/60 hover:text-white transition w-fit">الخدمات الفنية</Link>
            </div>
          </div>
          <div>
            <div className="font-bold text-white/95 mb-2.5 text-[0.8rem]">الشركة</div>
            <div className="grid gap-1.5">
              <Link href="/about" className="text-white/60 hover:text-white transition w-fit">عن KHAYT</Link>
              <Link href="/contact" className="text-white/60 hover:text-white transition w-fit">تواصل معنا</Link>
              <Link href="/plans" className="text-white/60 hover:text-white transition w-fit">الباقات والأسعار</Link>
            </div>
          </div>
          <div>
            <div className="font-bold text-white/95 mb-2.5 text-[0.8rem]">سياستنا</div>
            <div className="grid gap-1.5 text-white/55">
              <span>لا عمولات على أي تعامل — إطلاقاً</span>
              <span>لا نبيع فرص العمل — نبيع أدوات الاشتراك</span>
              <span className="text-white/40 text-[0.72rem] mt-2">© {new Date().getFullYear()} KHAYT — خيط. كل مهارة تجد فرصتها.</span>
            </div>
          </div>
        </div>
      </footer>
      {/* شريط سفلي للجوال + لوحة المزيد */}
      <BottomNav moreOpen={moreOpen} setMoreOpen={setMoreOpen} />
      <MobileMoreSheet open={moreOpen} onClose={() => setMoreOpen(false)} />
      <ScrollTop />
    </div>
  );
}

// ====== لوحات التحكم ======
export interface NavItem { href: string; label: string; icon?: string }

const WORKER_NAV: NavItem[] = [
  { href: "/worker/dashboard", label: "لوحة العامل", icon: "📊" },
  { href: "/worker/profile", label: "ملفي المهني", icon: "👤" },
  { href: "/worker/jobs", label: "الوظائف", icon: "💼" },
  { href: "/worker/applications", label: "تقديماتي", icon: "📥" },
  { href: "/worker/messages", label: "الرسائل", icon: "💬" },
  { href: "/worker/offers", label: "العروض", icon: "⚡" },
];

const EMPLOYER_NAV: NavItem[] = [
  { href: "/employer/dashboard", label: "لوحة التحكم", icon: "📊" },
  { href: "/employer/workers", label: "البحث عن عمال", icon: "🔎" },
  { href: "/employer/jobs", label: "الوظائف", icon: "💼" },
  { href: "/employer/production", label: "طلبيات الإنتاج", icon: "🏭" },
  { href: "/employer/workshops", label: "الورش", icon: "🧵" },
  { href: "/employer/messages", label: "الرسائل", icon: "💬" },
  { href: "/employer/subscription", label: "الاشتراك", icon: "🎟️" },
  { href: "/employer/message-balance", label: "رصيد الرسائل", icon: "🪙" },
  { href: "/employer/billing", label: "الفوترة", icon: "🧾" },
];

const ADMIN_NAV_GROUPS: [string, NavItem[]][] = [
  ["الرئيسية", [
    { href: "/admin/dashboard", label: "لوحة الإدارة", icon: "📊" },
    { href: "/admin/analytics", label: "التحليلات", icon: "📈" },
  ]],
  ["المستخدمون والكيانات", [
    { href: "/admin/users", label: "المستخدمون", icon: "👤" },
    { href: "/admin/workers", label: "العمال", icon: "🧑‍🏭" },
    { href: "/admin/factories", label: "المصانع", icon: "🏭" },
    { href: "/admin/workshops", label: "الورش", icon: "🧵" },
    { href: "/admin/verification", label: "طلبات التوثيق", icon: "✅" },
  ]],
  ["السوق", [
    { href: "/admin/jobs", label: "الوظائف", icon: "💼" },
    { href: "/admin/orders", label: "طلبيات الإنتاج", icon: "📦" },
    { href: "/admin/conversations", label: "المحادثات", icon: "💬" },
    { href: "/admin/reviews", label: "التقييمات", icon: "⭐" },
  ]],
  ["الإيرادات والمحاسبة", [
    { href: "/admin/subscriptions", label: "الاشتراكات", icon: "🎟️" },
    { href: "/admin/plans", label: "باقات الرسائل", icon: "📋" },
    { href: "/admin/credits", label: "أرصدة الاحتياطي", icon: "🪙" },
    { href: "/admin/payments", label: "المدفوعات", icon: "💳" },
    { href: "/admin/invoices", label: "الفواتير", icon: "🧾" },
  ]],
  ["الإشراف والنظام", [
    { href: "/admin/complaints", label: "الشكاوى", icon: "🚩" },
    { href: "/admin/geo", label: "التوزيع الجغرافي", icon: "🗺️" },
    { href: "/admin/notifications", label: "الإشعارات", icon: "🔔" },
    { href: "/admin/audit", label: "سجل التدقيق", icon: "📜" },
    { href: "/admin/settings", label: "إعدادات النظام", icon: "⚙️" },
  ]],
];

function NotificationsBell() {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<{ notifications: any[]; unread: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    api.get("/notifications?limit=8").then(setData).catch(() => {});
  }, []);
  // استطلاع خفيف كل 45 ث — فقط عندما تكون الصفحة مرئية (توفير شحنات الجوال)،
  // مع تحديث فوري عند العودة إلى التبويب
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") api.get("/notifications?limit=8").then(setData).catch(() => {});
    };
    const iv = setInterval(tick, 45_000);
    const onVis = () => tick();
    document.addEventListener("visibilitychange", onVis);
    return () => { clearInterval(iv); document.removeEventListener("visibilitychange", onVis); };
  }, []);
  // Escape يغلق القائمة المنسدلة
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);
  return (
    <div className="relative" ref={ref}>
      <button className="kh-icon-btn" onClick={() => setOpen(!open)} aria-label="الإشعارات" aria-expanded={open} aria-haspopup="true">
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 01-3.4 0" /></svg>
        {!!data?.unread && <span className="absolute top-0.5 left-0.5 bg-[#dc4545] text-white text-[10px] w-4 h-4 rounded-full grid place-items-center font-bold ring-2 ring-white/70">{data.unread}</span>}
      </button>
      {open && (
        <div className="absolute left-0 mt-2 w-[19rem] kh-card p-3 z-50 kh-anim-in max-h-96 overflow-y-auto">
          <div className="flex items-center justify-between mb-2">
            <span className="font-bold text-sm text-[#0e2035]">الإشعارات</span>
            {!!data?.unread && (
              <button className="text-xs text-[#0d7d78] font-bold" onClick={() => api.post("/notifications/read-all").then(() => api.get("/notifications?limit=8").then(setData))}>
                قراءة الكل
              </button>
            )}
          </div>
          {!data || !data.notifications.length ? (
            <div className="text-sm text-slate-400 py-6 text-center">لا إشعارات بعد</div>
          ) : data.notifications.map((n: any) => (
            <div key={n.id} className={`py-2 border-t border-[#0e2035]/8 first:border-0 ${!n.read_at ? "bg-[#14a39d]/8" : ""} px-2 rounded-lg`}>
              <div className="text-sm font-semibold text-[#0e2035]">{n.title}</div>
              <div className="text-xs text-slate-500 mt-0.5">{n.body}</div>
              <div className="text-[10px] text-slate-400 mt-1">{timeAgo(n.created_at)}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function AppShell({ role, children }: { role: "worker" | "employer" | "admin"; children: ReactNode }) {
  const { user, memberships, loading, switchOrg } = useSession();
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const nav = role === "worker" ? WORKER_NAV : role === "employer" ? EMPLOYER_NAV : [];
  const home = role === "worker" ? "/worker/dashboard" : role === "employer" ? "/employer/dashboard" : "/admin/dashboard";

  // حماية المسار من جهة العميل — الحماية الفعلية على الخادم في كل واجهة API
  useEffect(() => {
    if (loading) return;
    if (!user) { router.replace(`/auth/login?next=${encodeURIComponent(pathname)}`); return; }
    if (role === "worker" && user.user_type !== "WORKER") router.replace(home);
    if (role === "employer" && !["EMPLOYER", "SERVICE_PROVIDER"].includes(user.user_type)) router.replace("/worker/dashboard");
    if (role === "admin" && user.user_type !== "ADMIN") router.replace("/worker/dashboard");
  }, [loading, user, role, router, pathname, home]);

  // إغلاق الدرج عند التنقل
  useEffect(() => { setMenuOpen(false); }, [pathname]);

  const orgSwitcher = memberships.length > 1 && (
    <select
      className="kh-input !w-auto !text-xs max-w-40 !py-1.5"
      value={user?.active_org_id || ""}
      onChange={(e) => switchOrg(e.target.value)}
      aria-label="تبديل المنشأة النشطة"
    >
      {memberships.map((m) => (
        <option key={m.organization_id} value={m.organization_id}>{m.org_name}</option>
      ))}
    </select>
  );

  return (
    <div className="min-h-screen flex flex-col lg:flex-row">
      <a href="#main-content" className="kh-skip-link">تخطَّ إلى المحتوى الرئيسي</a>
      {/* الدرج/الشريط الجانبي الزجاجي الداكن */}
      {menuOpen && <div className="fixed inset-0 z-40 bg-[#0e2035]/45 backdrop-blur-sm lg:hidden" onClick={() => setMenuOpen(false)} aria-hidden />}
      <aside
        className={`kh-sidebar fixed lg:sticky inset-y-0 right-0 lg:inset-auto z-50 lg:z-30 w-[17rem] lg:w-64 lg:min-h-screen lg:top-0 text-white/85 transition-transform duration-300 ${menuOpen ? "translate-x-0" : "translate-x-full lg:translate-x-0"} ${menuOpen ? "block" : "hidden lg:block"}`}
        aria-label="تنقل اللوحة"
      >
        <div className="p-3.5 flex items-center justify-between lg:block">
          <div className="lg:mt-1"><KhaytLogo light /></div>
          <button className="lg:hidden text-3xl text-white/50 hover:text-white" onClick={() => setMenuOpen(false)} aria-label="إغلاق القائمة">×</button>
        </div>
        <nav className="p-2.5 pb-8 grid gap-1" aria-label="تنقل اللوحة">
          {role !== "admin" && nav.map((item) => (
            <Link key={item.href} href={item.href} onClick={() => setMenuOpen(false)}
              className="kh-side-link"
              data-active={pathname === item.href}
              aria-current={pathname === item.href ? "page" : undefined}
            >
              <span aria-hidden className="text-base leading-none">{item.icon}</span> {item.label}
            </Link>
          ))}
          {role === "admin" && ADMIN_NAV_GROUPS.map(([group, items]) => (
            <div key={group} className="mt-3 first:mt-0">
              <div className="kh-side-group px-3 pt-3 pb-1.5">{group}</div>
              {items.map((item) => (
                <Link key={item.href} href={item.href} onClick={() => setMenuOpen(false)}
                  className="kh-side-link"
                  data-active={pathname === item.href}
                  aria-current={pathname === item.href ? "page" : undefined}
                >
                  <span aria-hidden className="text-base leading-none">{item.icon}</span> {item.label}
                </Link>
              ))}
            </div>
          ))}
        </nav>
      </aside>

      {/* المحتوى */}
      <div className="flex-1 min-w-0">
        <header className="kh-header sticky top-0 z-30">
          <div className="px-4 h-[3.4rem] flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button className="kh-icon-btn lg:hidden" onClick={() => setMenuOpen(true)} aria-label="القائمة">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
              </button>
              {orgSwitcher}
              {user?.user_type === "WORKER" && <Badge tone="teal">حساب عامل</Badge>}
            </div>
            <div className="flex items-center gap-2">
              <NotificationsBell />
              {user && (
                <div className="flex items-center gap-2">
                  <span className="hidden sm:block text-[0.82rem] font-bold text-[#0e2035]">{user.full_name}</span>
                  <span className="hidden sm:inline-flex w-8 h-8 rounded-[11px] items-center justify-center text-white text-xs font-bold shadow-[0_4px_14px_rgba(20,163,157,0.35)]" style={{ background: "var(--khayt-gradient)" }}>
                    {user.full_name?.trim()?.[0] || "؟"}
                  </span>
                  <Link href="/settings/security" aria-label="الأمان وكلمة المرور" title="الأمان وكلمة المرور"
                    className="kh-icon-btn" >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><path d="M9 12l2 2 4-4" /></svg>
                  </Link>
                  <button
                    className="kh-btn kh-btn-outline !py-1.5 !px-3 !text-[0.72rem]"
                    onClick={async () => { await api.post("/auth/logout").catch(() => {}); router.push("/"); router.refresh(); }}
                  >
                    خروج
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        <main id="main-content" className="p-3.5 md:p-6 max-w-6xl w-full mx-auto">{children}</main>
      </div>
      <ScrollTop />
    </div>
  );
}
