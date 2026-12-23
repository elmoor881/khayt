"use client";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/shells";
import { PageHeader, Badge, Toast, Spinner } from "@/components/ui";
import { api, fmtDateTime } from "@/lib/client";

type TrackingSettings = { googleEnabled: boolean; googleId: string; metaEnabled: boolean; metaId: string; consentRequired: boolean; pageViews: boolean };
const defaults: TrackingSettings = { googleEnabled: false, googleId: "", metaEnabled: false, metaId: "", consentRequired: true, pageViews: true };

export default function AdminSettings() {
  const [rows, setRows] = useState<any[] | null>(null);
  const [editing, setEditing] = useState<any>(null);
  const [value, setValue] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [tracking, setTracking] = useState<TrackingSettings>(defaults);
  const [trackingBusy, setTrackingBusy] = useState(false);

  const load = () => api.get("/admin/settings").then((d: any) => {
    setRows(d.settings);
    const get = (key: string, fallback = "") => d.settings.find((s: any) => s.key === key)?.value ?? fallback;
    setTracking({
      googleEnabled: get("analytics_google_enabled", "false") === "true",
      googleId: get("analytics_google_measurement_id"),
      metaEnabled: get("analytics_meta_enabled", "false") === "true",
      metaId: get("analytics_meta_pixel_id"),
      consentRequired: get("analytics_consent_required", "true") === "true",
      pageViews: get("analytics_track_page_views", "true") === "true",
    });
  }).catch(() => setRows([]));
  useEffect(() => { load(); }, []);

  const save = async () => {
    setBusy(true); setMsg("");
    try { await api.put(`/admin/settings/${editing.key}`, { value }); setMsg(`حُفظ الإعداد «${editing.key}».`); setEditing(null); await load(); }
    catch (e: any) { setMsg(e.message); }
    finally { setBusy(false); }
  };

  const saveTracking = async () => {
    setTrackingBusy(true); setMsg("");
    const values: [string, string][] = [
      ["analytics_google_measurement_id", tracking.googleId.trim()], ["analytics_meta_pixel_id", tracking.metaId.trim()],
      ["analytics_google_enabled", String(tracking.googleEnabled)], ["analytics_meta_enabled", String(tracking.metaEnabled)],
      ["analytics_consent_required", String(tracking.consentRequired)], ["analytics_track_page_views", String(tracking.pageViews)],
    ];
    try {
      if (tracking.googleEnabled && !/^G-[A-Z0-9-]{1,30}$/i.test(tracking.googleId.trim())) throw new Error("أدخل معرّف Google Analytics صحيحاً يبدأ بـ G- أو عطّل الخدمة.");
      if (tracking.metaEnabled && !/^[0-9]{5,24}$/.test(tracking.metaId.trim())) throw new Error("أدخل معرّف Meta Pixel مكوّناً من 5 إلى 24 رقماً أو عطّل الخدمة.");
      for (const [key, nextValue] of values) await api.put(`/admin/settings/${key}`, { value: nextValue });
      setMsg("تم حفظ إعدادات Google Analytics وMeta Pixel.");
      await load();
    } catch (e: any) { setMsg(e.message || "تعذر حفظ إعدادات القياس."); }
    finally { setTrackingBusy(false); }
  };

  if (!rows) return <AppShell role="admin"><Spinner /></AppShell>;
  const sensitive = (key: string) => key === "commission_policy";
  const visibleRows = rows.filter((setting: any) => !setting.key.startsWith("analytics_"));

  return (
    <AppShell role="admin">
      <PageHeader title="System Settings — إعدادات النظام" subtitle="إدارة إعدادات المنصة والربط والتحليلات التسويقية من لوحة الإدارة." />
      {msg && <div className="kh-card p-3 mb-4 text-sm font-semibold text-[#0d7d78]">{msg}</div>}
      <section className="kh-card p-4 md:p-5 mb-5">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <div><h2 className="font-extrabold text-base text-[#0e2035]">الربط والتحليلات التسويقية</h2><p className="text-xs text-slate-500 mt-1">إعداد Google Analytics 4 وMeta Pixel دون تعديل ملفات الموقع أو متغيرات الاستضافة.</p></div>
          <Badge tone="teal">إعداد من لوحة الإدارة</Badge>
        </div>
        <div className="grid md:grid-cols-2 gap-4">
          <div className="rounded-xl border border-slate-200 bg-white/50 p-3 space-y-3">
            <label className="flex items-center justify-between gap-2 font-bold text-sm"><span>تفعيل Google Analytics 4</span><input type="checkbox" checked={tracking.googleEnabled} onChange={(e) => setTracking((v) => ({ ...v, googleEnabled: e.target.checked }))} /></label>
            <label className="block text-xs font-semibold text-slate-600">Measurement ID</label>
            <input className="kh-input font-mono" dir="ltr" placeholder="G-XXXXXXXXXX" value={tracking.googleId} onChange={(e) => setTracking((v) => ({ ...v, googleId: e.target.value }))} />
            <p className="text-[11px] text-slate-500">يبدأ عادةً بـ G- — تحصل عليه من مصدر بيانات الويب داخل Google Analytics.</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white/50 p-3 space-y-3">
            <label className="flex items-center justify-between gap-2 font-bold text-sm"><span>تفعيل Meta Pixel</span><input type="checkbox" checked={tracking.metaEnabled} onChange={(e) => setTracking((v) => ({ ...v, metaEnabled: e.target.checked }))} /></label>
            <label className="block text-xs font-semibold text-slate-600">Pixel ID</label>
            <input className="kh-input font-mono" dir="ltr" inputMode="numeric" placeholder="123456789012345" value={tracking.metaId} onChange={(e) => setTracking((v) => ({ ...v, metaId: e.target.value }))} />
            <p className="text-[11px] text-slate-500">معرّف رقمي فقط — لا تضع Access Token أو بيانات سرية هنا.</p>
          </div>
        </div>
        <div className="grid sm:grid-cols-2 gap-3 mt-4 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" checked={tracking.consentRequired} onChange={(e) => setTracking((v) => ({ ...v, consentRequired: e.target.checked }))} /> طلب موافقة الزائر قبل تشغيل أدوات التتبع (موصى به)</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={tracking.pageViews} onChange={(e) => setTracking((v) => ({ ...v, pageViews: e.target.checked }))} /> تسجيل مشاهدات الصفحات</label>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 mt-4">
          <p className="text-[11px] text-slate-500">يتم تحميل الأدوات عند التفعيل فقط، وبعد موافقة الزائر إذا كان خيار الموافقة مفعلاً.</p>
          <button className="kh-btn kh-btn-teal" onClick={saveTracking} disabled={trackingBusy}>{trackingBusy ? "جارٍ الحفظ..." : "حفظ إعدادات الربط"}</button>
        </div>
      </section>
      <div className="grid gap-3">
        {visibleRows.map((setting: any) => (
          <div key={setting.key} className="kh-card p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2"><span className="font-bold text-sm text-[#0e2035]" dir="ltr">{setting.key}</span>{sensitive(setting.key) && <Badge tone="red">مقفلة نهائياً</Badge>}</div>
              <div className="text-xs text-slate-500 mt-1">{setting.description}</div>
              <div className="mt-2 text-sm bg-white/55 border border-white/70 rounded-[14px] p-2.5 font-mono text-xs break-all" dir="ltr">{setting.value}</div>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] text-slate-400 whitespace-nowrap">آخر تحديث {fmtDateTime(setting.updated_at)}</span>
              {sensitive(setting.key) ? <button className="kh-btn kh-btn-outline text-xs" disabled>محمية</button> : <button className="kh-btn kh-btn-teal text-xs" onClick={() => { setEditing(setting); setValue(setting.value); }}>تعديل</button>}
            </div>
          </div>
        ))}
      </div>
      {editing && (
        <div className="fixed inset-0 z-50 grid place-items-center p-4" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-[#0e2035]/50" onClick={() => setEditing(null)} />
          <div className="relative kh-card p-5 w-full max-w-lg kh-anim-in">
            <h2 className="font-bold text-lg text-[#0e2035] mb-1">تعديل: {editing.key}</h2>
            <p className="text-xs text-slate-500 mb-4">{editing.description}</p>
            <textarea className="kh-input min-h-28 font-mono text-xs" dir="ltr" value={value} onChange={(e) => setValue(e.target.value)} />
            {editing.key === "search_weights" && <div className="text-xs text-slate-400 mt-2 leading-relaxed">أوزان المطابقة بصيغة JSON صالح.</div>}
            <div className="flex gap-2 mt-4"><button className="kh-btn kh-btn-outline text-xs" onClick={() => setEditing(null)}>إلغاء</button><button className="kh-btn kh-btn-teal text-xs" onClick={save} disabled={busy || !value}>{busy ? "جارٍ الحفظ..." : "حفظ"}</button></div>
          </div>
        </div>
      )}
      <Toast message={msg} />
    </AppShell>
  );
}