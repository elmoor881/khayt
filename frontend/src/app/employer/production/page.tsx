"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/shells";
import { PageHeader, STATUS_AR, StatusBadge, Badge, Money, Spinner, Modal, Toast, RatingStars } from "@/components/ui";
import { api, EGP, fmtDate } from "@/lib/client";
import { useSession } from "@/components/session";
import { GalleryGrid, ImageUploader, UploadedImageMeta } from "@/components/uploads";

export default function EmployerProduction() {
  const { user, memberships, loading } = useSession();
  const [orders, setOrders] = useState<any[] | null>(null);
  const [myBids, setMyBids] = useState<any[] | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [reviewFor, setReviewFor] = useState<any>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [govs, setGovs] = useState<any[]>([]);
  const [form, setForm] = useState<any>({
    product_type: "", quantity: "", target_price: "", deadline: "", delivery_location: "",
    specs: "", materials: "", quality_terms: "", publish: true,
  });
  const [designImages, setDesignImages] = useState<UploadedImageMeta[]>([]);

  const activeOrg = memberships.find((m) => m.organization_id === user?.active_org_id);
  const isWorkshop = activeOrg?.org_type === "WORKSHOP";

  const load = useCallback(() => {
    if (!user?.active_org_id) return;
    if (isWorkshop) {
      api.get("/workshop/bids").then((d: any) => setMyBids(d.bids)).catch(() => setMyBids([]));
      api.get("/agreements/mine").then((d: any) => setOrders(
        (d.agreements || []).map((a: any) => ({
          id: a.order_id, product_type: a.product_type, quantity: a.quantity,
          target_price: null, deadline: a.deadline, bids_count: null,
          status: a.order_status, status_ar: undefined, organization: { name: a.factory_name },
        }))
      )).catch(() => setOrders([]));
    } else {
      api.get("/production-orders?mine=1&status=ALL").then((d: any) => setOrders(d.orders)).catch(() => setOrders([]));
    }
  }, [user?.active_org_id, isWorkshop]);

  useEffect(() => {
    load();
    api.get("/governorates").then((d: any) => setGovs(d.governorates)).catch(() => {});
  }, [load]);

  const createOrder = async () => {
    setBusy(true); setMsg("");
    try {
      const d = await api.post("/production-orders", {
        product_type: form.product_type,
        quantity: Number(form.quantity),
        target_price: form.target_price ? Number(form.target_price) : null,
        deadline: form.deadline || null,
        delivery_location: form.delivery_location || null,
        specs: form.specs || null,
        materials: form.materials || null,
        quality_terms: form.quality_terms || null,
        publish: form.publish,
        image_ids: designImages.map((im) => im.id),
      });
      setCreateOpen(false);
      setForm({ ...form, product_type: "", quantity: "", specs: "", materials: "" });
      setDesignImages([]);
      setMsg("نُشرت الطلبية — الورش ستبدأ بتقديم عروضها.");
      load();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <AppShell role="employer"><Spinner /></AppShell>;
  if (!user?.active_org_id) {
    return <AppShell role="employer"><PageHeader title="طلبيات الإنتاج" /><div className="kh-card p-4 text-sm text-slate-500">أنشئ منشأتك أولاً من لوحة التحكم.</div></AppShell>;
  }

  return (
    <AppShell role="employer">
      <PageHeader
        title={isWorkshop ? "عروضي واتفاقيات الورشة" : "طلبيات إنتاج المنشأة"}
        subtitle={isWorkshop
          ? "عروض أسعارك على طلبيات المصانع، واتفاقياتك الجارية ومراحل التنفيذ والتسليم."
          : "انشر طلبية، قارن عروض الورش، ترسّ الأنسب، وتابع التنفيذ حتى التسليم والاكتمال."}
        actions={!isWorkshop && <button className="kh-btn kh-btn-teal text-xs" onClick={() => setCreateOpen(true)}>طلبية جديدة</button>}
      />
      {msg && <div className="kh-card p-3 mb-4 text-sm font-semibold text-[#0d7d78] bg-[#14a39d]/10">{msg}</div>}

      {isWorkshop && (
        <div className="mb-5">
          <h2 className="font-bold text-[#0e2035] mb-2">عروضي المقدَّمة</h2>
          {!myBids ? <Spinner /> : !myBids.length ? (
            <div className="kh-card p-4 text-sm text-slate-400 text-center">لم تقدم عروضاً بعد — <Link href="/production-orders" className="text-[#0d7d78] font-bold">تصفح الطلبيات المفتوحة</Link></div>
          ) : (
            <div className="grid gap-2">
              {myBids.map((b: any) => (
                <div key={b.id} className="kh-card p-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <Link href={`/production-orders/${b.order_id}`} className="font-bold text-sm text-[#0e2035] hover:text-[#0d7d78] truncate">{b.product_type} × {new Intl.NumberFormat("ar-EG").format(b.quantity)}</Link>
                    <div className="text-xs text-slate-400 mt-0.5">{b.factory_name} · عرضك: <Money value={b.total_price} /> / {b.duration_days} يوم</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={b.status} label={STATUS_AR[b.status]} />
                    <StatusBadge status={b.order_status} label={STATUS_AR[b.order_status]} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <h2 className="font-bold text-[#0e2035] mb-2">{isWorkshop ? "الطلبيات المرتبطة بورشتك" : "طلبياتي"}</h2>
      {!orders ? <Spinner /> : !orders.length ? (
        <div className="kh-card p-6 text-sm text-slate-400 text-center">
          {isWorkshop ? "لا طلبيات مرتبطة بعد." : "لم تنشر طلبيات بعد — انشر أول طلبية وستصلك عروض الورش."}
        </div>
      ) : (
        <div className="grid gap-3">
          {orders.map((o: any) => (
            <div key={o.id} className="kh-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <Link href={`/employer/production/${o.id}`} className="font-bold text-[#0e2035] hover:text-[#0d7d78]">{o.product_type}</Link>
                  <div className="text-xs text-slate-500 mt-1">
                    <span dir="ltr">{new Intl.NumberFormat("ar-EG").format(o.quantity)} قطعة</span>
                    {o.target_price ? <> · هدف <Money value={o.target_price} /></> : null}
                    {o.deadline ? ` · تسليم ${fmtDate(o.deadline)}` : ""}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {o.bids_count !== undefined && o.bids_count !== null ? <Badge tone="navy">{o.bids_count} عرض</Badge> : null}
                  <StatusBadge status={o.status} label={o.status_ar || STATUS_AR[o.status]} />
                </div>
              </div>
              <div className="flex gap-2 mt-3">
                <Link href={`/employer/production/${o.id}`} className="kh-btn kh-btn-outline text-xs">إدارة الطلبية</Link>
                <Link href={`/production-orders/${o.id}`} className="kh-btn kh-btn-outline text-xs">العرض العام</Link>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="طلبية إنتاج جديدة" wide>
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-3">
            <div><label className="kh-label">نوع المنتج *</label><input className="kh-input" value={form.product_type} onChange={(e) => setForm({ ...form, product_type: e.target.value })} placeholder="مثال: تيشيرت قطن 100% قصة رجالي" /></div>
            <div><label className="kh-label">الكمية (قطعة) *</label><input className="kh-input" type="number" min="1" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} /></div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div><label className="kh-label">السعر المستهدف</label><input className="kh-input" type="number" min="0" value={form.target_price} onChange={(e) => setForm({ ...form, target_price: e.target.value })} /></div>
            <div><label className="kh-label">موعد التسليم</label><input className="kh-input" type="date" value={form.deadline} onChange={(e) => setForm({ ...form, deadline: e.target.value })} /></div>
            <div><label className="kh-label">موقع التسليم</label><input className="kh-input" value={form.delivery_location} onChange={(e) => setForm({ ...form, delivery_location: e.target.value })} /></div>
          </div>
          <div><label className="kh-label">المواصفات الفنية *</label><textarea className="kh-input min-h-24" value={form.specs} onChange={(e) => setForm({ ...form, specs: e.target.value })} placeholder="قماش، جرامية، قصّة، مقاسات، خياطة متشابكة، تغليف..." /></div>
          <div><label className="kh-label">الخامات</label><textarea className="kh-input min-h-16" value={form.materials} onChange={(e) => setForm({ ...form, materials: e.target.value })} /></div>
          <div><label className="kh-label">شروط الجودة</label><textarea className="kh-input min-h-16" value={form.quality_terms} onChange={(e) => setForm({ ...form, quality_terms: e.target.value })} placeholder="فحص عشوائي %، مطابقة مقاسات..." /></div>
          <div>
            <label className="kh-label">صور التصميم والموديل</label>
            <ImageUploader
              context="PRODUCTION_ORDER"
              onUploaded={(im) => setDesignImages((prev) => [...prev, im])}
              label="اسحب صور التصميم هنا أو اضغط للاختيار"
              hint="تصميمات، موديل مرجعي، باترون، تغليف — حتى 8 صور"
              compact
            />
            {!!designImages.length && (
              <div className="mt-3">
                <GalleryGrid
                  images={designImages}
                  onDelete={(id) => setDesignImages((prev) => prev.filter((im) => im.id !== id))}
                  cols={4}
                />
              </div>
            )}
          </div>
          <label className="flex items-center gap-2 text-sm font-semibold text-[#0e2035]">
            <input type="checkbox" checked={form.publish} onChange={(e) => setForm({ ...form, publish: e.target.checked })} className="w-4 h-4 accent-[#14a39d]" />
            نشر مباشر (بدون نشر: مسودة)
          </label>
          {msg && <div className="text-sm text-[#dc4545] font-semibold">{msg}</div>}
          <button className="kh-btn kh-btn-teal w-full" onClick={createOrder} disabled={busy || !form.product_type || !form.quantity}>{busy ? "جارٍ النشر..." : "نشر الطلبية"}</button>
        </div>
      </Modal>
      <Toast message={msg.includes("نُشرت") ? msg : ""} />
    </AppShell>
  );
}
