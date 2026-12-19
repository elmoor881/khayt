"use client";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/shells";
import { PageHeader, Spinner, ErrorNote, Toast, Badge, RatingStars } from "@/components/ui";
import { GalleryGrid, ImageUploader } from "@/components/uploads";
import { api } from "@/lib/client";
import { useSession } from "@/components/session";

const AVAILABILITY = [["AVAILABLE", "متاح"], ["BUSY", "مشغول"], ["SOON", "متاح قريباً"]];
const WAGE_TYPES = [["FULL_TIME", "شهري"], ["PART_TIME", "جزئي"], ["DAILY", "يومي"], ["PIECE", "بالقطعة"], ["TEMPORARY", "مؤقت"], ["SEASONAL", "موسمي"]];

export default function WorkerProfilePage() {
  const { user } = useSession();
  const [govs, setGovs] = useState<any[]>([]);
  const [specs, setSpecs] = useState<any[]>([]);
  const [p, setP] = useState<any>(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [skillsText, setSkillsText] = useState("");
  const [portfolio, setPortfolio] = useState<any[]>([]);

  useEffect(() => {
    api.get("/governorates").then((d: any) => setGovs(d.governorates)).catch(() => {});
    api.get("/specialties").then((d: any) => setSpecs(d.specialties)).catch(() => {});
    if (user) {
      api.get(`/workers/${user.id}`).then((d: any) => {
        setP(d);
        setSkillsText((d.skills || []).join(", "));
        setPortfolio(d.portfolio || []);
      }).catch((e: any) => setErr(e.message));
    }
  }, [user]);

  // رفع صورة لمعرض الأعمال: الصورة تُخزّن ثم تُنشأ بند المعرض الذي يشير إليها
  const addPortfolioImage = async (image: { id: string; url: string; caption?: string | null }) => {
    try {
      await api.post("/worker/portfolio", {
        title: image.caption || "عمل من أعمالي",
        image_url: image.url,
        description: null,
      });
      const d = await api.get(`/workers/${user!.id}`);
      setPortfolio(d.portfolio || []);
      setMsg("أُضيفت الصورة إلى معرض أعمالك.");
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  const removePortfolioImage = async (id: string) => {
    try {
      await api.del(`/worker/portfolio/${id}`);
      setPortfolio(portfolio.filter((p2) => p2.id !== id));
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setMsg("");
    try {
      await api.put("/worker/profile", {
        full_name: p.full_name,
        headline: p.headline || null,
        specialty_id: Number(p.specialty_id),
        bio: p.bio || null,
        experience_years: Number(p.experience_years || 0),
        expected_wage: p.expected_wage ? Number(p.expected_wage) : null,
        wage_type: p.wage_type || null,
        governorate_id: p.governorate_id ? Number(p.governorate_id) : null,
        city: p.city || null,
        machine_types: p.machine_types || null,
        availability: p.availability || "AVAILABLE",
        accepting_offers: !!p.accepting_offers,
        skills: skillsText.split(",").map((s: string) => s.trim()).filter(Boolean),
      });
      setMsg("حُفظ ملفك — ظهورك في نتائج البحث محدّث.");
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  const set = (k: string) => (e: any) => setP({ ...p, [k]: e.target.value });

  if (err) return <AppShell role="worker"><ErrorNote message={err} /></AppShell>;
  if (!p) return <AppShell role="worker"><Spinner /></AppShell>;

  return (
    <AppShell role="worker">
      <PageHeader
        title="ملفي المهني"
        subtitle="ملفك هو أول ما يراه صاحب العمل — استكمله ليرفع درجة مطابقتك في البحث."
        actions={<Badge tone={p.verified ? "green" : "slate"}>{p.verified ? "ملف موثّق" : "غير موثّق بعد"}</Badge>}
      />

      <form onSubmit={save} className="grid gap-5">
        <div className="kh-card p-5 grid gap-4">
          <h2 className="font-bold text-[#0e2035]">البيانات الأساسية</h2>
          <div className="grid md:grid-cols-2 gap-4">
            <div>
              <label className="kh-label">الاسم الكامل</label>
              <input className="kh-input" value={p.full_name || ""} onChange={set("full_name")} />
            </div>
            <div>
              <label className="kh-label">العنوان المهني (Headline)</label>
              <input className="kh-input" value={p.headline || ""} onChange={set("headline")} placeholder="مثال: خياطة ماكينة — 8 سنوات خبرة" />
            </div>
            <div>
              <label className="kh-label">التخصص</label>
              <select className="kh-input" value={p.specialty_id || ""} onChange={set("specialty_id")}>
                <option value="">اختر التخصص</option>
                {specs.map((s: any) => <option key={s.id} value={s.id}>{s.name_ar}</option>)}
              </select>
            </div>
            <div>
              <label className="kh-label">سنوات الخبرة</label>
              <input className="kh-input" type="number" min="0" max="60" value={p.experience_years ?? 0} onChange={set("experience_years")} />
            </div>
            <div>
              <label className="kh-label">المحافظة</label>
              <select className="kh-input" value={p.governorate_id || ""} onChange={set("governorate_id")}>
                <option value="">اختر المحافظة</option>
                {govs.map((g: any) => <option key={g.id} value={g.id}>{g.name_ar}</option>)}
              </select>
            </div>
            <div>
              <label className="kh-label">المدينة / المنطقة</label>
              <input className="kh-input" value={p.city || ""} onChange={set("city")} placeholder="مثال: مدينة نصر" />
            </div>
          </div>
          <div>
            <label className="kh-label">نبذة عن خبرتك</label>
            <textarea className="kh-input min-h-24" value={p.bio || ""} onChange={set("bio")} placeholder="اذكر نوع الخطوط التي عملت عليها والمصانع والورش السابقة..." />
          </div>
        </div>

        <div className="kh-card p-5 grid gap-4">
          <h2 className="font-bold text-[#0e2035]">الأجر والتوفر</h2>
          <div className="grid md:grid-cols-3 gap-4">
            <div>
              <label className="kh-label">الأجر المتوقع (ج.م)</label>
              <input className="kh-input" type="number" min="0" dir="ltr" value={p.expected_wage ?? ""} onChange={set("expected_wage")} placeholder="مثال: 4500" />
            </div>
            <div>
              <label className="kh-label">نوع الأجر</label>
              <select className="kh-input" value={p.wage_type || ""} onChange={set("wage_type")}>
                <option value="">غير محدد</option>
                {WAGE_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
            <div>
              <label className="kh-label">حالة التوفر</label>
              <select className="kh-input" value={p.availability || "AVAILABLE"} onChange={set("availability")}>
                {AVAILABILITY.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="kh-label">الماكينات التي تتقنها (مفصولة بفاصلة)</label>
            <input className="kh-input" value={p.machine_types || ""} onChange={set("machine_types")} placeholder="مثال: أوفرلوك 4 خيوط, ستريت راشيل, كبس بخار" />
          </div>
          <div>
            <label className="kh-label">المهارات (مفصولة بفاصلة)</label>
            <input className="kh-input" value={skillsText} onChange={(e) => setSkillsText(e.target.value)} placeholder="مثال: خياطة ماكينة, تشطيب, فحص جودة" />
          </div>
          <label className="flex items-center gap-2 text-sm font-semibold text-[#0e2035]">
            <input type="checkbox" checked={!!p.accepting_offers} onChange={(e) => setP({ ...p, accepting_offers: e.target.checked })} className="w-4 h-4 accent-[#14a39d]" />
            أستقبل عروض العمل والرسائل من أصحاب العمل
          </label>
        </div>

        <div className="kh-card p-5">
          <h2 className="font-bold text-[#0e2035] mb-1">معرض أعمالك (صور)</h2>
          <p className="text-xs text-slate-400 mb-3 leading-relaxed">أعمالك المكتملة تبيع خبرتك قبل أي كلام — ارفع صور الماكينة والقطع النهائية ونتائج التشطيب.</p>
          <ImageUploader context="WORKER_PORTFOLIO" onUploaded={addPortfolioImage} label="اسحب صور أعمالك هنا أو اضغط للاختيار" compact />
          <div className="mt-4">
            <GalleryGrid
              images={portfolio.map((it: any) => ({ id: it.id, url: it.image_url, caption: it.title, bytes: 0 }))}
              onDelete={removePortfolioImage}
              emptyText="لا صور بعد — أول صورة ستظهر لكل مصنع يفتح ملفك."
            />
          </div>
        </div>

        <div className="kh-card p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-bold text-[#0e2035]">تقييمك الحالي</h2>
            <RatingStars value={p.rating_avg} count={p.rating_count} />
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">تقييماتك تُبنى فقط من تعاملات موثقة مكتملة عبر المنصة — لا تقييمات مجهولة.</p>
        </div>

        {msg && <div className={`text-sm font-semibold ${msg.includes("حُفظ") ? "text-[#0e7a4f]" : "text-[#dc4545]"}`} role="status">{msg}</div>}
        <div className="flex gap-3">
          <button className="kh-btn kh-btn-primary" disabled={busy}>{busy ? "جارٍ الحفظ..." : "حفظ الملف"}</button>
        </div>
      </form>
      <Toast message={msg.includes("حُفظ") ? msg : ""} />
    </AppShell>
  );
}
