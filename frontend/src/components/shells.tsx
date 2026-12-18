"use client";
// ====== الهياكل: عام + لوحة عامل/صاحب عمل + لوحة إدارة ======
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, ReactNode } from "react";
import { useSession } from "./session";
import { api, timeAgo } from "@/lib/client";
import { Badge } from "./ui";

export function KhaytLogo({ light }: { light?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-2 font-extrabold text-lg" aria-label="KHAYT خيط — الرئيسية">
      <span className="w-8 h-8 rounded-lg grid place-items-center text-white text-sm" style={{ background: "var(--khayt-gradient)" }}>خ</span>
      <span className={light ? "text-white" : "text-[#10243a]"}>
        KHAYT <span className="text-[#16a6a0]">خيط</span>
      </span>
    </Link>
  );
}

const PUBLIC_NAV = [
  ["/jobs", "الوظائف"], ["/workers", "العمال"], ["/workshops", "الورش"],
  ["/factories", "المصانع"], ["/production-orders", "طلبيات الإنتاج"], ["/services", "الخدمات"], ["/plans", "الباقات"],
];

export function PublicShell({ children }: { children: ReactNode }) {
  const { user, loading } = useSession();
  const [menuOpen, setMenuOpen] = useState(false);
  const pathname = usePathname();
  return (
    <div className="min-h-screen flex flex-col">
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between gap-4">
          <KhaytLogo />
          <nav className="hidden md:flex items-center gap-1" aria-label="التنقل العام">
            {PUBLIC_NAV.map(([href, label]) => (
              <Link key={href} href={href} className={`px-3 py-2 rounded-lg text-sm font-semibold transition ${pathname === href ? "text-[#0f7f7a] bg-[#d9f4f3]" : "text-slate-600 hover:text-[#10243a] hover:bg-slate-50"}`}>
                {label}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            {!loading && user && (
              <Link href={user.user_type === "ADMIN" ? "/admin/dashboard" : user.user_type === "WORKER" ? "/worker/dashboard" : "/employer/dashboard"} className="kh-btn kh-btn-teal text-xs hidden sm:inline-flex">لوحة التحكم</Link>
            )}
            {!loading && !user && (
              <>
                <Link href="/auth/login" className="kh-btn kh-btn-outline text-xs">دخول</Link>
                <Link href="/auth/register" className="kh-btn kh-btn-primary text-xs hidden sm:inline-flex">إنشاء حساب</Link>
              </>
            )}
            <button className="md:hidden p-2 text-slate-600" onClick={() => setMenuOpen(!menuOpen)} aria-label="القائمة" aria-expanded={menuOpen}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
            </button>
          </div>
        </div>
        {menuOpen && (
          <nav className="md:hidden border-t border-slate-200 bg-white px-4 py-2 grid gap-1" aria-label="التنقل للجوال">
            {PUBLIC_NAV.map(([href, label]) => (
              <Link key={href} href={href} onClick={() => setMenuOpen(false)} className="px-3 py-2 rounded-lg text-sm font-semibold text-slate-700 hover:bg-slate-50">{label}</Link>
            ))}
          </nav>
        )}
      </header>
      <main className="flex-1">{children}</main>
      <footer className="bg-[#10243a] text-slate-300 mt-12">
        <div className="max-w-6xl mx-auto px-4 py-10 grid gap-8 md:grid-cols-4 text-sm">
          <div>
            <KhaytLogo light />
            <p className="mt-3 text-slate-400 leading-relaxed">سوق صناعة الملابس والخياطة في مصر — وظائف وطلبيات إنتاج وتعاقدات مباشرة، بلا عمولات على أي تعامل.</p>
          </div>
          <div>
            <div className="font-bold text-white mb-3">المنصة</div>
            <div className="grid gap-2">
              <Link href="/jobs" className="hover:text-white">الوظائف</Link>
              <Link href="/workers" className="hover:text-white">العمال</Link>
              <Link href="/workshops" className="hover:text-white">الورش</Link>
              <Link href="/production-orders" className="hover:text-white">طلبيات الإنتاج</Link>
              <Link href="/services" className="hover:text-white">الخدمات الفنية</Link>
            </div>
          </div>
          <div>
            <div className="font-bold text-white mb-3">الشركة</div>
            <div className="grid gap-2">
              <Link href="/about" className="hover:text-white">عن KHAYT</Link>
              <Link href="/contact" className="hover:text-white">تواصل معنا</Link>
              <Link href="/plans" className="hover:text-white">الباقات والأسعار</Link>
            </div>
          </div>
          <div>
            <div className="font-bold text-white mb-3">سياستنا</div>
            <div className="grid gap-2 text-slate-400">
              <span>لا عمولات على أي تعامل — إطلاقاً</span>
              <span>لا نبيع فرص العمل — نبيع أدوات الاشتراك</span>
              <span className="text-slate-500 text-xs">© {new Date().getFullYear()} KHAYT — خيط. كل مهارة تجد فرصتها.</span>
            </div>
          </div>
        </div>
      </footer>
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
    { href: "/admin/dashboard", label: "Dashboard", icon: "📊" },
    { href: "/admin/analytics", label: "Analytics", icon: "📈" },
  ]],
  ["المستخدمون والكيانات", [
    { href: "/admin/users", label: "Users", icon: "👤" },
    { href: "/admin/workers", label: "Workers", icon: "🧑‍🏭" },
    { href: "/admin/factories", label: "Factories", icon: "🏭" },
    { href: "/admin/workshops", label: "Workshops", icon: "🧵" },
    { href: "/admin/verification", label: "Verification", icon: "✅" },
  ]],
  ["السوق", [
    { href: "/admin/jobs", label: "Jobs", icon: "💼" },
    { href: "/admin/orders", label: "Production Orders", icon: "📦" },
    { href: "/admin/conversations", label: "Conversations", icon: "💬" },
    { href: "/admin/reviews", label: "Reviews", icon: "⭐" },
  ]],
  ["الإيرادات والمحاسبة", [
    { href: "/admin/subscriptions", label: "Subscriptions", icon: "🎟️" },
    { href: "/admin/plans", label: "Message Plans", icon: "📋" },
    { href: "/admin/credits", label: "Reserve Credits", icon: "🪙" },
    { href: "/admin/payments", label: "Payments", icon: "💳" },
    { href: "/admin/invoices", label: "Invoices", icon: "🧾" },
  ]],
  ["الإشراف والنظام", [
    { href: "/admin/complaints", label: "Complaints", icon: "🚩" },
    { href: "/admin/geo", label: "Geographic", icon: "🗺️" },
    { href: "/admin/notifications", label: "Notifications", icon: "🔔" },
    { href: "/admin/audit", label: "Audit Logs", icon: "📜" },
    { href: "/admin/settings", label: "System Settings", icon: "⚙️" },
  ]],
];

function NotificationsBell() {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<{ notifications: any[]; unread: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    api.get("/notifications?limit=8").then(setData).catch(() => {});
  }, []);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);
  return (
    <div className="relative" ref={ref}>
      <button className="relative p-2 rounded-lg hover:bg-slate-100 text-slate-600" onClick={() => setOpen(!open)} aria-label="الإشعارات">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 01-3.4 0" /></svg>
        {!!data?.unread && <span className="absolute -top-0.5 -left-0.5 bg-[#dc4545] text-white text-[10px] w-4 h-4 rounded-full grid place-items-center font-bold">{data.unread}</span>}
      </button>
      {open && (
        <div className="absolute left-0 mt-2 w-80 kh-card p-3 z-50 kh-anim-in max-h-96 overflow-y-auto">
          <div className="flex items-center justify-between mb-2">
            <span className="font-bold text-sm text-[#10243a]">الإشعارات</span>
            {!!data?.unread && (
              <button className="text-xs text-[#0f7f7a] font-semibold" onClick={() => api.post("/notifications/read-all").then(() => api.get("/notifications?limit=8").then(setData))}>
                قراءة الكل
              </button>
            )}
          </div>
          {!data || !data.notifications.length ? (
            <div className="text-sm text-slate-400 py-6 text-center">لا إشعارات بعد</div>
          ) : data.notifications.map((n: any) => (
            <div key={n.id} className={`py-2 border-t border-slate-100 first:border-0 ${!n.read_at ? "bg-[#f0fbfa]" : ""} px-2 rounded`}>
              <div className="text-sm font-semibold text-[#10243a]">{n.title}</div>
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

  const orgSwitcher = memberships.length > 1 && (
    <select
      className="kh-input !w-auto text-xs max-w-40"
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
    <div className="min-h-screen bg-[#f8fafc] flex flex-col lg:flex-row">
      {/* الشريط الجانبي */}
      <aside className={`lg:w-64 lg:min-h-screen lg:sticky lg:top-0 bg-[#10243a] text-slate-200 z-40 ${menuOpen ? "block" : "hidden lg:block"}`}>
        <div className="p-4 flex items-center justify-between lg:block">
          <div className="lg:mt-2"><KhaytLogo light /></div>
          <button className="lg:hidden text-3xl text-slate-400" onClick={() => setMenuOpen(false)} aria-label="إغلاق القائمة">×</button>
        </div>
        <nav className="p-3 pb-8 grid gap-1 lg:grid-cols-1" aria-label="تنقل اللوحة">
          {role !== "admin" && nav.map((item) => (
            <Link key={item.href} href={item.href} onClick={() => setMenuOpen(false)}
              className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-semibold transition ${
                pathname === item.href ? "bg-[#16a6a0] text-white" : "text-slate-300 hover:bg-[#1b3a5c] hover:text-white"
              }`}
              aria-current={pathname === item.href ? "page" : undefined}
            >
              <span aria-hidden>{item.icon}</span> {item.label}
            </Link>
          ))}
          {role === "admin" && ADMIN_NAV_GROUPS.map(([group, items]) => (
            <div key={group} className="mt-3 first:mt-0">
              <div className="px-3 pt-3 pb-1 text-[11px] font-bold text-slate-500 uppercase tracking-wide">{group}</div>
              {items.map((item) => (
                <Link key={item.href} href={item.href} onClick={() => setMenuOpen(false)}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-semibold transition ${
                    pathname === item.href ? "bg-[#16a6a0] text-white" : "text-slate-300 hover:bg-[#1b3a5c] hover:text-white"
                  }`}
                >
                  <span aria-hidden>{item.icon}</span> {item.label}
                </Link>
              ))}
            </div>
          ))}
        </nav>
      </aside>

      {/* المحتوى */}
      <div className="flex-1 min-w-0">
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
          <div className="px-4 h-16 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button className="lg:hidden p-2 text-slate-600" onClick={() => setMenuOpen(true)} aria-label="القائمة">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
              </button>
              {orgSwitcher}
              {user?.user_type === "WORKER" && <Badge tone="teal">حساب عامل</Badge>}
            </div>
            <div className="flex items-center gap-2">
              <NotificationsBell />
              {user && (
                <div className="flex items-center gap-2">
                  <span className="hidden sm:block text-sm font-semibold text-[#10243a]">{user.full_name}</span>
                  <button
                    className="kh-btn kh-btn-outline text-xs"
                    onClick={async () => { await api.post("/auth/logout").catch(() => {}); router.push("/"); router.refresh(); }}
                  >
                    خروج
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        <main className="p-4 md:p-6 max-w-6xl w-full mx-auto kh-anim-in">{children}</main>
      </div>
    </div>
  );
}
