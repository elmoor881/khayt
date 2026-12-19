"use client";
// ====== بطاقات الكيانات للصفحات العامة ======
import Link from "next/link";
import { Badge, RatingStars, STATUS_AR, StatusBadge, Money } from "./ui";
import { EGP, timeAgo, fmtDate } from "@/lib/client";

export function JobCard({ job }: { job: any }) {
  return (
    <Link href={`/jobs/${job.id}`} className="kh-card kh-card-hover p-4 block min-w-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-extrabold text-[#0e2035] truncate text-[0.92rem]">{job.title}</div>
          <div className="text-[0.78rem] text-slate-500 mt-1 flex items-center gap-1.5">
            {job.organization.name}
            {job.organization.verification_status === "APPROVED" && <span className="text-[#14a39d] text-[0.68rem] font-bold">✓ موثّق</span>}
          </div>
        </div>
        <StatusBadge status={job.status} label={STATUS_AR[job.status]} />
      </div>
      <div className="flex flex-wrap gap-1.5 mt-3">
        <Badge tone="navy">{job.employment_type_ar || job.employment_type}</Badge>
        {job.location.governorate && <Badge tone="slate">{job.location.governorate}{job.location.city ? ` — ${job.location.city}` : ""}</Badge>}
        {job.experience_required > 0 && <Badge tone="slate">{job.experience_required}+ سنوات خبرة</Badge>}
        {job.headcount > 1 && <Badge tone="teal">{job.headcount} مطلوب</Badge>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 mt-3.5 pt-3 border-t border-[#0e2035]/7 text-[0.82rem]">
        <span className="font-extrabold text-[#0d7d78] flex items-baseline flex-wrap gap-x-1.5 min-w-0">
          {job.wage != null ? <Money value={job.wage} /> : <span>السعر بالتفاوض</span>}
          <span className="text-slate-400 font-normal text-[0.68rem]">{wageTypeAr(job.wage_type)}</span>
        </span>
        <span className="text-[0.7rem] text-slate-500">{job.applications_count} تقديم · {timeAgo(job.created_at as string)}</span>
      </div>
    </Link>
  );
}

export function wageTypeAr(t: string | null): string {
  const map: Record<string, string> = {
    FULL_TIME: "شهري", PART_TIME: "للجزئي", DAILY: "يومي", PIECE: "للقطعة", TEMPORARY: "لمدة محددة", SEASONAL: "موسمي",
  };
  return t ? map[t] || t : "";
}

export function WorkerCard({ worker, score }: { worker: any; score?: number }) {
  return (
    <div className="kh-card kh-card-hover p-4 min-w-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex items-center gap-2.5">
          <span className="w-9 h-9 rounded-[12px] grid place-items-center text-white text-[0.82rem] font-extrabold shrink-0 shadow-[0_4px_12px_rgba(14,32,53,0.22)]" style={{ background: "var(--khayt-gradient)" }}>{(worker.full_name || "؟").trim()[0]}</span>
          <div className="min-w-0">
            <Link href={`/workers/${worker.user_id}`} className="font-extrabold text-[#0e2035] hover:text-[#0d7d78] truncate block text-[0.92rem]">{worker.full_name}</Link>
            <div className="text-[0.78rem] text-slate-500 truncate">{worker.headline || worker.specialty}</div>
          </div>
        </div>
        {score !== undefined && <Badge tone="teal">مطابقة {score}</Badge>}
      </div>
      <div className="flex flex-wrap gap-1.5 mt-3">
        <Badge tone="navy">{worker.specialty}</Badge>
        {worker.verified ? <Badge tone="green">موثّق</Badge> : null}
        <Badge tone={worker.availability === "AVAILABLE" ? "green" : worker.availability === "BUSY" ? "amber" : "slate"}>
          {STATUS_AR[worker.availability] || worker.availability}
        </Badge>
        <Badge tone="slate">{worker.experience_years} سنة خبرة</Badge>
      </div>
      <div className="flex flex-wrap gap-1.5 mt-2">
        {worker.skills.slice(0, 5).map((s: string) => (
          <span key={s} className="text-[0.68rem] bg-white/60 border border-[#0e2035]/8 rounded-md px-2 py-0.5 text-slate-600">{s}</span>
        ))}
      </div>
      <div className="flex items-center justify-between mt-3 text-[0.82rem]">
        <RatingStars value={worker.rating_avg} count={worker.rating_count} />
        <span className="text-slate-500 text-[0.72rem]">{worker.governorate || "—"}{worker.city ? ` — ${worker.city}` : ""}</span>
      </div>
      {worker.expected_wage != null && (
        <div className="mt-2 text-[0.82rem] font-bold text-[#0d7d78]">متوقع: <Money value={worker.expected_wage} /> <span className="text-[0.68rem] text-slate-400 font-normal">{wageTypeAr(worker.wage_type)}</span></div>
      )}
      <div className="mt-3.5 pt-3 border-t border-[#0e2035]/7 flex gap-2">
        <Link href={`/workers/${worker.user_id}`} className="kh-btn kh-btn-outline !text-[0.72rem] flex-1">عرض الملف</Link>
        <ContactWorkerButton workerId={worker.user_id} />
      </div>
    </div>
  );
}

export function ContactWorkerButton({ workerId }: { workerId: string }) {
  return (
    <Link href={`/employer/messages?to=${workerId}`} className="kh-btn kh-btn-teal !text-[0.72rem] flex-1">تواصل</Link>
  );
}

export function WorkshopCard({ w }: { w: any }) {
  return (
    <Link href={`/workshops/${w.id}`} className="kh-card kh-card-hover p-4 block min-w-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-extrabold text-[#0e2035] truncate text-[0.92rem]">{w.name}</div>
          <div className="text-[0.72rem] text-slate-500 mt-0.5">{w.governorate}{w.city ? ` — ${w.city}` : ""}</div>
        </div>
        {w.accepting_orders ? <Badge tone="green">تستقبل طلبيات</Badge> : <Badge tone="slate">مغلقة حالياً</Badge>}
      </div>
      {w.about && <p className="text-[0.8rem] text-slate-500 mt-2 kh-truncate-2">{w.about}</p>}
      <div className="grid grid-cols-3 gap-2 mt-3 text-center text-[0.68rem]">
        <div className="bg-white/55 border border-white/60 rounded-[11px] py-2">
          <div className="kh-stat-value font-extrabold text-[#0e2035] text-[0.95rem]">{w.machines_count}</div>
          <div className="text-slate-400">ماكينة</div>
        </div>
        <div className="bg-white/55 border border-white/60 rounded-[11px] py-2">
          <div className="kh-stat-value font-extrabold text-[#0e2035] text-[0.95rem]">{new Intl.NumberFormat("ar-EG").format(w.capacity_per_day || 0)}</div>
          <div className="text-slate-400">قطعة/يوم</div>
        </div>
        <div className="bg-white/55 border border-white/60 rounded-[11px] py-2">
          <div className="kh-stat-value font-extrabold text-[#0e2035] text-[0.95rem]">{w.workers_count}</div>
          <div className="text-slate-400">عامل ورشة</div>
        </div>
      </div>
      {w.specialties && (
        <div className="flex flex-wrap gap-1.5 mt-3">
          {w.specialties.split(",").slice(0, 4).map((s: string) => (
            <span key={s} className="text-[0.68rem] bg-[#14a39d]/10 border border-[#14a39d]/22 rounded-md px-2 py-0.5 text-[#0d7d78] font-semibold">{s.trim()}</span>
          ))}
        </div>
      )}
      <div className="flex items-center justify-between mt-3">
        <RatingStars value={w.rating_avg} count={w.rating_count} />
        {w.min_order_qty ? <span className="text-[0.7rem] text-slate-500">أدنى كمية: {w.min_order_qty}</span> : null}
      </div>
    </Link>
  );
}

export function ProductionOrderCard({ order }: { order: any }) {
  return (
    <Link href={`/production-orders/${order.id}`} className="kh-card kh-card-hover p-4 block min-w-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-extrabold text-[#0e2035] truncate text-[0.92rem]">{order.product_type}</div>
          <div className="text-[0.78rem] text-slate-500 mt-1">{order.organization.name} · {new Intl.NumberFormat("ar-EG").format(order.quantity)} قطعة</div>
        </div>
        <StatusBadge status={order.status} label={order.status_ar || STATUS_AR[order.status]} />
      </div>
      <div className="flex flex-wrap gap-1.5 mt-3">
        {order.deadline && <Badge tone="amber">التسليم: {fmtDate(order.deadline)}</Badge>}
        {order.bids_count !== undefined && <Badge tone="navy">{order.bids_count} عرض</Badge>}
        {order.location.governorate && <Badge tone="slate">{order.location.governorate}</Badge>}
      </div>
      <div className="flex items-center justify-between mt-3.5 pt-3 border-t border-[#0e2035]/7 text-[0.82rem]">
        <span className="text-slate-600">سعر مستهدف: <b className="text-[#0d7d78]">{order.target_price ? <Money value={order.target_price} /> : "بالتفاوض"}</b></span>
        <span className="text-[0.7rem] text-slate-400">{timeAgo(order.created_at as string)}</span>
      </div>
    </Link>
  );
}

export function FactoryCard({ org }: { org: any }) {
  return (
    <div className="kh-card kh-card-hover p-4 min-w-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-extrabold text-[#0e2035] truncate text-[0.92rem]">{org.name}</div>
          <div className="text-[0.72rem] text-slate-500 mt-0.5">{org.org_type === "FACTORY" ? "مصنع" : "علامة تجارية"} · {org.governorate || "—"}{org.city ? ` — ${org.city}` : ""}</div>
        </div>
        {org.verification_status === "APPROVED" ? <Badge tone="green">موثّق</Badge> : <Badge tone="slate">قيد التوثيق</Badge>}
      </div>
      {org.description && <p className="text-[0.8rem] text-slate-500 mt-2 kh-truncate-2">{org.description}</p>}
      <div className="flex items-center justify-between mt-3.5 pt-3 border-t border-[#0e2035]/7">
        <RatingStars value={org.rating_avg} count={org.rating_count} />
        <Badge tone="navy">{org.profile_level === "ADVANCED" ? "ملف متقدم" : org.profile_level === "PROFESSIONAL" ? "ملف احترافي" : "ملف أساسي"}</Badge>
      </div>
    </div>
  );
}

export function ServiceCard({ s }: { s: any }) {
  const TYPES: Record<string, string> = {
    PATTERN: "باترون", CUTTING: "قص", EMBROIDERY: "تطريز", FINISHING: "تشطيب",
    MAINTENANCE: "صيانة ماكينات", SAMPLING: "تصنيع عينات", TECHNICAL: "خدمة فنية", OTHER: "أخرى",
  };
  return (
    <div className="kh-card kh-card-hover p-4 min-w-0">
      <div className="flex items-center gap-2">
        <Badge tone="teal">{TYPES[s.service_type] || s.service_type}</Badge>
        <span className="text-[0.7rem] text-slate-400">{s.org_name} · {s.governorate || ""}</span>
      </div>
      <div className="font-extrabold text-[#0e2035] mt-2 text-[0.92rem]">{s.title}</div>
      {s.description && <p className="text-[0.8rem] text-slate-500 mt-1">{s.description}</p>}
      <div className="flex items-center justify-between mt-3 text-[0.82rem]">
        <span className="text-[#0d7d78] font-bold">من <Money value={s.price_from} /> / {s.unit}</span>
        {s.delivery_days && <span className="text-[0.7rem] text-slate-500">تنفيذ خلال {s.delivery_days} يوم</span>}
      </div>
    </div>
  );
}
