import { describe, expect, it } from "vitest";
import {
  monthlyPremiumOf,
  productionCsv,
  productionRange,
  summarizeProduction,
  type ProductionDealInput,
} from "../src/domain/production";
import { productionFor } from "../src/server/v2";
import { submitDeal } from "../src/server/desk";
import { insertAgent } from "../src/server/repo";
import { createTeam } from "../src/server/teams";
import { createSql } from "./helpers";

const today = "2026-12-07";

function deal(partial: Partial<ProductionDealInput> & Pick<ProductionDealInput, "id" | "soldDate" | "annualPremium">): ProductionDealInput {
  return {
    clientName: "Ada Example",
    carrier: "Aflac",
    product: "FEX",
    policyNumber: partial.id,
    pipeline: "Approved",
    monthlyPremium: null,
    ...partial,
  };
}

describe("personal production math", () => {
  it("uses monthly premium when set, otherwise annual divided by 12, and never invents a missing amount", () => {
    expect(monthlyPremiumOf(1200, 80)).toBe(80);
    expect(monthlyPremiumOf(1200, null)).toBe(100);
    expect(monthlyPremiumOf(null, null)).toBeNull();
    expect(monthlyPremiumOf(0, 0)).toBeNull();
  });

  it("totals AP, averages monthly premium, and keeps deals this month even when the period is year to date", () => {
    const deals = [
      deal({ id: "a", soldDate: "2026-12-02", annualPremium: 1200, monthlyPremium: 90, pipeline: "Approved" }),
      deal({ id: "b", soldDate: "2026-11-10", annualPremium: 2400, pipeline: "Issue Paid" }),
      deal({ id: "c", soldDate: "2026-12-04", annualPremium: null, monthlyPremium: null, pipeline: "Underwriting" }),
      deal({ id: "d", soldDate: "2026-12-05", annualPremium: 900, pipeline: "Cancelled" }),
      deal({ id: "e", soldDate: "2025-06-01", annualPremium: 5000, pipeline: "Issue Paid" }),
    ];
    const month = summarizeProduction(deals, today, "month");
    expect(month.label).toBe("December 2026");
    expect(month.totalAp).toBe(1200);
    expect(month.dealsInPeriod).toBe(2);
    expect(month.dealsThisMonth).toBe(2);
    expect(month.missingPremium).toBe(1);
    expect(month.avgMonthlyPremium).toBe(90);
    expect(month.statuses.find((row) => row.status === "Cancelled")?.count).toBe(1);

    const ytd = summarizeProduction(deals, today, "ytd");
    expect(ytd.totalAp).toBe(3600);
    expect(ytd.dealsInPeriod).toBe(3);
    expect(ytd.dealsThisMonth).toBe(2);
    expect(ytd.avgMonthlyPremium).toBe(145);
    expect(ytd.label).toBe("2026 year to date");
    expect(ytd.label).not.toMatch(/[—–]/);

    const all = summarizeProduction(deals, today, "all");
    expect(all.totalAp).toBe(8600);
    expect(all.dealsThisMonth).toBe(2);
    expect(all.months.find((row) => row.month === "2026-12")?.deals).toBe(2);
    expect(all.carriers[0].carrier).toBe("Aflac");
  });

  it("builds a CSV of this agent's stats and deals only, with no invented premiums", () => {
    const summary = summarizeProduction(
      [deal({ id: "a", soldDate: "2026-12-02", annualPremium: 1200, clientName: "Ada, Example" })],
      today,
      "month",
    );
    const csv = productionCsv({
      agentName: "Casey Mora",
      label: summary.label,
      generatedOn: today,
      summary,
      deals: [
        deal({ id: "a", soldDate: "2026-12-02", annualPremium: 1200, clientName: "Ada, Example" }),
        deal({ id: "hidden", soldDate: "2025-01-01", annualPremium: 99999, clientName: "Out of range" }),
      ],
    });
    expect(csv).toContain("Total AP,1200");
    expect(csv).toContain("Deals submitted this month,1");
    expect(csv).toContain("\"Ada, Example\"");
    expect(csv).toContain("100");
    expect(csv).not.toContain("Out of range");
    expect(csv).not.toContain("99999");
    expect(csv).not.toMatch(/[—–]/);
  });

  it("labels this month, year to date, and all time", () => {
    expect(productionRange("month", today).from).toBe("2026-12-01");
    expect(productionRange("ytd", today).from).toBe("2026-01-01");
    expect(productionRange("all", today).from).toBeNull();
  });
});

describe("production access", () => {
  it("lets a manager view a downline agent's production and blocks everyone else", async () => {
    const sql = createSql();
    const now = "2026-12-07T15:00:00.000Z";
    const manager = await insertAgent(sql, { email: "mgr@example.com", passwordHash: "x", name: "Morgan Manager", phone: "", agencyName: "Demo Agency", subscriptionStatus: "active", trialEndsAt: null, now });
    const agent = await insertAgent(sql, { email: "agent@example.com", passwordHash: "x", name: "Avery Agent", phone: "", agencyName: "Demo Agency", subscriptionStatus: "active", trialEndsAt: null, now });
    const outsider = await insertAgent(sql, { email: "out@example.com", passwordHash: "x", name: "Outside Person", phone: "", agencyName: "Demo Agency", subscriptionStatus: "active", trialEndsAt: null, now });
    await createTeam(sql, manager.id, "Demo Team", now);
    const team = await sql.get<{ id: string }>("SELECT id FROM teams");
    await sql.run("INSERT INTO team_members (team_id, agent_id, role, created_at) VALUES (?, ?, 'agent', ?)", [team?.id, agent.id, now]);
    await submitDeal(sql, agent.id, {
      clientName: "Ada Example",
      phone: "555-010-0001",
      annualPremium: 1800,
      policyNumber: "P-1",
      carrier: "Aetna",
      product: "ACC Final Expense Level Benefit",
      soldDate: "2026-12-03",
      effectiveDate: "2026-12-10",
      needsCancel: false,
      pipeline: "Approved",
    }, now);
    const view = await productionFor(sql, manager.id, agent.id, "month", today, now, false);
    expect(view.you).toBe(false);
    expect(view.agent.name).toBe("Avery Agent");
    expect(view.summary.totalAp).toBe(1800);
    expect(view.summary.dealsThisMonth).toBe(1);
    expect(view.deals.every((row) => row.clientName === "Ada Example")).toBe(true);
    await expect(productionFor(sql, outsider.id, agent.id, "month", today, now, false)).rejects.toThrow();
    await expect(productionFor(sql, manager.id, agent.id, "week", today, now, false)).rejects.toThrow();
  });
});
