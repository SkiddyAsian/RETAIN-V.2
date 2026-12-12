-- Advance term per carrier (months advanced: 12, 9, 6, or 0 for as-earned), chosen by each agent.
CREATE TABLE IF NOT EXISTS carrier_advance (
  agent_id TEXT NOT NULL,
  carrier TEXT NOT NULL COLLATE NOCASE,
  months INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (agent_id, carrier)
);

-- The advance term frozen on each deal when it was submitted.
ALTER TABLE policies ADD COLUMN snap_advance_months INTEGER;
