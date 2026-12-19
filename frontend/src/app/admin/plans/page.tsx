"use client";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/shells";
import { PageHeader, Badge, Modal, Toast, Spinner, Money } from "@/components/ui";
import { api, fmtDate } from "@/lib/client";

export default function AdminPlans() {
  const [data, setData] = useState<any>(null);
  const [packs, setPacks] = useState<any[]>([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [editPlan, setEditPlan] = useState<any>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [form, setForm] = useState<any>({ name: "", price: 0, included_messages: 20, unique_worker_limit: 10, active_jobs_limit: 2, production_orders_limit: 1, member_limit: 1, search_features: "", visibility: "PROFESSIONAL" });

  const load = () => {
    api.get("/admin/plans").then((d: any) => { setData(d); setPacks(d.reserve_packs || []); }).catch(() => {});
  };
  useEffect(() => { load(); }, []);

  const togglePlan = async (id: string) => {
    setMsg("");
    try {
      const d = await api.post(`/admin/plans/${id}/toggle`);
      setMsg(d.active ? "فُعّلت الباقة للمشتركين الجدد." : "عُطّلت الباقة — المشتركون الحاليون يكملون دورتهم وفق السياسة.");
      load();
    } catch (e: any) { setMsg(e.message); }
  };

  const savePlan = async () => {
    setBusy(true); setMsg("");
    try {
      if (editPlan.id) {
        await api.put(`/admin/plans/${editPlan.id}`, editPlan);
        setMsg("حُدّثت الباقة — الاشتراكات الحالية محفوظة وفق سياسة 9.1.");
      } else {
        await api.post("/admin/plans", form);
        setMsg("أُنشئت باقة جديدة — متاحة فوراً للمشتركين الجدد.");
        setNewOpen(false);
      }
      setEditPlan(null);
      load();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  const savePack = async (p: any) => {
    setMsg("");
    try {
      await api.put(`/admin/reserve-packs/${p.id}`, p);
      setMsg("حُدّثت حزمة الرصيد الاحتياطي.");
      load();
    } catch (e: any) { setMsg(e.message); }
  };

  if (!data) return <AppShell role="admin"><Spinner /></AppShell>;

  return (
    <AppShell role="admin">
      <PageHeader
        title="Message Plans — الباقات"
        subtitle="إنشاء وتعديل الباقات الكامل بلا تعديل كود: الأسعار، الرسائل المخصصة، حد العمال، حدود الوظائف والطلبيات، والأعضاء — مع عروض مؤقتة."
        actions={<button className="kh-btn kh-btn-teal text-xs" onClick={() => { setForm({ name: "", price: 0, included_messages: 20, unique_worker_limit: 10, active_jobs_limit: 2, production_orders_limit: 1, member_limit: 1, search_features: "", visibility: "PROFESSIONAL" }); setNewOpen(true); }}>باقة جديدة</button>}
      />
      {msg && <div className="kh-card p-3 mb-4 text-sm font-semibold text-[#0d7d78] bg-[#14a39d]/10">{msg}</div>}

      <div className="grid md:grid-cols-3 gap-4">
        {data.plans.map((p: any) => (
          <div key={p.id} className={`kh-card p-5 ${!p.active ? "opacity-60" : ""}`}>
            <div className="flex items-center justify-between">
              <div className="font-extrabold text-[#0e2035]">{p.name}</div>
              <Badge tone={p.active ? "green" : "slate"}>{p.active ? "فعّالة" : "معطّلة"}</Badge>
            </div>
            <div className="text-[1.35rem] font-extrabold kh-stat-value text-[#0d7d78] mt-2">{p.price === 0 ? "مجاني" : <Money value={p.price} />}</div>
            {p.promo_price && <div className="text-xs text-[#8a5b12] mt-0.5">عرض مؤقت: <Money value={p.promo_price} /> {p.promo_until ? `حتى ${fmtDate(p.promo_until)}` : ""}</div>}
            <div className="grid gap-1 mt-3 text-sm text-slate-600">
              <div>• {new Intl.NumberFormat("ar-EG").format(p.included_messages)} رسالة مخصصة</div>
              <div>• {new Intl.NumberFormat("ar-EG").format(p.unique_worker_limit)} عامل مستهدف</div>
              <div>• {p.active_jobs_limit} وظيفة · {p.production_orders_limit} طلبية · {p.member_limit} عضو</div>
              <div>• الظهور: {p.visibility}</div>
            </div>
            <div className="flex gap-2 mt-4">
              <button className="kh-btn kh-btn-outline text-xs flex-1" onClick={() => setEditPlan(p)}>تعديل</button>
              <button className={`kh-btn text-xs flex-1 ${p.active ? "kh-btn-outline" : "kh-btn-teal"}`} onClick={() => togglePlan(p.id)}>{p.active ? "تعطيل" : "تفعيل"}</button>
            </div>
          </div>
        ))}
      </div>

      <h2 className="font-bold text-lg text-[#0e2035] mt-8 mb-3">حزم الرصيد الاحتياطي — الأسعار يحددها المدير</h2>
      <div className="grid sm:grid-cols-3 gap-4">
        {packs.map((p: any) => (
          <div key={p.id} className="kh-card p-4">
            <div className="font-bold text-[#0e2035]">{p.name}</div>
            <div className="flex gap-2 mt-3">
              <div className="flex-1"><label className="kh-label !text-xs">الوحدات</label><input className="kh-input" type="number" defaultValue={p.units} onChange={(e) => { p.units = Number(e.target.value); }} /></div>
              <div className="flex-1"><label className="kh-label !text-xs">السعر</label><input className="kh-input" type="number" defaultValue={p.price} onChange={(e) => { p.price = Number(e.target.value); }} /></div>
            </div>
            <button className="kh-btn kh-btn-primary w-full mt-3 text-xs" onClick={() => savePack(p)}>حفظ الحزمة</button>
          </div>
        ))}
      </div>

      <Modal open={!!editPlan} onClose={() => setEditPlan(null)} title={`تعديل الباقة: ${editPlan?.name || ""}`} wide>
        {editPlan && (
          <div className="grid gap-3">
            <div className="grid grid-cols-2 gap-3">
              <div><label className="kh-label">الاسم</label><input className="kh-input" value={editPlan.name} onChange={(e) => setEditPlan({ ...editPlan, name: e.target.value })} /></div>
              <div><label className="kh-label">السعر الشهري</label><input className="kh-input" type="number" value={editPlan.price} onChange={(e) => setEditPlan({ ...editPlan, price: Number(e.target.value) })} /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="kh-label">الرسائل المخصصة</label><input className="kh-input" type="number" value={editPlan.included_messages} onChange={(e) => setEditPlan({ ...editPlan, included_messages: Number(e.target.value) })} /></div>
              <div><label className="kh-label">حد العمال المستهدفين</label><input className="kh-input" type="number" value={editPlan.unique_worker_limit} onChange={(e) => setEditPlan({ ...editPlan, unique_worker_limit: Number(e.target.value) })} /></div>
              <div><label className="kh-label">الوظائف النشطة</label><input className="kh-input" type="number" value={editPlan.active_jobs_limit} onChange={(e) => setEditPlan({ ...editPlan, active_jobs_limit: Number(e.target.value) })} /></div>
              <div><label className="kh-label">طلبيات الإنتاج</label><input className="kh-input" type="number" value={editPlan.production_orders_limit} onChange={(e) => setEditPlan({ ...editPlan, production_orders_limit: Number(e.target.value) })} /></div>
              <div><label className="kh-label">أعضاء الإدارة</label><input className="kh-input" type="number" value={editPlan.member_limit} onChange={(e) => setEditPlan({ ...editPlan, member_limit: Number(e.target.value) })} /></div>
              <div>
                <label className="kh-label">مستوى الظهور</label>
                <select className="kh-input" value={editPlan.visibility} onChange={(e) => setEditPlan({ ...editPlan, visibility: e.target.value })}>
                  {["BASIC", "PROFESSIONAL", "ADVANCED"].map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="kh-label">عرض مؤقت (سعر)</label><input className="kh-input" type="number" value={editPlan.promo_price ?? ""} onChange={(e) => setEditPlan({ ...editPlan, promo_price: e.target.value ? Number(e.target.value) : null })} /></div>
              <div><label className="kh-label">حتى تاريخ</label><input className="kh-input" type="date" value={editPlan.promo_until ?? ""} onChange={(e) => setEditPlan({ ...editPlan, promo_until: e.target.value || null })} /></div>
            </div>
            <div><label className="kh-label">إمكانيات البحث (نص)</label><input className="kh-input" value={editPlan.search_features || ""} onChange={(e) => setEditPlan({ ...editPlan, search_features: e.target.value })} /></div>
            {msg && <div className="text-sm text-[#dc4545] font-semibold">{msg}</div>}
            <button className="kh-btn kh-btn-teal w-full" onClick={savePlan} disabled={busy}>{busy ? "جارٍ الحفظ..." : "حفظ التعديلات"}</button>
            <div className="text-xs text-slate-400">سياسة 9.1: تغيير الأسعار يسري على المشتركين الجدد دون المساس بالاشتراكات الحالية إلا وفق سياسة معلنة.</div>
          </div>
        )}
      </Modal>

      <Modal open={newOpen} onClose={() => setNewOpen(false)} title="باقة جديدة">
        <div className="grid gap-3">
          <div><label className="kh-label">الاسم *</label><input className="kh-input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="مثال: Enterprise — المؤسسات الكبرى" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="kh-label">السعر</label><input className="kh-input" type="number" value={form.price} onChange={(e) => setForm({ ...form, price: Number(e.target.value) })} /></div>
            <div><label className="kh-label">الرسائل المخصصة</label><input className="kh-input" type="number" value={form.included_messages} onChange={(e) => setForm({ ...form, included_messages: Number(e.target.value) })} /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="kh-label">حد العمال</label><input className="kh-input" type="number" value={form.unique_worker_limit} onChange={(e) => setForm({ ...form, unique_worker_limit: Number(e.target.value) })} /></div>
            <div><label className="kh-label">أعضاء الإدارة</label><input className="kh-input" type="number" value={form.member_limit} onChange={(e) => setForm({ ...form, member_limit: Number(e.target.value) })} /></div>
            <div><label className="kh-label">الوظائف النشطة</label><input className="kh-input" type="number" value={form.active_jobs_limit} onChange={(e) => setForm({ ...form, active_jobs_limit: Number(e.target.value) })} /></div>
            <div><label className="kh-label">طلبيات الإنتاج</label><input className="kh-input" type="number" value={form.production_orders_limit} onChange={(e) => setForm({ ...form, production_orders_limit: Number(e.target.value) })} /></div>
          </div>
          {msg && <div className="text-sm text-[#dc4545] font-semibold">{msg}</div>}
          <button className="kh-btn kh-btn-teal w-full" onClick={savePlan} disabled={busy || !form.name}>{busy ? "جارٍ الإنشاء..." : "إنشاء الباقة"}</button>
        </div>
      </Modal>
      <Toast message={msg} />
    </AppShell>
  );
}
