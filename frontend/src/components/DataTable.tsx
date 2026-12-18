"use client";
// ====== جدول بيانات عام + بحث ======
import { ReactNode, useMemo, useState } from "react";
import { Spinner, EmptyState } from "./ui";

export interface Column<T> {
  key: string;
  header: string;
  render: (row: any) => ReactNode;
  className?: string;
}

export function DataTable<T extends { id?: string }>({
  rows, columns, loading, emptyTitle, emptyHint, searchable, searchKeys, onRowClick, footer,
}: {
  rows: T[];
  columns: Column<T>[];
  loading?: boolean;
  emptyTitle?: string;
  emptyHint?: string;
  searchable?: boolean;
  searchKeys?: string[];
  onRowClick?: (row: T) => void;
  footer?: ReactNode;
}) {
  const [q, setQ] = useState("");
  const filtered = useMemo(() => {
    if (!q.trim() || !searchKeys) return rows;
    const needle = q.trim();
    return rows.filter((r) => searchKeys.some((k) => String((r as any)[k] ?? "").includes(needle)));
  }, [rows, q, searchKeys]);

  if (loading) return <Spinner />;
  if (!rows.length) return <EmptyState title={emptyTitle || "لا توجد بيانات بعد"} hint={emptyHint} />;

  return (
    <div>
      {searchable && (
        <div className="mb-3">
          <input className="kh-input max-w-xs" placeholder="بحث سريع..." value={q} onChange={(e) => setQ(e.target.value)} aria-label="بحث في الجدول" />
        </div>
      )}
      <div className="kh-card overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-[#f1f5f9] text-slate-600 text-xs">
              {columns.map((c) => (
                <th key={c.key} className={`text-right font-semibold px-3 py-2.5 whitespace-nowrap ${c.className || ""}`}>{c.header}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.map((row, i) => (
              <tr
                key={row.id ?? String(i)}
                className={`border-t border-slate-100 hover:bg-[#f8fafc] ${onRowClick ? "cursor-pointer" : ""}`}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
              >
                {columns.map((c) => (
                  <td key={c.key} className={`px-3 py-2.5 align-middle ${c.className || ""}`}>{c.render(row)}</td>
                ))}
              </tr>
            ))}
            {!filtered.length && (
              <tr><td colSpan={columns.length} className="text-center text-slate-400 py-8 text-sm">لا نتائج مطابقة للبحث.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      {footer}
    </div>
  );
}
