import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { chargebackTotals, chargebacksCsv, filterChargebacks, type ChargebackRow } from "../src/domain/chargebacks";
import { checkCustomValue, defaultPrefs, onAccentFor, safeAccent, contrast, sanitizePrefs } from "../src/domain/prefs";
import { bestDayOf, dailySeries, summarizeProduction, type ProductionDealInput } from "../src/domain/production";
import { filterRetention, heldLabel, monthsFrom, retentionSummary, type RetentionRow } from "../src/domain/retention";
import { V3_SQL } from "../src/server/schema";
import { getAgentByEmail, insertAgent } from "../src/server/repo";
import { submitDeal } from "../src/server/desk";
import { createTeam } from "../src/server/teams";
import { leaderboard, leaderboardRanges, productionFor, rankWithMovement } from "../src/server/v2";
import { carrierLevels, chargebackBoard, createCustomField, customValuesFor, deleteChargeback, deleteCustomField, deleteRetention, getPrefs, listRetention, saveChargeback, savePrefs, saveRetention, setCarrierLevel, setCustomValues } from "../src/server/v3";
import { createSql } from "./helpers";
import { DEMO_AGENT_EMAIL, seedDemo } from "../src/server/seed";
import { chargebackImpact, listCustomFields } from "../src/server/v3";
import { coachReply } from "../src/server/coach";

const today = "2026-12-07";
const now = "2026-12-07T15:00:00.000Z";

function deal(id: string, soldDate: string, annualPremium: number | null, pipeline = "Approved"): ProductionDealInput {
  return { id, clientName: "Ada Example", carrier: "Aflac", product: "FEX", policyNumber: id, pipeline, soldDate, annualPremium, monthlyPremium: null };
}

async function agent(sql: ReturnType<typeof createSql>, email: string, name: string) {
  return insertAgent(sql, { email, passwordHash: "x", name, phone: "", agencyName: "Demo Agency", subscriptionStatus: "active", trialEndsAt: null, now });
}

describe("v3 schema", () => {
  it("keeps the migration identical to the runtime schema", () => {
    expect(readFileSync(new URL("../migrations/0015_custom.sql", import.meta.url), "utf8").trim()).toBe(V3_SQL.trim());
  });
});

describe("daily production aggregation", () => {
  const deals = [deal("a", "2026-12-02", 1200), deal("b", "2026-12-02", 600), deal("c", "2026-12-05", null), deal("d", "2026-12-05", 900, "Cancelled"), deal("e", "2026-11-30", 400)];

  it("returns one point per day through today with zeros kept and cancelled deals left out", () => {
    const daily = dailySeries(deals, "2026-12-01", "2026-12-31", today);
    expect(daily).toHaveLength(7);
    expect(daily[0]).toEqual({ day: "2026-12-01", deals: 0, premium: 0 });
    expect(daily[1]).toEqual({ day: "2026-12-02", deals: 2, premium: 1800 });
    expect(daily[2]).toEqual({ day: "2026-12-03", deals: 0, premium: 0 });
    expect(daily[4]).toEqual({ day: "2026-12-05", deals: 1, premium: 0 });
    expect(daily[6].day).toBe("2026-12-07");
  });

  it("sums to the same totals as the summary and finds the best day", () => {
    const summary = summarizeProduction(deals, today, "month");
    expect(summary.daily.reduce((sum, row) => sum + row.premium, 0)).toBe(summary.totalAp);
    expect(summary.daily.reduce((sum, row) => sum + row.deals, 0)).toBe(summary.dealsInPeriod);
    expect(summary.bestDay).toEqual({ day: "2026-12-02", deals: 2, premium: 1800 });
    expect(bestDayOf([])).toBeNull();
  });

  it("starts all time at the first deal", () => {
    const all = dailySeries(deals, null, today, today);
    expect(all[0].day).toBe("2026-11-30");
    expect(all.at(-1)?.day).toBe(today);
  });

  it("is included in the production payload with month, comparison, and chargeback data", async () => {
    const sql = createSql();
    const a = await agent(sql, "a@example.com", "Avery Agent");
    await submitDeal(sql, a.id, { clientName: "Ada Example", phone: "555-010-0001", annualPremium: 1800, policyNumber: "P-1", carrier: "Aetna", product: "ACC Final Expense Level Benefit", soldDate: "2026-12-03", effectiveDate: "2026-12-10", needsCancel: false, pipeline: "Approved" }, now);
    await saveChargeback(sql, a.id, null, { clientName: "Ben Example", amount: 250, chargedOn: "2026-12-04", reason: "Cancelled by client" }, now);
    const view = await productionFor(sql, a.id, a.id, "ytd", today, now, false);
    expect(view.month.dealsInPeriod).toBe(1);
    expect(view.dailyAll.find((row) => row.day === "2026-12-03")?.premium).toBe(1800);
    expect(view.compare.prevMonth.totalAp).toBe(0);
    expect(view.chargebacks.month).toBe(250);
  });
});

