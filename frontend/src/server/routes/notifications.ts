// ====== الإشعارات ======
import { Ctx, RouteDef, json, ok, pageParams } from "@/server/route-types";
import { one, all, run, now } from "@/server/core/db";
import { requireUser } from "@/server/core/auth";

export const notificationsRoutes: RouteDef[] = [
  {
    method: "GET",
    pattern: "/notifications",
    handler: (ctx: Ctx) => {
      const user = requireUser(ctx);
      const { limit } = pageParams(ctx, 30, 60);
      const rows = all<any>(
        `SELECT id, type, title, body, link, read_at, created_at
         FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT ?`,
        user.id, limit
      );
      const unread = one<any>(`SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND read_at IS NULL`, user.id);
      return json({ notifications: rows, unread: unread.c });
    },
  },
  {
    method: "PUT",
    pattern: "/notifications/:id/read",
    handler: (ctx: Ctx) => {
      const user = requireUser(ctx);
      run(`UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ? AND read_at IS NULL`, now(), ctx.params.id, user.id);
      return ok();
    },
  },
  {
    method: "POST",
    pattern: "/notifications/read-all",
    handler: (ctx: Ctx) => {
      const user = requireUser(ctx);
      run(`UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL`, now(), user.id);
      return ok();
    },
  },
];
