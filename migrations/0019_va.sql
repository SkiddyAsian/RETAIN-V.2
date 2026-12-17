CREATE TABLE va_accounts (
  id TEXT PRIMARY KEY,
  sponsor_agent_id TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_va_accounts_sponsor ON va_accounts(sponsor_agent_id, active);

CREATE TABLE va_sessions (
  token TEXT PRIMARY KEY,
  va_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX idx_va_sessions_va ON va_sessions(va_id);

CREATE TABLE va_work_orders (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL,
  policy_id TEXT,
  client_name TEXT NOT NULL DEFAULT '',
  carrier TEXT NOT NULL DEFAULT '',
  policy_number TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'Normal',
  status TEXT NOT NULL DEFAULT 'Open',
  due_date TEXT,
  instructions TEXT NOT NULL DEFAULT '',
  assigned_va_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_va_work_orders_agent ON va_work_orders(agent_id, status, updated_at);
CREATE INDEX idx_va_work_orders_va ON va_work_orders(assigned_va_id, status);

CREATE TABLE va_work_order_comments (
  id TEXT PRIMARY KEY,
  work_order_id TEXT NOT NULL,
  author_id TEXT NOT NULL,
  author_role TEXT NOT NULL,
  author_name TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX idx_va_comments_order ON va_work_order_comments(work_order_id, created_at);