describe("preferences", () => {
  it("defaults to the violet theme and keeps Home and Everything else", () => {
    const prefs = sanitizePrefs({ theme: 99, nav: { hidden: ["home", "more", "arena"], order: ["arena", "bogus", "home"] }, accent: "nope" });
    expect(prefs.theme).toBe(defaultPrefs().theme);
    expect(prefs.theme).toBe(6);
    expect(prefs.nav.hidden).toEqual(["arena"]);
    expect(prefs.nav.order[0]).toBe("arena");
    expect(prefs.nav.order).toContain("production");
    expect(prefs.accent).toBeNull();
  });

  it("lightens accents that are too dark and picks readable text for fills", () => {
    const dark = safeAccent("#1a1a6e");
    expect(dark.adjusted).toBe(true);
    expect(contrast(dark.value, "#0a0a0a")).toBeGreaterThanOrEqual(4.5);
    expect(safeAccent("#d4af37").adjusted).toBe(false);
    expect(onAccentFor("#d4af37")).toBe("#0a0a0a");
  });

  it("saves per user and merges partial updates", async () => {
    const sql = createSql();
    const a = await agent(sql, "a@example.com", "Avery Agent");
    const b = await agent(sql, "b@example.com", "Blake Agent");
    await savePrefs(sql, a.id, { theme: 3, density: "compact", animations: false }, now);
    await savePrefs(sql, a.id, { accent: "#e8cf73", widgets: { hidden: ["coach"] } }, now);
    const saved = await getPrefs(sql, a.id);
    expect(saved.theme).toBe(3);
    expect(saved.density).toBe("compact");
    expect(saved.animations).toBe(false);
    expect(saved.accent).toBe("#e8cf73");
    expect(saved.widgets.hidden).toEqual(["coach"]);
    expect((await getPrefs(sql, b.id)).theme).toBe(6);
  });
});

describe("custom fields", () => {
  it("validates types, stores values per deal, and keeps them private to the owner", async () => {
    const sql = createSql();
    const a = await agent(sql, "a@example.com", "Avery Agent");
    const b = await agent(sql, "b@example.com", "Blake Agent");
    const source = await createCustomField(sql, a.id, { entity: "deal", label: "Lead source", type: "dropdown", options: "Facebook, Referral, Mailer" }, now);
    const when = await createCustomField(sql, a.id, { entity: "client", label: "Birthday", type: "date" }, now);
    const score = await createCustomField(sql, a.id, { entity: "deal", label: "Score", type: "number" }, now);
    await expect(createCustomField(sql, a.id, { entity: "deal", label: "lead source", type: "text" }, now)).rejects.toThrow();
    await expect(createCustomField(sql, a.id, { entity: "deal", label: "Pick", type: "dropdown", options: "One" }, now)).rejects.toThrow();
    const created = await submitDeal(sql, a.id, { clientName: "Ada Example", phone: "555-010-0001", annualPremium: 1200, policyNumber: "P-1", carrier: "Aflac", product: "FEX", soldDate: "2026-12-03", effectiveDate: "2026-12-10", needsCancel: false, pipeline: "Approved" }, now);
    const dealId = created!.id;
    const values = await setCustomValues(sql, a.id, dealId, { [source.id]: "Referral", [when.id]: "1980-02-03", [score.id]: "$87" }, now);
    expect(values[source.id]).toBe("Referral");
    expect(values[score.id]).toBe("87");
    await expect(setCustomValues(sql, a.id, dealId, { [source.id]: "Billboard" }, now)).rejects.toThrow();
    await expect(setCustomValues(sql, a.id, dealId, { [when.id]: "03/02/1980" }, now)).rejects.toThrow();
    await expect(setCustomValues(sql, b.id, dealId, { [source.id]: "Referral" }, now)).rejects.toThrow();
    expect(await customValuesFor(sql, b.id, [dealId])).toEqual({});
    await setCustomValues(sql, a.id, dealId, { [score.id]: "" }, now);
    expect((await customValuesFor(sql, a.id, [dealId]))[dealId]?.[score.id]).toBeUndefined();
    const view = await productionFor(sql, a.id, a.id, "month", today, now, false);
    expect(view.customFields.map((field) => field.label)).toContain("Lead source");
    expect(view.customValues[dealId]?.[source.id]).toBe("Referral");
    await deleteCustomField(sql, a.id, source.id);
    expect((await customValuesFor(sql, a.id, [dealId]))[dealId]?.[source.id]).toBeUndefined();
    expect(checkCustomValue({ type: "number", options: [], label: "N" }, "abc").ok).toBe(false);
  });
});

