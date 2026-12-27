-- Aynı çevrimdışı işlemin bir işletmede yalnızca bir kez uygulanması için.
ALTER TABLE milk_records ADD COLUMN sold_liters DECIMAL(10,2) NOT NULL DEFAULT 0;
ALTER TABLE milk_records ADD COLUMN idempotency_key VARCHAR(120) NULL;
ALTER TABLE milk_records ADD UNIQUE KEY uq_milk_request (farm_id, idempotency_key);
ALTER TABLE tasks ADD COLUMN idempotency_key VARCHAR(120) NULL;
ALTER TABLE tasks ADD UNIQUE KEY uq_task_request (farm_id, idempotency_key);
ALTER TABLE stock_movements ADD COLUMN idempotency_key VARCHAR(120) NULL;
ALTER TABLE stock_movements ADD UNIQUE KEY uq_movement_request (farm_id, idempotency_key);
ALTER TABLE stock_items ADD COLUMN idempotency_key VARCHAR(120) NULL;
ALTER TABLE stock_items ADD UNIQUE KEY uq_stock_request (farm_id, idempotency_key);
ALTER TABLE warehouses ADD COLUMN idempotency_key VARCHAR(120) NULL;
ALTER TABLE warehouses ADD UNIQUE KEY uq_warehouse_request (farm_id, idempotency_key);
ALTER TABLE milk_records ADD COLUMN cancelled_at DATETIME NULL;
