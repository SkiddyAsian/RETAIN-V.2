-- Link auto-logged pipeline cancellations to the chargeback tab.
-- Safe on a database that already has chargeback rows: new columns are nullable or defaulted.
ALTER TABLE chargebacks ADD COLUMN policy_id TEXT;
ALTER TABLE chargebacks ADD COLUMN source TEXT NOT NULL DEFAULT '';
ALTER TABLE chargebacks ADD COLUMN reversed_at TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_chargebacks_pipeline_policy
  ON chargebacks(agent_id, policy_id)
  WHERE policy_id IS NOT NULL AND policy_id != '';
