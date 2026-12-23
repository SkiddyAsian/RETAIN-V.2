import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { badgesFor, levelFor, streakFor, weeklyChallenges, xpFor, type DayActivity } from "../src/domain/game";
import { addMonths, confirmationLine, payoutState, pickRate, projectCommission } from "../src/domain/payout";
import { V2_SQL } from "../src/server/schema";
import { answerAgent, confirmAssistantAction } from "../src/server/assistant";
import { coachReply, detectIntent } from "../src/server/coach";
import { markIssuePaid, submitDeal } from "../src/server/desk";
import { getAgentByEmail, insertAgent } from "../src/server/repo";
import { DEMO_AGENT_EMAIL, seedDemo } from "../src/server/seed";
import { createTeam } from "../src/server/teams";
import {
  arena,
  celebration,
  gameBefore,
  homeData,
  markPayout,
  payoutBoard,
  progressFor,
  saveGoal,
  saveRate,
  teamProgress,
  updateComp,
} from "../src/server/v2";
import type { Sql } from "../src/server/sql";
import { createSql } from "./helpers";

const now = "2026-12-03T15:00:00.000Z";
const today = "2026-12-03";

async function person(sql: Sql, email: string, name: string) {
  return insertAgent(sql, { email, passwordHash: "x", name, phone: "+1 555-010-0100", agencyName: "Demo Agency", subscriptionStatus: "active", trialEndsAt: null, now });
}

const deal = {
  clientName: "Ada Example",
  phone: "555-010-0001",
  annualPremium: 1200,
  policyNumber: "D-1",
  carrier: "Aetna",
  product: "ACC Final Expense Level Benefit",
  soldDate: "2026-12-01",
  effectiveDate: "2026-12-05",
  needsCancel: false,
  pipeline: "Underwriting" as const,
};

describe("v2 schema", () => {
  it("keeps the v2 migration identical to the runtime schema", () => {
    const file = readFileSync(new URL("../migrations/0014_v2.sql", import.meta.url), "utf8").trim();
    expect(file).toBe(V2_SQL.trim());
  });
});

describe("commission projection", () => {
  it("multiplies AP by product rate and comp level, then splits advance and backend", () => {
    const projection = projectCommission({
      annualPremium: 1200,
      soldDate: "2026-12-01",
      compLevel: 80,
      advancePercent: 75,
      rate: { rate: 100, issueDays: 14, payLagDays: 7 },
    });
    expect(projection.ready).toBe(true);
    if (!projection.ready) return;
    expect(projection.commission).toBe(960);
    expect(projection.advance).toBe(720);
    expect(projection.backend).toBe(240);
    expect(projection.issueDate).toBe("2026-12-15");
    expect(projection.advanceDate).toBe("2026-12-22");
    const backend = projection.lines.filter((line) => line.kind === "backend");
    expect(backend.map((line) => line.expectedDate)).toEqual(["2027-10-15", "2027-11-15", "2027-12-15"]);
    expect(backend.reduce((total, line) => total + line.amount, 0)).toBeCloseTo(240, 2);
    expect(confirmationLine(projection, (value) => `$${value}`, (iso) => iso)).toBe("You're projected to earn $960, $720 advance expected around 2026-12-22.");
  });

  it("uses a later effective date and refuses to guess without a rate", () => {
    const later = projectCommission({ annualPremium: 1000, soldDate: "2026-12-01", effectiveDate: "2027-01-01", compLevel: 50, rate: { rate: 90 } });
    expect(later.ready && later.issueDate).toBe("2027-01-01");
    const none = projectCommission({ annualPremium: 1000, soldDate: "2026-12-01", compLevel: 50, rate: null });
    expect(none.ready).toBe(false);
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
  });

  it("prefers a product rate over a carrier rate and flags late payouts", () => {
    const rates = [
      { carrier: "Aetna", product: "", rate: 90 },
      { carrier: "Aetna", product: "Level", rate: 110 },
    ];
    expect(pickRate(rates, "aetna", "Level")?.rate).toBe(110);
    expect(pickRate(rates, "Aetna", "Other")?.rate).toBe(90);
    expect(payoutState({ expectedDate: "2026-12-01", paidAt: null, status: "expected" }, today)).toBe("late");
    expect(payoutState({ expectedDate: "2026-12-10", paidAt: null, status: "expected" }, today)).toBe("upcoming");
  });
});

