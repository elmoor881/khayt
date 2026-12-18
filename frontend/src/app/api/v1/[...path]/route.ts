// نقطة وصول API v1 — جميع الطلبات تمر من الموجّع الموحد (نفس عقد الإنتاج Rust/Axum)
import { dispatch } from "@/server/routes/router";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handler(req: Request): Promise<Response> {
  return dispatch(req);
}

export const GET = handler;
export const POST = handler;
export const PUT = handler;
export const PATCH = handler;
export const DELETE = handler;
