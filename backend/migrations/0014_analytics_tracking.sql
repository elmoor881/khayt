-- 0014: Analytics and marketing measurement configuration
-- Public identifiers only; no access tokens or secrets are stored here.
INSERT INTO system_settings (key, value, description, updated_at) VALUES
  ('analytics_google_enabled', 'false', 'تفعيل Google Analytics 4', now()),
  ('analytics_google_measurement_id', '', 'معرّف قياس Google Analytics 4 — يبدأ بـ G-', now()),
  ('analytics_meta_enabled', 'false', 'تفعيل Meta Pixel', now()),
  ('analytics_meta_pixel_id', '', 'معرّف Meta Pixel الرقمي', now()),
  ('analytics_consent_required', 'true', 'طلب موافقة الزائر قبل تشغيل أدوات التتبع', now()),
  ('analytics_track_page_views', 'true', 'تسجيل مشاهدات الصفحات', now())
ON CONFLICT (key) DO NOTHING;