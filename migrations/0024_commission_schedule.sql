-- Thrive commission schedule tables. Safe on a live database: new tables only.
CREATE TABLE IF NOT EXISTS commission_schedule_products (
  id TEXT PRIMARY KEY,
  division TEXT NOT NULL,
  carrier TEXT NOT NULL,
  mark TEXT NOT NULL,
  product TEXT NOT NULL,
  is_main INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS commission_schedule_rates (
  product_id TEXT NOT NULL,
  level TEXT NOT NULL,
  rate REAL,
  PRIMARY KEY (product_id, level)
);

CREATE INDEX IF NOT EXISTS idx_commission_schedule_division ON commission_schedule_products(division, sort_order);
