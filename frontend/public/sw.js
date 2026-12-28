// ====== عامل خدمة خيط — تخزين الأصول الثابتة + تراجع أوفلاين ======
// السياسة: صفحات وبيانات API دائماً من الشبكة؛ الأصول الثابتة stale-while-revalidate؛
// فشل التنقل بلا شبكة ⇒ صفحة /offline المخزّنة مسبقاً.
// اسم الكاش يربط بالإصدار — أي تعديل على الأصول يرفع الرقم لتحديث نسخ الزوار
const CACHE = "khayt-static-v2";
const OFFLINE_URL = "/offline";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll([OFFLINE_URL]))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() =>
        // تحديث نسخة صفحة أوفلاين مع كل تفعيل — لا تتراكم نسخة تصميم قديم
        caches.open(CACHE).then((cache) => cache.add(OFFLINE_URL).catch(() => undefined))
      )
      .then(() => self.clients.claim())
  );
});

const PRIVATE_PREFIXES = ["/admin", "/employer", "/worker", "/settings", "/auth"];

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // خارج الأصل — خارج نطاقنا
  if (url.pathname.startsWith("/api/")) return; // بيانات حية دائماً
  if (PRIVATE_PREFIXES.some((p) => url.pathname === p || url.pathname.startsWith(p + "/"))) return;

  // تنقل صفحات: شبكة ثم تراجع لصفحة أوفلاين
  if (req.mode === "navigate") {
    event.respondWith(fetch(req).catch(() => caches.match(OFFLINE_URL).then((r) => r || Response.error())));
    return;
  }

  // أصول ثابتة: قديم-مع-تحديث في الخلفية
  const isStaticAsset =
    url.pathname.startsWith("/_next/static") ||
    url.pathname.startsWith("/brand") ||
    url.pathname === "/manifest.webmanifest" ||
    /\.(?:css|js|png|jpe?g|webp|svg|ico|woff2?)$/.test(url.pathname);

  if (isStaticAsset) {
    event.respondWith(
      caches.match(req).then((cached) => {
        const network = fetch(req).then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(req, copy));
          }
          return res;
        });
        return cached || network;
      })
    );
  }
});
