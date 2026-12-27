-- OVA Akıllı Çiftlik 3.0 Şema Genişletmeleri (MySQL 8 / MariaDB uyumlu)

ALTER TABLE users ADD COLUMN allowed_farm_ids TEXT NULL;
ALTER TABLE users ADD COLUMN preferences TEXT NULL;

ALTER TABLE fields ADD COLUMN deed_area_dekar DECIMAL(12,2) NULL;
ALTER TABLE fields ADD COLUMN boundary_source VARCHAR(120) NULL;
ALTER TABLE fields ADD COLUMN boundary_verified VARCHAR(40) NOT NULL DEFAULT 'manuel';
ALTER TABLE fields ADD COLUMN boundary_checked_at DATETIME NULL;
ALTER TABLE fields ADD COLUMN elevation_m DECIMAL(8,2) NULL;
ALTER TABLE fields ADD COLUMN irrigation_type VARCHAR(80) NULL;

CREATE TABLE IF NOT EXISTS parcel_archives (
  id INT AUTO_INCREMENT PRIMARY KEY,
  farm_id INT NOT NULL,
  city VARCHAR(100) NOT NULL,
  district VARCHAR(100) NOT NULL,
  neighborhood VARCHAR(120) NOT NULL,
  block_no VARCHAR(12) NOT NULL,
  parcel_no VARCHAR(12) NOT NULL,
  area_dekar DECIMAL(12,2) NOT NULL DEFAULT 0,
  deed_area_dekar DECIMAL(12,2) NULL,
  latitude DECIMAL(10,7) NULL,
  longitude DECIMAL(10,7) NULL,
  polygon_geojson LONGTEXT NOT NULL,
  source VARCHAR(120) NOT NULL DEFAULT 'Kullanıcı GeoJSON Arşivi',
  verified_status VARCHAR(40) NOT NULL DEFAULT 'arsiv',
  checked_at DATETIME NULL,
  created_by INT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_parcel_archive_key (farm_id, city, district, neighborhood, block_no, parcel_no),
  CONSTRAINT fk_parcel_arch_farm FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE barns ADD COLUMN ventilation_status VARCHAR(60) NULL;
ALTER TABLE barns ADD COLUMN hygiene_status VARCHAR(60) NULL;
ALTER TABLE barns ADD COLUMN temperature_target VARCHAR(40) NULL;

CREATE TABLE IF NOT EXISTS animal_weights (
  id INT AUTO_INCREMENT PRIMARY KEY,
  farm_id INT NOT NULL,
  animal_id INT NOT NULL,
  weigh_date DATE NOT NULL,
  weight_kg DECIMAL(8,2) NOT NULL,
  notes VARCHAR(300) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_aw_farm FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE,
  CONSTRAINT fk_aw_animal FOREIGN KEY (animal_id) REFERENCES animals(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS milk_tanks (
  id INT AUTO_INCREMENT PRIMARY KEY,
  farm_id INT NOT NULL,
  name VARCHAR(140) NOT NULL,
  capacity_liters DECIMAL(12,2) NOT NULL DEFAULT 0,
  current_liters DECIMAL(12,2) NOT NULL DEFAULT 0,
  temperature_c DECIMAL(5,2) NULL,
  last_cleaned_at DATE NULL,
  notes VARCHAR(400) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_mt_farm FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS milk_records (
  id INT AUTO_INCREMENT PRIMARY KEY,
  farm_id INT NOT NULL,
  tank_id INT NULL,
  animal_id INT NULL,
  record_date DATE NOT NULL,
  shift VARCHAR(20) NOT NULL DEFAULT 'gunluk',
  liters DECIMAL(10,2) NOT NULL DEFAULT 0,
  waste_liters DECIMAL(10,2) NOT NULL DEFAULT 0,
  fat_pct DECIMAL(5,2) NULL,
  protein_pct DECIMAL(5,2) NULL,
  scc INT NULL,
  quality_grade VARCHAR(40) NULL,
  sale_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
  notes VARCHAR(400) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_mr_farm FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE stock_items ADD COLUMN lot_no VARCHAR(80) NULL;
ALTER TABLE stock_items ADD COLUMN supplier_name VARCHAR(160) NULL;

ALTER TABLE stock_movements MODIFY COLUMN movement_type VARCHAR(30) NOT NULL;
ALTER TABLE stock_movements ADD COLUMN target_warehouse_id INT NULL;
ALTER TABLE stock_movements ADD COLUMN lot_no VARCHAR(80) NULL;
ALTER TABLE stock_movements ADD COLUMN supplier_name VARCHAR(160) NULL;

ALTER TABLE finance_transactions ADD COLUMN is_reversal TINYINT(1) NOT NULL DEFAULT 0;
ALTER TABLE finance_transactions ADD COLUMN reversal_of_id INT NULL;
ALTER TABLE finance_transactions ADD COLUMN created_by INT NULL;

ALTER TABLE equipment ADD COLUMN working_hours DECIMAL(10,1) NOT NULL DEFAULT 0;
ALTER TABLE equipment ADD COLUMN fuel_type VARCHAR(40) NULL;

CREATE TABLE IF NOT EXISTS equipment_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  farm_id INT NOT NULL,
  equipment_id INT NOT NULL,
  log_date DATE NOT NULL,
  hours_added DECIMAL(8,1) NOT NULL DEFAULT 0,
  total_hours DECIMAL(10,1) NOT NULL DEFAULT 0,
  fuel_liters DECIMAL(10,2) NOT NULL DEFAULT 0,
  fuel_cost DECIMAL(14,2) NOT NULL DEFAULT 0,
  operator_name VARCHAR(140) NULL,
  field_id INT NULL,
  notes VARCHAR(400) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_eql_farm FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE,
  CONSTRAINT fk_eql_eq FOREIGN KEY (equipment_id) REFERENCES equipment(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE tasks ADD COLUMN recurrence VARCHAR(30) NOT NULL DEFAULT 'yok';
ALTER TABLE tasks ADD COLUMN duration_minutes INT NULL;

ALTER TABLE notifications ADD COLUMN dedup_key VARCHAR(160) NULL;
ALTER TABLE notifications ADD COLUMN related_type VARCHAR(60) NULL;
ALTER TABLE notifications ADD COLUMN related_id INT NULL;

CREATE TABLE IF NOT EXISTS iot_devices (
  id INT AUTO_INCREMENT PRIMARY KEY,
  farm_id INT NOT NULL,
  name VARCHAR(160) NOT NULL,
  device_type VARCHAR(40) NOT NULL DEFAULT 'esp32',
  location_label VARCHAR(160) NULL,
  field_id INT NULL,
  barn_id INT NULL,
  token_hash VARCHAR(128) NOT NULL,
  token_prefix VARCHAR(20) NOT NULL,
  min_temp DECIMAL(6,2) NULL,
  max_temp DECIMAL(6,2) NULL,
  min_soil_moisture DECIMAL(6,2) NULL,
  min_water_level DECIMAL(6,2) NULL,
  last_seen_at DATETIME NULL,
  is_demo TINYINT(1) NOT NULL DEFAULT 0,
  status VARCHAR(30) NOT NULL DEFAULT 'aktif',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_iotd_farm FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS iot_readings (
  id INT AUTO_INCREMENT PRIMARY KEY,
  farm_id INT NOT NULL,
  device_id INT NOT NULL,
  recorded_at DATETIME NOT NULL,
  temperature DECIMAL(6,2) NULL,
  humidity DECIMAL(6,2) NULL,
  soil_moisture DECIMAL(6,2) NULL,
  water_level DECIMAL(6,2) NULL,
  is_demo TINYINT(1) NOT NULL DEFAULT 0,
  raw_payload TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_iotr_farm FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE,
  CONSTRAINT fk_iotr_dev FOREIGN KEY (device_id) REFERENCES iot_devices(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
