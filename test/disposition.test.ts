import { describe, expect, it } from "vitest";
import { isLeadSourceLabel, payoutDisposition, payoutPaidFromDisposition, pipelineDispositionOptions, withoutLeadSource } from "../src/domain/disposition";
import { productionCsv, summarizeProduction, type ProductionDealInput } from "../src/domain/production";
import { submitDeal, updateDeal } from "../src/server/desk";
import { insertAgent } from "../src/server/repo";
import { agencyPolicies } from "../src/server/agency";
import { createTeam } from "../src/server/teams";
import { chargebackBoard, saveRetention } from "../src/server/v3";
import { markPayout, payoutBoard, productionFor } from "../src/server/v2";
import { commissionTotals, snapshotNewDeal } from "../src/server/comp";
import { createSql } from "./helpers";

const now = "2026-12-22T15:00:00.000Z";
const today = "2026-12-22";

describe("disposition helpers", () => {
  it("hides Lead source from table and CSV columns and keeps other custom fields", () => {
    expect(isLeadSourceLabel("Lead source")).toBe(true);
    expect(isLeadSourceLabel(" Lead Source ")).toBe(true);
    expect(withoutLeadSource([{ label: "Lead source" }, { label: "Policy anniversary" }])).toEqual([{ label: "Policy anniversary" }]);
    const deal: ProductionDealInput = { id: "a", clientName: "Ada Example", carrier: "Aflac", product: "FEX", policyNumber: "P-1", pipeline: "Approved", soldDate: "2026-12-02", annualPremium: 1200, monthlyPremium: null };
    const summary = summarizeProduction([deal], today, "month");
    const csv = productionCsv({
      agentName: "Casey Mora",
      label: summary.label,
      generatedOn: today,
      summary,
      deals: [deal],
      custom: { fields: [{ id: "1", label: "Lead source" }, { id: "2", label: "Policy anniversary" }], values: { a: { 1: "Referral", 2: "2027-01-01" } } },
    });
    expect(csv).not.toContain("Lead source");
    expect(csv).not.toContain("Referral");
    expect(csv).toContain("Policy anniversary");
    expect(csv).toContain("2027-01-01");
  });

  it("offers only the pipeline stages the current deal can move to", () => {
    expect(pipelineDispositionOptions("Underwriting")).toEqual(["Underwriting", "Approved", "Cancelled", "Surrendered"]);
    expect(pipelineDispositionOptions("Approved")).toEqual(["Approved", "Issue Paid", "Cancelled", "Surrendered"]);
    expect(pipelineDispositionOptions("Issue Paid")).toEqual(["Issue Paid", "Cancelled", "Surrendered"]);
    expect(pipelineDispositionOptions("Cancelled")).toEqual(["Underwriting", "Approved", "Issue Paid", "Cancelled", "Surrendered"]);
    expect(pipelineDispositionOptions("Surrendered")).toEqual(["Underwriting", "Approved", "Issue Paid", "Cancelled", "Surrendered"]);
  });

  it("maps payout state to Expected or Received", () => {
    expect(payoutDisposition("paid")).toBe("Received");
    expect(payoutDisposition("late")).toBe("Expected");
    expect(payoutPaidFromDisposition("Received")).toBe(true);
    expect(payoutPaidFromDisposition("Expected")).toBe(false);
  });
});

