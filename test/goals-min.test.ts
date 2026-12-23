import { describe, expect, it } from "vitest";
import { effectivePersonalPremium, effectiveTeamPremium } from "../src/domain/goals";
import { homeData, homeProduction, saveGoal } from "../src/server/v2";
import { setGoal } from "../src/server/desk";
import { insertAgent } from "../src/server/repo";
import { createTeam } from "../src/server/teams";
import { createSql } from "./helpers";

const now = "2026-12-23T15:00:00.000Z";

describe("personal goal minimum", () => {
  it("raises a saved goal below 30000 when the goal is read", () => {
    expect(effectivePersonalPremium(20000, "month")).toBe(30000);
    expect(effectivePersonalPremium(40000, "month")).toBe(40000);
    expect(effectivePersonalPremium(1000, "week")).toBe(7500);
  });

  it("rejects a personal monthly goal below 30000 and reads an old 20000 goal as 30000", async () => {
    const sql = createSql();
    const agent = await insertAgent(sql, { email: "goal@example.com", passwordHash: "x", name: "Goal Agent", phone: "", agencyName: "Palace", subscriptionStatus: "active", trialEndsAt: null, now });
    await expect(saveGoal(sql, agent.id, { scope: "me", metric: "premium", period: "month", target: 20000 }, now)).rejects.toThrow(/\$30,000/);
    await expect(setGoal(sql, agent.id, 15000, now)).rejects.toThrow(/\$30,000/);
    await sql.run("UPDATE agents SET monthly_goal = 20000 WHERE id = ?", [agent.id]);
    await sql.run("INSERT INTO goals (id, owner_id, scope, metric, period, target, set_by, created_at, updated_at) VALUES ('g1', ?, 'me', 'premium', 'month', 20000, ?, ?, ?)", [agent.id, agent.id, now, now]);
    const home = await homeData(sql, agent.id, "2026-12-23", now, false);
    expect(home.goals.find((goal) => goal.metric === "premium" && goal.period === "month")?.target).toBe(30000);
  });

  it("rejects a manager or team monthly AP goal below 30000 and reads an old team goal as 30000", async () => {
    const sql = createSql();
    const manager = await insertAgent(sql, { email: "mgr-goal@example.com", passwordHash: "x", name: "Goal Manager", phone: "", agencyName: "Palace", subscriptionStatus: "active", trialEndsAt: null, now });
    await createTeam(sql, manager.id, "Goal Team", now);
    await expect(saveGoal(sql, manager.id, { scope: "me", metric: "premium", period: "month", target: 12000 }, now)).rejects.toThrow(/\$30,000/);
    await expect(saveGoal(sql, manager.id, { scope: "team", metric: "premium", period: "month", target: 20000 }, now, { platformOwner: true })).rejects.toThrow(/\$30,000/);
    expect(effectiveTeamPremium(18000)).toBe(30000);
    const team = await sql.get<{ id: string }>("SELECT id FROM teams");
    await sql.run("INSERT INTO goals (id, owner_id, scope, metric, period, target, set_by, created_at, updated_at) VALUES ('tg1', ?, 'team', 'premium', 'month', 18000, ?, ?, ?)", [team!.id, manager.id, now, now]);
    const home = await homeData(sql, manager.id, "2026-12-23", now, true);
    expect(home.team?.goals.find((goal) => goal.metric === "premium" && goal.period === "month")?.target).toBe(30000);
    const graph = await homeProduction(sql, manager.id, "team", "month", "2026-12-23", now, true);
    expect(graph.goal).toBe(30000);
  });
});
