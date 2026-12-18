"use client";
// ====== جدول بيانات زجاجي مضغوط: بحث أنيق + رأس مثبت + تمرير أفقي آمن للجوال ======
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
          <div className="relative max-w-xs">
            <svg className="absolute inset-y-0 start-2.5 my-auto pointer-events-none text-slate-400" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3" />
            </svg>
            <input
              className="kh-input !ps-8 !text-[0.82rem] !py-2"
              placeholder="بحث سريع..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="بحث في الجدول"
            />
          </div>
        </div>
      )}
      <div className="kh-card overflow-x-auto kh-density-tight">
        <table className="kh-table">
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c.key} className={c.className}>{c.header}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.map((row, i) => (
              <tr
                key={row.id ?? String(i)}
                className={onRowClick ? "cursor-pointer" : ""}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
              >
                {columns.map((c) => (
                  <td key={c.key} className={c.className}>{c.render(row)}</td>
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
