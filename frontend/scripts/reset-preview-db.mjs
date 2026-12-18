// إعادة تهيئة قاعدة بيانات المعاينة (تطوير فقط)
// npm run seed:reset — ثم أعد تحميل الصفحة فتُزرع البيانات من جديد
import { rmSync, existsSync } from "node:fs";
import path from "node:path";

const dataDir = path.join(process.cwd(), ".data");
if (existsSync(dataDir)) {
  rmSync(dataDir, { recursive: true, force: true });
  console.log("[khayt] حُذفت بيانات المعاينة (.data) — ستُزرع من جديد عند أول طلب.");
} else {
  console.log("[khayt] لا بيانات معاينة موجودة أصلاً.");
}
console.log("[khayt] إن كنت تشغّل خادم التطوير أعد تشغيله ليفتح قاعدة جديدة.");
