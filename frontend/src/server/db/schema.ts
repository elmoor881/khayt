// ====== مخطط قاعدة بيانات المعاينة (SQLite) ======
// مرآة مطابقة لمخطط PostgreSQL (backend/migrations) — نفس الجداول والقيود والفهارس.
// الفروق المقبولة: UUID نصي، الطوابع الزمنية ISO-8601، المنطق 0/1.

export const SCHEMA_SQL = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

-- ========= المستخدمون والجلسات =========
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  phone TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  user_type TEXT NOT NULL CHECK (user_type IN ('WORKER','EMPLOYER','SERVICE_PROVIDER','ADMIN')),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SUSPENDED','PENDING')),
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  bio TEXT,
  avatar_url TEXT,
  governorate_id INTEGER REFERENCES governorates(id),
  city TEXT,
  address TEXT
);

CREATE TABLE IF NOT EXISTS user_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  csrf_token TEXT NOT NULL,
  active_org_id TEXT REFERENCES organizations(id) ON DELETE SET NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

-- محاولات الدخول: أساس تحديد التخمين (قفل مؤقت بعد 5 محاولات فاشلة / 15 دقيقة)
CREATE TABLE IF NOT EXISTS login_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone TEXT NOT NULL,
  ip TEXT NOT NULL DEFAULT '',
  success INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_login_attempts_phone ON login_attempts(phone, created_at);
CREATE INDEX IF NOT EXISTS idx_login_attempts_ip ON login_attempts(ip, created_at);

