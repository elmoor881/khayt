// ====== أدوات مشتركة: الإشعارات + سجل التدقيق + تقييمات ======
import { one, run, all, now, randomUUID } from "./db";

export function notify(userId: string, type: string, title: string, body: string, link?: string | null): void {
  if (!userId) return;
  run(
    `INSERT INTO notifications (id, user_id, type, title, body, link, read_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, NULL, ?)`,
    randomUUID(), userId, type, title, body, link || null, now()
  );
}

export function audit(actorUserId: string | null, organizationId: string | null, action: string, info: {
  entity_type?: string | null; entity_id?: string | null; quantity?: number | null;
  balance_before?: number | null; balance_after?: number | null; reason?: string | null; reference_id?: string | null;
  [k: string]: unknown;
} = {}): void {
  run(
    `INSERT INTO audit_logs (id, actor_user_id, organization_id, action, entity_type, entity_id, quantity, balance_before, balance_after, reason, reference_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    randomUUID(), actorUserId, organizationId, action,
    info.entity_type || null, info.entity_id || null,
    info.quantity ?? null, info.balance_before ?? null, info.balance_after ?? null,
    info.reason || null, info.reference_id || null, now()
  );
}

// إعادة حساب متوسط التقييم لعامل/منشأة بعد تقييم جديد
export function recomputeWorkerRating(workerUserId: string): void {
  const agg = one<any>(
    `SELECT AVG(overall) AS avg, COUNT(*) AS cnt FROM reviews
     WHERE reviewee_worker_id = ? AND status = 'PUBLISHED'`,
    workerUserId
  );
  run(
    `UPDATE worker_profiles SET rating_avg = ?, rating_count = ?, updated_at = ? WHERE user_id = ?`,
    agg?.avg ?? 0, agg?.cnt ?? 0, now(), workerUserId
  );
}

export function recomputeOrgRating(orgId: string): void {
  const agg = one<any>(
    `SELECT AVG(overall) AS avg, COUNT(*) AS cnt FROM reviews
     WHERE reviewee_organization_id = ? AND status = 'PUBLISHED'`,
    orgId
  );
  run(
    `UPDATE organizations SET rating_avg = ?, rating_count = ?, updated_at = ? WHERE id = ?`,
    agg?.avg ?? 0, agg?.cnt ?? 0, now(), orgId
  );
}

export function recomputeWorkshopRating(workshopId: string): void {
  const w = one<any>(`SELECT organization_id FROM workshops WHERE id = ?`, workshopId);
  if (w) recomputeOrgRating(w.organization_id);
}

export const EGP = (n: number): string =>
  `${new Intl.NumberFormat("ar-EG", { maximumFractionDigits: 0 }).format(n)} ج.م`;

export const specialtyName = (id: number | null | undefined): string | null => {
  if (!id) return null;
  return one<any>(`SELECT name_ar FROM specialties WHERE id = ?`, id)?.name_ar ?? null;
};

export const govName = (id: number | null | undefined): string | null => {
  if (!id) return null;
  return one<any>(`SELECT name_ar FROM governorates WHERE id = ?`, id)?.name_ar ?? null;
};

export const listEnum = (csv: string | null | undefined): string[] =>
  csv ? csv.split(",").map((s) => s.trim()).filter(Boolean) : [];
