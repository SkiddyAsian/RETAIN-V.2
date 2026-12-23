import { describe, expect, it } from "vitest";
import { loaDealPay } from "../src/domain/loa";
import { sanitizePrefs } from "../src/domain/prefs";
import { thriveRate } from "../src/domain/thrive";
import { submitDeal } from "../src/server/desk";
import { canUseLoaPortal, loaPortal, setLoaAgentComp } from "../src/server/loa";
import { insertAgent } from "../src/server/repo";
import { createTeam } from "../src/server/teams";
import { createSql } from "./helpers";

const now = "2026-12-22T15:00:00.000Z";

describe("LOA portal math and access", () => {
  it("uses LOA board rates and the leader rate gap for override", () => {
    const loa = thriveRate({ division: "loa", level: "40" }, "Aetna", "ACC Final Expense Level Benefit");
    const leader = thriveRate({ division: "brokerage", level: "80" }, "Aetna", "ACC Final Expense Level Benefit");
    expect(loa?.percent).not.toBeNull();
    expect(leader?.percent).not.toBeNull();
    const pay = loaDealPay({
      annualPremium: 1000,
      carrier: "Aetna",
      product: "ACC Final Expense Level Benefit",
      agent: { division: "loa", level: "40" },
      leader: { division: "brokerage", level: "80" },
    });
    expect(pay.agentRate).toBe(loa?.percent);
    expect(pay.leaderRate).toBe(leader?.percent);
    expect(pay.overridePercent).toBe(Math.max(0, (leader?.percent ?? 0) - (loa?.percent ?? 0)));
    expect(pay.agentCommission).toBe(Math.round(1000 * ((loa?.percent ?? 0) / 100) * 100) / 100);
    expect(pay.levelSpread).toBe(40);
  });

  it("lets a manager open the portal and blocks a regular agent", async () => {
    const sql = createSql();
    const manager = await insertAgent(sql, { email: "mgr@example.com", passwordHash: "x", name: "Morgan Manager", phone: "", agencyName: "Premium Palace", subscriptionStatus: "active", trialEndsAt: null, now });
    const agent = await insertAgent(sql, { email: "loa@example.com", passwordHash: "x", name: "Casey Loa", phone: "", agencyName: "Premium Palace", subscriptionStatus: "active", trialEndsAt: null, now });
    const outsider = await insertAgent(sql, { email: "solo@example.com", passwordHash: "x", name: "Solo Agent", phone: "", agencyName: "Premium Palace", subscriptionStatus: "active", trialEndsAt: null, now });
    await createTeam(sql, manager.id, "Demo Team", now);
    const team = await sql.get<{ id: string }>("SELECT id FROM teams");
    await sql.run("INSERT INTO team_members (team_id, agent_id, role, created_at) VALUES (?, ?, 'agent', ?)", [team?.id, agent.id, now]);
    await sql.run("UPDATE agents SET comp_division = 'brokerage', comp_thrive_level = '80' WHERE id = ?", [manager.id]);
    await setLoaAgentComp(sql, manager.id, agent.id, "loa", "40", now, false);
    await submitDeal(sql, agent.id, {
      clientName: "Ada Example",
      phone: "555-010-2001",
      annualPremium: 1200,
      policyNumber: "LOA-1",
      carrier: "Aetna",
      product: "ACC Final Expense Level Benefit",
      soldDate: "2026-12-20",
      effectiveDate: "2026-12-28",
      needsCancel: false,
      pipeline: "Approved",
    }, now);

    expect(await canUseLoaPortal(sql, manager.id, false)).toBe(true);
    expect(await canUseLoaPortal(sql, outsider.id, false)).toBe(false);
    await expect(loaPortal(sql, outsider.id, false, "2026-12-22")).rejects.toThrow(/team leaders/);
    const portal = await loaPortal(sql, manager.id, false, "2026-12-22");
    expect(portal.agents.map((row) => row.name)).toEqual(["Casey Loa"]);
    expect(portal.commissions).toHaveLength(1);
    expect(portal.commissions[0]?.agentRate).toBe(thriveRate({ division: "loa", level: "40" }, "Aetna", "ACC Final Expense Level Benefit")?.percent);
    expect(sanitizePrefs({ portal: "loa" }).portal).toBe("loa");
    expect(sanitizePrefs({}).portal).toBe("hub");
    expect(sanitizePrefs({ homeProductionScope: "team" }).homeProductionScope).toBe("team");
    expect(sanitizePrefs({}).homeProductionScope).toBe("personal");
  });
});
