"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { PublicShell } from "@/components/shells";
import { Badge, ErrorNote, RatingStars, Spinner, STATUS_AR } from "@/components/ui";
import { api, EGP, fmtDate } from "@/lib/client";
import { useSession } from "@/components/session";
import { wageTypeAr } from "@/components/cards";

export default function WorkerDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useSession();
  const [w, setW] = useState<any>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api.get(`/workers/${id}`).then(setW).catch((e: any) => setError(e.message));
  }, [id]);

  if (error) return <PublicShell><ErrorNote message={error} /></PublicShell>;
  if (!w) return <PublicShell><Spinner /></PublicShell>;

  const canContact = user && user.user_type !== "WORKER";

  return (
    <PublicShell>
      <div className="max-w-4xl mx-auto px-4 py-10">
        <Link href="/workers" className="text-sm text-[#0d7d78] font-semibold">← عودة للبحث</Link>

        <div className="kh-card p-6 mt-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-2xl bg-[#e8eef5] grid place-items-center text-[1.5rem] font-extrabold kh-stat-value text-[#0e2035]">{w.full_name.slice(0, 1)}</div>
              <div>
                <h1 className="kh-section-title text-[1.3rem] md:text-[1.45rem]">{w.full_name}</h1>
                <div className="text-sm text-slate-500 mt-0.5">{w.headline || w.specialty}</div>
                <div className="mt-1"><RatingStars value={w.rating_avg} count={w.rating_count} /></div>
              </div>
            </div>
            <div className="flex flex-col items-end gap-2">
              {w.verified ? <Badge tone="green">ملف موثّق</Badge> : <Badge tone="slate">غير موثّق</Badge>}
              <Badge tone={w.availability === "AVAILABLE" ? "green" : "amber"}>{STATUS_AR[w.availability]}</Badge>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-6">
            <InfoCell label="التخصص" value={w.specialty} />
            <InfoCell label="الخبرة" value={`${w.experience_years} سنة`} />
            <InfoCell label="الأجر المتوقع" value={w.expected_wage != null ? `${EGP(w.expected_wage)} ${wageTypeAr(w.wage_type)}` : "بالتفاوض"} />
            <InfoCell label="الموقع" value={`${w.governorate || "—"}${w.city ? ` — ${w.city}` : ""}`} />
          </div>

          {w.bio && (
            <div className="mt-5">
              <h2 className="font-bold text-[#0e2035]">نبذة</h2>
              <p className="text-sm text-slate-600 leading-relaxed mt-1">{w.bio}</p>
            </div>
          )}

          {!!w.machine_types?.length && (
            <div className="mt-5">
              <h2 className="font-bold text-[#0e2035]">الماكينات والخبرة التقنية</h2>
              <div className="flex flex-wrap gap-1.5 mt-2">
                {w.machine_types.map((m: string) => <span key={m} className="text-xs bg-white/55 border border-[#0e2035]/12 rounded-md px-2 py-0.5 text-slate-600">{m}</span>)}
              </div>
            </div>
          )}

          {!!w.skills?.length && (
            <div className="mt-5">
              <h2 className="font-bold text-[#0e2035]">المهارات</h2>
              <div className="flex flex-wrap gap-1.5 mt-2">
                {w.skills.map((s: string) => <span key={s} className="text-xs bg-[#14a39d]/10 border border-[#14a39d]/25 rounded-md px-2 py-0.5 text-[#0d7d78] font-semibold">{s}</span>)}
              </div>
            </div>
          )}

          {!!w.portfolio?.length && (
            <div className="mt-5">
              <h2 className="font-bold text-[#0e2035]">أعمال سابقة</h2>
              <div className="grid sm:grid-cols-3 gap-3 mt-2">
                {w.portfolio.map((p: any) => {
                  const isLocal = typeof p.image_url === "string" && p.image_url.startsWith("/api/v1/images/");
                  return (
                    <div key={p.id} className="kh-card overflow-hidden">
                      {isLocal ? (
                        <a href={p.image_url} target="_blank" rel="noopener noreferrer" className="block h-28 bg-[#e8eef5] relative" title={p.title}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={p.image_url} alt={p.title} className="w-full h-full object-cover" loading="lazy" />
                        </a>
                      ) : (
                        <a href={p.image_url} target="_blank" rel="noopener noreferrer" className="block h-28 bg-[#e8eef5] grid place-items-center text-3xl">🧵</a>
                      )}
                      <div className="p-3">
                        <div className="text-sm font-bold text-[#0e2035]">{p.title}</div>
                        <div className="text-xs text-slate-400 line-clamp-2 mt-0.5">{p.description}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {!!w.experience?.length && (
            <div className="mt-5">
              <h2 className="font-bold text-[#0e2035]">خبرات مهنية</h2>
              <div className="grid gap-2 mt-2">
                {w.experience.map((e: any) => (
                  <div key={e.id} className="kh-card p-3 text-sm">
                    <span className="font-bold text-[#0e2035]">{e.position || "صنايعي"}</span> — <span className="text-slate-600">{e.org_name}</span>
                    <span className="text-slate-400 text-xs mr-2">· {e.years} سنة</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {!!w.reviews?.length && (
            <div className="mt-5">
              <h2 className="font-bold text-[#0e2035]">تقييمات من تعاملات مكتملة</h2>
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
            {canContact ? (
              <Link href={`/employer/messages?to=${w.user_id}`} className="kh-btn kh-btn-teal">بدء التواصل (وفق باقتك)</Link>
            ) : !user ? (
              <Link href="/auth/register" className="kh-btn kh-btn-primary">أنشئ حساب منشأة للتواصل</Link>
            ) : (
              <span className="text-sm text-slate-500">حسابات العمال تستقبل الرسائل من أصحاب العمل مباشرة.</span>
            )}
          </div>
        </div>
      </div>
    </PublicShell>
  );
}

function InfoCell({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-white/55 border border-white/70 rounded-[14px] p-3">
      <div className="text-xs text-slate-400 font-semibold">{label}</div>
      <div className="text-sm font-bold text-[#0e2035] mt-1">{value}</div>
    </div>
  );
}