describe("inline disposition saves", () => {
  it("updates retention status, payout receipt, and pipeline stage through the existing save paths", async () => {
    const sql = createSql();
    const agent = await insertAgent(sql, { email: "casey@example.com", passwordHash: "x", name: "Casey Mora", phone: "", agencyName: "Premium Palace", subscriptionStatus: "active", trialEndsAt: null, now });
    const client = await saveRetention(sql, agent.id, null, { clientName: "Ada Example", status: "New" }, now);
    const saved = await saveRetention(sql, agent.id, client.id, { clientName: "Ada Example", status: "Working" }, now);
    expect(saved.status).toBe("Working");

    const deal = await submitDeal(sql, agent.id, {
      clientName: "Ben Example",
      phone: "555-010-2002",
      annualPremium: 1200,
      policyNumber: "AE-D-1",
      carrier: "Aetna",
      product: "ACC Final Expense Level Benefit",
      soldDate: "2026-12-20",
      effectiveDate: "2026-12-28",
      needsCancel: false,
      pipeline: "Approved",
    }, now);
    await snapshotNewDeal(sql, agent.id, deal!.id, now);
    await payoutBoard(sql, agent.id, "", today, now);
    let payout = await sql.get<{ id: string }>("SELECT id FROM payouts WHERE agent_id = ? LIMIT 1", [agent.id]);
    if (!payout) {
      const id = "payout-inline-1";
      await sql.run(
        "INSERT INTO payouts (id, agent_id, policy_id, kind, installment, expected_date, expected_amount, status, paid_at, paid_amount, created_at, updated_at) VALUES (?, ?, ?, 'advance', 0, ?, 100, 'expected', NULL, NULL, ?, ?)",
        [id, agent.id, deal!.id, today, now, now],
      );
      payout = { id };
    }
    await markPayout(sql, agent.id, payout.id, { paid: true }, now);
    expect((await sql.get<{ status: string }>("SELECT status FROM payouts WHERE id = ?", [payout.id]))?.status).toBe("paid");
    await markPayout(sql, agent.id, payout.id, { paid: false }, now);
    expect((await sql.get<{ status: string }>("SELECT status FROM payouts WHERE id = ?", [payout.id]))?.status).toBe("expected");

    await updateDeal(sql, agent.id, deal!.id, { pipeline: "Cancelled" }, now);
    const charges = await chargebackBoard(sql, agent.id, { q: "Ben Example" }, today);
    expect(charges.rows).toHaveLength(1);
    expect(charges.rows[0]?.source).toBe("pipeline");
  });

  it("marks downline agency rows view only and keeps the manager's own rows editable", async () => {
    const sql = createSql();
    const manager = await insertAgent(sql, { email: "mgr@example.com", passwordHash: "x", name: "Morgan Manager", phone: "", agencyName: "Premium Palace", subscriptionStatus: "active", trialEndsAt: null, now });
    const agent = await insertAgent(sql, { email: "agent@example.com", passwordHash: "x", name: "Avery Agent", phone: "", agencyName: "Premium Palace", subscriptionStatus: "active", trialEndsAt: null, now });
    await createTeam(sql, manager.id, "Demo Team", now);
    const team = await sql.get<{ id: string }>("SELECT id FROM teams");
    await sql.run("INSERT INTO team_members (team_id, agent_id, role, created_at) VALUES (?, ?, 'agent', ?)", [team?.id, agent.id, now]);
    const deal = { phone: "555-010-2003", annualPremium: 900, carrier: "Aetna", product: "ACC Final Expense Level Benefit", soldDate: "2026-12-20", effectiveDate: "2026-12-28", needsCancel: false, pipeline: "Underwriting" as const };
    await submitDeal(sql, manager.id, { ...deal, clientName: "Own Client", policyNumber: "M-1" }, now);
    await submitDeal(sql, agent.id, { ...deal, clientName: "Downline Client", policyNumber: "A-1" }, now);
    const rows = await agencyPolicies(sql, manager.id, { timeframe: "all", today });
    expect(rows.find((row) => row.clientName === "Own Client")?.viewOnly).toBe(false);
    expect(rows.find((row) => row.clientName === "Downline Client")?.viewOnly).toBe(true);
    const downline = rows.find((row) => row.clientName === "Downline Client");
    await expect(updateDeal(sql, manager.id, downline!.id, { pipeline: "Cancelled" }, now)).rejects.toThrow(/not found/);
  });

  it("refreshes period production and commission after a disposition change, and keeps downline production view only", async () => {
    const sql = createSql();
    const manager = await insertAgent(sql, { email: "mgr2@example.com", passwordHash: "x", name: "Morgan Manager", phone: "", agencyName: "Premium Palace", subscriptionStatus: "active", trialEndsAt: null, now });
    const agent = await insertAgent(sql, { email: "agent2@example.com", passwordHash: "x", name: "Avery Agent", phone: "", agencyName: "Premium Palace", subscriptionStatus: "active", trialEndsAt: null, now });
    await createTeam(sql, manager.id, "Period Team", now);
    const team = await sql.get<{ id: string }>("SELECT id FROM teams");
    await sql.run("INSERT INTO team_members (team_id, agent_id, role, created_at) VALUES (?, ?, 'agent', ?)", [team?.id, agent.id, now]);
    const deal = await submitDeal(sql, agent.id, {
      clientName: "Period Client",
      phone: "555-010-2004",
      annualPremium: 1200,
      policyNumber: "P-PERIOD",
      carrier: "Aetna",
      product: "ACC Final Expense Level Benefit",
      soldDate: "2026-12-20",
      effectiveDate: "2026-12-28",
      needsCancel: false,
      pipeline: "Approved",
    }, now);
    await snapshotNewDeal(sql, agent.id, deal!.id, now);

    const before = await productionFor(sql, agent.id, agent.id, "month", today, now, false);
    expect(before.you).toBe(true);
    expect(before.summary.totalAp).toBe(1200);
    expect(before.commission?.expectedTotal).toBeGreaterThan(0);

    await updateDeal(sql, agent.id, deal!.id, { pipeline: "Cancelled" }, now);
    const cancelled = await productionFor(sql, agent.id, agent.id, "month", today, now, false);
    expect(cancelled.summary.totalAp).toBe(0);
    expect(cancelled.summary.statuses.find((row) => row.status === "Cancelled")?.count).toBe(1);
    expect((await commissionTotals(sql, agent.id)).expectedTotal).toBe(0);
    expect((await chargebackBoard(sql, agent.id, {}, today)).rows.some((row) => row.source === "pipeline")).toBe(true);

    await updateDeal(sql, agent.id, deal!.id, { pipeline: "Approved" }, now);
    const restored = await productionFor(sql, agent.id, agent.id, "month", today, now, false);
    expect(restored.summary.totalAp).toBe(1200);
    expect((await commissionTotals(sql, agent.id)).expectedTotal).toBeGreaterThan(0);
    expect((await chargebackBoard(sql, agent.id, {}, today)).rows.some((row) => row.source === "pipeline")).toBe(false);

    const downlineView = await productionFor(sql, manager.id, agent.id, "month", today, now, false);
    expect(downlineView.you).toBe(false);
    await expect(updateDeal(sql, manager.id, deal!.id, { pipeline: "Cancelled" }, now)).rejects.toThrow(/not found/);
  });
});
