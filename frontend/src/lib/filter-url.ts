"use client";
// ====== مزامنة الفلاتر مع رابط الصفحة ======
// الفلاتر المطبقّة تُكتب في الرابط (replaceState — لا إقحام في سجل التنقل)
// فتصبح حالات البحث قابلة للمشاركة وتبقى بعد التحديث؛ وعند فتح رابط
// يحمل فلاتر (رابط مشارَك مثلاً) تُسترجع مرة واحدة عند التركيب وتُطبَّق.

import { useEffect, useRef } from "react";

/** اكتب الفلاتر غير الفارغة في رابط الصفحة (استبدال صامت للحال الحالية). */
export function filtersToUrl(params: Record<string, string | boolean | undefined | null>) {
  if (typeof window === "undefined") return;
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v === undefined || v === null || v === "" || v === false) return;
    p.set(k, v === true ? "1" : String(v));
  });
  const qs = p.toString();
  window.history.replaceState(null, "", window.location.pathname + (qs ? `?${qs}` : ""));
}

/**
 * استرجاع فلاتر الرابط عند أول تركيب (client فقط): إن كان الرابط يحمل
 * معاملات، نقرأها ونطبّقها على حالة الصفحة ثم نطلق البحث مرة واحدة.
 * (استعلام أول نظيف بلا فلاتر يبقى كما هو — لا أي طلب إضافي.)
 */
export function useUrlFilters(restore: () => void, search: () => void) {
  const restoreRef = useRef(restore);
  const searchRef = useRef(search);
  restoreRef.current = restore;
  searchRef.current = search;
  useEffect(() => {
    if (new URLSearchParams(window.location.search).toString() === "") return;
    restoreRef.current();
    searchRef.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // مرة واحدة عند التركيب — الاسترجاع لا يتكرر
}
