"use client";
import { useEffect, useState } from "react";
import { PublicShell } from "@/components/shells";
import { FactoryCard } from "@/components/cards";
import { Spinner, ErrorNote, EmptyState } from "@/components/ui";
import { api } from "@/lib/client";

export default function FactoriesPage() {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api.get("/factories").then(setData).catch((e: any) => setError(e.message));
  }, []);

  return (
    <PublicShell>
      <div className="max-w-6xl mx-auto px-4 py-10">
        <h1 className="text-2xl font-extrabold text-[#10243a]">المصانع والعلامات</h1>
        <p className="text-sm text-slate-500 mt-1">ملفات مصانع وعلامات الملابس على المنصة — الموثّق منها راجعت مستنداتها الإدارة.</p>
        {error && <ErrorNote message={error} onRetry={() => location.reload()} />}
        {!data && !error && <Spinner />}
        {data && (
          <>
            <div className="text-sm text-slate-500 my-4">{new Intl.NumberFormat("ar-EG").format(data.total)} منشأة</div>
            {!data.organizations.length ? <EmptyState title="لا منشآت بعد" /> : (
              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
                {data.organizations.map((o: any) => <FactoryCard key={o.id} org={o} />)}
              </div>
            )}
          </>
        )}
      </div>
    </PublicShell>
  );
}