describe("carrier levels", () => {
  it("shows Thrive board rates at the agent's comp level, example only when the board lacks the carrier, and lets a custom level win", async () => {
    const sql = createSql();
    const a = await agent(sql, "a@example.com", "Avery Agent");
    await sql.run("UPDATE agents SET comp_level = 85 WHERE id = ?", [a.id]);
    const before = await carrierLevels(sql, a.id, now);
    const aetna = before.carriers.find((row) => row.carrier === "Aetna");
    expect(aetna).toMatchObject({ level: 70, isExample: false, source: "thrive" });
    expect(aetna?.portalUrl).toContain("https://");
    expect(before.comp.label).toBe("Thrive 80");
    expect(before.carriers.find((row) => row.carrier === "Pekin")).toMatchObject({ source: "example", isExample: true });
    await setCarrierLevel(sql, a.id, "Aetna", 92.5, now);
    const after = await carrierLevels(sql, a.id, now);
    expect(after.carriers.find((row) => row.carrier === "Aetna")).toMatchObject({ level: 92.5, isExample: false, source: "custom" });
    await expect(setCarrierLevel(sql, a.id, "Aetna", 500, now)).rejects.toThrow();
    await setCarrierLevel(sql, a.id, "Aetna", null, now);
    expect((await carrierLevels(sql, a.id, now)).carriers.find((row) => row.carrier === "Aetna")).toMatchObject({ source: "thrive" });
  });
});

describe("retention desk", () => {
  const base = { clientName: "Casey Example", phone: "555-010-0100", carrier: "Aetna", monthlyPremium: 82, totalCoverage: 15000, heldMonths: 26, reason: "Premium too high", notes: "Wants a lower draft", generalNotes: "Prefers mornings", status: "New", followUpOn: "2026-12-06" };

  it("adds, edits, filters, and deletes clients", async () => {
    const sql = createSql();
    const a = await agent(sql, "a@example.com", "Avery Agent");
    const b = await agent(sql, "b@example.com", "Blake Agent");
    const first = await saveRetention(sql, a.id, null, base, now);
    await saveRetention(sql, a.id, null, { ...base, clientName: "Drew Example", carrier: "Aflac", generalNotes: "Prefers evenings", status: "Saved", followUpOn: null }, now);
    expect(first.heldMonths).toBe(26);
    await expect(saveRetention(sql, a.id, null, { ...base, clientName: "" }, now)).rejects.toThrow();
    await expect(saveRetention(sql, a.id, null, { ...base, monthlyPremium: "lots" }, now)).rejects.toThrow();
    const edited = await saveRetention(sql, a.id, first.id, { ...base, status: "Working" }, now);
    expect(edited.status).toBe("Working");
    await expect(saveRetention(sql, b.id, first.id, base, now)).rejects.toThrow();
    const rows = await listRetention(sql, a.id);
    expect(rows).toHaveLength(2);
    expect(filterRetention(rows, { due: true }, today).map((row) => row.clientName)).toEqual(["Casey Example"]);
    expect(filterRetention(rows, { carrier: "aflac" }, today)).toHaveLength(1);
    expect(filterRetention(rows, { q: "mornings" }, today)).toHaveLength(1);
    const summary = retentionSummary(rows as RetentionRow[], today);
    expect(summary).toMatchObject({ total: 2, open: 1, saved: 1, due: 1, saveRate: 100, monthlyAtStake: 82 });
    await deleteRetention(sql, a.id, first.id);
    expect(await listRetention(sql, a.id)).toHaveLength(1);
    expect(heldLabel(26)).toBe("2 years 2 months");
    expect(heldLabel(12)).toBe("1 year");
    expect(heldLabel(null)).toBe("Not set");
    expect(monthsFrom("2", "3")).toBe(27);
    expect(monthsFrom("", "")).toBeNull();
  });
});

