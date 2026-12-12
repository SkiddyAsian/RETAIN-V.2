import { describe, expect, it } from "vitest";
import { agencyPolicies, agencySummary } from "../src/server/agency";
import { listDeals, submitDeal, updateDeal } from "../src/server/desk";
import { myPipeline } from "../src/server/my-pipeline";
import { insertAgent } from "../src/server/repo";
import { createTeam } from "../src/server/teams";
import { createSql } from "./helpers";

const now = "2026-11-23T18:00:00.000Z";
const today = "2026-11-23";

async function person(sql: ReturnType<typeof createSql>, email: string) {
  return insertAgent(sql, { email, passwordHash: "x", name: email.split("@")[0], phone: "555-010-1111", agencyName: "Premium Palace", subscriptionStatus: "active", trialEndsAt: null, now });
}

describe("missing annual premium", () => {
  it("lists a policy without annual_premium as unset, leaves totals alone, and lets the agent enter the amount", async () => {
    const sql = createSql();
    const manager = await person(sql, "casey@example.com");
    const agent = await person(sql, "avery@example.com");
    await createTeam(sql, manager.id, "Premium Palace", now);
    const team = await sql.get<{ id: string }>("SELECT id FROM teams WHERE name = 'Premium Palace'");
    await sql.run("INSERT INTO team_members (team_id, agent_id, role, created_at) VALUES (?, ?, 'agent', ?)", [team?.id, agent.id, now]);

    const priced = await submitDeal(sql, agent.id, {
      clientName: "Ada Example",
      phone: "555-010-2222",
      annualPremium: 1000,
      policyNumber: "AE-SET",
      carrier: "Aetna",
      product: "ACC Final Expense Level Benefit",
      soldDate: "2026-11-20",
      effectiveDate: "2026-12-01",
      needsCancel: false,
      pipeline: "Underwriting",
    }, now);
    const bare = await submitDeal(sql, agent.id, {
      clientName: "Ben Example",
      phone: "555-010-2223",
      annualPremium: 1000,
      policyNumber: "AE-BARE",
      carrier: "Aetna",
      product: "ACC Final Expense Level Benefit",
      soldDate: "2026-11-21",
      effectiveDate: "2026-12-01",
      needsCancel: false,
      pipeline: "Underwriting",
    }, now);
    await sql.run("UPDATE policies SET annual_premium = NULL, monthly_premium = NULL WHERE id = ?", [bare!.id]);

    const book = await listDeals(sql, agent.id, { timeframe: "all", today });
    expect(book.find((row) => row.id === priced!.id)?.annualPremium).toBe(1000);
    expect(book.find((row) => row.id === bare!.id)?.annualPremium).toBeNull();

    const summary = await agencySummary(sql, manager.id, "all", today);
    expect(summary.premium).toBe(1000);
    expect(summary.missingPremium).toBe(1);
    expect(summary.averagePremium).toBe(1000);
    expect(summary.deals).toBe(2);
    const policies = await agencyPolicies(sql, manager.id, { timeframe: "all", today });
    expect(policies.find((row) => row.id === bare!.id)?.annualPremium).toBeNull();

    const pipeline = await myPipeline(sql, agent.id, { view: "mine", manager: false, timeframe: "all", today });
    expect(pipeline.summary.premium).toBe(1000);
    expect(pipeline.summary.missingPremium).toBe(1);
    expect(pipeline.summary.averagePremium).toBe(1000);
    expect(pipeline.policies.find((row) => row.id === bare!.id)?.annualPremium).toBeNull();

    await expect(updateDeal(sql, agent.id, bare!.id, { annualPremium: 0 }, now)).rejects.toThrow(/greater than 0/);
    const saved = await updateDeal(sql, agent.id, bare!.id, { annualPremium: 840 }, now);
    expect(saved?.annual_premium).toBe(840);
    const after = await listDeals(sql, agent.id, { timeframe: "all", today });
    expect(after.find((row) => row.id === bare!.id)?.annualPremium).toBe(840);
    const filled = await agencySummary(sql, manager.id, "all", today);
    expect(filled.premium).toBe(1840);
    expect(filled.missingPremium).toBe(0);
  });
});
