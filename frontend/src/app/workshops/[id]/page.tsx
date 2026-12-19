"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { PublicShell } from "@/components/shells";
import { Badge, ErrorNote, RatingStars, Spinner } from "@/components/ui";
import { api, fmtDate } from "@/lib/client";
import { useSession } from "@/components/session";
import { GalleryGrid } from "@/components/uploads";

export default function WorkshopDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useSession();
  const [w, setW] = useState<any>(null);
  const [error, setError] = useState("");
  const [gallery, setGallery] = useState<any[]>([]);

  useEffect(() => {
    api.get(`/workshops/${id}`).then((d: any) => setW(d.workshop)).catch((e: any) => setError(e.message));
    api.get(`/images?context=WORKSHOP_GALLERY&ref_id=${id}`).then((d: any) => setGallery(d.images || [])).catch(() => {});
  }, [id]);

  if (error) return <PublicShell><ErrorNote message={error} /></PublicShell>;
  if (!w) return <PublicShell><Spinner /></PublicShell>;

  const isWorkshopOwner = user && user.active_org_id && user.active_org_id === w.organization_id;

  return (
    <PublicShell>
      <div className="max-w-4xl mx-auto px-4 py-10">
        <Link href="/workshops" className="text-sm text-[#0d7d78] font-semibold">← عودة للورش</Link>

        <div className="kh-card p-6 mt-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="kh-section-title text-[1.3rem] md:text-[1.45rem]">{w.name}</h1>
              <div className="text-sm text-slate-500 mt-1">{w.governorate}{w.city ? ` — ${w.city}` : ""} {w.address ? `· ${w.address}` : ""}</div>
              <div className="mt-1"><RatingStars value={w.rating_avg} count={w.rating_count} /></div>
            </div>
            {w.accepting_orders ? <Badge tone="green">تستقبل طلبيات</Badge> : <Badge tone="slate">مغلقة حالياً</Badge>}
          </div>

          {w.about && <p className="text-sm text-slate-600 leading-relaxed mt-4">{w.about}</p>}

          {!!gallery.length && (
            <div className="mt-5">
              <h2 className="font-bold text-[#0e2035]">معرض أعمال الورشة</h2>
              <div className="mt-2">
                <GalleryGrid images={gallery} cols={4} />
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mt-5 text-center">
            <Metric value={w.machines_count} label="ماكينة" />
            <Metric value={w.workers_count} label="عامل ورشة" />
            <Metric value={new Intl.NumberFormat("ar-EG").format(w.capacity_per_day || 0)} label={w.capacity_unit || "قطعة/يوم"} />
            <Metric value={w.min_order_qty || "—"} label="أدنى كمية" />
            <Metric value={w.lead_time_days ? `${w.lead_time_days} يوم` : "—"} label="زمن التنفيذ" />
          </div>

          {!!w.machines?.length && (
            <div className="mt-5">
              <h2 className="font-bold text-[#0e2035]">الماكينات</h2>
              <div className="grid sm:grid-cols-2 gap-2 mt-2">
                {w.machines.map((m: any) => (
                  <div key={m.id} className="kh-card p-3 text-sm flex items-center justify-between">
                    <span className="font-semibold text-[#0e2035]">{m.machine_type}</span>
                    <span className="text-slate-500 text-xs">{m.brand || ""} · {m.count} ماكينة</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {!!w.specialties?.length && (
            <div className="mt-5">
              <h2 className="font-bold text-[#0e2035]">التخصصات</h2>
              <div className="flex flex-wrap gap-1.5 mt-2">
                {w.specialties.map((s: any) => <span key={s.id} className="text-xs bg-[#14a39d]/10 border border-[#14a39d]/25 rounded-md px-2 py-0.5 text-[#0d7d78] font-semibold">{s.name_ar}</span>)}
              </div>
            </div>
          )}

          {!!w.products?.length && (
            <div className="mt-5">
              <h2 className="font-bold text-[#0e2035]">المنتجات</h2>
              <div className="flex flex-wrap gap-1.5 mt-2">
                {w.products.map((p: any) => <Badge key={p.id} tone="navy">{p.product_type}</Badge>)}
              </div>
            </div>
          )}

          {!!w.capacity?.length && (
            <div className="mt-5">
              <h2 className="font-bold text-[#0e2035]">الطاقة الإنتاجية والأسعار</h2>
              <div className="kh-card overflow-x-auto mt-2">
                <table className="w-full text-sm">
                  <thead><tr className="bg-white/55 text-xs text-slate-600">
                    <th className="text-right px-3 py-2 font-semibold">المنتج</th>
                    <th className="text-right px-3 py-2 font-semibold">طاقة يومية</th>
                    <th className="text-right px-3 py-2 font-semibold">نطاق سعر الوحدة</th>
                  </tr></thead>
                  <tbody>
                    {w.capacity.map((c: any) => (
                      <tr key={c.id} className="border-t border-[#0e2035]/6">
                        <td className="px-3 py-2 font-semibold text-[#0e2035]">{c.product_type}</td>
                        <td className="px-3 py-2 text-slate-600" dir="ltr">{new Intl.NumberFormat("ar-EG").format(c.daily_capacity)}</td>
                        <td className="px-3 py-2 text-slate-600" dir="ltr">{c.unit_price_min || "—"} — {c.unit_price_max || "—"} ج.م</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {!!w.reviews?.length && (
            <div className="mt-5">
              <h2 className="font-bold text-[#0e2035]">تقييمات مصانع تعاملت معها</h2>
              <div className="grid gap-2 mt-2">
                {w.reviews.map((r: any, i: number) => (
                  <div key={i} className="kh-card p-3">
                    <div className="flex items-center justify-between">
                      <RatingStars value={r.overall} />
                      <span className="text-xs text-slate-400">{fmtDate(r.created_at)}</span>
                    </div>
                    {r.comment && <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">{r.comment}</p>}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="mt-6 flex flex-wrap gap-3">
            {isWorkshopOwner ? (
              <Link href="/employer/production" className="kh-btn kh-btn-primary">إدارة ملف الورشة وعروضك</Link>
            ) : user?.user_type === "EMPLOYER" || user?.user_type === "SERVICE_PROVIDER" ? (
              <Link href={`/employer/messages?to=${w.organization_id}`} className="kh-btn kh-btn-teal">مراسلة الورشة</Link>
            ) : (
              <Link href="/auth/register" className="kh-btn kh-btn-primary">أنشئ حساب مصنع للتعاقد مع الورش</Link>
            )}
          </div>
        </div>
      </div>
    </PublicShell>
  );
}

function Metric({ value, label }: { value: any; label: string }) {
  return (
    <div className="bg-white/55 border border-white/70 rounded-[14px] p-3">
      <div className="font-extrabold text-[#0e2035] text-lg">{value}</div>
      <div className="text-xs text-slate-400 mt-0.5">{label}</div>
    </div>
  );
}