describe("gamification", () => {
  const day = (iso: string, extra: Partial<DayActivity> = {}): DayActivity => ({ day: iso, dials: 30, contacts: 5, appointments: 1, presentations: 1, deals: 0, issuePaid: 0, premium: 0, ...extra });

  it("scores XP and levels", () => {
    expect(xpFor({ dials: 10, contacts: 2, appointments: 1, presentations: 1, deals: 1, issuePaid: 0, premium: 1000 })).toBe(10 + 6 + 15 + 25 + 150 + 20);
    expect(levelFor(0).level).toBe(1);
    expect(levelFor(500).level).toBe(2);
    expect(levelFor(20000).rank).toBe("Rainmaker");
    expect(levelFor(100000).rank).toBe("Palace Legend");
  });

  it("counts weekday streaks across weekends", () => {
    const days = new Map(["2026-11-27", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03"].map((iso) => [iso, day(iso)]));
    expect(streakFor(days, "2026-12-03").current).toBe(5);
    expect(streakFor(days, "2026-12-04").current).toBe(5);
  });

  it("awards badges and tracks challenges", () => {
    const badges = badgesFor({ days: [day("2026-12-01", { dials: 120, deals: 3, premium: 11000 })], totals: { deals: 3, issuePaid: 0, premiumYtd: 11000, presentationsMonth: 1, closesMonth: 3 }, bestStreak: 1, goalHit: false });
    const earned = badges.filter((badge) => badge.earned).map((badge) => badge.id);
    expect(earned).toEqual(expect.arrayContaining(["first-deal", "hat-trick", "dial-machine", "five-figure-week"]));
    expect(weeklyChallenges({ dials: 260, contacts: 0, appointments: 0, presentations: 0, deals: 0, issuePaid: 0, premium: 0 })[0].done).toBe(true);
  });
});

describe("v2 server", () => {
  it("projects pay on submit, celebrates, and re-dates the advance on issue paid", async () => {
    const sql = createSql();
    const agent = await person(sql, "ada.agent@example.com", "Ada Agent");
    await sql.run("UPDATE agents SET comp_level = 80, advance_percent = 75 WHERE id = ?", [agent.id]);
    await saveRate(sql, agent.id, { carrier: "Aetna", rate: 100, issueDays: 14, payLagDays: 7 }, now);
    const before = await gameBefore(sql, agent.id, today, now);
    const saved = await submitDeal(sql, agent.id, deal, now);
    const party = await celebration(sql, agent.id, saved!.id, before, today, now);
    expect(party.projection?.ready).toBe(true);
    if (party.projection?.ready) expect(party.projection.advance).toBe(630); // Thrive board: Aetna lead product at the default 80 level is 70% of $1,200 AP = $840, 75% advance
    expect(party.xpGained).toBeGreaterThanOrEqual(150);
    expect(party.newBadges.map((badge) => badge.id)).toContain("first-deal");
    await markIssuePaid(sql, agent.id, saved!.id, "2026-12-08T15:00:00.000Z");
    const { syncPayouts } = await import("../src/server/v2");
    await syncPayouts(sql, agent.id, saved!.id, now);
    const board = await payoutBoard(sql, agent.id, "2026-12", "2026-12-20", now);
    const advance = board.items.find((item) => item.kind === "advance");
    expect(advance?.expectedDate).toBe("2026-12-15");
    await markPayout(sql, agent.id, advance!.id, { paid: true, amount: 700 }, now);
    const after = await payoutBoard(sql, agent.id, "2026-12", "2026-12-20", now);
    expect(after.totals.monthPaid).toBe(700);
  });

  it("keeps goals, comp edits, and progress inside the hierarchy", async () => {
    const sql = createSql();
    const manager = await person(sql, "mgr@example.com", "Morgan Manager");
    const agent = await person(sql, "agent@example.com", "Avery Agent");
    const outsider = await person(sql, "out@example.com", "Outside Person");
    await createTeam(sql, manager.id, "Demo Team", now);
    const team = await sql.get<{ id: string }>("SELECT id FROM teams");
    await sql.run("INSERT INTO team_members (team_id, agent_id, role, created_at) VALUES (?, ?, 'agent', ?)", [team?.id, agent.id, now]);
    await expect(saveGoal(sql, agent.id, { scope: "team", metric: "premium", period: "month", target: 5000 }, now)).rejects.toThrow();
    await saveGoal(sql, manager.id, { scope: "team", metric: "premium", period: "month", target: 50000 }, now);
    await saveGoal(sql, agent.id, { scope: "me", metric: "premium", period: "month", target: 30000 }, now);
    await expect(updateComp(sql, agent.id, agent.id, { compLevel: 120 }, now, false)).rejects.toThrow();
    await expect(updateComp(sql, manager.id, outsider.id, { compLevel: 90 }, now, false)).rejects.toThrow();
    await updateComp(sql, manager.id, agent.id, { compLevel: 70, advancePercent: 80 }, now, false);
    await expect(progressFor(sql, agent.id, manager.id, today, now, false)).rejects.toThrow();
    const progress = await progressFor(sql, manager.id, agent.id, today, now, false);
    expect(progress.agent.compLevel).toBe(70);
    expect(progress.goals[0].target).toBe(30000);
    const home = await homeData(sql, agent.id, today, now);
    expect(home.team).toBeNull();
    const managerHome = await homeData(sql, manager.id, today, now);
    expect(managerHome.team?.goals[0].target).toBe(50000);
    const roster = await teamProgress(sql, manager.id, today, now);
    expect(roster.rows.map((row) => row.name)).toEqual(expect.arrayContaining(["Avery Agent", "Morgan Manager"]));
  });

  it("seeds a demo agency with goals, example rates, payouts, and boards", async () => {
    const sql = createSql();
    await seedDemo(sql, new Date(now));
    const casey = await getAgentByEmail(sql, DEMO_AGENT_EMAIL);
    const home = await homeData(sql, casey!.id, today, now);
    expect(home.goals.length).toBeGreaterThanOrEqual(4);
    expect(home.game.streak.current).toBeGreaterThan(0);
    expect(home.payouts.totals.lateCount).toBeGreaterThanOrEqual(0);
    expect(home.todayWork.atRisk).toBeGreaterThan(0);
    expect(home.todayWork.underwriting).toBeGreaterThanOrEqual(0);
    expect(home.todayWork.followUpsDue).toBeGreaterThanOrEqual(0);
    expect(home.production.month.totalAp).toBeGreaterThanOrEqual(0);
    expect(home.production.ytd.dealsInPeriod).toBeGreaterThanOrEqual(home.production.month.dealsInPeriod);
    const rates = await sql.all<{ is_example: number }>("SELECT is_example FROM commission_rates WHERE agent_id = ?", [casey!.id]);
    expect(rates.length).toBeGreaterThan(0);
    expect(rates.every((row) => row.is_example === 1)).toBe(true);
    const boards = await arena(sql, casey!.id, today, now);
    expect(boards.boards.monthPremium.length).toBeGreaterThan(5);
    expect(boards.boards.teams.length).toBeGreaterThan(0);
  });
});

describe("palace coach", () => {
  it("routes intents", () => {
    expect(detectIntent("walk me through a surrender for Ada")).toBe("surrender");
    expect(detectIntent("send the policy packet")).toBe("packet");
    expect(detectIntent("when do I get paid")).toBe("payouts");
    expect(detectIntent("who is at risk")).toBe("retention");
    expect(detectIntent("am I on pace for my goal")).toBe("goals");
  });

  it("stages drafts that only save after approval and never send", async () => {
    const sql = createSql();
    await seedDemo(sql, new Date(now));
    const casey = (await getAgentByEmail(sql, DEMO_AGENT_EMAIL))!;
    const risk = await coachReply(sql, casey, "who is at risk?", now, today);
    expect(risk.staged.length).toBeGreaterThan(0);
    const surrender = await coachReply(sql, casey, "surrender steps for my replacement", now, today);
    expect(surrender.body).toContain("How to request the surrender");
    const pkt = await coachReply(sql, casey, "send a policy packet", now, today);
    expect(pkt.staged.map((item) => item.tool)).toEqual(["prepare_packet", "create_task"]);
    expect(pkt.body).toContain("life insurance");
    const money = await coachReply(sql, casey, "what am I getting paid", now, today);
    expect(money.body).toContain("Next 30 days");

    const result = await answerAgent({ sql, agent: casey, text: "send a policy packet", now, configured: false, graceWarningDays: 7, coach: (text) => coachReply(sql, casey, text, now, today) });
    const card = result.messages.at(-1)?.actions?.[0];
    expect(card?.status).toBe("pending");
    const before = await sql.get<{ n: number }>("SELECT COUNT(*) AS n FROM messages WHERE agent_id = ?", [casey.id]);
    await confirmAssistantAction({ sql, agent: casey, actionId: card!.id, now, appUrl: "https://example.test", draftFollowUp: async () => ({ text: "x", source: "template" }) });
    const saved = await sql.all<{ status: string; body: string; approved_at: string | null }>("SELECT status, body, approved_at FROM messages WHERE agent_id = ? ORDER BY created_at DESC", [casey.id]);
    expect(saved.length).toBe((before?.n ?? 0) + 1);
    expect(saved[0].status).toBe("draft");
    expect(saved[0].approved_at).toBeNull();
    expect(saved[0].body).toContain("life insurance");
    expect(saved[0].body.toLowerCase()).not.toContain("supplemental");
    expect(saved[0].body).toContain("Reply STOP to opt out.");
  });
});
