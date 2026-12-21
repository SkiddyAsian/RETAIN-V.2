import { describe, expect, it } from "vitest";
import { MOOD_WORDS, daysInMonthOf, heroSentence, moodOf, todayList, topDog } from "../src/domain/agencyHq";
import { defaultPrefs, sanitizePrefs } from "../src/domain/prefs";
import { submitDeal } from "../src/server/desk";
import { insertAgent } from "../src/server/repo";
import { createTeam } from "../src/server/teams";
import { saveRetention } from "../src/server/v3";
import { agencyHq, saveGoal } from "../src/server/v2";
import type { Sql } from "../src/server/sql";
import { createSql } from "./helpers";

const now = "2026-12-16T15:00:00.000Z";
const today = "2026-12-16";

const base = { goal: 10000, premium: 0, monthDeals: 0, weekDeals: 0, dayOfMonth: 16, daysInMonth: 31, neverActive: false };

describe("Agency HQ words and colours", () => {
  it("calls people on fire, keep going, needs help, or just starting", () => {
    expect(moodOf({ ...base, premium: 10000, monthDeals: 4, weekDeals: 1 })).toBe("fire");
    expect(moodOf({ ...base, premium: 6000, monthDeals: 2, weekDeals: 1 })).toBe("fire");
    expect(moodOf({ ...base, premium: 3500, monthDeals: 2, weekDeals: 1 })).toBe("keep");
    expect(moodOf({ ...base, premium: 500, monthDeals: 1, weekDeals: 0 })).toBe("help");
    // A week without a deal while behind pace needs help, but being on pace is fine.
    expect(moodOf({ ...base, premium: 4000, monthDeals: 2, weekDeals: 0 })).toBe("help");
    expect(moodOf({ ...base, premium: 5000, monthDeals: 2, weekDeals: 0 })).toBe("keep");
    expect(moodOf({ ...base, neverActive: true })).toBe("new");
    expect(moodOf({ ...base, premium: 0, monthDeals: 0 })).toBe("help");
    expect(MOOD_WORDS).toEqual({ fire: "On fire", keep: "Keep going", help: "Needs help", new: "Just starting" });
  });

  it("is kind in the first days of a month and judges by deals when there is no goal", () => {
    expect(moodOf({ ...base, dayOfMonth: 2, premium: 0 })).toBe("keep");
    expect(moodOf({ ...base, goal: 0, weekDeals: 2, monthDeals: 3, premium: 3000 })).toBe("fire");
    expect(moodOf({ ...base, goal: 0, weekDeals: 0, monthDeals: 0 })).toBe("help");
    expect(daysInMonthOf("2026-02-10")).toBe(28);
  });
});

describe("Agency HQ hero sentence", () => {
  it("says how far along you are and how many deals are left", () => {
    const hero = heroSentence({ goal: 20000, premium: 5400, typicalDeal: 1800, monthDeals: 3, daysLeft: 14 });
    expect(hero.percent).toBeCloseTo(0.27, 2);
    expect(hero.dealsToGo).toBe(9);
    expect(hero.sentence).toBe("You're 27% of the way to your goal. 9 more deals gets you there. 14 days left.");
  });

  it("handles one deal to go, a hit goal, a fresh month and no goal", () => {
    expect(heroSentence({ goal: 5000, premium: 4000, typicalDeal: 1200, monthDeals: 3, daysLeft: 1 }).sentence).toBe("You're 80% of the way to your goal. 1 more deal gets you there. 1 day left.");
    expect(heroSentence({ goal: 5000, premium: 5200, typicalDeal: 1200, monthDeals: 4, daysLeft: 3 })).toMatchObject({ percent: 1, dealsToGo: 0 });
    expect(heroSentence({ goal: 5000, premium: 0, typicalDeal: 0, monthDeals: 0, daysLeft: 30 }).sentence).toMatch(/Fresh month/);
    expect(heroSentence({ goal: 0, premium: 0, typicalDeal: 0, monthDeals: 0, daysLeft: 30 }).sentence).toMatch(/goal/);
  });
});

describe("Agency HQ to-do list", () => {
  const none = { followUpsDue: 0, chargebacksThisMonth: 0, idleAgents: [], atRiskPolicies: 0, approvedStale: 0, latePayouts: 0 };

  it("never shows more than three items and puts money problems first", () => {
    const list = todayList({ followUpsDue: 4, chargebacksThisMonth: 2, idleAgents: ["Bea", "Cy", "Di"], atRiskPolicies: 2, approvedStale: 1, latePayouts: 1 });
    expect(list).toHaveLength(3);
    expect(list.map((item) => item.id)).toEqual(["chargebacks", "follow-ups", "idle-agents"]);
    expect(list[2].title).toBe("Check in with Bea and Cy and 1 other");
    expect(list.every((item) => item.title.length > 0 && !/\bCB\b|\bAP\b|\bUW\b/.test(`${item.title} ${item.detail}`))).toBe(true);
  });

  it("falls back to an all-caught-up item", () => {
    const list = todayList(none);
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe("all-clear");
    expect(todayList({ ...none, followUpsDue: 1 })[0].title).toBe("Call 1 client who is waiting");
  });
});

