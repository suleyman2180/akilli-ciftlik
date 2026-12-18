-- Çınar Akıllı Çiftlik Yönetim Sistemi - Başlangıç Veritabanı Şeması (MySQL 8 / MariaDB)

CREATE TABLE IF NOT EXISTS schema_migrations (
  id INT AUTO_INCREMENT PRIMARY KEY,
  migration VARCHAR(255) NOT NULL UNIQUE,
  applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(80) NOT NULL UNIQUE,
  full_name VARCHAR(150) NOT NULL,
  email VARCHAR(180) NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('admin','manager','worker','viewer') NOT NULL DEFAULT 'manager',
  active TINYINT(1) NOT NULL DEFAULT 1,
  last_login_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS farms (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(180) NOT NULL,
  logo_url VARCHAR(500) NULL,
  address TEXT NULL,
  city VARCHAR(100) NULL,
  district VARCHAR(100) NULL,
  neighborhood VARCHAR(120) NULL,
  latitude DECIMAL(10,7) NULL,
  longitude DECIMAL(10,7) NULL,
  phone VARCHAR(40) NULL,
  email VARCHAR(180) NULL,
  notes TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS farm_documents (
  id INT AUTO_INCREMENT PRIMARY KEY,
  farm_id INT NOT NULL,
  title VARCHAR(200) NOT NULL,
  doc_type VARCHAR(80) NULL,
  file_path VARCHAR(500) NOT NULL,
  notes TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_farm_docs_farm FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS farm_photos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  farm_id INT NOT NULL,
  caption VARCHAR(200) NULL,
  file_path VARCHAR(500) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_farm_photos_farm FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS fields (
  id INT AUTO_INCREMENT PRIMARY KEY,
  farm_id INT NOT NULL,
  name VARCHAR(180) NOT NULL,
  field_type ENUM('tarla','mera','bahce','arsa','su_kaynagi') NOT NULL DEFAULT 'tarla',
  address TEXT NULL,
  city VARCHAR(100) NULL,
  district VARCHAR(100) NULL,
  neighborhood VARCHAR(120) NULL,
  latitude DECIMAL(10,7) NULL,
  longitude DECIMAL(10,7) NULL,
  area_dekar DECIMAL(12,2) NOT NULL DEFAULT 0,
  area_hectare DECIMAL(12,4) NOT NULL DEFAULT 0,
  soil_type VARCHAR(120) NULL,
  soil_properties TEXT NULL,
  polygon_geojson JSON NULL,
  photos JSON NULL,
  notes TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_fields_farm FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS soil_analyses (
  id INT AUTO_INCREMENT PRIMARY KEY,
  farm_id INT NOT NULL,
  field_id INT NOT NULL,
  analysis_date DATE NOT NULL,
  ph DECIMAL(4,2) NULL,
  nitrogen VARCHAR(60) NULL,
  phosphorus VARCHAR(60) NULL,
  potassium VARCHAR(60) NULL,
  organic_matter VARCHAR(60) NULL,
  summary TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_soil_farm FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE,
  CONSTRAINT fk_soil_field FOREIGN KEY (field_id) REFERENCES fields(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS crops (
  id INT AUTO_INCREMENT PRIMARY KEY,
  farm_id INT NOT NULL,
  field_id INT NOT NULL,
  season VARCHAR(60) NOT NULL,
  crop_name VARCHAR(150) NOT NULL,
  seed_type VARCHAR(150) NULL,
  sowing_date DATE NULL,
  expected_harvest_date DATE NULL,
  actual_harvest_date DATE NULL,
  harvest_amount DECIMAL(12,2) NULL,
  harvest_unit VARCHAR(30) DEFAULT 'kg',
  production_cost DECIMAL(14,2) NOT NULL DEFAULT 0,
  sales_revenue DECIMAL(14,2) NOT NULL DEFAULT 0,
  status ENUM('planlandi','ekildi','gelisiyor','hasat_edildi','iptal') NOT NULL DEFAULT 'ekildi',
  notes TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_crops_farm FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE,
  CONSTRAINT fk_crops_field FOREIGN KEY (field_id) REFERENCES fields(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS crop_operations (
  id INT AUTO_INCREMENT PRIMARY KEY,
  farm_id INT NOT NULL,
  crop_id INT NOT NULL,
  op_type ENUM('gubreleme','sulama','ilaclama','hasat','diger') NOT NULL,
  op_date DATE NOT NULL,
  material_name VARCHAR(180) NULL,
  quantity DECIMAL(12,2) NULL,
  unit VARCHAR(30) NULL,
  cost DECIMAL(14,2) NOT NULL DEFAULT 0,
  notes TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_crop_ops_farm FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE,
  CONSTRAINT fk_crop_ops_crop FOREIGN KEY (crop_id) REFERENCES crops(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS barns (
  id INT AUTO_INCREMENT PRIMARY KEY,
  farm_id INT NOT NULL,
  name VARCHAR(160) NOT NULL,
  barn_type VARCHAR(80) DEFAULT 'Ahır',
  capacity INT NOT NULL DEFAULT 0,
  occupied INT NOT NULL DEFAULT 0,
  address VARCHAR(255) NULL,
  latitude DECIMAL(10,7) NULL,
  longitude DECIMAL(10,7) NULL,
  photo_url VARCHAR(500) NULL,
  last_cleaning_date DATE NULL,
  next_cleaning_date DATE NULL,
  notes TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_barns_farm FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS barn_compartments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  farm_id INT NOT NULL,
  barn_id INT NOT NULL,
  name VARCHAR(120) NOT NULL,
  capacity INT NOT NULL DEFAULT 0,
  notes TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_comp_farm FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE,
  CONSTRAINT fk_comp_barn FOREIGN KEY (barn_id) REFERENCES barns(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS animals (
  id INT AUTO_INCREMENT PRIMARY KEY,
  farm_id INT NOT NULL,
  tag_id VARCHAR(80) NOT NULL,
  name VARCHAR(140) NOT NULL DEFAULT 'İsimsiz hayvan',
  type VARCHAR(80) NOT NULL,
  breed VARCHAR(100) NULL,
  sex ENUM('Dişi','Erkek') NOT NULL DEFAULT 'Dişi',
  birth_date DATE NULL,
  age VARCHAR(50) NULL,
  mother_tag_id VARCHAR(80) NULL,
  father_tag_id VARCHAR(80) NULL,
  purchase_date DATE NULL,
  purchase_price DECIMAL(14,2) NULL,
  sale_date DATE NULL,
  sale_price DECIMAL(14,2) NULL,
  barn_id INT NULL,
  barn_name VARCHAR(160) NULL,
  compartment_id INT NULL,
  compartment_name VARCHAR(120) NULL,
  field_id INT NULL,
  photo LONGTEXT NULL,
  status ENUM('aktif','satildi','arsivlendi','vefat') NOT NULL DEFAULT 'aktif',
  archived_at DATETIME NULL,
  notes TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_farm_tag (farm_id, tag_id),
  CONSTRAINT fk_animals_farm FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS animal_movements (
  id INT AUTO_INCREMENT PRIMARY KEY,
  farm_id INT NOT NULL,
  animal_id INT NOT NULL,
  from_location VARCHAR(200) NULL,
  to_location VARCHAR(200) NOT NULL,
  moved_at DATETIME NOT NULL,
  reason VARCHAR(255) NULL,
  created_by INT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_mov_farm FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE,
  CONSTRAINT fk_mov_animal FOREIGN KEY (animal_id) REFERENCES animals(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS health_records (
  id INT AUTO_INCREMENT PRIMARY KEY,
  farm_id INT NOT NULL,
  animal_id INT NOT NULL,
  record_type ENUM('asi','hastalik','veteriner','tedavi','ilac','kontrol') NOT NULL,
  title VARCHAR(200) NOT NULL,
  record_date DATE NOT NULL,
  next_check_date DATE NULL,
  veterinarian VARCHAR(150) NULL,
  medication VARCHAR(180) NULL,
  dosage VARCHAR(100) NULL,
  cost DECIMAL(14,2) NOT NULL DEFAULT 0,
  status ENUM('planlandi','tamamlandi','takipte') NOT NULL DEFAULT 'tamamlandi',
  notes TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_health_farm FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE,
  CONSTRAINT fk_health_animal FOREIGN KEY (animal_id) REFERENCES animals(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS breeding_records (
  id INT AUTO_INCREMENT PRIMARY KEY,
  farm_id INT NOT NULL,
  mother_animal_id INT NOT NULL,
  father_tag_id VARCHAR(80) NULL,
  mating_date DATE NULL,
  expected_birth_date DATE NULL,
  actual_birth_date DATE NULL,
  offspring_count INT DEFAULT 0,
  offspring_tags VARCHAR(255) NULL,
  status ENUM('gebe','dogum_yapti','basarisiz','takipte') NOT NULL DEFAULT 'takipte',
  notes TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_breed_farm FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE,
  CONSTRAINT fk_breed_mother FOREIGN KEY (mother_animal_id) REFERENCES animals(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS warehouses (
  id INT AUTO_INCREMENT PRIMARY KEY,
  farm_id INT NOT NULL,
  name VARCHAR(160) NOT NULL,
  location VARCHAR(200) NULL,
  capacity_note VARCHAR(120) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_wh_farm FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS stock_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  farm_id INT NOT NULL,
  warehouse_id INT NULL,
  name VARCHAR(180) NOT NULL,
  category VARCHAR(80) DEFAULT 'Yem',
  amount DECIMAL(14,2) NOT NULL DEFAULT 0,
  unit VARCHAR(30) NOT NULL DEFAULT 'kg',
  min_limit DECIMAL(14,2) NOT NULL DEFAULT 0,
  unit_cost DECIMAL(14,2) NOT NULL DEFAULT 0,
  expiry_date DATE NULL,
  daily_consumption DECIMAL(12,2) NOT NULL DEFAULT 0,
  notes TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_stock_farm FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS stock_movements (
  id INT AUTO_INCREMENT PRIMARY KEY,
  farm_id INT NOT NULL,
  stock_item_id INT NOT NULL,
  movement_type ENUM('giris','cikis') NOT NULL,
  quantity DECIMAL(14,2) NOT NULL,
  movement_date DATE NOT NULL,
  related_barn_id INT NULL,
  related_animal_id INT NULL,
  unit_price DECIMAL(14,2) NULL,
  notes TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_sm_farm FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE,
  CONSTRAINT fk_sm_item FOREIGN KEY (stock_item_id) REFERENCES stock_items(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS feed_recipes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  farm_id INT NOT NULL,
  name VARCHAR(180) NOT NULL,
  target_group VARCHAR(120) NULL,
  ingredients JSON NOT NULL,
  daily_amount_per_animal DECIMAL(10,2) NULL,
  notes TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_recipe_farm FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS finance_transactions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  farm_id INT NOT NULL,
  tx_type ENUM('Gelir','Gider') NOT NULL,
  category VARCHAR(120) NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  tx_date DATE NOT NULL,
  description VARCHAR(255) NULL,
  payment_method VARCHAR(80) DEFAULT 'Nakit',
  related_type VARCHAR(60) NULL,
  related_id INT NULL,
  contact_id INT NULL,
  document_path VARCHAR(500) NULL,
  idempotency_key VARCHAR(120) NULL UNIQUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_fin_farm FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS debts_receivables (
  id INT AUTO_INCREMENT PRIMARY KEY,
  farm_id INT NOT NULL,
  record_type ENUM('borc','alacak') NOT NULL,
  contact_id INT NULL,
  party_name VARCHAR(180) NOT NULL,
  amount DECIMAL(14,2) NOT NULL,
  paid_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
  due_date DATE NULL,
  status ENUM('acik','kismi','kapandi') NOT NULL DEFAULT 'acik',
  notes TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_debt_farm FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS equipment (
  id INT AUTO_INCREMENT PRIMARY KEY,
  farm_id INT NOT NULL,
  name VARCHAR(180) NOT NULL,
  category ENUM('traktor','tarim_makinesi','arac','diger') NOT NULL DEFAULT 'tarim_makinesi',
  brand_model VARCHAR(160) NULL,
  plate_or_serial VARCHAR(100) NULL,
  purchase_date DATE NULL,
  purchase_price DECIMAL(14,2) NULL,
  assigned_field_id INT NULL,
  next_maintenance_date DATE NULL,
  photo_url VARCHAR(500) NULL,
  status ENUM('aktif','bakimda','arizali','satildi') NOT NULL DEFAULT 'aktif',
  notes TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_eq_farm FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS equipment_maintenance (
  id INT AUTO_INCREMENT PRIMARY KEY,
  farm_id INT NOT NULL,
  equipment_id INT NOT NULL,
  maintenance_date DATE NOT NULL,
  description VARCHAR(255) NOT NULL,
  cost DECIMAL(14,2) NOT NULL DEFAULT 0,
  next_date DATE NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_eqm_farm FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE,
  CONSTRAINT fk_eqm_eq FOREIGN KEY (equipment_id) REFERENCES equipment(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS employees (
  id INT AUTO_INCREMENT PRIMARY KEY,
  farm_id INT NOT NULL,
  full_name VARCHAR(160) NOT NULL,
  role_title VARCHAR(120) NULL,
  phone VARCHAR(40) NULL,
  salary DECIMAL(14,2) NULL,
  hire_date DATE NULL,
  status ENUM('aktif','izinli','pasif') NOT NULL DEFAULT 'aktif',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_emp_farm FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tasks (
  id INT AUTO_INCREMENT PRIMARY KEY,
  farm_id INT NOT NULL,
  title VARCHAR(200) NOT NULL,
  description TEXT NULL,
  due_date DATE NULL,
  status ENUM('Bekliyor','Devam ediyor','Tamamlandı') NOT NULL DEFAULT 'Bekliyor',
  priority ENUM('Düşük','Normal','Yüksek') NOT NULL DEFAULT 'Normal',
  employee_id INT NULL,
  related_type VARCHAR(60) NULL,
  related_id INT NULL,
  completed_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_task_farm FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS contacts (
  id INT AUTO_INCREMENT PRIMARY KEY,
  farm_id INT NOT NULL,
  contact_type ENUM('musteri','tedarikci','her_ikisi') NOT NULL DEFAULT 'musteri',
  name VARCHAR(180) NOT NULL,
  phone VARCHAR(40) NULL,
  email VARCHAR(180) NULL,
  address TEXT NULL,
  tax_no VARCHAR(60) NULL,
  notes TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_contact_farm FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS orders (
  id INT AUTO_INCREMENT PRIMARY KEY,
  farm_id INT NOT NULL,
  contact_id INT NULL,
  customer_name VARCHAR(180) NOT NULL,
  order_type ENUM('hayvan_satisi','sut_urun','hasat_satisi','diger') NOT NULL DEFAULT 'hayvan_satisi',
  item_summary VARCHAR(255) NOT NULL,
  amount DECIMAL(14,2) NOT NULL DEFAULT 0,
  paid_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
  status ENUM('Taslak','Onaylandı','Hazırlanıyor','Teslim edildi','İptal edildi') NOT NULL DEFAULT 'Taslak',
  order_date DATE NOT NULL,
  delivery_date DATE NULL,
  finance_synced TINYINT(1) NOT NULL DEFAULT 0,
  notes TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_order_farm FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS calendar_events (
  id INT AUTO_INCREMENT PRIMARY KEY,
  farm_id INT NOT NULL,
  title VARCHAR(200) NOT NULL,
  event_type VARCHAR(60) NOT NULL DEFAULT 'genel',
  event_date DATE NOT NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'Bekliyor',
  related_type VARCHAR(60) NULL,
  related_id INT NULL,
  notes TEXT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_cal_farm FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  farm_id INT NOT NULL,
  level ENUM('info','warning','danger','success') NOT NULL DEFAULT 'info',
  title VARCHAR(200) NOT NULL,
  message TEXT NOT NULL,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  link_page VARCHAR(60) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_notif_farm FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ai_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  farm_id INT NULL,
  user_id INT NULL,
  task_type VARCHAR(80) NOT NULL,
  prompt_summary TEXT NULL,
  response_summary TEXT NULL,
  draft_action JSON NULL,
  status ENUM('suggested','confirmed','rejected','failed') NOT NULL DEFAULT 'suggested',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS audit_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  farm_id INT NULL,
  user_id INT NULL,
  action VARCHAR(100) NOT NULL,
  entity VARCHAR(80) NOT NULL,
  entity_id VARCHAR(80) NULL,
  details JSON NULL,
  ip_address VARCHAR(45) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS settings (
  id INT AUTO_INCREMENT PRIMARY KEY,
  setting_key VARCHAR(120) NOT NULL UNIQUE,
  setting_value TEXT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
