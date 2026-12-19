"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/shells";
import { PageHeader, STATUS_AR, StatusBadge, Money, Spinner, ErrorNote, Badge, Modal, Toast, RatingStars } from "@/components/ui";
import { api, fmtDate, fmtDateTime } from "@/lib/client";
import { useSession } from "@/components/session";

export default function EmployerOrderDetail() {
  const { id } = useParams<{ id: string }>();
  const { user, memberships, loading } = useSession();
  const [order, setOrder] = useState<any>(null);
  const [bids, setBids] = useState<any[]>([]);
  const [agreement, setAgreement] = useState<any>(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [review, setReview] = useState({ quality_score: 5, commitment_score: 5, communication_score: 5, skill_score: 5, respect_score: 5, comment: "" });
  const [deliveryQty, setDeliveryQty] = useState("");

  const activeOrg = memberships.find((m) => m.organization_id === user?.active_org_id);
  const isFactory = order && activeOrg && order.organization.id === activeOrg.organization_id;
  const isWorkshopSide = agreement && activeOrg && agreement.workshop_organization_id === activeOrg.organization_id;

  const load = useCallback(() => {
    api.get(`/production-orders/${id}`).then((d: any) => {
      setOrder(d.order);
      setBids(d.bids || []);
    }).catch((e: any) => setError(e.message));
    api.get(`/agreements/of-order/${id}`).then((d: any) => setAgreement(d.agreement)).catch(() => setAgreement(null));
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const action = async (path: string, body?: any, note?: string) => {
    setMsg(""); setBusy(true);
    try {
      await api.post(path, body);
      setMsg(note || "تم.");
      load();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (error) return <AppShell role="employer"><ErrorNote message={error} onRetry={load} /></AppShell>;
  if (loading || !order) return <AppShell role="employer"><Spinner /></AppShell>;

  return (
    <AppShell role="employer">
      <Link href="/employer/production" className="text-sm text-[#0d7d78] font-semibold">← كل الطلبيات</Link>
      <PageHeader
        title={order.product_type}
        subtitle={`${order.organization.name} · ${new Intl.NumberFormat("ar-EG").format(order.quantity)} قطعة${order.deadline ? ` · تسليم ${fmtDate(order.deadline)}` : ""}`}
        actions={<StatusBadge status={order.status} label={order.status_ar || STATUS_AR[order.status]} />}
      />
      {msg && <div className="kh-card p-3 mb-4 text-sm font-semibold text-[#0d7d78] bg-[#14a39d]/10">{msg}</div>}

      {/* المواصفات */}
      <div className="kh-card p-4 mb-4 grid gap-2 text-sm">
        {order.specs && <div><b className="text-[#0e2035]">المواصفات:</b> <span className="text-slate-600">{order.specs}</span></div>}
        {order.materials && <div><b className="text-[#0e2035]">الخامات:</b> <span className="text-slate-600">{order.materials}</span></div>}
        {order.quality_terms && <div><b className="text-[#0e2035]">شروط الجودة:</b> <span className="text-slate-600">{order.quality_terms}</span></div>}
        {order.target_price ? <div><b className="text-[#0e2035]">السعر المستهدف:</b> <Money value={order.target_price} /></div> : null}
      </div>

      {/* أزرار المصنع */}
      {isFactory && (
        <div className="flex flex-wrap gap-2 mb-4">
          {order.status === "DRAFT" && <button className="kh-btn kh-btn-teal text-xs" disabled={busy} onClick={() => action(`/production-orders/${id}/publish`, undefined, "نُشرت الطلبية للورش.")}>نشر للورش</button>}
          {order.status === "RECEIVING_OFFERS" && <button className="kh-btn kh-btn-primary text-xs" disabled={busy} onClick={() => action(`/production-orders/${id}/review-offers`, undefined, "بدأت المقارنة — راجع العروض ورسِّ الأنسب.")}>إغلاق العروض والمقارنة</button>}
          {!["COMPLETED", "CANCELLED"].includes(order.status) && <button className="kh-btn kh-btn-outline text-xs" disabled={busy} onClick={() => action(`/production-orders/${id}/cancel`, undefined, "أُلغيت الطلبية.")}>إلغاء</button>}
          {["DELIVERED", "QUALITY_REVIEW"].includes(order.status) && <button className="kh-btn kh-btn-teal text-xs" disabled={busy} onClick={() => action(`/production-orders/${id}/complete`, undefined, "اكتملت الطلبية — يمكن للطرفين التقييم الآن.")}>إكمال موثق</button>}
        </div>
      )}

      {/* العروض */}
      {isFactory && (
        <div className="kh-card p-4 mb-4">
          <h2 className="font-bold text-[#0e2035] mb-3">عروض الورش — للمقارنة والترسية</h2>
          {!bids.length ? <div className="text-sm text-slate-400 py-4 text-center">لا عروض بعد.</div> : (
            <div className="grid gap-3">
              {bids.map((b: any) => (
                <div key={b.id} className={`p-4 rounded-xl border-2 ${b.status === "ACCEPTED" ? "border-[#14a39d] bg-[#14a39d]/10" : "border-[#0e2035]/12"}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-[#0e2035]">{b.bidder_name}</div>
                    <StatusBadge status={b.status} label={STATUS_AR[b.status]} />
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mt-2 text-sm">
                    <div><span className="text-xs text-slate-400 block">سعر الوحدة</span><b><Money value={b.unit_price} /></b></div>
                    <div><span className="text-xs text-slate-400 block">الإجمالي</span><b className="text-[#0d7d78]"><Money value={b.total_price} /></b></div>
                    <div><span className="text-xs text-slate-400 block">المدة</span><b>{b.duration_days} يوم</b></div>
                    <div><span className="text-xs text-slate-400 block">الطاقة</span><b>{b.capacity_per_day ? new Intl.NumberFormat("ar-EG").format(b.capacity_per_day) : "—"}</b></div>
                  </div>
                  {b.conditions && <div className="text-xs text-slate-500 mt-1.5">شروط: {b.conditions}</div>}
                  {(order.status === "RECEIVING_OFFERS" || order.status === "REVIEWING_OFFERS") && b.status !== "REJECTED" && (
                    <button className="kh-btn kh-btn-teal text-xs mt-3" disabled={busy}
                      onClick={() => action(`/production-orders/${id}/award`, { bid_id: b.id }, "تمت الترسية — أُنشئت الاتفاقية ومراحل التنفيذ الافتراضية.")}>
                      ترسية لهذه الورشة
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* الاتفاقية ومراحل التنفيذ */}
      {agreement && (
        <div className="kh-card p-4 mb-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2 className="font-bold text-[#0e2035]">الاتفاقية ومراحل التنفيذ</h2>
            <div className="flex items-center gap-2">
              <StatusBadge status={agreement.status} label={STATUS_AR[agreement.status]} />
              {!agreement.signed_factory_at && isFactory && <button className="kh-btn kh-btn-outline text-xs" onClick={() => action(`/agreements/${agreement.id}/sign`)}>توقيع المصنع</button>}
              {!agreement.signed_workshop_at && isWorkshopSide && <button className="kh-btn kh-btn-outline text-xs" onClick={() => action(`/agreements/${agreement.id}/sign`)}>توقيع الورشة</button>}
              {agreement.signed_factory_at && agreement.signed_workshop_at && order.status === "AWARDED" && (
                <button className="kh-btn kh-btn-teal text-xs" onClick={() => action(`/production-orders/${id}/start-production`)}>بدء الإنتاج</button>
              )}
            </div>
          </div>
          <div className="text-xs text-slate-500 mb-3">
            توقيع المصنع: {agreement.signed_factory_at ? fmtDateTime(agreement.signed_factory_at) : "—"} · توقيع الورشة: {agreement.signed_workshop_at ? fmtDateTime(agreement.signed_workshop_at) : "—"} · قيمة الاتفاق: <Money value={agreement.total_price} /> (لا عمولة)
          </div>
          <div className="grid gap-2">
            {agreement.milestones?.map((m: any) => (
              <div key={m.id} className="p-3 rounded-lg bg-white/55 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-[#0e2035]">{m.seq}. {m.title}</div>
                  <div className="text-xs text-slate-400 mt-0.5">{m.description} · استحقاق {m.due_date || "—"}</div>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={m.status} label={STATUS_AR[m.status]} />
                  {isWorkshopSide && ["PENDING", "IN_PROGRESS"].includes(m.status) && (
                    <button className="kh-btn kh-btn-outline !py-1 !px-2.5 text-xs" disabled={busy}
                      onClick={() => action(`/agreements/${agreement.id}/milestones/${m.id}`, { status: m.status === "PENDING" ? "IN_PROGRESS" : "DONE" }, "حُدّثت المرحة.")}>
                      {m.status === "PENDING" ? "بدء" : "إنجاز"}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* التسليمات وفحص الجودة */}
          <div className="mt-4">
            <div className="flex items-center justify-between mb-2">
              <h3 className="font-bold text-sm text-[#0e2035]">التسليمات وفحص الجودة</h3>
              {isWorkshopSide && agreement.status === "ACTIVE" && (
                <div className="flex gap-2">
                  <input className="kh-input !w-28 text-xs" type="number" min="1" placeholder="كمية" value={deliveryQty} onChange={(e) => setDeliveryQty(e.target.value)} />
                  <button className="kh-btn kh-btn-teal text-xs" disabled={busy || !deliveryQty}
                    onClick={() => action(`/agreements/${agreement.id}/deliveries`, { quantity: Number(deliveryQty), notes: "تسليم دفعة" }, "سُجل التسليم — بانتظار فحص المصنع.")}>
                    تسجيل تسليم
                  </button>
                </div>
              )}
            </div>
            {!agreement.deliveries?.length ? (
              <div className="text-xs text-slate-400 py-3 text-center">لا تسليمات بعد.</div>
            ) : (
              <div className="grid gap-2">
                {agreement.deliveries.map((d: any) => (
                  <div key={d.id} className="p-3 rounded-lg border border-[#0e2035]/12 flex items-center justify-between gap-2 text-sm">
                    <div>
                      <b className="text-[#0e2035]">{new Intl.NumberFormat("ar-EG").format(d.quantity)} قطعة</b>
                      <span className="text-slate-400 text-xs"> · {fmtDateTime(d.delivered_at)}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={d.status} label={STATUS_AR[d.status]} />
                      {isFactory && d.status === "PENDING" && (
                        <>
                          <button className="kh-btn kh-btn-teal !py-1 !px-2.5 text-xs" onClick={() => action(`/agreements/${agreement.id}/deliveries/${d.id}`, { status: "APPROVED" }, "اعتُمد التسليم.")}>اعتماد</button>
                          <button className="kh-btn kh-btn-outline !py-1 !px-2.5 text-xs" onClick={() => action(`/agreements/${agreement.id}/deliveries/${d.id}`, { status: "REJECTED" }, "رُفض التسليم للمراجعة.")}>رفض</button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* التقييم بعد الاكتمال */}
          {agreement.status === "COMPLETED" && (
            <div className="mt-4 p-3 rounded-lg bg-[#14a39d]/10 border border-[#14a39d]/25 flex items-center justify-between gap-2">
              <span className="text-sm text-[#0d7d78] font-semibold">الاتفاقية مكتملة — التقييم متاح للطرفين.</span>
              <button className="kh-btn kh-btn-teal text-xs" onClick={() => setReviewOpen(true)}>تقييم الطرف الآخر</button>
            </div>
          )}
          {agreement.status === "DISPUTED" && (
            <div className="mt-4 p-3 rounded-lg bg-[#dc4545]/10 border border-[#dc4545]/25 text-[0.82rem] text-[#a32f2f] font-semibold">
              الاتفاقية في حالة نزاع — فتح الإشراف بلاغاً وسيراجع الأدلة.
            </div>
          )}
          {!isFactory && agreement.status === "ACTIVE" && (
            <button className="kh-btn kh-btn-outline text-xs mt-4" onClick={() => action(`/production-orders/${id}/dispute`, { reason: "نزاع على التنفيذ" }, "فُتح نزاع ووصل للإشراف.")}>فتح نزاع</button>
          )}
        </div>
      )}

      <Modal open={reviewOpen} onClose={() => setReviewOpen(false)} title="تقييم تعامل مكتمل">
        <div className="grid gap-3">
          {[
            ["quality_score", "جودة العمل"], ["commitment_score", "الالتزام"], ["communication_score", "التواصل"],
            ["skill_score", "المهارة"], ["respect_score", "احترام الاتفاق"],
          ].map(([k, label]) => (
            <div key={k} className="flex items-center justify-between">
              <span className="text-sm font-semibold text-[#0e2035]">{label}</span>
              <select className="kh-input !w-24" value={(review as any)[k]} onChange={(e) => setReview({ ...review, [k]: Number(e.target.value) })}>
                {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </div>
          ))}
          <div>
            <label className="kh-label">تعليق (اختياري)</label>
            <textarea className="kh-input min-h-20" value={review.comment} onChange={(e) => setReview({ ...review, comment: e.target.value })} />
          </div>
          <button className="kh-btn kh-btn-teal w-full" disabled={busy} onClick={async () => {
            setBusy(true);
            try {
              await api.post("/reviews", { agreement_id: agreement.id, ...review, comment: review.comment || null });
              setReviewOpen(false);
              setMsg("سُجل تقييمك على تعامل موثق مكتمل.");
            } catch (e: any) {
              setMsg(e.message);
            } finally {
              setBusy(false);
            }
          }}>إرسال التقييم</button>
          <div className="text-xs text-slate-400">التقييم متاح فقط بعد تعامل موثق ومكتمل — المعايير الخمسة وفق المواصفة 4.6.</div>
        </div>
      </Modal>
      <Toast message={msg} />
    </AppShell>
  );
}
