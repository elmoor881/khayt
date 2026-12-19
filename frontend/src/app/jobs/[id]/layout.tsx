import type { Metadata } from "next";
import { headers } from "next/headers";

export const metadata: Metadata = {
  title: "تفاصيل الوظيفة",
  description: "تفاصيل وظيفة في صناعة الملابس: المتطلبات والأجر ونوع الدوام وطريقة التقديم — على منصة خيط.",
};

// ====== JSON-LD (schema.org JobPosting) — يستخرج الوظيفة من نفس API الأصل ======
// الـlayout خادمي بينما الصفحة client — الحقن هنا يوصل البيانات المنظمة للمحركات دون تغيير الصفحة.
async function origin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host") || "khayt-frontend.onrender.com";
  const proto = h.get("x-forwarded-proto") || (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}`;
}

const EMPLOYMENT_SCHEMA: Record<string, string> = {
  FULL_TIME: "FULL_TIME", PART_TIME: "PART_TIME", TEMPORARY: "TEMPORARY", SEASONAL: "SEASONAL",
  DAILY: "CONTRACTOR", PIECE: "CONTRACTOR",
};

const SALARY_UNIT: Record<string, string> = {
  FULL_TIME: "MONTH", PART_TIME: "MONTH", DAILY: "DAY",
};

async function getJob(id: string): Promise<any | null> {
  const base = await origin();
  try {
    const res = await fetch(`${base}/api/v1/jobs/${id}`, { cache: "no-store" });
    if (!res.ok) return null;
    const d = await res.json();
    return d?.job ?? null;
  } catch {
    return null;
  }
}

export default async function JobLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const job = await getJob(id);

  const ld =
    job && job.status === "PUBLISHED"
      ? {
          "@context": "https://schema.org",
          "@type": "JobPosting",
          title: job.title,
          description: [
            job.conditions ? `شروط العمل: ${job.conditions}` : null,
            job.skills?.length ? `المهارات المطلوبة: ${job.skills.join("، ")}` : null,
            Array.isArray(job.requirements) && job.requirements.length
              ? `المتطلبات: ${job.requirements.join("، ")}`
              : null,
            job.experience_required > 0 ? `الخبرة المطلوبة: ${job.experience_required} سنوات فأكثر` : null,
            job.headcount > 1 ? `عدد المطلوب: ${job.headcount}` : null,
          ]
            .filter(Boolean)
            .join("\n"),
          employmentType: EMPLOYMENT_SCHEMA[job.employment_type] || job.employment_type,
          datePosted: job.created_at || undefined,
          ...(job.start_date ? { validThrough: job.start_date } : {}),
          hiringOrganization: {
            "@type": "Organization",
            name: job.organization?.name,
          },
          jobLocation: {
            "@type": "Place",
            address: {
              "@type": "PostalAddress",
              addressCountry: "EG",
              ...(job.location?.governorate ? { addressRegion: job.location.governorate } : {}),
              ...(job.location?.city ? { addressLocality: job.location.city } : {}),
            },
          },
          ...(job.wage != null && SALARY_UNIT[job.wage_type]
            ? {
                baseSalary: {
                  "@type": "MonetaryAmount",
                  currency: "EGP",
                  value: { "@type": "QuantitativeValue", value: job.wage, unitText: SALARY_UNIT[job.wage_type] },
                },
              }
            : {}),
        }
      : null;

  return (
    <>
      {ld && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld) }} />}
      {children}
    </>
  );
}