describe("top dog", () => {
  it("needs at least one sale", () => {
    expect(topDog([{ premium: 0 }, { premium: 0 }])).toBeNull();
    expect(topDog([{ premium: 100 }, { premium: 900 }])).toEqual({ premium: 900 });
  });
});

describe("Agency HQ tab", () => {
  it("is in the default tab order right after Home, even for old saved orders", () => {
    expect(defaultPrefs().nav.order).toContain("agency");
    expect(defaultPrefs().nav.order.indexOf("agency")).toBeGreaterThan(defaultPrefs().nav.order.indexOf("home"));
    const old = sanitizePrefs({ nav: { order: ["home", "production", "arena"] } });
    expect(old.nav.order.indexOf("agency")).toBe(1);
    const kept = sanitizePrefs({ nav: { order: ["production", "home", "agency"] } });
    expect(kept.nav.order.slice(0, 3)).toEqual(["production", "home", "agency"]);
  });
});

async function person(sql: Sql, email: string, name: string) {
  return insertAgent(sql, { email, passwordHash: "x", name, phone: "+1 555-010-0100", agencyName: "Demo Agency", subscriptionStatus: "active", trialEndsAt: null, now });
}

function dealOn(soldDate: string, premium: number, name: string) {
  return { clientName: name, phone: "555-010-0001", annualPremium: premium, policyNumber: `P-${name}`, carrier: "Aetna", product: "ACC Final Expense Level Benefit", soldDate, effectiveDate: soldDate, needsCancel: false, pipeline: "Underwriting" as const };
}

describe("Agency HQ data", () => {
  it("builds the hero, sorted team cards, who needs help, top dog and a short to-do list", async () => {
    const sql = createSql();
    const boss = await person(sql, "boss@example.com", "Morgan Manager");
    const ace = await person(sql, "ace@example.com", "Ace Agent");
    const bea = await person(sql, "bea@example.com", "Bea Agent");
    const cy = await person(sql, "cy@example.com", "Cy Agent");
    await createTeam(sql, boss.id, "Demo Team", now);
    const team = await sql.get<{ id: string }>("SELECT id FROM teams");
    for (const agent of [ace, bea, cy]) await sql.run("INSERT INTO team_members (team_id, agent_id, role, created_at) VALUES (?, ?, 'agent', ?)", [team?.id, agent.id, now]);
    for (const agent of [boss, ace, bea, cy]) await saveGoal(sql, agent.id, { scope: "me", metric: "premium", period: "month", target: 10000 }, now);
    await submitDeal(sql, boss.id, dealOn("2026-12-03", 2700, "Boss One"), now);
    await submitDeal(sql, ace.id, dealOn("2026-12-10", 4000, "Ace One"), now);
    await submitDeal(sql, ace.id, dealOn("2026-12-15", 3000, "Ace Two"), now);
    await submitDeal(sql, bea.id, dealOn("2026-12-02", 600, "Bea One"), now);
    await saveRetention(sql, boss.id, null, { clientName: "Pat Example", phone: "555-010-0002", carrier: "Aetna", monthlyPremium: 80, status: "New", followUpOn: "2026-12-10" }, now);

    const hq = await agencyHq(sql, boss.id, today, now);
    expect(hq.me.firstName).toBe("Morgan");
    expect(hq.me.percent).toBeCloseTo(0.27, 2);
    expect(hq.me.sentence).toMatch(/^You're 27% of the way to your goal\. 3 more deals gets you there\./);
    expect(hq.me.moodWord).toBe("Needs help");

    expect(hq.people.map((row) => row.name)).toEqual(["Ace Agent", "Bea Agent", "Cy Agent"]);
    expect(hq.people.map((row) => row.mood)).toEqual(["fire", "help", "new"]);
    expect(hq.people[0]).toMatchObject({ premium: 7000, monthDeals: 2, weekDeals: 2, moodWord: "On fire" });
    expect(hq.top).toMatchObject({ name: "Ace Agent", premium: 7000 });
    expect(hq.needHelp.map((row) => row.name)).toEqual(["Bea Agent"]);
    expect(hq.needHelp[0].reason).toBe("No deals in the last 7 days.");

    expect(hq.todos.length).toBeGreaterThan(0);
    expect(hq.todos.length).toBeLessThanOrEqual(3);
    expect(hq.todos.some((item) => item.id === "follow-ups")).toBe(true);
    expect(hq.todos.some((item) => item.id === "idle-agents" && item.title.includes("Bea"))).toBe(true);
    expect(hq.group.hasGoal).toBe(true);
  });

  it("works for a lone agent with no team", async () => {
    const sql = createSql();
    const solo = await person(sql, "solo@example.com", "Solo Seller");
    const hq = await agencyHq(sql, solo.id, today, now);
    expect(hq.hasTeam).toBe(false);
    expect(hq.people).toEqual([]);
    expect(hq.top).toBeNull();
    expect(hq.todos).toHaveLength(1);
  });
});