CREATE TABLE IF NOT EXISTS roles (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS permissions (
  id INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id INTEGER NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS user_roles (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_id INTEGER NOT NULL REFERENCES roles(id),
  PRIMARY KEY (user_id, role_id)
);

-- ========= الجغرافيا =========
CREATE TABLE IF NOT EXISTS governorates (
  id INTEGER PRIMARY KEY,
  name_ar TEXT NOT NULL UNIQUE,
  name_en TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cities (
  id INTEGER PRIMARY KEY,
  governorate_id INTEGER NOT NULL REFERENCES governorates(id) ON DELETE CASCADE,
  name_ar TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cities_gov ON cities(governorate_id);

-- ========= المنشآت =========
CREATE TABLE IF NOT EXISTS organizations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  org_type TEXT NOT NULL CHECK (org_type IN ('FACTORY','WORKSHOP','BRAND','SERVICE_PROVIDER')),
  description TEXT,
  logo_url TEXT,
  governorate_id INTEGER REFERENCES governorates(id),
  city TEXT,
  address TEXT,
  contact_phone TEXT,
  website TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SUSPENDED')),
  verification_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (verification_status IN ('PENDING','APPROVED','REJECTED')),
  profile_level TEXT NOT NULL DEFAULT 'BASIC' CHECK (profile_level IN ('BASIC','PROFESSIONAL','ADVANCED')),
  rating_avg REAL NOT NULL DEFAULT 0,
  rating_count INTEGER NOT NULL DEFAULT 0,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS organization_members (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'MEMBER' CHECK (role IN ('OWNER','ADMIN','MANAGER','MEMBER')),
  can_message INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','REMOVED')),
  created_at TEXT NOT NULL,
  UNIQUE (organization_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_org_members_user ON organization_members(user_id);

CREATE TABLE IF NOT EXISTS organization_branches (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  governorate_id INTEGER REFERENCES governorates(id),
  city TEXT,
  address TEXT,
  is_main INTEGER NOT NULL DEFAULT 0,
  phone TEXT
);

CREATE TABLE IF NOT EXISTS organization_verifications (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  submitted_by TEXT NOT NULL REFERENCES users(id),
  doc_type TEXT NOT NULL,
  doc_url TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED')),
  reviewed_by TEXT REFERENCES users(id),
  reviewed_at TEXT,
  created_at TEXT NOT NULL
);

-- ========= التخصصات =========
CREATE TABLE IF NOT EXISTS specialties (
  id INTEGER PRIMARY KEY,
  name_ar TEXT NOT NULL UNIQUE,
  name_en TEXT NOT NULL
);

-- ========= العمال =========
CREATE TABLE IF NOT EXISTS worker_profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  headline TEXT,
  specialty_id INTEGER NOT NULL REFERENCES specialties(id),
  bio TEXT,
  experience_years INTEGER NOT NULL DEFAULT 0 CHECK (experience_years >= 0),
  expected_wage REAL CHECK (expected_wage >= 0),
  wage_type TEXT CHECK (wage_type IN ('FULL_TIME','PART_TIME','DAILY','PIECE','TEMPORARY','SEASONAL')),
  governorate_id INTEGER REFERENCES governorates(id),
  city TEXT,
  machine_types TEXT,
  availability TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK (availability IN ('AVAILABLE','BUSY','SOON')),
  portfolio_url TEXT,
  rating_avg REAL NOT NULL DEFAULT 0,
  rating_count INTEGER NOT NULL DEFAULT 0,
  verified INTEGER NOT NULL DEFAULT 0,
  accepting_offers INTEGER NOT NULL DEFAULT 1,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_worker_specialty ON worker_profiles(specialty_id);
CREATE INDEX IF NOT EXISTS idx_worker_gov ON worker_profiles(governorate_id);

CREATE TABLE IF NOT EXISTS worker_skills (
  id INTEGER PRIMARY KEY,
  worker_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  skill TEXT NOT NULL,
  level INTEGER NOT NULL DEFAULT 3 CHECK (level BETWEEN 1 AND 5),
  UNIQUE (worker_user_id, skill)
);

CREATE TABLE IF NOT EXISTS worker_experience (
  id INTEGER PRIMARY KEY,
  worker_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  org_name TEXT NOT NULL,
  position TEXT,
  years REAL NOT NULL DEFAULT 0,
  description TEXT,
  started_at TEXT,
  ended_at TEXT
);

CREATE TABLE IF NOT EXISTS worker_portfolio (
  id TEXT PRIMARY KEY,
  worker_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  image_url TEXT NOT NULL,
  description TEXT,
  tags TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS worker_availability (
  id INTEGER PRIMARY KEY,
  worker_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  from_hour TEXT,
  to_hour TEXT
);

-- ========= الورش =========
CREATE TABLE IF NOT EXISTS workshops (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL UNIQUE REFERENCES organizations(id) ON DELETE CASCADE,
  about TEXT,
  cover_url TEXT,
  governorate_id INTEGER REFERENCES governorates(id),
  city TEXT,
  address TEXT,
  machines_count INTEGER NOT NULL DEFAULT 0 CHECK (machines_count >= 0),
  workers_count INTEGER NOT NULL DEFAULT 0 CHECK (workers_count >= 0),
  capacity_per_day INTEGER NOT NULL DEFAULT 0 CHECK (capacity_per_day >= 0),
  capacity_unit TEXT NOT NULL DEFAULT 'قطعة/يوم',
  min_order_qty INTEGER NOT NULL DEFAULT 1,
  lead_time_days INTEGER,
  accepting_orders INTEGER NOT NULL DEFAULT 1,
  rating_avg REAL NOT NULL DEFAULT 0,
  rating_count INTEGER NOT NULL DEFAULT 0,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS workshop_machines (
  id TEXT PRIMARY KEY,
  workshop_id TEXT NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
  machine_type TEXT NOT NULL,
  brand TEXT,
  count INTEGER NOT NULL DEFAULT 1,
  notes TEXT
);

CREATE TABLE IF NOT EXISTS workshop_skills (
  id INTEGER PRIMARY KEY,
  workshop_id TEXT NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
  specialty_id INTEGER NOT NULL REFERENCES specialties(id)
);

CREATE TABLE IF NOT EXISTS workshop_products (
  id INTEGER PRIMARY KEY,
  workshop_id TEXT NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
  product_type TEXT NOT NULL,
  image_url TEXT,
  note TEXT
);

CREATE TABLE IF NOT EXISTS workshop_portfolio (
  id TEXT PRIMARY KEY,
  workshop_id TEXT NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  image_url TEXT,
  description TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS production_capacity (
  id INTEGER PRIMARY KEY,
  workshop_id TEXT NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
  product_type TEXT NOT NULL,
  daily_capacity INTEGER NOT NULL CHECK (daily_capacity >= 0),
  unit_price_min REAL,
  unit_price_max REAL,
  notes TEXT
);

-- ========= الخدمات المستقلة =========
CREATE TABLE IF NOT EXISTS services (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  service_type TEXT NOT NULL CHECK (service_type IN ('PATTERN','CUTTING','EMBROIDERY','FINISHING','MAINTENANCE','SAMPLING','TECHNICAL','OTHER')),
  title TEXT NOT NULL,
  description TEXT,
  price_from REAL,
  unit TEXT,
  delivery_days INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_services_type ON services(service_type);

-- ========= الوظائف =========
CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  specialty_id INTEGER REFERENCES specialties(id),
  skills TEXT,
  employment_type TEXT NOT NULL CHECK (employment_type IN ('FULL_TIME','PART_TIME','DAILY','PIECE','TEMPORARY','SEASONAL')),
  headcount INTEGER NOT NULL DEFAULT 1 CHECK (headcount >= 1),
  governorate_id INTEGER REFERENCES governorates(id),
  city TEXT,
  experience_required INTEGER NOT NULL DEFAULT 0,
  wage REAL,
  wage_type TEXT CHECK (wage_type IN ('FULL_TIME','PART_TIME','DAILY','PIECE','TEMPORARY','SEASONAL')),
  hours_per_day REAL,
  start_date TEXT,
  conditions TEXT,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PUBLISHED','REVIEWING','ACCEPTED','CLOSED')),
  views_count INTEGER NOT NULL DEFAULT 0,
  applications_count INTEGER NOT NULL DEFAULT 0,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  closed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status);
CREATE INDEX IF NOT EXISTS idx_jobs_gov ON jobs(governorate_id);
CREATE INDEX IF NOT EXISTS idx_jobs_org ON jobs(organization_id);

CREATE TABLE IF NOT EXISTS job_requirements (
  id INTEGER PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  requirement TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS job_applications (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  worker_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'SENT' CHECK (status IN ('SENT','VIEWED','SHORTLISTED','ACCEPTED','REJECTED','WITHDRAWN')),
  cover_note TEXT,
  expected_wage REAL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (job_id, worker_user_id)
);
CREATE INDEX IF NOT EXISTS idx_apps_worker ON job_applications(worker_user_id);

CREATE TABLE IF NOT EXISTS job_offers (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  worker_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','ACCEPTED','DECLINED','EXPIRED')),
  wage REAL,
  wage_type TEXT,
  start_date TEXT,
  message TEXT,
  created_at TEXT NOT NULL,
  responded_at TEXT
);

-- ========= طلبيات الإنتاج =========
CREATE TABLE IF NOT EXISTS production_orders (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  product_type TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  design_url TEXT,
  specs TEXT,
  materials TEXT,
  target_price REAL CHECK (target_price IS NULL OR target_price >= 0),
  currency TEXT NOT NULL DEFAULT 'EGP',
  deadline TEXT,
  quality_terms TEXT,
  delivery_location TEXT,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PUBLISHED','RECEIVING_OFFERS','REVIEWING_OFFERS','AWARDED','IN_PRODUCTION','QUALITY_REVIEW','DELIVERED','COMPLETED','CANCELLED','DISPUTED')),
  awarded_bid_id TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_porders_status ON production_orders(status);
CREATE INDEX IF NOT EXISTS idx_porders_org ON production_orders(organization_id);

CREATE TABLE IF NOT EXISTS production_specs (
  id INTEGER PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES production_orders(id) ON DELETE CASCADE,
  spec_key TEXT NOT NULL,
  spec_value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS production_bids (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES production_orders(id) ON DELETE CASCADE,
  bidder_organization_id TEXT NOT NULL REFERENCES organizations(id),
  unit_price REAL NOT NULL CHECK (unit_price > 0),
  total_price REAL NOT NULL CHECK (total_price > 0),
  duration_days INTEGER NOT NULL CHECK (duration_days > 0),
  monthly_capacity INTEGER,
  conditions TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN ('SUBMITTED','UNDER_REVIEW','ACCEPTED','REJECTED','WITHDRAWN')),
  created_at TEXT NOT NULL,
  UNIQUE (order_id, bidder_organization_id)
);
CREATE INDEX IF NOT EXISTS idx_bids_order ON production_bids(order_id);

CREATE TABLE IF NOT EXISTS production_bid_items (
  id INTEGER PRIMARY KEY,
  bid_id TEXT NOT NULL REFERENCES production_bids(id) ON DELETE CASCADE,
  item_desc TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  unit_price REAL NOT NULL DEFAULT 0,
  total_price REAL NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS production_agreements (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL UNIQUE REFERENCES production_orders(id) ON DELETE CASCADE,
  bid_id TEXT NOT NULL REFERENCES production_bids(id),
  factory_organization_id TEXT NOT NULL REFERENCES organizations(id),
  workshop_organization_id TEXT NOT NULL REFERENCES organizations(id),
  unit_price REAL NOT NULL,
  total_price REAL NOT NULL,
  duration_days INTEGER NOT NULL,
  deadline TEXT,
  terms_snapshot TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','COMPLETED','CANCELLED','DISPUTED')),
  created_at TEXT NOT NULL,
  signed_factory_at TEXT,
  signed_workshop_at TEXT,
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS production_milestones (
  id TEXT PRIMARY KEY,
  agreement_id TEXT NOT NULL REFERENCES production_agreements(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL DEFAULT 1,
  title TEXT NOT NULL,
  description TEXT,
  due_date TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','IN_PROGRESS','DONE','LATE','CANCELLED')),
  done_at TEXT
);

CREATE TABLE IF NOT EXISTS production_deliveries (
  id TEXT PRIMARY KEY,
  agreement_id TEXT NOT NULL REFERENCES production_agreements(id) ON DELETE CASCADE,
  milestone_id TEXT REFERENCES production_milestones(id) ON DELETE SET NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED')),
  delivered_at TEXT NOT NULL,
  reviewed_at TEXT
);

-- ========= المراسلات =========
CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  worker_user_id TEXT NOT NULL REFERENCES users(id),
  subject TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','ARCHIVED','BLOCKED_BY_WORKER','BLOCKED_ADMIN')),
  last_message_at TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (organization_id, worker_user_id)
);
CREATE INDEX IF NOT EXISTS idx_conv_worker ON conversations(worker_user_id);
CREATE INDEX IF NOT EXISTS idx_conv_org ON conversations(organization_id);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_type TEXT NOT NULL CHECK (sender_type IN ('EMPLOYER','WORKER','SYSTEM')),
  sender_user_id TEXT REFERENCES users(id),
  body TEXT NOT NULL,
  attachment_url TEXT,
  read_at TEXT,
  idempotency_key TEXT UNIQUE,
  is_free INTEGER NOT NULL DEFAULT 0,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id, created_at);

CREATE TABLE IF NOT EXISTS message_attachments (
  id TEXT PRIMARY KEY,
  message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  file_url TEXT NOT NULL,
  file_type TEXT,
  file_name TEXT,
  file_size INTEGER
);

-- ========= الباقات والاشتراكات ومحرك الرسائل =========
CREATE TABLE IF NOT EXISTS message_plans (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  price REAL NOT NULL CHECK (price >= 0),
  currency TEXT NOT NULL DEFAULT 'EGP',
  billing_period TEXT NOT NULL DEFAULT 'MONTHLY' CHECK (billing_period IN ('MONTHLY','QUARTERLY','YEARLY')),
  included_messages INTEGER NOT NULL CHECK (included_messages >= 0),
  unique_worker_limit INTEGER NOT NULL CHECK (unique_worker_limit >= 0),
  active_jobs_limit INTEGER NOT NULL CHECK (active_jobs_limit >= 0),
  production_orders_limit INTEGER NOT NULL CHECK (production_orders_limit >= 0),
  member_limit INTEGER NOT NULL DEFAULT 1 CHECK (member_limit >= 1),
  search_features TEXT,
  visibility TEXT NOT NULL DEFAULT 'BASIC' CHECK (visibility IN ('BASIC','PROFESSIONAL','ADVANCED')),
  reserve_pack_allowed INTEGER NOT NULL DEFAULT 1,
  active INTEGER NOT NULL DEFAULT 1,
  is_default INTEGER NOT NULL DEFAULT 0,
  promo_price REAL,
  promo_until TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  plan_id TEXT NOT NULL REFERENCES message_plans(id),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('TRIAL','ACTIVE','PAST_DUE','EXPIRED','CANCELLED')),
  started_at TEXT NOT NULL,
  current_period_start TEXT NOT NULL,
  current_period_end TEXT NOT NULL,
  renewal_mode TEXT NOT NULL DEFAULT 'MANUAL' CHECK (renewal_mode IN ('AUTO','MANUAL')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_subs_org ON subscriptions(organization_id);

CREATE TABLE IF NOT EXISTS message_entitlements (
  id TEXT PRIMARY KEY,
  subscription_id TEXT NOT NULL UNIQUE REFERENCES subscriptions(id) ON DELETE CASCADE,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  allocated_messages INTEGER NOT NULL CHECK (allocated_messages >= 0),
  used_messages INTEGER NOT NULL DEFAULT 0 CHECK (used_messages >= 0 AND used_messages <= allocated_messages),
  unique_worker_limit INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reserve_wallets (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL UNIQUE REFERENCES organizations(id) ON DELETE CASCADE,
  balance INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reserve_transactions (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  transaction_type TEXT NOT NULL CHECK (transaction_type IN ('PURCHASE','DEDUCTION','REFUND','ADJUSTMENT_ADD','ADJUSTMENT_SUB','EXPIRY','GRANT')),
  quantity INTEGER NOT NULL,
  balance_before INTEGER NOT NULL,
  balance_after INTEGER NOT NULL,
  source TEXT,
  reference_id TEXT,
  idempotency_key TEXT UNIQUE,
  reason TEXT,
  performed_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reserve_tx_org ON reserve_transactions(organization_id, created_at);

CREATE TABLE IF NOT EXISTS message_usage (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  conversation_id TEXT NOT NULL,
  message_id TEXT NOT NULL UNIQUE REFERENCES messages(id) ON DELETE CASCADE,
  recipient_worker_id TEXT NOT NULL REFERENCES users(id),
  credit_source TEXT NOT NULL CHECK (credit_source IN ('PACKAGE','RESERVE')),
  quantity INTEGER NOT NULL DEFAULT 1,
  subscription_id TEXT REFERENCES subscriptions(id),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_usage_org ON message_usage(organization_id, created_at);

CREATE TABLE IF NOT EXISTS subscription_worker_reach (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  subscription_id TEXT NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
  worker_id TEXT NOT NULL REFERENCES users(id),
  first_contact_at TEXT NOT NULL,
  UNIQUE (organization_id, subscription_id, worker_id)
);

CREATE TABLE IF NOT EXISTS reserve_packs (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  units INTEGER NOT NULL CHECK (units > 0),
  price REAL NOT NULL CHECK (price > 0),
  currency TEXT NOT NULL DEFAULT 'EGP',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

-- ========= الفواتير والمدفوعات =========
CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organizations(id),
  kind TEXT NOT NULL CHECK (kind IN ('SUBSCRIPTION','RESERVE_PACK')),
  action TEXT NOT NULL CHECK (action IN ('PLAN_CHANGE','RENEWAL','RESERVE_PACK')),
  reference_id TEXT,
  description TEXT NOT NULL,
  amount REAL NOT NULL CHECK (amount >= 0),
  currency TEXT NOT NULL DEFAULT 'EGP',
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','PAID','CANCELLED','REFUNDED')),
  period_start TEXT,
  period_end TEXT,
  created_at TEXT NOT NULL,
  paid_at TEXT,
  due_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_invoices_org ON invoices(organization_id, created_at);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  method TEXT NOT NULL DEFAULT 'ADMIN_CONFIRMED' CHECK (method IN ('ADMIN_CONFIRMED','PROVIDER')),
  provider_ref TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','CONFIRMED','FAILED')),
  confirmed_by TEXT REFERENCES users(id),
  confirmed_at TEXT,
  created_at TEXT NOT NULL
);

-- ========= التقييمات =========
CREATE TABLE IF NOT EXISTS reviews (
  id TEXT PRIMARY KEY,
  agreement_id TEXT REFERENCES production_agreements(id) ON DELETE SET NULL,
  job_id TEXT REFERENCES jobs(id) ON DELETE SET NULL,
  reviewer_user_id TEXT NOT NULL REFERENCES users(id),
  reviewee_user_id TEXT REFERENCES users(id),
  reviewee_organization_id TEXT REFERENCES organizations(id),
  reviewee_worker_id TEXT REFERENCES users(id),
  direction TEXT NOT NULL CHECK (direction IN ('FACTORY_TO_WORKSHOP','WORKSHOP_TO_FACTORY','EMPLOYER_TO_WORKER','WORKER_TO_EMPLOYER')),
  quality_score INTEGER NOT NULL CHECK (quality_score BETWEEN 1 AND 5),
  commitment_score INTEGER NOT NULL CHECK (commitment_score BETWEEN 1 AND 5),
  communication_score INTEGER NOT NULL CHECK (communication_score BETWEEN 1 AND 5),
  skill_score INTEGER NOT NULL CHECK (skill_score BETWEEN 1 AND 5),
  respect_score INTEGER NOT NULL CHECK (respect_score BETWEEN 1 AND 5),
  overall REAL NOT NULL,
  comment TEXT,
  status TEXT NOT NULL DEFAULT 'PUBLISHED' CHECK (status IN ('PUBLISHED','HIDDEN')),
  created_at TEXT NOT NULL
);

-- ========= الإدارة =========
CREATE TABLE IF NOT EXISTS admin_permissions (
  id INTEGER PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  permission TEXT NOT NULL,
  granted_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL,
  UNIQUE (user_id, permission)
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_user_id TEXT REFERENCES users(id),
  organization_id TEXT REFERENCES organizations(id),
  action TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  quantity INTEGER,
  balance_before INTEGER,
  balance_after INTEGER,
  reason TEXT,
  reference_id TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);

CREATE TABLE IF NOT EXISTS moderation_reports (
  id TEXT PRIMARY KEY,
  reporter_user_id TEXT NOT NULL REFERENCES users(id),
  target_type TEXT NOT NULL CHECK (target_type IN ('USER','MESSAGE','CONVERSATION','JOB','ORDER','ORGANIZATION','REVIEW')),
  target_id TEXT NOT NULL,
  conversation_id TEXT REFERENCES conversations(id),
  reason TEXT NOT NULL,
  details TEXT,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','REVIEWING','RESOLVED','DISMISSED')),
  created_at TEXT NOT NULL,
  resolved_at TEXT,
  resolved_by TEXT REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT,
  link TEXT,
  read_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS system_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  description TEXT,
  updated_at TEXT NOT NULL
);

-- ========= رفع الصور (5.6): مخزن موحد بسياق ومُلكية =========
CREATE TABLE IF NOT EXISTS uploaded_images (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  owner_org_id TEXT REFERENCES organizations(id) ON DELETE CASCADE,
  context TEXT NOT NULL CHECK (context IN ('WORKER_PORTFOLIO','WORKSHOP_GALLERY','FACTORY_GALLERY','PRODUCTION_ORDER','GENERAL')),
  ref_id TEXT,
  caption TEXT,
  mime TEXT NOT NULL,
  bytes INTEGER NOT NULL CHECK (bytes BETWEEN 1 AND 4194304),
  data BLOB NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','HIDDEN','DELETED')),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_images_owner ON uploaded_images(owner_user_id);
CREATE INDEX IF NOT EXISTS idx_images_ctx ON uploaded_images(context, ref_id);

-- ========= تحصين التكامل (نفس 0014 في خادم PostgreSQL) =========
-- تقييم واحد لكل (اتفاقية، اتجاه) و(وظيفة، اتجاه) + عرض عمل قائم واحد
CREATE UNIQUE INDEX IF NOT EXISTS uq_reviews_agreement_direction ON reviews(agreement_id, direction) WHERE agreement_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_reviews_job_direction ON reviews(job_id, direction) WHERE job_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_job_offers_pending ON job_offers(job_id, worker_user_id) WHERE status = 'PENDING';

-- ========= سجل المخطط =========
CREATE TABLE IF NOT EXISTS preview_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;
