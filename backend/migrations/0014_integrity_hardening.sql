-- 0014: تحصين قيود التكامل — منع التقييم المزدوج والعروض المكررة على مستوى القاعدة
-- (سد ثغرات السباق الزمني TOCTOU في فحوص SELECT-then-INSERT)

-- تقييم واحد لكل (اتفاقية، اتجاه) — الطرف لا يقيّم نفس الاتفاقية مرتين مهما تزامنت الطلبات
CREATE UNIQUE INDEX IF NOT EXISTS uq_reviews_agreement_direction
    ON reviews (agreement_id, direction)
    WHERE agreement_id IS NOT NULL;

-- تقييم واحد لكل (وظيفة، اتجاه)
CREATE UNIQUE INDEX IF NOT EXISTS uq_reviews_job_direction
    ON reviews (job_id, direction)
    WHERE job_id IS NOT NULL;

-- عرض عمل قائم واحد لكل (وظيفة، عامل) — لا إغراق العامل بإشعارات عروض مكررة
CREATE UNIQUE INDEX IF NOT EXISTS uq_job_offers_pending
    ON job_offers (job_id, worker_user_id)
    WHERE status = 'PENDING';

-- فهارس لمسارات الفحص الساخنة
CREATE INDEX IF NOT EXISTS idx_reviews_agreement ON reviews (agreement_id);
CREATE INDEX IF NOT EXISTS idx_reviews_job ON reviews (job_id);
CREATE INDEX IF NOT EXISTS idx_job_offers_job ON job_offers (job_id);
