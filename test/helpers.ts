import { readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { Sql } from "../src/server/sql";

export function createSql(): Sql {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../migrations/0001_init.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../migrations/0002_assistant.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../migrations/0003_teams.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../migrations/0004_comp.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../migrations/0005_sign_ins.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../migrations/0006_account_controls.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../migrations/0007_documents.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../migrations/0008_carriers.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../migrations/0009_owner_invites.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../migrations/0010_pipeline.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../migrations/0011_agency.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../migrations/0012_workspace.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../migrations/0013_platform.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../migrations/0014_v2.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../migrations/0015_custom.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../migrations/0016_thrive_comp.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../migrations/0017_advance_terms.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../migrations/0018_email_verification.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../migrations/0019_va.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../migrations/0020_recruit_board.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../migrations/0021_query_indexes.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../migrations/0022_pipeline_chargebacks.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../migrations/0023_payout_desk.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../migrations/0024_commission_schedule.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../seeds/0024_commission_schedule.sql", import.meta.url), "utf8"));
  return {
    async all<T>(query: string, params: unknown[] = []) {
      return db.prepare(query).all(...(params as SQLInputValue[])) as T[];
    },
    async get<T>(query: string, params: unknown[] = []) {
      const row = db.prepare(query).get(...(params as SQLInputValue[]));
      return (row ?? undefined) as T | undefined;
    },
    async run(query: string, params: unknown[] = []) {
      db.prepare(query).run(...(params as SQLInputValue[]));
    },
  };
}
