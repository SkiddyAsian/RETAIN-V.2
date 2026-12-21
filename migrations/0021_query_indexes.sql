CREATE INDEX IF NOT EXISTS idx_policies_agent_pipeline ON policies(agent_id, pipeline_status);
CREATE INDEX IF NOT EXISTS idx_policies_agent_sold ON policies(agent_id, sold_date);
CREATE INDEX IF NOT EXISTS idx_policies_agent_lapse ON policies(agent_id, status, potential_lapse);
CREATE INDEX IF NOT EXISTS idx_retention_follow_up ON retention_clients(agent_id, follow_up_on);
CREATE INDEX IF NOT EXISTS idx_payouts_agent_status ON payouts(agent_id, status, expected_date);
