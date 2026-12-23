"use client";
// حاجز الملاذ الأخير — يشتغل حتى لو فشل layout الجذر نفسه، لذا يرسم مستنده الخاص

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="ar" dir="rtl">
      <body style={{ fontFamily: "system-ui, sans-serif", background: "#eef2f8", color: "#0e2035", margin: 0 }}>
        <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: "1rem" }}>
          <div style={{ background: "rgba(255,255,255,.7)", border: "1px solid rgba(14,32,53,.12)", borderRadius: 18, padding: "2rem", textAlign: "center", maxWidth: 420, boxShadow: "0 8px 24px rgba(14,32,53,.08)" }}>
            <div style={{ fontSize: 26 }}>⚠️</div>
            <h1 style={{ fontSize: 18, fontWeight: 800, margin: "0.8rem 0 0" }}>خطأ في تحميل المنصة</h1>
            <p style={{ fontSize: 14, color: "#5c6b82", lineHeight: 1.6, margin: "0.6rem 0 0" }}>
              حدث خلل جذري منع عرض الصفحة. أعد المحاولة — إن تكرّر حاول تحديث المتصفح بالكامل.
            </p>
            {error?.digest && <p style={{ fontSize: 11, color: "#9aa7ba", direction: "ltr", marginTop: 8 }}>رمز: {error.digest}</p>}
            <button
              onClick={reset}
              style={{ marginTop: "1.2rem", background: "linear-gradient(180deg,#17b3ac,#0f8b86)", color: "#fff", border: 0, borderRadius: 11, padding: "0.6rem 1.4rem", fontWeight: 700, fontSize: 14, cursor: "pointer" }}
            >
              إعادة المحاولة
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
