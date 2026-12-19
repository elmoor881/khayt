"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { PublicShell } from "@/components/shells";
import { Badge, ErrorNote, Money, Spinner, STATUS_AR, StatusBadge, Modal, Toast } from "@/components/ui";
import { api, fmtDate, timeAgo } from "@/lib/client";
import { useSession } from "@/components/session";
import { GalleryGrid } from "@/components/uploads";

export default function ProductionOrderPage() {
  const { id } = useParams<{ id: string }>();
  const { user, loading } = useSession();
  const [d, setD] = useState<any>(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [bidOpen, setBidOpen] = useState(false);
  const [bid, setBid] = useState({ unit_price: "", total_price: "", duration_days: "", monthly_capacity: "", conditions: "", notes: "" });
  const [busy, setBusy] = useState(false);

  const load = () => api.get(`/production-orders/${id}`).then(setD).catch((e: any) => setError(e.message));
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const submitBid = async () => {
    setBusy(true); setMsg("");
    try {
      await api.post(`/production-orders/${id}/bids`, {
        unit_price: Number(bid.unit_price), total_price: Number(bid.total_price),
        duration_days: Number(bid.duration_days),
        monthly_capacity: bid.monthly_capacity ? Number(bid.monthly_capacity) : null,
        conditions: bid.conditions || null, notes: bid.notes || null,
      });
      setBidOpen(false);
      setMsg("تم تقديم عرضك — المصنع سيراجعه ويقارنه مع باقي العروض.");
      load();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (error) return <PublicShell><ErrorNote message={error} onRetry={load} /></PublicShell>;
  if (!d) return <PublicShell><Spinner /></PublicShell>;

  const o = d.order;
  const myOrg = user?.active_org_id;
  const isFactory = myOrg === o.organization.id;
  const canBid = user && myOrg && myOrg !== o.organization.id && ["RECEIVING_OFFERS", "PUBLISHED"].includes(o.status) && !loading;

  return (
    <PublicShell>
      <div className="max-w-4xl mx-auto px-4 py-10">
        <Link href="/production-orders" className="text-sm text-[#0d7d78] font-semibold">← عودة للطلبيات</Link>

        <div className="kh-card p-6 mt-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="kh-section-title text-[1.3rem] md:text-[1.45rem]">{o.product_type}</h1>
              <div className="text-sm text-slate-500 mt-1">{o.organization.name} · <span dir="ltr">{new Intl.NumberFormat("ar-EG").format(o.quantity)} قطعة</span></div>
            </div>
            <StatusBadge status={o.status} label={o.status_ar || STATUS_AR[o.status]} />
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-5">
            <Cell label="السعر المستهدف" value={o.target_price ? <Money value={o.target_price} /> : "بالتفاوض"} />
            <Cell label="موعد التسليم" value={o.deadline || "غير محدد"} />
            <Cell label="موقع التسليم" value={o.delivery_location || "—"} />
            <Cell label="الوقت المنشور" value={timeAgo(o.created_at as string)} />
          </div>

          {!!o.images?.length && (
            <div className="mt-5">
              <h2 className="font-bold text-[#0e2035]">صور التصميم والموديل</h2>
              <div className="mt-2">
                <GalleryGrid images={o.images} cols={4} />
              </div>
            </div>
          )}

          {o.design_url && !o.images?.length && (
            <a href={o.design_url} target="_blank" rel="noopener noreferrer" className="kh-btn kh-btn-outline text-xs mt-4">عرض صورة التصميم (رابط خارجي)</a>
          )}

          {o.specs && (
            <div className="mt-5">
              <h2 className="font-bold text-[#0e2035]">المواصفات الفنية</h2>
              <p className="text-sm text-slate-600 leading-relaxed mt-1 whitespace-pre-line">{o.specs}</p>
            </div>
          )}
          {o.materials && (
            <div className="mt-4">
              <h2 className="font-bold text-[#0e2035]">الخامات</h2>
              <p className="text-sm text-slate-600 leading-relaxed mt-1">{o.materials}</p>
            </div>
          )}
          {o.quality_terms && (
            <div className="mt-4">
              <h2 className="font-bold text-[#0e2035]">شروط الجودة</h2>
              <p className="text-sm text-slate-600 leading-relaxed mt-1">{o.quality_terms}</p>
            </div>
          )}
          {!!o.specs_list?.length && (
            <div className="mt-4 grid gap-1.5">
              {o.specs_list.map((s: any, i: number) => (
                <div key={i} className="text-sm text-slate-600 flex gap-2"><span className="text-[#0d7d78]">●</span><b className="text-[#0e2035]">{s.spec_key}:</b> {s.spec_value}</div>
              ))}
            </div>
          )}

          {canBid && (
            <div className="mt-6 flex flex-wrap gap-3">
              <button className="kh-btn kh-btn-teal" onClick={() => setBidOpen(true)}>تقديم عرض تنفيذ</button>
            </div>
          )}
          {isFactory && o.status === "RECEIVING_OFFERS" && (
            <div className="mt-6">
              <button className="kh-btn kh-btn-primary" onClick={async () => {
                await api.post(`/production-orders/${id}/review-offers`).then(load).catch((e: any) => setMsg(e.message));
              }}>إغلاق العروض وبدء المقارنة</button>
            </div>
          )}
        </div>

        {/* العروض */}
        {(!!d.bids?.length || isFactory) && (
          <div className="kh-card p-5 mt-4">
            <h2 className="kh-section-title text-[1.05rem]">عروض الورش {isFactory ? "— للمقارنة" : ""}</h2>
            {!d.bids?.length ? (
              <div className="text-sm text-slate-400 py-6 text-center">لا عروض بعد — الورش تُبلَّغ بالطلبيات الجديدة.</div>
            ) : (
              <div className="grid gap-3 mt-3">
                {d.bids.map((b: any) => (
                  <div key={b.id} className={`p-4 rounded-xl border-2 ${b.status === "ACCEPTED" ? "border-[#14a39d] bg-[#14a39d]/10" : "border-[#0e2035]/12"}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-[#0e2035]">{b.bidder_name}</div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {b.bidder_verification === "APPROVED" ? "موثّقة · " : ""}تقييم {b.bidder_rating?.toFixed?.(1) || b.bidder_rating || "—"} · طاقة {b.capacity_per_day ? new Intl.NumberFormat("ar-EG").format(b.capacity_per_day) : "—"} قطعة/يوم
                        </div>
                      </div>
                      <StatusBadge status={b.status} label={STATUS_AR[b.status]} />
                    </div>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mt-3 text-sm">
                      <div><span className="text-slate-400 text-xs block">سعر الوحدة</span><b className="text-[#0e2035]"><Money value={b.unit_price} /></b></div>
                      <div><span className="text-slate-400 text-xs block">الإجمالي</span><b className="text-[#0d7d78]"><Money value={b.total_price} /></b></div>
                      <div><span className="text-slate-400 text-xs block">مدة التنفيذ</span><b className="text-[#0e2035]">{b.duration_days} يوم</b></div>
                      <div><span className="text-slate-400 text-xs block">تاريخ العرض</span><b className="text-[#0e2035]">{fmtDate(b.created_at)}</b></div>
                    </div>
                    {b.conditions && <div className="text-xs text-slate-500 mt-2">شروط: {b.conditions}</div>}
                    {b.notes && <div className="text-xs text-slate-500 mt-1">ملاحظات: {b.notes}</div>}
                    {isFactory && b.status !== "REJECTED" && o.status === "REVIEWING_OFFERS" && (
                      <button className="kh-btn kh-btn-teal text-xs mt-3"
                        onClick={async () => {
                          await api.post(`/production-orders/${id}/award`, { bid_id: b.id }).then(() => { setMsg("تمت الترسية — راجع الاتفاقية ومراحل التنفيذ."); load(); }).catch((e: any) => setMsg(e.message));
                        }}>
                        ترسية العرض لهذه الورشة
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <Modal open={bidOpen} onClose={() => setBidOpen(false)} title="تقديم عرض تنفيذ">
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="kh-label">سعر الوحدة (ج.م)</label>
              <input className="kh-input" type="number" min="0.01" step="0.01" value={bid.unit_price} onChange={(e) => setBid({ ...bid, unit_price: e.target.value })} />
            </div>
            <div>
              <label className="kh-label">السعر الإجمالي (ج.م)</label>
              <input className="kh-input" type="number" min="0.01" step="0.01" value={bid.total_price} onChange={(e) => setBid({ ...bid, total_price: e.target.value })} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="kh-label">مدة التنفيذ (أيام)</label>
              <input className="kh-input" type="number" min="1" value={bid.duration_days} onChange={(e) => setBid({ ...bid, duration_days: e.target.value })} />
            </div>
            <div>
              <label className="kh-label">الطاقة الشهرية (قطعة — اختياري)</label>
              <input className="kh-input" type="number" min="0" value={bid.monthly_capacity} onChange={(e) => setBid({ ...bid, monthly_capacity: e.target.value })} />
            </div>
          </div>
          <div>
            <label className="kh-label">الشروط (اختياري)</label>
            <input className="kh-input" value={bid.conditions} onChange={(e) => setBid({ ...bid, conditions: e.target.value })} placeholder="مثال: دفعة مقدمة 30% — فحص قبل الرحيل" />
          </div>
          <div>
            <label className="kh-label">ملاحظات (اختياري)</label>
            <textarea className="kh-input min-h-20" value={bid.notes} onChange={(e) => setBid({ ...bid, notes: e.target.value })} />
          </div>
          {msg && <div className="text-sm text-[#dc4545] font-semibold">{msg}</div>}
          <button className="kh-btn kh-btn-teal w-full" onClick={submitBid} disabled={busy}>{busy ? "جارٍ التقديم..." : "تقديم العرض"}</button>
          <div className="text-xs text-slate-400 leading-relaxed">تذكير: لا تخصم KHAYT أي نسبة من قيمة الاتفاق بينكم وبين المصنع.</div>
        </div>
      </Modal>
      {msg && !bidOpen && <Toast message={msg} />}
    </PublicShell>
  );
}

function Cell({ label, value }: { label: string; value: any }) {
  return (
    <div className="bg-white/55 border border-white/70 rounded-[14px] p-3">
      <div className="text-xs text-slate-400 font-semibold">{label}</div>
      <div className="text-sm font-bold text-[#0e2035] mt-1">{value}</div>
    </div>
  );
}