describe("chargebacks", () => {
  const rows: ChargebackRow[] = [
    { id: "1", clientName: "Ada Example", policyNumber: "P-1", product: "FEX", carrier: "Aflac", amount: 500, reason: "Lapsed, non-payment", chargedOn: "2026-12-02", notes: "" },
    { id: "2", clientName: "Ben Example", policyNumber: "P-2", product: "Term", carrier: "Aetna", amount: 250.5, reason: "Cancelled by client", chargedOn: "2026-12-05", notes: "called in" },
    { id: "3", clientName: "Cy Example", policyNumber: "P-3", product: "FEX", carrier: "Aflac", amount: 300, reason: "Lapsed, non-payment", chargedOn: "2026-10-15", notes: "" },
  ];

  it("totals this month, year to date, all time, by carrier and by reason", () => {
    const totals = chargebackTotals(rows, today);
    expect(totals).toMatchObject({ count: 3, allTime: 1050.5, thisMonth: 750.5, thisMonthCount: 2, ytd: 1050.5 });
    expect(totals.byCarrier[0]).toEqual({ carrier: "Aflac", amount: 800, count: 2 });
    expect(totals.byReason[0]).toEqual({ reason: "Lapsed, non-payment", amount: 800, count: 2 });
  });

  it("filters and exports csv with a total line", () => {
    expect(filterChargebacks(rows, { carrier: "Aetna" })).toHaveLength(1);
    expect(filterChargebacks(rows, { from: "2026-12-01" })).toHaveLength(2);
    expect(filterChargebacks(rows, { q: "called" })).toHaveLength(1);
    const csv = chargebacksCsv(filterChargebacks(rows, { reason: "Lapsed, non-payment" }));
    expect(csv.split("\n")[0]).toContain("Amount charged back");
    expect(csv).toContain('"Lapsed, non-payment"');
    expect(csv).toContain("Total,,,,,800,,");
  });

  it("saves, edits, filters, and deletes per agent and reflects in net pay", async () => {
    const sql = createSql();
    const a = await agent(sql, "a@example.com", "Avery Agent");
    const b = await agent(sql, "b@example.com", "Blake Agent");
    const saved = await saveChargeback(sql, a.id, null, { clientName: "Ada Example", policyNumber: "P-1", product: "FEX", carrier: "Aflac", amount: "$500", reason: "Cancelled by client", chargedOn: "2026-12-02" }, now);
    await expect(saveChargeback(sql, a.id, null, { clientName: "Ada", amount: 0, chargedOn: "2026-12-02" }, now)).rejects.toThrow();
    await expect(saveChargeback(sql, a.id, null, { clientName: "Ada", amount: 5, chargedOn: "12/02" }, now)).rejects.toThrow();
    await expect(saveChargeback(sql, b.id, saved.id, { clientName: "Ada", amount: 5, chargedOn: "2026-12-02" }, now)).rejects.toThrow();
    await saveChargeback(sql, a.id, saved.id, { clientName: "Ada Example", amount: 520, chargedOn: "2026-12-02", carrier: "Aflac" }, now);
    const board = await chargebackBoard(sql, a.id, { carrier: "Aflac" }, today);
    expect(board.totals.allTime).toBe(520);
    expect((await chargebackBoard(sql, b.id, {}, today)).rows).toHaveLength(0);
    await deleteChargeback(sql, a.id, saved.id);
    expect((await chargebackBoard(sql, a.id, {}, today)).rows).toHaveLength(0);
  });
});

