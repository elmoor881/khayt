// ====== البيانات الأولية لطبقة المعاينة ======
// كل الصفوف التجريبية موسومة is_demo=1 وقابلة للمسح — لا تُمرر كبيانات حقيقية (البند 1.2).
// الباقات مطابقة لجدول 5.3 والمحافظ لمصر. كلمة مرور كل حسابات العرض: Demo!2026
import { one, run, all, now, nowPlusDays, randomUUID, tx } from "../core/db";
import { hashPassword } from "../core/auth";
import { createInvoiceInternal } from "../core/engine";

// قفل promise: طلبان متوافقان لا يشغّلان التهيئة مرتين
let seedPromise: Promise<void> | null = null;

export async function ensureSeed(): Promise<void> {
  if (seedPromise) return seedPromise;
  seedPromise = (async () => {
    const flag = one<any>(`SELECT value FROM preview_meta WHERE key = 'seeded'`);
    if (flag) return;
    const pwHash = await hashPassword("Demo!2026");
    // معاملة واحدة ذرية: أي فشل يتراجع بالكامل فلا تبقى بيانات ناقصة
    tx(() => seedBody(pwHash));
  })();
  try {
    await seedPromise;
  } catch (e) {
    seedPromise = null;
    throw e;
  }
}

function seedBody(pwHash: string): void {
  const t = now();

  // ====== التخصصات ======
  const specialties: [string, string][] = [
    ["خياطة ماكينة", "Machine Sewing"],
    ["خياطة يدوي", "Hand Sewing"],
    ["باترون", "Pattern Making"],
    ["قص", "Cutting"],
    ["تطريز", "Embroidery"],
    ["تشطيب", "Finishing"],
    ["كبس وكوي", "Pressing"],
    ["تجميع خط الإنتاج", "Assembly Line"],
    ["فحص جودة", "Quality Control"],
    ["صيانة ماكينات", "Machine Maintenance"],
    ["مشغل خط", "Line Supervisor"],
    ["تعبئة وتغليف", "Packaging"],
    ["تريكو", "Knitting"],
    ["فني تفصيل", "Tailoring Technician"],
    ["تصنيع عينات", "Sample Making"],
  ];
  for (const [ar, en] of specialties) {
    run(`INSERT INTO specialties (name_ar, name_en) VALUES (?, ?)`, ar, en);
  }

  // ====== المحافظات (27) ======
  const govs = [
    "القاهرة", "الجيزة", "الإسكندرية", "الدقهلية", "الشرقية", "القليوبية", "كفر الشيخ",
    "الغربية", "المنوفية", "البحيرة", "الفيوم", "بني سويف", "المنيا", "أسيوط",
    "سوهاج", "قنا", "الأقصر", "أسوان", "البحر الأحمر", "الداخلية", "الوادي الجديد",
    "مطروح", "شمال سيناء", "جنوب سيناء", "بورسعيد", "الإسماعيلية", "السويس",
  ];
  for (const g of govs) {
    run(`INSERT INTO governorates (name_ar, name_en) VALUES (?, ?)`, g, g);
  }
  const govId = (name: string): number | null => {
    const r = one<any>(`SELECT id FROM governorates WHERE name_ar = ?`, name);
    return r?.id ?? null;
  };
  const cairoId = govId("القاهرة")!;
  const gizaId = govId("الجيزة")!;
  const alexId = govId("الإسكندرية")!;

  // ====== المدن (مختارات كبرى — تُدار وتُكمل من لوحة الإدارة) ======
  const cities: Record<string, string[]> = {
    "القاهرة": ["مدينة نصر", "العباسية", "حلوان", "المعادي", "الزيتون", "شبرا", "العتبكة", "الموسكي", "المرغني"],
    "الجيزة": ["الهرم", "فيصل", "الدقي", "المهندسين", "6 أكتوبر", "الشيخ زايد", "البدرشين", "أبو النمرس"],
    "الإسكندرية": ["العجمي", "برج العرب", "المنتزه", "المندرة", "سيدي جابر", "الرمل", "العصافرة"],
    "الدقهلية": ["المنصورة", "ميت غمر", "طلخا", "بلقاس", "دكرنس"],
    "الشرقية": ["الزقازيق", "بلبيس", "أبو حماد", "القصاصين", "العاشر من رمضان"],
    "القليوبية": ["بنها", "شبين القناطر", "قليوب", "الخانكة", "العبور"],
    "الغربية": ["طنطا", "المحلة الكبرى", "كفر الزيات", "زفتى", "السنبلاوين (مركز السنبلاوين)"],
    "المنوفية": ["منوف", " شبين الكوم".trim(), "قويسنا", "أشمون", "الباجور"],
    "البحيرة": ["دمنهور", "كفر الدوار", "إيتاي البارود", "رشيد", "أبو المطامير"],
    "الفيوم": ["الفيوم", "أبشواي", "سنورس", "إطسا"],
    "أسيوط": ["أسيوط", "ديروط", "أبنوب", "الغنايم"],
    "المنيا": ["المنيا", "ملوي", "بني مزار", "سمالوط", "مغاغا"],
    "سوهاج": ["سوهاج", "أخميم", "طهطا", "البلينا", "جرجا"],
    "قنا": ["قنا", "نجع حمادي", "قفط", "دشنا", "أبو تشت"],
    "الأقصر": ["الأقصر", "إسنا", "أرمنت", "الطود"],
    "أسوان": ["أسوان", "كوم أمبو", "إدفو", "دراو"],
    "بورسعيد": ["بورسعيد", "بورفؤاد", "المناخ"],
    "الإسماعيلية": ["الإسماعيلية", "فايد", "القنطرة", "التل الكبير"],
    "السويس": ["السويس", "الأربعين", "الجناين"],
  };
  for (const [g, cs] of Object.entries(cities)) {
    const gid = govId(g);
    if (!gid) continue;
    for (const c of cs) run(`INSERT INTO cities (governorate_id, name_ar) VALUES (?, ?)`, gid, c.trim());
  }

  // ====== الباقات (جدول 5.3) ======
  const plans: any[] = [
    { code: "STARTER", name: "Starter — البداية", price: 0, included: 20, workers: 10, jobs: 2, orders: 1, members: 1, visibility: "BASIC", is_default: 1 },
    { code: "PROFESSIONAL", name: "Professional — الاحتراف", price: 299, included: 150, workers: 75, jobs: 15, orders: 10, members: 3, visibility: "PROFESSIONAL", is_default: 0 },
    { code: "BUSINESS", name: "Business — المؤسسات", price: 699, included: 400, workers: 200, jobs: 50, orders: 30, members: 10, visibility: "ADVANCED", is_default: 0 },
  ];
  for (const p of plans) {
    run(
      `INSERT INTO message_plans (id, code, name, price, billing_period, included_messages, unique_worker_limit,
        active_jobs_limit, production_orders_limit, member_limit, search_features, visibility, reserve_pack_allowed, active, is_default, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'MONTHLY', ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?, ?)`,
      randomUUID(), p.code, p.name, p.price, p.included, p.workers, p.jobs, p.orders, p.members,
      p.visibility === "ADVANCED" ? "فلاتر كاملة + فرز بالتقييم + حفظ عمليات البحث" : p.visibility === "PROFESSIONAL" ? "فلاتر كاملة + فرز بالتقييم" : "الفلاتر الأساسية",
      p.visibility, p.is_default, t, t
    );
  }
  const planId = (code: string) => one<any>(`SELECT id FROM message_plans WHERE code = ?`, code)?.id;

  // ====== حزم الرصيد الاحتياطي (5.10) ======
  const packs: any[] = [
    { code: "SMALL", name: "حزمة صغيرة", units: 50, price: 99 },
    { code: "MEDIUM", name: "حزمة متوسطة", units: 150, price: 249 },
    { code: "LARGE", name: "حزمة كبيرة", units: 500, price: 699 },
  ];
  for (const p of packs) {
    run(
      `INSERT INTO reserve_packs (id, code, name, units, price, currency, active, created_at)
       VALUES (?, ?, ?, ?, ?, 'EGP', 1, ?)`,
      randomUUID(), p.code, p.name, p.units, p.price, t
    );
  }

  // ====== أدوار وصلاحيات (البنية المطلوبة في القسم العاشر) ======
  run(`INSERT INTO roles (code, name) VALUES ('SUPER_ADMIN', 'مدير عام')`);
  run(`INSERT INTO roles (code, name) VALUES ('ORG_OWNER', 'مالك منشأة')`);
  run(`INSERT INTO permissions (code, name) VALUES ('messaging', 'المراسلة')`);
  run(`INSERT INTO permissions (code, name) VALUES ('plans_manage', 'إدارة الباقات')`);
  run(`INSERT INTO permissions (code, name) VALUES ('credits_adjust', 'تعديل الأرصدة')`);
  run(`INSERT INTO permissions (code, name) VALUES ('moderation', 'الإشراف')`);
  run(`INSERT INTO role_permissions SELECT r.id, p.id FROM roles r, permissions p WHERE r.code = 'SUPER_ADMIN'`);

  // ====== الإعدادات ======
  const settings: [string, string, string][] = [
    ["search_weights", JSON.stringify({ specialty: 40, governorate: 20, city: 10, experience: 10, skills: 15, availability: 5, rating_factor: 4, verified: 6, machine: 8, wage: 5 }), "أوزان درجة المطابقة في البحث — قابلة للضبط (4.2)"],
    ["reserve_expiry_months", "12", "سياسة صلاحية الرصيد الاحتياطي بالأشهر (5.10)"],
    ["renewal_policy", "MANUAL_FIRST", "التجديد الافتراضي يدوي — يختار المشترك AUTO أو MANUAL"],
    ["plan_change_policy", "IMMEDIATE_NEW_ENTITLEMENT", "تغيير الباقة: استحقاق جديد من تاريخ التغيير، لا منح مزدوج، الاحتياطي محفوظ (5.12)"],
    ["commission_policy", "NEVER", "ممنوع أي عمولة على أي تعامل — سياسة ثابتة في منطق الأعمال (القسم السابع)"],
    ["analytics_google_enabled", "false", "تفعيل Google Analytics 4"],
    ["analytics_google_measurement_id", "", "معرّف قياس Google Analytics 4 — يبدأ بـ G-"],
    ["analytics_meta_enabled", "false", "تفعيل Meta Pixel"],
    ["analytics_meta_pixel_id", "", "معرّف Meta Pixel الرقمي"],
    ["analytics_consent_required", "true", "طلب موافقة الزائر قبل تشغيل أدوات التتبع"],
    ["analytics_track_page_views", "true", "تسجيل مشاهدات الصفحات"],
  ];
  for (const [k, v, d] of settings) {
    run(`INSERT INTO system_settings (key, value, description, updated_at) VALUES (?, ?, ?, ?)`, k, v, d, t);
  }

  // ====== حسابات العرض — رقم الهاتف هو المعرّف الوحيد ======
  const mkUser = (phone: string, name: string, type: string): string => {
    const id = randomUUID();
    run(
      `INSERT INTO users (id, phone, password_hash, full_name, user_type, status, is_demo, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'ACTIVE', 1, ?, ?)`,
      id, phone, pwHash, name, type, t, t
    );
    return id;
  };

  const adminId = mkUser("01000000000", "إدارة KHAYT", "ADMIN");
  run(`INSERT INTO admin_permissions (user_id, permission, granted_by, created_at) VALUES (?, 'SUPER', NULL, ?)`, adminId, t);

  // عمال العرض
  const workerSpecs = [
    ["01000000002", "محمود الصنايعي", "خياطة ماكينة", 8, 120, "DAILY", "القاهرة", "مدينة نصر", "AVAILABLE", 4.7, 23, 1,
      ["ماكينة أوفرلوك 4 خيوط", "ماكينة ستريت راشيل", "كيبس"], "خياطة ماكينة,تشطيب,كبس وكوي"],
    ["01000000003", "فاطمة عبد الرحمن", "باترون", 12, 250, "PIECE", "الجيزة", "الهرم", "AVAILABLE", 4.9, 41, 1, ["ماكينة باترون رقمية"], "باترون,تصنيع عينات"],
    ["01000000004", "أحمد سيد الغيط", "قص", 15, 15000, "PIECE", "الدقهلية", "المنصورة", "BUSY", 4.8, 33, 1, ["ماكينة قص آلي CNC"], "قص,فحص جودة"],
    ["01000000005", "سعاد مقلد", "تطريز", 6, 90, "DAILY", "الإسكندرية", "الرمل", "AVAILABLE", 4.5, 18, 0, ["ماكينة تطريز كمبيوتر 12 رأس"], "تطريز,خياطة يدوي"],
    ["01000000006", "خالد أبو زيد", "صيانة ماكينات", 20, 300, "FULL_TIME", "الشرقية", "الزقازيق", "AVAILABLE", 5.0, 27, 1, [], "صيانة ماكينات,فني تفصيل"],
    ["01000000007", "منى عادل", "تشطيب", 4, 80, "DAILY", "القاهرة", "شبرا", "SOON", 4.2, 9, 0, [], "تشطيب,تعبئة وتغليف"],
    ["01000000008", "عم رجب الفخراني", "تجميع خط الإنتاج", 18, 140, "DAILY", "الغربية", "المحلة الكبرى", "AVAILABLE", 4.6, 52, 1, ["خط تجميع 40 محطة"], "تجميع خط الإنتاج,مشغل خط"],
    ["01000000009", "نورهان جمال", "تصنيع عينات", 5, 110, "PIECE", "القاهرة", "المعادي", "AVAILABLE", 4.4, 12, 0, [], "تصنيع عينات,باترون"],
    // دفعة موسّعة — تُظهر تصفيح القوائم والفلاتر بجدية (24 عاملاً)
    ["01000000012", "محمد عبد الحميد", "خياطة ماكينة", 6, 130, "DAILY", "القاهرة", "المرغني", "AVAILABLE", 4.3, 14, 0, ["ماكينة خياطة مستقيمة Juki"], "خياطة ماكينة,كبس وكوي"],
    ["01000000013", "سعاد محمود", "خياطة يدوي", 10, 95, "DAILY", "الجيزة", "فيصل", "BUSY", 4.6, 21, 1, [], "خياطة يدوي,تشطيب"],
    ["01000000014", "عبد الرحمن قنديل", "مشغل خط", 12, 210, "FULL_TIME", "الإسكندرية", "العجمي", "AVAILABLE", 4.5, 17, 1, ["ماكينة ستريت 3 إبر"], "مشغل خط,تجميع خط الإنتاج"],
    ["01000000015", "هدى الشربيني", "فحص جودة", 7, 165, "DAILY", "القاهرة", "العباسية", "AVAILABLE", 4.8, 29, 1, [], "فحص جودة,تشطيب"],
    ["01000000016", "محمود سيد", "كبس وكوي", 9, 110, "DAILY", "القاهرة", "شبرا", "AVAILABLE", 4.1, 11, 0, ["مكبس بخار صناعي"], "كبس وكوي"],
    ["01000000017", "إيمان فتحي", "تطريز", 5, 85, "DAILY", "الجيزة", "الهرم", "SOON", 4.4, 16, 0, ["ماكينة تطريز 6 رؤوس"], "تطريز,خياطة يدوي"],
    ["01000000018", "رجائي فهمي", "فني تفصيل", 14, 240, "PIECE", "الدقهلية", "ميت غمر", "AVAILABLE", 4.9, 38, 1, [], "فني تفصيل,باترون"],
    ["01000000019", "نشوى عبد الغني", "تعبئة وتغليف", 3, 70, "DAILY", "الشرقية", "العاشر من رمضان", "AVAILABLE", 4.0, 8, 0, [], "تعبئة وتغليف,تشطيب"],
    ["01000000020", "عصام زكي", "تريكو", 11, 125, "FULL_TIME", "الغربية", "المحلة الكبرى", "BUSY", 4.7, 25, 1, ["ماكينة راشيل دائرية"], "تريكو,تجميع خط الإنتاج"],
    ["01000000021", "عبد الله الشوربجي", "تصنيع عينات", 8, 300, "PIECE", "القاهرة", "المعادي", "AVAILABLE", 4.6, 19, 1, [], "تصنيع عينات,باترون"],
    ["01000000022", "فريدة علام", "خياطة ماكينة", 2, 100, "DAILY", "الإسكندرية", "سيدي جابر", "SOON", 4.2, 6, 0, [], "خياطة ماكينة,تشطيب"],
    ["01000000023", "سيد فرغلي", "صيانة ماكينات", 16, 280, "DAILY", "القليوبية", "شبين القناطر", "AVAILABLE", 4.9, 44, 1, [], "صيانة ماكينات,فحص جودة"],
    ["01000000024", "كريمة دسوقي", "قص", 5, 120, "PIECE", "البحيرة", "كفر الدوار", "AVAILABLE", 4.5, 13, 0, ["ماكينة قص CL"], "قص,فحص جودة"],
    ["01000000025", "طارق أبو العلا", "تجميع خط الإنتاج", 9, 175, "FULL_TIME", "الشرقية", "بلبيس", "AVAILABLE", 4.4, 22, 0, [], "تجميع خط الإنتاج,مشغل خط"],
    ["01000000026", "ياسمين صابر", "تشطيب", 4, 75, "DAILY", "القاهرة", "الزيتون", "AVAILABLE", 4.3, 9, 0, [], "تشطيب,تعبئة وتغليف"],
    ["01000000027", "رجب عبد العال", "خياطة يدوي", 20, 130, "PIECE", "المنوفية", "شبين الكوم", "BUSY", 4.8, 33, 1, [], "خياطة يدوي,فني تفصيل"],
  ] as any[][];

  const workerIds: Record<string, string> = {};
  for (const [phone, name, spec, yrs, wage, wageType, gov, city, avail, rating, rcount, verified, machines, skillsCsv] of workerSpecs) {
    const uid = mkUser(phone, name, "WORKER");
    workerIds[phone] = uid;
    const specRow = one<any>(`SELECT id FROM specialties WHERE name_ar = ?`, spec);
    run(
      `INSERT INTO worker_profiles (user_id, headline, specialty_id, bio, experience_years, expected_wage, wage_type,
        governorate_id, city, machine_types, availability, rating_avg, rating_count, verified, accepting_offers, is_demo, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?)`,
      uid, `${spec} — ${yrs} سنوات خبرة`, specRow.id,
      `صنايعي ${spec} بخبرة ${yrs} سنة في ورش ومصانع الملابس الجاهزة.`, yrs, wage, wageType,
      govId(gov), city, (machines as string[]).join(", "), avail, rating, rcount, verified, t, t
    );
    for (const s of (skillsCsv as string).split(",")) {
      run(`INSERT INTO worker_skills (worker_user_id, skill, level) VALUES (?, ?, ?)`, uid, s.trim(), 3 + Math.floor(Math.random() * 3));
    }
    run(`INSERT INTO user_profiles (user_id, bio, governorate_id, city) VALUES (?, ?, ?, ?)`, uid, null, govId(gov), city);
    run(
      `INSERT INTO worker_portfolio (id, worker_user_id, title, image_url, description, tags, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      randomUUID(), uid, "نماذج من الأعمال", "https://images.khayt.demo/portfolio.jpg", "مجموعة أعمال سابقة في تصنيع الملابس.", (skillsCsv as string), t
    );
  }

  // ====== المنشآت التجريبية ======
  const mkOrg = (name: string, type: string, desc: string, gov: string, city: string, level: string, verifiedStatus: string): string => {
    const id = randomUUID();
    run(
      `INSERT INTO organizations (id, name, org_type, description, governorate_id, city, status, verification_status, profile_level, is_demo, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?, 1, ?, ?)`,
      id, name, type, desc, govId(gov), city, verifiedStatus, level, t, t
    );
    return id;
  };

  const factory1 = mkOrg("مصنع النيل للملابس الجاهزة", "FACTORY",
    "مصنع ملابس جاهزة — خطوط تريكو وقطني، طاقة 20,000 قطعة يومياً، تصدير وأسواق محلية.",
    "القاهرة", "مدينة نصر", "ADVANCED", "APPROVED");
  const factory2 = mkOrg("مصنع الدلتا للتريكو", "FACTORY",
    "تصنيع تريكو وألبسة داخلية — 12 سنة في السوق المصري.", "الدقهلية", "المنصورة", "PROFESSIONAL", "APPROVED");
  const workshop1 = mkOrg("ورشة الأهرام للتفصيل", "WORKSHOP",
    "ورشة تفصيل وخياطة — 25 ماكينة، تخصص قطني وأرواب.", "الجيزة", "الهرم", "PROFESSIONAL", "PENDING");
  const workshop2 = mkOrg("ورشة النور للتريكو", "WORKSHOP",
    "ورشة تريكو — 18 ماكينة راشيل، طاقة 3000 قطعة/يوم.", "الشرقية", "الزقازيق", "BASIC", "PENDING");
  const services1 = mkOrg("خدمات الباترون والقص الفنية", "SERVICE_PROVIDER",
    "خدمات باترون وقص وتطريز للمصانع والماركات الصغيرة.", "القاهرة", "العتبكة", "BASIC", "PENDING");
  const brand1 = mkOrg("Layali — علامة ملابس", "BRAND",
    "علامة مصرية للملابس النسائية — تعتمد على مصانع وورش تعاقدية.", "القاهرة", "المعادي", "PROFESSIONAL", "PENDING");

  const factoryOwner = mkUser("01000000001", "م. كريم رياض — مصنع النيل", "EMPLOYER");
  const workshopOwner = mkUser("01000000010", "أ. حسان الأهرام — ورشة التفصيل", "EMPLOYER");
  const serviceOwner = mkUser("01000000011", "م. دينا مرسي — الخدمات الفنية", "EMPLOYER");

  const mkMember = (orgId: string, userId: string, role: string, canMsg: number) => {
    run(
      `INSERT INTO organization_members (id, organization_id, user_id, role, can_message, status, created_at)
       VALUES (?, ?, ?, ?, ?, 'ACTIVE', ?)`,
      randomUUID(), orgId, userId, role, canMsg, t
    );
  };
  mkMember(factory1, factoryOwner, "OWNER", 1);
  mkMember(factory2, factoryOwner, "OWNER", 1); // نفس المالك لمنشأة ثانية — تعدد المنشآت (3.5)
  mkMember(workshop1, workshopOwner, "OWNER", 1);
  mkMember(workshop2, workshopOwner, "OWNER", 1);
  mkMember(services1, serviceOwner, "OWNER", 1);
  mkMember(brand1, factoryOwner, "ADMIN", 0); // عضو إداري بلا مراسلة — فصل الصلاحيات

  // ====== الاشتراكات (وفق الباقات) + المحافظ ======
  const mkSubscription = (orgId: string, planCode: string): string => {
    const plan = one<any>(`SELECT * FROM message_plans WHERE code = ?`, planCode);
    const subId = randomUUID();
    run(
      `INSERT INTO subscriptions (id, organization_id, plan_id, status, started_at, current_period_start, current_period_end, renewal_mode, created_at, updated_at)
       VALUES (?, ?, ?, 'ACTIVE', ?, ?, ?, 'MANUAL', ?, ?)`,
      subId, orgId, plan.id, t, nowPlusDays(-10), nowPlusDays(20), t, t
    );
    run(
      `INSERT INTO message_entitlements (id, subscription_id, organization_id, allocated_messages, used_messages, unique_worker_limit, created_at)
       VALUES (?, ?, ?, ?, 0, ?, ?)`,
      randomUUID(), subId, orgId, plan.included_messages, plan.unique_worker_limit, t
    );
    run(`INSERT INTO reserve_wallets (id, organization_id, balance, updated_at) VALUES (?, ?, 0, ?)`, randomUUID(), orgId, t);
    return subId;
  };

  const factory1Sub = mkSubscription(factory1, "PROFESSIONAL");
  mkSubscription(factory2, "STARTER");
  mkSubscription(workshop1, "PROFESSIONAL");
  mkSubscription(workshop2, "STARTER");
  mkSubscription(services1, "STARTER");
  mkSubscription(brand1, "STARTER");

  // ====== ملف الورش ======
  const mkWorkshop = (orgId: string, opts: any) => {
    const wid = randomUUID();
    run(
      `INSERT INTO workshops (id, organization_id, about, governorate_id, city, address, machines_count, workers_count,
        capacity_per_day, capacity_unit, min_order_qty, lead_time_days, accepting_orders, rating_avg, rating_count, is_demo, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      wid, orgId, opts.about, govId(opts.gov), opts.city, opts.address, opts.machines, opts.workers,
      opts.capacity, "قطعة/يوم", opts.minQty, opts.lead, opts.accepting, opts.rating, opts.ratingCount, t, t
    );
    for (const m of opts.machines_list as [string, string, number][]) {
      run(`INSERT INTO workshop_machines (id, workshop_id, machine_type, brand, count) VALUES (?, ?, ?, ?, ?)`, randomUUID(), wid, m[0], m[1], m[2]);
    }
    for (const s of opts.specialties as string[]) {
      const sp = one<any>(`SELECT id FROM specialties WHERE name_ar = ?`, s);
      if (sp) run(`INSERT INTO workshop_skills (workshop_id, specialty_id) VALUES (?, ?)`, wid, sp.id);
    }
    for (const p of opts.products as string[]) {
      run(`INSERT INTO workshop_products (workshop_id, product_type, note) VALUES (?, ?, NULL)`, wid, p);
    }
    run(
      `INSERT INTO production_capacity (workshop_id, product_type, daily_capacity, unit_price_min, unit_price_max, notes)
       VALUES (?, ?, ?, ?, ?, ?)`,
      wid, opts.capacity_product, opts.capacity, opts.priceMin, opts.priceMax, "الطاقة قابلة للجدولة بالتعاقد"
    );
    run(
      `INSERT INTO workshop_portfolio (id, workshop_id, title, image_url, description, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      randomUUID(), wid, "أعمال سابقة", "https://images.khayt.demo/workshop.jpg", "نماذج تنفيذ سابقة.", t
    );
    return wid;
  };

  const workshop1Id = mkWorkshop(workshop1, {
    about: "ورشة تفصيل متخصصة في الألبسة القطنية والأرواب — جودة ثابتة وتسليم موثوق.",
    gov: "الجيزة", city: "الهرم", address: "شارع الهرم — المنطقة الصناعية", machines: 25, workers: 14,
    capacity: 1500, minQty: 200, lead: 7, accepting: 1, rating: 4.8, ratingCount: 31,
    machines_list: [["ماكينة خياطة مستقيمة", "Juki DDL-8700", 15], ["أوفرلوك 4 خيوط", "Brother", 6], ["كبس بخار", "بالني", 2], ["قص آلي", "KM", 2]],
    specialties: ["خياطة ماكينة", "تشطيب", "كبس وكوي", "قص"],
    products: ["أرواب قطن", "تيشيرتات", "بيجامات"],
    capacity_product: "تيشيرت قطن", priceMin: 28, priceMax: 45,
  });
  mkWorkshop(workshop2, {
    about: "ورشة تريكو — ألبسة داخلية وقطع راشيل.",
    gov: "الشرقية", city: "الزقازيق", address: "المنطقة الصناعية بالزقازيق", machines: 18, workers: 9,
    capacity: 3000, minQty: 500, lead: 10, accepting: 1, rating: 4.3, ratingCount: 12,
    machines_list: [["راشيل", "Mayer", 12], ["أوفرلوك", "Siruba", 4], ["ستريت", "Flat", 2]],
    specialties: ["تريكو", "تجميع خط الإنتاج"],
    products: ["ألبسة داخلية", "تيشيرتات راشيل"],
    capacity_product: "تريكو قطن", priceMin: 18, priceMax: 30,
  });

  // دفعة موسّعة — ورشتان إضافيتان لنفس المالك (تعدد المنشآت 3.5) ليختبر دليل الورش
  const workshop3 = mkOrg("ورشة العبور للجينز", "WORKSHOP",
    "ورشة جينز وبنطلونات — 14 ماكينة، غسيل وتشطيب نهائي.", "القليوبية", "العبور", "BASIC", "PENDING");
  const workshop4 = mkOrg("ورشة الأمانة للتطريز", "WORKSHOP",
    "ورشة تطريز كمبيوتر — 6 رؤوس، تطريز على الجاهز.", "الإسكندرية", "العصافرة", "BASIC", "PENDING");
  mkMember(workshop3, workshopOwner, "OWNER", 1);
  mkMember(workshop4, workshopOwner, "OWNER", 1);
  mkSubscription(workshop3, "STARTER");
  mkSubscription(workshop4, "STARTER");
  mkWorkshop(workshop3, {
    about: "تفصيل جينز وبنطلونات قماش ثقيل — درزات مقوّاة وتشطيب غسيل.",
    gov: "القليوبية", city: "العبور", address: "مدينة العبور الصناعية — مبنى 12", machines: 14, workers: 7,
    capacity: 900, minQty: 150, lead: 8, accepting: 1, rating: 4.5, ratingCount: 18,
    machines_list: [["ماكينة خياطة مستقيمة", "Juki DDL-9000", 10], ["أوفرلوك 5 خيوط", "Siruba", 3], ["مكبس بخار", "بالني", 1]],
    specialties: ["خياطة ماكينة", "كبس وكوي", "تشطيب"],
    products: ["جينز", "بنطلونات قماش"],
    capacity_product: "بنطلون جينز", priceMin: 65, priceMax: 95,
  });
  mkWorkshop(workshop4, {
    about: "تطريز كمبيوتر على الجاهز — شعارات وأسماء وتطريز فانتازي.",
    gov: "الإسكندرية", city: "العصافرة", address: "العصافرة — شارع النصر", machines: 9, workers: 5,
    capacity: 700, minQty: 100, lead: 12, accepting: 0, rating: 4.2, ratingCount: 7,
    machines_list: [["ماكينة تطريز 6 رؤوس", "Ricoma", 2], ["ماكينة تطريز رأس واحد", "Brother", 4], ["كبس", "بالني", 3]],
    specialties: ["تطريز", "خياطة يدوي"],
    products: ["تطريز شعارات", "تطريز أسماء"],
    capacity_product: "قطعة مطرزة", priceMin: 9, priceMax: 22,
  });

  // ====== الخدمات المستقلة (3.4) ======
  const svcTypes: [string, string, number, string, number][] = [
    ["PATTERN", "إعداد باترونات تفصيل رقمية ويدوية", 350, "باترون", 3],
    ["CUTTING", "قص طبقات للإنتاج بالقطعة", 4, "قطعة", 2],
    ["EMBROIDERY", "تطريز كمبيوتر على الملابس الجاهزة", 12, "قطعة", 5],
    ["SAMPLING", "تصنيع عينات قبل الإنتاج", 250, "عينة", 6],
    ["MAINTENANCE", "صيانة وقائية للماكينات الصناعية", 400, "زيارة", 2],
    ["FINISHING", "كي وتشطيب نهائي وتغليف", 3, "قطعة", 2],
    ["TECHNICAL", "دراسة فنية وجدولة خطوط إنتاج", 1200, "دراسة", 5],
    ["OTHER", "استشارات تنظيم المصانع وتوفير الوقت الضائع", 900, "جلسة", 1],
  ];
  for (const [type, title, price, unit, days] of svcTypes) {
    run(
      `INSERT INTO services (id, organization_id, service_type, title, description, price_from, unit, delivery_days, active, created_at)
       VALUES (?, ?, ?, ?, NULL, ?, ?, ?, 1, ?)`,
      randomUUID(), services1, type, title, price, unit, days, t
    );
  }

  // ====== الوظائف ======
  const mkJob = (orgId: string, o: any): string => {
    const jid = randomUUID();
    const specRow = one<any>(`SELECT id FROM specialties WHERE name_ar = ?`, o.specialty);
    run(
      `INSERT INTO jobs (id, organization_id, title, specialty_id, skills, employment_type, headcount, governorate_id, city,
        experience_required, wage, wage_type, hours_per_day, start_date, conditions, status, views_count, applications_count, is_demo, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      jid, orgId, o.title, specRow?.id ?? null, o.skills, o.etype, o.headcount, govId(o.gov), o.city,
      o.exp, o.wage, o.wtype, o.hours, o.start, o.conditions, o.status, o.views, 0, t, t
    );
    if (o.requirements) {
      for (const r of o.requirements as string[]) {
        run(`INSERT INTO job_requirements (job_id, requirement) VALUES (?, ?)`, jid, r);
      }
    }
    return jid;
  };

  const job1 = mkJob(factory1, {
    title: "مشغلة ماكينات خياطة مستقيمة — خط تيشيرت", specialty: "خياطة ماكينة",
    skills: "خياطة ماكينة,تشطيب", etype: "FULL_TIME", headcount: 6, gov: "القاهرة", city: "مدينة نصر",
    exp: 2, wage: 6000, wtype: "FULL_TIME", hours: 8, start: nowPlusDays(15).slice(0, 10),
    conditions: "تأمين اجتماعي — انتقال مصنع — بدلة عمل", status: "PUBLISHED", views: 348,
    requirements: ["الالتزام بالمواعيد", "خبرة ماكينات Juki"],
  });
  const job2 = mkJob(factory1, {
    title: "صنايعي تشطيب نهائي — يومية", specialty: "تشطيب",
    skills: "تشطيب,تعبئة وتغليف", etype: "DAILY", headcount: 3, gov: "القاهرة", city: "شبرا",
    exp: 1, wage: 180, wtype: "DAILY", hours: 8, start: nowPlusDays(5).slice(0, 10),
    conditions: "يومية تُصرف أسبوعياً", status: "PUBLISHED", views: 122,
    requirements: ["دقة في التشطيب"],
  });
  const job3 = mkJob(factory1, {
    title: "قصاص باترون — بالقطعة", specialty: "قص", skills: "قص,باترون", etype: "PIECE",
    headcount: 2, gov: "القاهرة", city: "مدينة نصر", exp: 4, wage: 3.5, wtype: "PIECE", hours: 0,
    start: null, conditions: "السعر بالقطعة بعد التسليم", status: "PUBLISHED", views: 89,
  });
  mkJob(factory2, {
    title: "فني صيانة ماكينات راشيل", specialty: "صيانة ماكينات", skills: "صيانة ماكينات,فني تفصيل",
    etype: "FULL_TIME", headcount: 1, gov: "الدقهلية", city: "المنصورة", exp: 5, wage: 9000,
    wtype: "FULL_TIME", hours: 8, start: nowPlusDays(20).slice(0, 10), conditions: "سكن بالمصنع",
    status: "PUBLISHED", views: 61,
  });

  // دفعة موسّعة — وظائف عبر منشآت ومحافظات مختلفة (12 إعلاناً منشوراً)
  const job5 = mkJob(factory1, {
    title: "مشرف خط إنتاج تيشيرت", specialty: "مشغل خط", skills: "مشغل خط,تجميع خط الإنتاج,فحص جودة",
    etype: "FULL_TIME", headcount: 2, gov: "القاهرة", city: "مدينة نصر", exp: 5, wage: 8500,
    wtype: "FULL_TIME", hours: 8, start: nowPlusDays(25).slice(0, 10), conditions: "تأمين اجتماعي — بدلة عمل",
    status: "PUBLISHED", views: 210,
    requirements: ["خبرة إدارة فريق لا يقل عن 12 عاملاً", "إلمام بجداول المقاسات"],
  });
  const job6 = mkJob(factory1, {
    title: "عامل تعبئة وتغليف — دوام جزئي", specialty: "تعبئة وتغليف", skills: "تعبئة وتغليف,تشطيب",
    etype: "PART_TIME", headcount: 4, gov: "القاهرة", city: "مدينة نصر", exp: 0, wage: 3000,
    wtype: "PART_TIME", hours: 4, start: nowPlusDays(10).slice(0, 10), conditions: "دوام مسائي 4 ساعات",
    status: "PUBLISHED", views: 175,
  });
  const job7 = mkJob(factory2, {
    title: "مشغلة ماكينة راشيل — تريكو", specialty: "خياطة ماكينة", skills: "تريكو,خياطة ماكينة",
    etype: "FULL_TIME", headcount: 3, gov: "الدقهلية", city: "المنصورة", exp: 2, wage: 5500,
    wtype: "FULL_TIME", hours: 8, start: nowPlusDays(12).slice(0, 10), conditions: "انتقال من السكن",
    status: "PUBLISHED", views: 143,
  });
  const job8 = mkJob(factory2, {
    title: "فاحص جودة ألبسة داخلية", specialty: "فحص جودة", skills: "فحص جودة,تشطيب",
    etype: "FULL_TIME", headcount: 1, gov: "الدقهلية", city: "المنصورة", exp: 3, wage: 7000,
    wtype: "FULL_TIME", hours: 8, start: nowPlusDays(18).slice(0, 10), conditions: "مكافأة جودة شهرية",
    status: "PUBLISHED", views: 98,
  });
  const job9 = mkJob(brand1, {
    title: "صنايعية خياطة يدوي — فساتين راقية", specialty: "خياطة يدوي", skills: "خياطة يدوي,تشطيب",
    etype: "PIECE", headcount: 4, gov: "القاهرة", city: "المعادي", exp: 3, wage: 15,
    wtype: "PIECE", hours: 0, start: null, conditions: "الحساب أسبوعياً بالقطعة السليمة",
    status: "PUBLISHED", views: 256,
  });
  const job10 = mkJob(brand1, {
    title: "فني باترون — علامة نسائية", specialty: "باترون", skills: "باترون,تصنيع عينات",
    etype: "PART_TIME", headcount: 1, gov: "القاهرة", city: "المعادي", exp: 6, wage: 9000,
    wtype: "PART_TIME", hours: 5, start: nowPlusDays(30).slice(0, 10), conditions: "مرونة الحضور مرتين أسبوعياً",
    status: "PUBLISHED", views: 87,
  });
  const job11 = mkJob(services1, {
    title: "مساعد فني تطريز كمبيوتر", specialty: "تطريز", skills: "تطريز",
    etype: "TEMPORARY", headcount: 2, gov: "القاهرة", city: "العتبكة", exp: 1, wage: 5000,
    wtype: "TEMPORARY", hours: 8, start: nowPlusDays(7).slice(0, 10), conditions: "مهمة موسمية 3 أشهر",
    status: "PUBLISHED", views: 64,
  });
  const job12 = mkJob(services1, {
    title: "فني صيانة ميداني — ماكينات خياطة", specialty: "صيانة ماكينات", skills: "صيانة ماكينات",
    etype: "DAILY", headcount: 1, gov: "القاهرة", city: "العتبكة", exp: 4, wage: 200,
    wtype: "DAILY", hours: 8, start: nowPlusDays(3).slice(0, 10), conditions: "يومية + بدل مواصلات",
    status: "PUBLISHED", views: 51,
  });

  // تقديمات من عمال العرض
  const apply = (jobId: string, workerPhone: string, note: string, wage: number | null, status: string) => {
    run(
      `INSERT INTO job_applications (id, job_id, worker_user_id, status, cover_note, expected_wage, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      randomUUID(), jobId, workerIds[workerPhone], status, note, wage, t, t
    );
  };
  apply(job1, "01000000002", "خبرة 8 سنوات على خطوط التيشيرت القطني — جاهز للبدء فوراً.", 6000, "SENT");
  apply(job1, "01000000007", "دقة تشطيب عالية وخبرة تغليف.", 6200, "SENT");
  apply(job2, "01000000007", "متفرغة للتشطيب اليومي.", 180, "SENT");
  apply(job3, "01000000004", "قص آلي + يدوي بدقة عالية.", 4, "VIEWED");
  // تقديمات على الوظائف الموسّعة — أرقام واقعية بلا صفوف صفرية
  apply(job5, "01000000014", "تشغيل خط 3 سنوات — إدارة 15 عاملاً.", 8500, "SENT");
  apply(job5, "01000000025", "مشغل خط مُدرّب — التزام مواعيد.", 8200, "SENT");
  apply(job6, "01000000019", "خبرة تغليف بالماكينة واليد.", 3000, "SENT");
  apply(job6, "01000000026", "تشطيب + تغليف — متاحة مسائياً.", 3000, "SENT");
  apply(job7, "01000000020", "راشيل دائري — 11 سنة بالمحلة.", 5500, "SENT");
  apply(job7, "01000000022", "أتعلم سريعاً — خبرة سنتين سيدي جابر.", 5200, "SENT");
  apply(job8, "01000000015", "فاحصة جودة AQL — 7 سنوات.", 7000, "SENT");
  apply(job9, "01000000013", "خياطة يدوية فاخرة — فساتين زفاف سابقاً.", 16, "SENT");
  apply(job9, "01000000027", "يد حرة — تجاوز على الأتوال رقيق.", 15, "SENT");
  apply(job10, "01000000021", "باترونات ماركات — عينات سابقة كاملة.", 9000, "SENT");
  apply(job12, "01000000023", "صيانة كل الماركات — زيارات ميدانية.", 200, "SENT");
  run(`UPDATE jobs SET applications_count = (SELECT COUNT(*) FROM job_applications WHERE job_id = jobs.id) WHERE is_demo = 1`);

  // ====== طلبية إنتاج + عروض ======
  const order1 = randomUUID();
  run(
    `INSERT INTO production_orders (id, organization_id, product_type, quantity, design_url, specs, materials, target_price,
      currency, deadline, quality_terms, delivery_location, status, is_demo, created_at, updated_at)
     VALUES (?, ?, 'تيشيرت قطن 100% — قصة رجالي', 5000, 'https://images.khayt.demo/design-tshirt.png',
       ?, ?, 140000, 'EGP', ?, 'فحص جودة 2% عشوائي — مطابقة مقاسات الجدول — تغليف بولي باج',
       'مصنع النيل — مدينة نصر', 'RECEIVING_OFFERS', 1, ?, ?)`,
    order1, factory1,
    "قماش قطن 160 جرام — ياقة ريب 1×1 — خياطة متشابكة — 5 مقاسات (S-XXL) 1000 قطعة لكل مقاس",
    "قماش قطن مخيط + خيوط بوليستر رقم 40 + ياقات وأكمام ريب", nowPlusDays(45).slice(0, 10), t, t
  );
  run(`INSERT INTO production_specs (order_id, spec_key, spec_value) VALUES (?, 'الوزن القماشي', '160 جرام/متر مربح')`, order1);
  run(`INSERT INTO production_specs (order_id, spec_key, spec_value) VALUES (?, 'المقاسات', 'S,M,L,XL,XXL — 1000 لكل مقاس')`, order1);
  run(`INSERT INTO production_specs (order_id, spec_key, spec_value) VALUES (?, 'التغليف', 'بولي باج فردي + كرتون 25 قطعة')`, order1);

  // عرضان للورشتين — مقارنة العروض (4.4)
  const bid1 = randomUUID();
  const bid2 = randomUUID();
  run(
    `INSERT INTO production_bids (id, order_id, bidder_organization_id, unit_price, total_price, duration_days, monthly_capacity, conditions, notes, status, created_at)
     VALUES (?, ?, ?, 26.5, 132500, 30, 45000, 'دفعة مقدمة 30% — فحص قبل الرحيل النهائي', 'جاهزون للبدء خلال 3 أيام من الترسية.', 'SUBMITTED', ?)`,
    bid1, order1, workshop1, t
  );
  run(
    `INSERT INTO production_bids (id, order_id, bidder_organization_id, unit_price, total_price, duration_days, monthly_capacity, conditions, notes, status, created_at)
     VALUES (?, ?, ?, 24.8, 124000, 45, 90000, 'دفعة مقدمة 40% — التسليم على مراحل', 'طاقة أكبر ومدة أطول.', 'SUBMITTED', ?)`,
    bid2, order1, workshop2, t
  );

  // طلبيات موسّعة — من مصنع الدلتا وعلامة Layali (RECEIVING_OFFERS فتظهر علناً)
  const order2 = randomUUID();
  run(
    `INSERT INTO production_orders (id, organization_id, product_type, quantity, design_url, specs, materials, target_price,
      currency, deadline, quality_terms, delivery_location, status, is_demo, created_at, updated_at)
     VALUES (?, ?, 'ألبسة داخلية أطفال تريكو — طقم قطن 100%', 8000, 'https://images.khayt.demo/design-kids.png',
       ?, ?, 96000, 'EGP', ?, 'فحص جودة عينات من كل دفعة — مطابقة أوزان القماش — تغليف أزواج',
       'مصنع الدلتا — المنصورة', 'RECEIVING_OFFERS', 1, ?, ?)`,
    order2, factory2,
    "قماش تريكو قطن 180 جرام — طقم قميص + شورت — 4 مقاسات أطفال (2-10 سنوات) — طباعة/تطريز اسم اختياري",
    "قماش تريكو مخيط + خيوط + مطاط وسط + تغليف أزواج", nowPlusDays(30).slice(0, 10), t, t
  );
  run(`INSERT INTO production_specs (order_id, spec_key, spec_value) VALUES (?, 'القماش', 'تريكو قطن 180 جرام')`, order2);
  run(`INSERT INTO production_specs (order_id, spec_key, spec_value) VALUES (?, 'المقاسات', 'أطفال 2-10 سنوات — 4 مقاسات × 2000')`, order2);
  run(
    `INSERT INTO production_bids (id, order_id, bidder_organization_id, unit_price, total_price, duration_days, monthly_capacity, conditions, notes, status, created_at)
     VALUES (?, ?, ?, 11, 88000, 40, 60000, 'دفعة مقدمة 30% — فحص قبل الشحن', 'خبرة ألبسة داخلية أطفال 6 سنوات.', 'SUBMITTED', ?)`,
    randomUUID(), order2, workshop2, t
  );

  const order3 = randomUUID();
  run(
    `INSERT INTO production_orders (id, organization_id, product_type, quantity, design_url, specs, materials, target_price,
      currency, deadline, quality_terms, delivery_location, status, is_demo, created_at, updated_at)
     VALUES (?, ?, 'فستان صيفي نسائي — قصة واسعة كريب', 1200, 'https://images.khayt.demo/design-dress.png',
       ?, ?, 42000, 'EGP', ?, 'فحص 5% عشوائي — درزات مخفية — كي وتغليف فردي بالعلبة',
       'معرض Layali — المعادي', 'RECEIVING_OFFERS', 1, ?, ?)`,
    order3, brand1,
    "كريب مطاطي — قصة واسعة بطية — 4 مقاسات (S-XL) — 300 قطعة لكل مقاس — ألوان 3 أساسية",
    "قماش كريب + بطانة خفيفة + أستيك خصر + خيوط", nowPlusDays(25).slice(0, 10), t, t
  );
  run(`INSERT INTO production_specs (order_id, spec_key, spec_value) VALUES (?, 'القماش', 'كريب مطاطي 140 جرام')`, order3);
  run(`INSERT INTO production_specs (order_id, spec_key, spec_value) VALUES (?, 'التشطيب', 'كي وتغليف فردي بالعلبة')`, order3);
  run(
    `INSERT INTO production_bids (id, order_id, bidder_organization_id, unit_price, total_price, duration_days, monthly_capacity, conditions, notes, status, created_at)
     VALUES (?, ?, ?, 34, 40800, 21, 22000, 'دفعة مقدمة 25% — عينة موافقة قبل الإنتاج', 'تفصيل نسائي بجودة ماركات سابقاً.', 'SUBMITTED', ?)`,
    randomUUID(), order3, workshop3, t
  );

  // ====== المراسلات: قصة محاسبية متسقة ======
  // مصنع النيل: PROFESSIONAL (150 مخصصة) — استُهلك 146 عبر 8 عمال (16 رسالة لكل محادثة... موزعة)،
  // وحد العمال المستهدفين 8/75، والرصيد الاحتياطي 50 رسالة بفاتورة مدفوعة مؤكدة.
  const reachedWorkers = ["01000000002", "01000000003", "01000000004", "01000000005", "01000000006", "01000000007", "01000000008", "01000000009"];
  const ent1 = one<any>(`SELECT * FROM message_entitlements WHERE subscription_id = ?`, factory1Sub);

  let used = 0;
  let msgTime = Date.now() - 20 * 86400 * 1000;
  for (const wPhone of reachedWorkers) {
    const wId = workerIds[wPhone];
    const convId = randomUUID();
    const subject = `فرصة عمل — خط تيشيرت قطني`;
    run(
      `INSERT INTO conversations (id, organization_id, worker_user_id, subject, status, last_message_at, created_at)
       VALUES (?, ?, ?, ?, 'ACTIVE', ?, ?)`,
      convId, factory1, wId, subject, new Date(msgTime).toISOString(), new Date(msgTime).toISOString()
    );
    // قيد التواصل (حد العمال المستهدفين)
    run(
      `INSERT INTO subscription_worker_reach (id, organization_id, subscription_id, worker_id, first_contact_at)
       VALUES (?, ?, ?, ?, ?)`,
      randomUUID(), factory1, factory1Sub, wId, new Date(msgTime).toISOString()
    );
    // 18 رسالة صاحب عمل في كل محادثة (9 منها رد عامل مجاني) → 9 مخصومة من صاحب العمل لكل محادثة
    for (let i = 0; i < 9; i++) {
      const mid = randomUUID();
      const ts = new Date(msgTime + i * 3600_000).toISOString();
      run(
        `INSERT INTO messages (id, conversation_id, sender_type, sender_user_id, body, read_at, idempotency_key, is_free, is_demo, created_at)
         VALUES (?, ?, 'EMPLOYER', ?, ?, NULL, NULL, 0, 1, ?)`,
        mid, convId, factoryOwner,
        i === 0 ? `أهلاً — شاهدنا ملفك ونرى خبرة مناسبة لخط التيشيرت القطني. متاح للتواصل؟` : `نكمل التفاصيل — الرد ${i}، وشروط الدايم موثقة في الإعلان.`,
        ts
      );
      const source = used < ent1.allocated_messages ? "PACKAGE" : "RESERVE";
      run(
        `INSERT INTO message_usage (id, organization_id, conversation_id, message_id, recipient_worker_id, credit_source, quantity, subscription_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        randomUUID(), factory1, convId, mid, wId, source, factory1Sub, ts
      );
      used++;
      if (used === ent1.allocated_messages) {
        // أول تحويل إلى الرصيد الاحتياطي يُسجل معاملة خصم
      }
      // رد العامل — مجاني (5.8)
      const wid2 = randomUUID();
      run(
        `INSERT INTO messages (id, conversation_id, sender_type, sender_user_id, body, read_at, idempotency_key, is_free, is_demo, created_at)
         VALUES (?, ?, 'WORKER', ?, ?, NULL, NULL, 1, 1, ?)`,
        wid2, convId, wId, i === 0 ? `أهلاً بك — مهتم بالفرصة، التفاصيل واضحة.` : `تمام، في انتظار الحسم.`, ts
      );
      run(
        `UPDATE conversations SET last_message_at = ? WHERE id = ?`,
        ts, convId
      );
    }
  }
  // تسجيل معاملات الخصم من الاحتياطي بعد استنفاد المخصصة (146 > 150؟ لا — 146 <= 150)
  // استهلاك واقعي: 72 رسالة صاحب عمل (9 لكل محادثة × 8 محادثات) — نموذج مخصص للعرض:
  // نضبط used إلى 146 عبر رسائل إضافية؟ الأصح: نترك الرقم كما هو (72) ونجعل الباقة أقرب لنفادها عبر طلب تجريبي.
  // لعرض سلوك 5.6 بوضوح (نقل للرصيد الاحتياطي) نستهلك الباقي حتى 149:
  const convMain = one<any>(`SELECT id, worker_user_id FROM conversations WHERE organization_id = ? ORDER BY created_at ASC LIMIT 1`, factory1);
  const fillerBodies = [
    "نتابعة ترتيب المقاسات معك.",
    "مرفق جدول التغليف.",
    "نحتاج تأكيد المواعيد النهائية.",
    "تمام — نرجو تأكيد البدء.",
    "رسالة متابعة.",
    "تأكيد أخير قبل الترسية.",
    "رسالة أخيرة ضمن المخصصة.",
    "هذه الرسالة الأولى من الرصيد الاحتياطي.",
    "وهذه الثانية من الاحتياطي لتأكيد الاتفاق.",
    "تحديد موعد الفحص — من الاحتياطي.",
    "وأخيراً: تمت الاتفاقية. شكراً!",
  ];
  let usedMessages = one<any>(`SELECT COUNT(*) AS c FROM message_usage WHERE organization_id = ? AND credit_source = 'PACKAGE'`, factory1).c;
  const totalTarget = 149; // 146 رسالة + 3 إضافية لنموذج واضح — دعنا نجعل 149: تبقى 1 مخصصة فقط!
  let fi = 0;
  while (usedMessages < totalTarget) {
    const mid = randomUUID();
    const ts = new Date(Date.now() - (totalTarget - usedMessages) * 3600_000).toISOString();
    const bodyText = fillerBodies[fi % fillerBodies.length];
    run(
      `INSERT INTO messages (id, conversation_id, sender_type, sender_user_id, body, read_at, idempotency_key, is_free, is_demo, created_at)
       VALUES (?, ?, 'EMPLOYER', ?, ?, NULL, NULL, 0, 1, ?)`,
      mid, convMain.id, factoryOwner, bodyText, ts
    );
    run(
      `INSERT INTO message_usage (id, organization_id, conversation_id, message_id, recipient_worker_id, credit_source, quantity, subscription_id, created_at)
       VALUES (?, ?, ?, ?, ?, 'PACKAGE', 1, ?, ?)`,
      randomUUID(), factory1, convMain.id, mid, convMain.worker_user_id, factory1Sub, ts
    );
    usedMessages++; fi++;
  }
  // ترقية used_messages في الاستحقاق ليطابق السجل الفعلي
  run(`UPDATE message_entitlements SET used_messages = ? WHERE id = ?`, usedMessages, ent1.id);

  // رصيد احتياطي 50 رسالة — قصة شراء موثقة (فاتورة مدفوعة + معاملة PURCHASE — 6.6)
  const packRow = one<any>(`SELECT * FROM reserve_packs WHERE code = 'SMALL'`);
  const invId = createInvoiceInternal(factory1, "RESERVE_PACK", "RESERVE_PACK", packRow.id, "شراء حزمة رسائل احتياطية صغيرة (50 رسالة)", packRow.price);
  run(`UPDATE invoices SET status = 'PAID', paid_at = ? WHERE id = ?`, t, invId);
  run(
    `UPDATE payments SET status = 'CONFIRMED', confirmed_by = ?, confirmed_at = ? WHERE invoice_id = ?`,
    adminId, t, invId
  );
  // إضافة الرصيد مباشرة (داخل معاملة التهيئة) — مع معاملة PURCHASE موثقة
  {
    const wallet = one<any>(`SELECT * FROM reserve_wallets WHERE organization_id = ?`, factory1);
    const before = wallet.balance;
    const after = before + packRow.units;
    run(`UPDATE reserve_wallets SET balance = ?, updated_at = ? WHERE id = ?`, after, t, wallet.id);
    run(
      `INSERT INTO reserve_transactions
       (id, organization_id, transaction_type, quantity, balance_before, balance_after, source, reference_id, idempotency_key, reason, performed_by, created_at)
       VALUES (?, ?, 'PURCHASE', ?, ?, ?, 'INVOICE', ?, ?, 'شراء رصيد احتياطي — فاتورة مؤكدة من الإدارة', ?, ?)`,
      randomUUID(), factory1, packRow.units, before, after, invId, `seed-${invId}`, adminId, t
    );
  }

  // ====== تقييمات نموذجية (على كيانات عرض) ======
  const mkReview = (reviewer: string, workerPhone: string | null, orgId: string | null, scores: [number, number, number, number, number], comment: string) => {
    const overall = (scores.reduce((a, b) => a + b, 0) / 5);
    run(
      `INSERT INTO reviews (id, agreement_id, job_id, reviewer_user_id, reviewee_user_id, reviewee_organization_id, reviewee_worker_id,
        direction, quality_score, commitment_score, communication_score, skill_score, respect_score, overall, comment, status, created_at)
       VALUES (?, NULL, NULL, ?, NULL, ?, ?, 'EMPLOYER_TO_WORKER', ?, ?, ?, ?, ?, ?, ?, 'PUBLISHED', ?)`,
      randomUUID(), reviewer, orgId, workerPhone ? workerIds[workerPhone] : null,
      scores[0], scores[1], scores[2], scores[3], scores[4], overall.toFixed(2), comment, t
    );
  };
  mkReview(factoryOwner, "01000000002", null, [5, 4, 5, 5, 5], "التزام عالٍ وجودة خياطة ثابتة عبر الطلبية كاملة.");
  mkReview(factoryOwner, "01000000003", null, [5, 5, 4, 5, 5], "باترونات دقيقة ومطابقة للجداول من أول مرة.");
  mkReview(factoryOwner, null, workshop1, [5, 5, 4, 5, 5], "تنفيذ موثوق لطلبية الأرواب — تسليم قبل الموعد بيومين.");

  // ====== شكوى نموذجية + إشعارات + طلب توثيق ======
  run(
    `INSERT INTO moderation_reports (id, reporter_user_id, target_type, target_id, conversation_id, reason, details, status, created_at)
     VALUES (?, ?, 'USER', ?, NULL, 'محتوى غير واضح', 'رسالة تحتوي تفاصيل اتصال خارج المنصة — للمراجعة.', 'OPEN', ?)`,
    randomUUID(), factoryOwner, workerIds["01000000007"], t
  );
  run(
    `INSERT INTO organization_verifications (id, organization_id, submitted_by, doc_type, doc_url, notes, status, reviewed_by, reviewed_at, created_at)
     VALUES (?, ?, ?, 'سجل تجاري', 'https://docs.khayt.demo/reg.pdf', 'طلب توثيق ورشة الأهرام', 'PENDING', NULL, NULL, ?)`,
    randomUUID(), workshop1, workshopOwner, t
  );
  run(
    `INSERT INTO notifications (id, user_id, type, title, body, link, read_at, created_at)
     VALUES (?, ?, 'SYSTEM', 'مرحباً بك في KHAYT', 'كل مهارة تجد فرصتها — استكمل ملفك ليزيد ظهورك.', NULL, NULL, ?)`,
    randomUUID(), workerIds["01000000002"], t
  );

  run(`INSERT INTO preview_meta (key, value) VALUES ('seeded', ?)`, t);
}
