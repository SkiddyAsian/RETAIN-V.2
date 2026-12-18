CREATE TABLE IF NOT EXISTS recruit_board (
  recruit_id TEXT PRIMARY KEY,
  notes TEXT NOT NULL DEFAULT '',
  onboarding_percent REAL,
  sponsor_name TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_recruit_board_recruit ON recruit_board(recruit_id);