describe("leaderboard", () => {
  it("builds comparable ranges and ranks by AP with movement", () => {
    expect(leaderboardRanges("today", today).prev.from).toBe("2026-12-06");
    expect(leaderboardRanges("week", today).cur.from).toBe("2026-12-07");
    expect(leaderboardRanges("month", today).prev).toEqual({ from: "2026-11-01", to: "2026-11-07" });
    expect(leaderboardRanges("ytd", today).prev.to).toBe("2025-12-07");
    const current = [
      { key: "a", name: "Ana", premium: 500, deals: 2 },
      { key: "b", name: "Bo", premium: 900, deals: 3 },
      { key: "c", name: "Cy", premium: 500, deals: 4 },
    ];
    const previous = [
      { key: "a", name: "Ana", premium: 800, deals: 3 },
      { key: "b", name: "Bo", premium: 100, deals: 1 },
      { key: "c", name: "Cy", premium: 50, deals: 1 },
    ];
    const ranked = rankWithMovement(current, previous);
    expect(ranked.map((row) => [row.name, row.rank, row.movement])).toEqual([["Bo", 1, 1], ["Cy", 2, 1], ["Ana", 3, -2]]);
    expect(rankWithMovement(current, current.map((row) => ({ ...row, premium: 0, deals: 0 }))).every((row) => row.movement === null)).toBe(true);
  });

  it("returns individual and team boards for a team", async () => {
    const sql = createSql();
    const manager = await agent(sql, "m@example.com", "Morgan Manager");
    const a = await agent(sql, "a@example.com", "Avery Agent");
    await createTeam(sql, manager.id, "Demo Team", now);
    const team = await sql.get<{ id: string }>("SELECT id FROM teams");
    await sql.run("INSERT INTO team_members (team_id, agent_id, role, created_at) VALUES (?, ?, 'agent', ?)", [team?.id, a.id, now]);
    await submitDeal(sql, a.id, { clientName: "Ada Example", phone: "555-010-0001", annualPremium: 1800, policyNumber: "P-1", carrier: "Aetna", product: "ACC Final Expense Level Benefit", soldDate: "2026-12-03", effectiveDate: "2026-12-10", needsCancel: false, pipeline: "Approved" }, now);
    const people = await leaderboard(sql, a.id, "month", "individual", today, now);
    expect(people.rows[0]).toMatchObject({ name: "Avery Agent", rank: 1, premium: 1800, deals: 1, avgPremium: 1800, you: true });
    const teams = await leaderboard(sql, a.id, "month", "team", today, now);
    expect(teams.rows[0]).toMatchObject({ name: "Demo Team", premium: 1800, members: 2 });
    expect((await leaderboard(sql, a.id, "today", "individual", today, now)).rows.every((row) => row.premium === 0)).toBe(true);
    await expect(leaderboard(sql, a.id, "decade", "individual", today, now)).rejects.toThrow();
  });
});

describe("demo seed for the v3 tabs", () => {
  it("adds clearly labelled example retention clients, chargebacks, and custom fields once", async () => {
    const sql = createSql();
    await seedDemo(sql, new Date(now));
    const casey = (await getAgentByEmail(sql, DEMO_AGENT_EMAIL))!;
    const clients = await listRetention(sql, casey.id);
    expect(clients.length).toBeGreaterThanOrEqual(5);
    expect(clients.every((row) => /Example$/.test(row.clientName))).toBe(true);
    const board = await chargebackBoard(sql, casey.id, {}, today);
    expect(board.rows.length).toBeGreaterThanOrEqual(4);
    expect(board.rows.every((row) => /Example$/.test(row.clientName) && /^DEMO-/.test(row.policyNumber ?? ""))).toBe(true);
    const fields = await listCustomFields(sql, casey.id);
    expect(fields.map((field) => field.label)).toEqual(expect.arrayContaining(["Lead source", "Policy anniversary"]));
    const impact = await chargebackImpact(sql, casey.id, today);
    expect(impact.monthCount).toBeGreaterThanOrEqual(1);
    await seedDemo(sql, new Date(now));
    expect((await listRetention(sql, casey.id)).length).toBe(clients.length);
  });
});

describe("coach and the retention desk", () => {
  it("builds a call plan and a life insurance text for a retention client without staging a send", async () => {
    const sql = createSql();
    const a = await agent(sql, "coach@example.com", "Avery Agent");
    await saveRetention(sql, a.id, null, { clientName: "Pat Example", phone: "555-010-0100", carrier: "Aetna", monthlyPremium: 82, totalCoverage: 15000, heldMonths: 26, reason: "Premium too high", notes: "", generalNotes: "", status: "New", followUpOn: null }, now);
    const reply = await coachReply(sql, a, "Help me keep Pat Example with Aetna. Reason for the call: Premium too high. Draft a short text about their life insurance.", now, today);
    expect(reply.body).toContain("Pat Example on your retention desk");
    expect(reply.body).toContain("life insurance");
    expect(reply.body).not.toMatch(/supplemental/i);
    expect(reply.staged).toEqual([]);
  });
});
