import { describe, expect, it } from "vitest";
import { isHatTrick } from "../src/domain/game";
import { hatTrickNudge, hatTrickPeriods, hatTrickStreak } from "../src/domain/hatTrick";
import { hatTrickBoard } from "../src/server/hatTrick";
import { insertAgent } from "../src/server/repo";
import { createTeam } from "../src/server/teams";
import { createSql } from "./helpers";

describe("hat tricks", () => {
  it("counts a hat trick as a day with 3 or more deals and keeps period boundaries", () => {
    expect(isHatTrick(2)).toBe(false);
    expect(isHatTrick(3)).toBe(true);
    const days = [
      { day: "2026-06-30", deals: 3 },
      { day: "2026-07-01", deals: 3 },
      { day: "2026-10-01", deals: 4 },
      { day: "2026-12-21", deals: 3 },
      { day: "2026-12-23", deals: 2 },
    ];
    expect(hatTrickPeriods(days, "2026-12-23")).toEqual({ today: 0, week: 1, month: 1, quarter: 2, half: 3, year: 4 });
    expect(hatTrickPeriods(days, "2026-06-30").half).toBe(1);
    expect(hatTrickPeriods(days, "2026-07-01").half).toBe(1);
    expect(hatTrickStreak([{ day: "2026-12-20", deals: 3 }, { day: "2026-12-21", deals: 3 }, { day: "2026-12-23", deals: 3 }])).toBe(2);
    expect(hatTrickNudge(1)).toBe("2 more deals for a hat trick");
    expect(hatTrickNudge(2)).toBe("1 more deal for a hat trick");
  });

  it("blocks an agent from another agent's hat tricks", async () => {
    const sql = createSql();
    const now = "2026-12-23T15:00:00.000Z";
    const manager = await insertAgent(sql, { email: "mgr@example.com", passwordHash: "x", name: "Morgan", phone: "", agencyName: "Palace", subscriptionStatus: "active", trialEndsAt: null, now });
    const agent = await insertAgent(sql, { email: "agent@example.com", passwordHash: "x", name: "Avery", phone: "", agencyName: "Palace", subscriptionStatus: "active", trialEndsAt: null, now });
    await createTeam(sql, manager.id, "Hat Team", now);
    const team = await sql.get<{ id: string }>("SELECT id FROM teams");
    await sql.run("INSERT INTO team_members (team_id, agent_id, role, created_at) VALUES (?, ?, 'agent', ?)", [team?.id, agent.id, now]);
    await expect(hatTrickBoard(sql, agent.id, manager.id, "personal", "2026-12", "2026-12-23", false)).rejects.toThrow(/manager portal|downline/);
    await expect(hatTrickBoard(sql, agent.id, agent.id, "team", "2026-12", "2026-12-23", false)).rejects.toThrow(/manager portal/);
    const own = await hatTrickBoard(sql, agent.id, agent.id, "personal", "2026-12", "2026-12-23", false);
    expect(own.scope).toBe("personal");
  });
});
