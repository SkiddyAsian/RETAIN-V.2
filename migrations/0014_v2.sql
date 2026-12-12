CREATE TABLE IF NOT EXISTS commission_rates (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL,
  carrier TEXT NOT NULL,
  product TEXT NOT NULL DEFAULT '',
  rate REAL NOT NULL,
  issue_days INTEGER NOT NULL DEFAULT 14,
  pay_lag_days INTEGER NOT NULL DEFAULT 7,
  is_example INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_commission_rates_key ON commission_rates(agent_id, carrier, product);

CREATE TABLE IF NOT EXISTS payouts (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL,
  policy_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  installment INTEGER NOT NULL DEFAULT 0,
  expected_date TEXT NOT NULL,
  expected_amount REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'expected',
  paid_at TEXT,
  paid_amount REAL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_payouts_agent ON payouts(agent_id, expected_date);
CREATE INDEX IF NOT EXISTS idx_payouts_policy ON payouts(policy_id);

CREATE TABLE IF NOT EXISTS goals (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  scope TEXT NOT NULL,
  metric TEXT NOT NULL,
  period TEXT NOT NULL,
  target REAL NOT NULL,
  set_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_goals_key ON goals(owner_id, scope, metric, period);
