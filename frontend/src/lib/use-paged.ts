"use client";
// ====== خط قوائم مُصفّح مشترك ======
// إلحاق النتائج عند «تحميل المزيد» بدل استبدالها، مع حماية من سباقات الطلبات
// (ردُّ صفحةٍ متأخرة عن طلب أحدث يُهمَل) وعدّاد موضعي (shown/total).
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";

export interface PagedList<T = any> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  busy: boolean;
  initial: boolean; // أول تحميلٍ لم يكتمل بعد (لا عناصر ولا خطأ)
  error: string;
  hasMore: boolean;
  loadMore: () => void;
  search: () => void; // إعادة بحث من الصفحة الأولى (زر البحث/إعادة المحاولة)
}

export function usePagedList<T = any>(
  path: (page: number) => string,
  extract: (data: any) => T[],
  deps: unknown[] = [],
): PagedList<T> {
  const [items, setItems] = useState<T[]>([]);
  const [meta, setMeta] = useState({ total: 0, page: 0, limit: 20 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [nonce, setNonce] = useState(0);

  // مراجع حية لأحدث نسخة من دوال البناء/الاستخراج (تتغير كل عرض)
  const pathRef = useRef(path);
  const extractRef = useRef(extract);
  pathRef.current = path;
  extractRef.current = extract;

  const reqId = useRef(0);

  const loadPage = useCallback(async (page: number, append: boolean) => {
    const my = ++reqId.current;
    setBusy(true);
    setError("");
    try {
      const d: any = await api.get(pathRef.current(page));
      if (my !== reqId.current) return; // وصل ردٌّ لطلبٍ أقدم — تجاهُل
      const list = (extractRef.current(d) ?? []) as T[];
      setItems((prev) => (append ? [...prev, ...list] : list));
      setMeta({ total: d?.total ?? 0, page: d?.page ?? page, limit: d?.limit ?? 20 });
    } catch (e: any) {
      if (my === reqId.current) setError(e?.message || "تعذر تحميل القائمة.");
    } finally {
      if (my === reqId.current) setBusy(false);
    }
  }, []);

  // تغيّر الفلاتر (deps) أو طلب بحث جديد (nonce) ⇒ إعادة من الصفحة الأولى
  useEffect(() => {
    setItems([]);
    setMeta({ total: 0, page: 0, limit: 20 });
    loadPage(1, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce]);

  const search = useCallback(() => setNonce((n) => n + 1), []);
  const hasMore = meta.page * meta.limit < meta.total && meta.total > 0;
  const loadMore = useCallback(() => {
    if (hasMore && !busy) loadPage(meta.page + 1, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasMore, busy, meta.page, loadPage]);

  return {
    items,
    total: meta.total,
    page: meta.page,
    limit: meta.limit,
    busy,
    initial: busy && items.length === 0 && !error,
    error,
    hasMore,
    loadMore,
    search,
  };
}
