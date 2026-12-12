-- Per-agent Thrive comp level selection (division + level), and a per-deal commission snapshot
-- taken when the deal is submitted. Changing the agent's comp level later never rewrites snapshots.
ALTER TABLE agents ADD COLUMN comp_division TEXT NOT NULL DEFAULT 'brokerage';
ALTER TABLE agents ADD COLUMN comp_thrive_level TEXT NOT NULL DEFAULT '';

ALTER TABLE policies ADD COLUMN snap_division TEXT;
ALTER TABLE policies ADD COLUMN snap_level TEXT;
ALTER TABLE policies ADD COLUMN snap_rate REAL;
ALTER TABLE policies ADD COLUMN snap_comp_percent REAL;
ALTER TABLE policies ADD COLUMN snap_commission REAL;
ALTER TABLE policies ADD COLUMN snap_advance REAL;
ALTER TABLE policies ADD COLUMN snap_backend REAL;
ALTER TABLE policies ADD COLUMN snap_source TEXT;
ALTER TABLE policies ADD COLUMN snap_board_product TEXT;
ALTER TABLE policies ADD COLUMN snap_at TEXT;
