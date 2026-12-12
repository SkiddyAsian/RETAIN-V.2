CREATE TABLE IF NOT EXISTS user_prefs (
  agent_id TEXT PRIMARY KEY,
  prefs TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS custom_fields (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL,
  entity TEXT NOT NULL,
  label TEXT NOT NULL,
  type TEXT NOT NULL,
  options TEXT NOT NULL DEFAULT '[]',
  position INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_custom_fields_agent ON custom_fields(agent_id, entity, position);

CREATE TABLE IF NOT EXISTS custom_values (
  field_id TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (field_id, entity_id)
);

CREATE INDEX IF NOT EXISTS idx_custom_values_entity ON custom_values(agent_id, entity_id);

CREATE TABLE IF NOT EXISTS carrier_levels (
  agent_id TEXT NOT NULL,
  carrier TEXT NOT NULL COLLATE NOCASE,
  level REAL NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (agent_id, carrier)
);

CREATE TABLE IF NOT EXISTS retention_clients (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL,
  client_name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  carrier TEXT NOT NULL DEFAULT '',
  monthly_premium REAL,
  total_coverage REAL,
  held_months INTEGER,
  reason TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  general_notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'New',
  follow_up_on TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_retention_clients_agent ON retention_clients(agent_id, status);

CREATE TABLE IF NOT EXISTS chargebacks (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL,
  client_name TEXT NOT NULL,
  policy_number TEXT NOT NULL DEFAULT '',
  product TEXT NOT NULL DEFAULT '',
  carrier TEXT NOT NULL DEFAULT '',
  amount REAL NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  charged_on TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_chargebacks_agent ON chargebacks(agent_id, charged_on);
