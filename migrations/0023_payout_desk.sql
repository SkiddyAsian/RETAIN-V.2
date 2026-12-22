-- Notes and charged-back flag for the payout client editor.
-- Safe on a database that already has payout rows: the new column is defaulted, and the notes table is new.
ALTER TABLE payouts ADD COLUMN charged_back INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS payout_notes (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL,
  policy_id TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_payout_notes_policy ON payout_notes(agent_id, policy_id, created_at);
