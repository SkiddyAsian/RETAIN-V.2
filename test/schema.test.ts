import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ACCOUNT_CONTROL_SQL, AGENCY_SQL, ASSISTANT_SQL, CARRIERS_SQL, CHARGEBACK_LINK_SQL, COMMISSION_SCHEDULE_SQL, COMP_SQL, DOCUMENTS_SQL, EMAIL_VERIFY_SQL, MIGRATION_SQL, OWNER_INVITES_SQL, PAYOUT_DESK_SQL, PIPELINE_SQL, QUERY_INDEX_SQL, RECRUIT_BOARD_SQL, SIGN_IN_SQL, TEAMS_SQL, VA_SQL, WORKSPACE_SQL } from "../src/server/schema";

describe("schema", () => {
  it("keeps the Wrangler migration file identical to the runtime schema", () => {
    const file = readFileSync(new URL("../migrations/0001_init.sql", import.meta.url), "utf8").trim();
    expect(file).toBe(MIGRATION_SQL);
  });

  it("keeps the assistant migration identical to the runtime schema", () => {
    const file = readFileSync(new URL("../migrations/0002_assistant.sql", import.meta.url), "utf8").trim();
    expect(file).toBe(ASSISTANT_SQL);
  });

  it("keeps the teams migration identical to the runtime schema", () => {
    const file = readFileSync(new URL("../migrations/0003_teams.sql", import.meta.url), "utf8").trim();
    expect(file).toBe(TEAMS_SQL);
  });

  it("keeps the complimentary access migration identical to the runtime schema", () => {
    const file = readFileSync(new URL("../migrations/0004_comp.sql", import.meta.url), "utf8").trim();
    expect(file).toBe(COMP_SQL);
  });

  it("keeps the sign-in migration identical to the runtime schema", () => {
    const file = readFileSync(new URL("../migrations/0005_sign_ins.sql", import.meta.url), "utf8").trim();
    expect(file).toBe(SIGN_IN_SQL);
  });

  it("keeps the account control migration identical to the runtime schema", () => {
    const file = readFileSync(new URL("../migrations/0006_account_controls.sql", import.meta.url), "utf8").trim();
    expect(file).toBe(ACCOUNT_CONTROL_SQL);
  });

  it("keeps the documents migration identical to the runtime schema", () => {
    const file = readFileSync(new URL("../migrations/0007_documents.sql", import.meta.url), "utf8").trim();
    expect(file).toBe(DOCUMENTS_SQL);
  });

  it("keeps the carrier migration identical to the runtime schema", () => {
    const file = readFileSync(new URL("../migrations/0008_carriers.sql", import.meta.url), "utf8").trim();
    expect(file).toBe(CARRIERS_SQL);
  });

  it("keeps the owner invite migration identical to the runtime schema", () => {
    const file = readFileSync(new URL("../migrations/0009_owner_invites.sql", import.meta.url), "utf8").trim();
    expect(file).toBe(OWNER_INVITES_SQL);
  });

  it("keeps the pipeline migration identical to the runtime schema", () => {
    const file = readFileSync(new URL("../migrations/0010_pipeline.sql", import.meta.url), "utf8").trim();
    expect(file).toBe(PIPELINE_SQL);
  });

  it("keeps the agency migration identical to the runtime schema", () => {
    const file = readFileSync(new URL("../migrations/0011_agency.sql", import.meta.url), "utf8").trim();
    expect(file).toBe(AGENCY_SQL);
  });

  it("keeps the workspace migration identical to the runtime schema", () => {
    const file = readFileSync(new URL("../migrations/0012_workspace.sql", import.meta.url), "utf8").trim();
    expect(file).toBe(WORKSPACE_SQL);
  });

  it("keeps the email verification migration identical to the runtime schema", () => {
    const file = readFileSync(new URL("../migrations/0018_email_verification.sql", import.meta.url), "utf8").trim();
    expect(file).toBe(EMAIL_VERIFY_SQL);
  });

  it("keeps the VA desk migration identical to the runtime schema", () => {
    const file = readFileSync(new URL("../migrations/0019_va.sql", import.meta.url), "utf8").trim();
    expect(file).toBe(VA_SQL);
  });

  it("keeps the recruit board migration identical to the runtime schema", () => {
    const file = readFileSync(new URL("../migrations/0020_recruit_board.sql", import.meta.url), "utf8").trim();
    expect(file).toBe(RECRUIT_BOARD_SQL);
    expect(file).toContain("CREATE TABLE IF NOT EXISTS");
  });

  it("keeps the query index migration identical to the runtime schema", () => {
    const file = readFileSync(new URL("../migrations/0021_query_indexes.sql", import.meta.url), "utf8").trim();
    expect(file).toBe(QUERY_INDEX_SQL);
    expect(file).toContain("idx_policies_agent_pipeline");
    expect(file).toContain("idx_retention_follow_up");
  });

  it("adds pipeline chargeback columns without rewriting existing rows", () => {
    const file = readFileSync(new URL("../migrations/0022_pipeline_chargebacks.sql", import.meta.url), "utf8").trim();
    expect(file).toContain("ALTER TABLE chargebacks ADD COLUMN policy_id TEXT");
    expect(file).toContain("ALTER TABLE chargebacks ADD COLUMN source TEXT NOT NULL DEFAULT ''");
    expect(file).toContain("ALTER TABLE chargebacks ADD COLUMN reversed_at TEXT");
    expect(file).toContain(CHARGEBACK_LINK_SQL);
    expect(file).toContain("idx_chargebacks_pipeline_policy");
  });

  it("adds payout notes and a charged-back flag without rewriting existing rows", () => {
    const file = readFileSync(new URL("../migrations/0023_payout_desk.sql", import.meta.url), "utf8").trim();
    expect(file).toContain("ALTER TABLE payouts ADD COLUMN charged_back INTEGER NOT NULL DEFAULT 0");
    expect(file).toContain(PAYOUT_DESK_SQL);
    expect(file).toContain("CREATE TABLE IF NOT EXISTS payout_notes");
  });

  it("adds commission schedule tables without rewriting carrier rows", () => {
    const file = readFileSync(new URL("../migrations/0024_commission_schedule.sql", import.meta.url), "utf8").trim();
    expect(file).toContain(COMMISSION_SCHEDULE_SQL);
    const seed = readFileSync(new URL("../seeds/0024_commission_schedule.sql", import.meta.url), "utf8");
    expect(seed).toContain("ON CONFLICT(id) DO UPDATE");
    expect(seed).not.toContain("INSERT INTO carrier_products");
    expect(seed).not.toContain("UPDATE carrier_products");
    expect(seed).not.toContain("—");
    const fix = readFileSync(new URL("../seeds/0025_schedule_dash_fix.sql", import.meta.url), "utf8");
    expect(fix).toContain("UPDATE commission_schedule_products");
    expect(fix).toContain("instr(product, '—')");
  });

  it("turns demo seeding off in the deployed worker config", () => {
    const file = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8");
    expect(file).toContain('"SEED_ENABLED": "false"');
    expect(file).toContain('"SEED_ON_BOOT": "false"');
    expect(file).toContain('"BILLING_MODE": "preview"');
  });
});