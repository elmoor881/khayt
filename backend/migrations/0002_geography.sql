-- 0002: الجغرافيا (Egypt) + التخصصات
CREATE TABLE governorates (
    id SERIAL PRIMARY KEY,
    name_ar TEXT NOT NULL UNIQUE,
    name_en TEXT NOT NULL
);

CREATE TABLE cities (
    id SERIAL PRIMARY KEY,
    governorate_id INT NOT NULL REFERENCES governorates(id) ON DELETE CASCADE,
    name_ar TEXT NOT NULL
);
CREATE INDEX idx_cities_gov ON cities(governorate_id);

CREATE TABLE specialties (
    id SERIAL PRIMARY KEY,
    name_ar TEXT NOT NULL UNIQUE,
    name_en TEXT NOT NULL
);
