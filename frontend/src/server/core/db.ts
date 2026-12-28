// ====== اتصال قاعدة بيانات المعاينة (node:sqlite) ======
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import path from "node:path";
import fs from "node:fs";
import { SCHEMA_SQL } from "../db/schema";

export { randomUUID };

const DATA_DIR = path.join(process.cwd(), ".data");
const DB_PATH = process.env.KHAYT_PREVIEW_DB || path.join(DATA_DIR, "khayt-preview.db");

let db: DatabaseSync | null = null;

export function now(): string {
  return new Date().toISOString();
}

export function nowPlusDays(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString();
}

export function getDb(): DatabaseSync {
  if (db) return db;
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  db = new DatabaseSync(DB_PATH);
  db.exec(SCHEMA_SQL);
  return db;
}

// معاملة ذرية: BEGIN IMMEDIATE تمنع السباق حتى داخل العملية الواحدة
// متداخلة آمنة: نداء tx داخل tx ينضم للمعاملة الخارجية (SQLite لا يدعم التداخل الحقيقي)
let txDepth = 0;
export function tx<T>(fn: () => T): T {
  const d = getDb();
  const outer = txDepth === 0;
  if (outer) d.exec("BEGIN IMMEDIATE");
  txDepth++;
  try {
    const out = fn();
    txDepth--;
    if (outer) d.exec("COMMIT");
    return out;
  } catch (e) {
    txDepth--;
    if (outer) {
      try {
        d.exec("ROLLBACK");
      } catch {
        /* المعاملة مغلقة بالفعل */
      }
    }
    throw e;
  }
}

export function one<T = any>(sql: string, ...params: any[]): T | undefined {
  const d = getDb();
  return d.prepare(sql).get(...params) as T | undefined;
}

export function all<T = any>(sql: string, ...params: any[]): T[] {
  const d = getDb();
  return d.prepare(sql).all(...params) as T[];
}

// node:sqlite يعيد { changes, lastInsertRowid } من run()
export function run(sql: string, ...params: any[]): { changes: number; lastInsertRowid: number | bigint } {
  const stmt = getDb().prepare(sql);
  try {
    const r = stmt.run(...params) as { changes: number; lastInsertRowid: number | bigint };
    return { changes: Number(r.changes), lastInsertRowid: r.lastInsertRowid };
  } catch (e: any) {
    console.error("[db] SQL FAILED:", sql.slice(0, 160).replace(/\s+/g, " "), "| params:", JSON.stringify(params).slice(0, 200), "|", e.message);
    throw e;
  }
}
