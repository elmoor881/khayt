"use client";
import { PublicShell } from "@/components/shells";
import { FactoryCard } from "@/components/cards";
import { ErrorNote, EmptyState, LoadMore, CardSkeleton, AnimatedCount } from "@/components/ui";
import { usePagedList } from "@/lib/use-paged";

export default function FactoriesPage() {
  const list = usePagedList<any>(
    (page) => `/factories?page=${page}`,
    (d) => d.organizations,
    [],
  );

  return (
    <PublicShell>
      <div className="max-w-6xl mx-auto px-4 py-10">
        <h1 className="kh-section-title text-[1.35rem]">المصانع والعلامات</h1>
        <p className="text-sm text-slate-500 mt-1">ملفات مصانع وعلامات الملابس على المنصة — الموثّق منها راجعت مستنداتها الإدارة.</p>
        {list.error && <ErrorNote message={list.error} onRetry={() => (list.items.length ? list.loadMore() : list.search())} />}
        {list.initial && <CardSkeleton count={9} cols="md:grid-cols-2 lg:grid-cols-3" />}
        {list.items.length > 0 && (
          <>
            <div className="text-sm text-slate-500 my-4"><AnimatedCount value={list.total} unit="منشأة" /></div>
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
              {list.items.map((o: any, i: number) => (
                <div key={o.id} className="kh-rise" style={{ "--d": Math.min(i, 12) } as React.CSSProperties}>
                  <FactoryCard org={o} />
                </div>
              ))}
            </div>
            <LoadMore shown={list.items.length} total={list.total} busy={list.busy && !list.initial} onClick={list.loadMore} />
          </>
        )}
        {list.items.length === 0 && !list.initial && !list.error && <EmptyState title="لا منشآت بعد" />}
      </div>
    </PublicShell>
  );
}
