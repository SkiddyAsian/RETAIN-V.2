import { describe, expect, it } from "vitest";
import { defaultPrefs, sanitizePrefs } from "../src/domain/prefs";
import {
  STAGE_FILTERS,
  boardSummary,
  carrierMix,
  cashflowSteps,
  checklistFor,
  coachTip,
  coverageLabel,
  dealCountLabel,
  expandedDealId,
  stageCards,
  toggleDeal,
  type BoardPolicy,
} from "../src/domain/pipelineBoard";
import { pipelineNavCounts } from "../src/server/my-pipeline";
import { submitDeal } from "../src/server/desk";
import { insertAgent } from "../src/server/repo";
import { createSql } from "./helpers";

const policy = (patch: Partial<BoardPolicy> & Pick<BoardPolicy, "pipeline" | "annualPremium" | "carrier">): BoardPolicy => ({
  product: "Term",
  daysInStatus: 2,
  needsAttention: false,
  ...patch,
});

describe("pipeline board", () => {
  it("places Pipeline in the sidebar after Production, including saved orders from before it existed", () => {
    const fresh = defaultPrefs().nav.order;
    expect(fresh.slice(0, 3)).toEqual(["home", "pipeline", "retention"]);
    expect(defaultPrefs().nav.hidden).toEqual(["arena", "progress"]);
    const old = sanitizePrefs({ nav: { order: ["home", "production", "arena"] } });
    expect(old.nav.order).toContain("pipeline");
    expect(old.nav.order.indexOf("agency")).toBe(1);
    expect(old.nav.order[old.nav.order.indexOf("retention") + 1]).toBe("va");
    const kept = sanitizePrefs({ nav: { order: ["production", "home", "agency"] } });
    expect(kept.nav.order.slice(0, 3)).toEqual(["production", "home", "agency"]);
    expect(kept.nav.order).toContain("pipeline");
    const migrated = sanitizePrefs({ nav: { order: ["home", "agency", "production", "leaderboard", "payouts", "retention", "va", "chargebacks", "arena", "progress", "team", "more"] } });
    expect(migrated.nav.order[migrated.nav.order.indexOf("production") + 1]).toBe("pipeline");
    const previousDefault = sanitizePrefs({ nav: { order: ["home", "agency", "production", "pipeline", "leaderboard", "payouts", "retention", "va", "chargebacks", "arena", "progress", "team", "more"], hidden: [] } });
    expect(previousDefault.nav.order.slice(0, 3)).toEqual(["home", "pipeline", "retention"]);
    expect(previousDefault.nav.hidden).toEqual(["arena", "progress"]);
  });

  it("describes coverage as life insurance and never supplemental", () => {
    expect(coverageLabel("Term")).toBe("Term life insurance");
    expect(coverageLabel("Final Expense")).toBe("Final Expense life insurance");
    expect(coverageLabel("Whole Life")).toBe("Whole life insurance");
    expect(coverageLabel("Term Life Insurance")).toBe("Term Life Insurance");
    expect(coverageLabel("Supplemental accident")).toBe("accident life insurance");
    expect(coverageLabel("")).toBe("Life insurance");
    expect(coverageLabel("supplemental")).toBe("Life insurance");
  });

  it("computes stage totals, conversion, and carrier share from the policies in scope", () => {
    const rows: BoardPolicy[] = [
      policy({ pipeline: "Underwriting", carrier: "Ethos", annualPremium: 2520 }),
      policy({ pipeline: "Underwriting", carrier: "Mutual of Omaha", annualPremium: 1980, daysInStatus: 16 }),
      policy({ pipeline: "Approved", carrier: "Americo", annualPremium: 5040 }),
      policy({ pipeline: "Issue Paid", carrier: "Ethos", annualPremium: 3720 }),
      policy({ pipeline: "Cancelled", carrier: "Aetna", annualPremium: 1500 }),
      policy({ pipeline: "Approved", carrier: "  ", annualPremium: null }),
    ];
    const cards = stageCards(rows);
    expect(cards.map((card) => [card.status, card.count, card.premium])).toEqual([
      ["Underwriting", 2, 4500],
      ["Approved", 2, 5040],
      ["Issue Paid", 1, 3720],
      ["Cancelled", 1, 1500],
      ["Surrendered", 0, 0],
    ]);
    expect(cards[1]?.chip).toBe("75% conv");
    expect(cards[2]?.chip).toBe("33% paid");
    expect(cards[0]?.chip).toBe("Entry stage");

    const mix = carrierMix(rows);
    expect(mix.missing).toBe(1);
    expect(mix.rows.map((row) => row.carrier)).toEqual(["Ethos", "Americo", "Mutual of Omaha"]);
    expect(mix.rows.map((row) => row.percent).reduce((sum, value) => sum + value, 0)).toBe(100);
    expect(mix.rows[0]).toMatchObject({ premium: 6240, color: "#D4AF37" });
    expect(mix.rows[1]?.premium).toBe(5040);
    const many = carrierMix(
      Array.from({ length: 8 }, (_, index) => policy({ pipeline: "Approved", carrier: `Carrier ${index}`, annualPremium: 1000 * (index + 1) })),
    );
    expect(many.rows.map((row) => row.carrier)).toEqual(["Carrier 7", "Carrier 6", "Carrier 5", "Carrier 4", "Carrier 3", "Other"]);
    expect(many.rows.reduce((sum, row) => sum + row.percent, 0)).toBe(100);
    expect(many.rows.at(-1)?.premium).toBe(6000);

    const summary = boardSummary(rows);
    expect(summary.deals).toBe(5);
    expect(summary.premium).toBe(13260);
    expect(summary.issuePaid).toBe(3720);
    expect(summary.averageMonthly).toBe(276.25);
  });

  it("shows an empty carrier mix and zero stages when nothing is in scope", () => {
    expect(carrierMix([]).rows).toEqual([]);
    expect(stageCards([]).every((card) => card.count === 0 && card.premium === 0)).toBe(true);
    expect(stageCards([])[1]?.chip).toBeNull();
    expect(boardSummary([]).deals).toBe(0);
    expect(boardSummary([]).premium).toBe(0);
  });

  it("walks cash flow from submitted to issue paid and marks cancelled cleanly", () => {
    const underwriting = cashflowSteps(policy({ pipeline: "Underwriting", carrier: "Ethos", annualPremium: 1000, daysInStatus: 16 }));
    expect(underwriting.map((step) => step.state)).toEqual(["done", "warn", "pending", "pending"]);
    expect(underwriting[1]?.note).toBe("16 days, needs attention");
    const paid = cashflowSteps(policy({ pipeline: "Issue Paid", carrier: "Ethos", annualPremium: 1000, daysInStatus: 2 }));
    expect(paid.map((step) => step.state)).toEqual(["done", "done", "done", "fin"]);
    const cancelled = cashflowSteps(policy({ pipeline: "Cancelled", carrier: "Ethos", annualPremium: 1000 }));
    expect(cancelled.map((step) => step.state)).toEqual(["done", "off", "off", "off"]);
    expect(cancelled[0]?.note).toBe("Cancelled");
  });

  it("expands the first visible deal and toggles the rest as one accordion", () => {
    const visible = ["uw-1", "uw-2", "paid-1"];
    expect(expandedDealId(visible, "")).toBe("uw-1");
    expect(expandedDealId(visible, "paid-1")).toBe("paid-1");
    expect(expandedDealId(["paid-1"], "uw-1")).toBe("paid-1");
    expect(expandedDealId([], "uw-1")).toBe("");
    let open = expandedDealId(visible, "");
    open = toggleDeal(open, "uw-2");
    expect(open).toBe("uw-2");
    open = toggleDeal(open, "uw-2");
    expect(open).toBe("");
    expect(toggleDeal("", "paid-1")).toBe("paid-1");
  });

  it("labels the unified deal panel so every stage pill fits on one line", () => {
    expect(dealCountLabel(4, 4)).toBe("4 deals");
    expect(dealCountLabel(1, 1)).toBe("1 deal");
    expect(dealCountLabel(2, 5)).toBe("Showing 2 of 5");
    expect(dealCountLabel(0, 0)).toBe("0 deals");
    expect(STAGE_FILTERS.map((item) => item.label)).toEqual(["All", "Underwriting", "Approved", "Issue paid", "Cancelled", "Surrendered"]);
    expect(STAGE_FILTERS.map((item) => item.status)).toEqual(["", "Underwriting", "Approved", "Issue Paid", "Cancelled", "Surrendered"]);
    const copy = `${dealCountLabel(2, 5)} ${STAGE_FILTERS.map((item) => item.label).join(" ")}`;
    expect(copy).not.toMatch(/[—–]|supplemental/i);
  });

  it("uses real tasks for the checklist and otherwise follows the stage", () => {
    const open = checklistFor(policy({ pipeline: "Underwriting", carrier: "Ethos", annualPremium: 1200 }), []);
    expect(open.map((item) => item.done)).toEqual([false, false, false, false]);
    expect(open.every((item) => !/supplemental/i.test(`${item.title} ${item.detail}`))).toBe(true);
    const paid = checklistFor(policy({ pipeline: "Issue Paid", carrier: "Ethos", annualPremium: 1200 }), []);
    expect(paid.every((item) => item.done)).toBe(true);
    const tasks = checklistFor(policy({ pipeline: "Approved", carrier: "Aetna", annualPremium: 1200 }), [
      { id: "1", title: "Mark approved", done: true },
      { id: "2", title: "Confirm welcome packet was received", done: false },
    ]);
    expect(tasks).toHaveLength(2);
    expect(tasks[1]?.detail).toMatch(/life insurance/i);
    expect(tasks[1]?.done).toBe(false);
    expect(coachTip({ clientName: "Marcus Vance", carrier: "Mutual of Omaha", pipeline: "Underwriting", daysInStatus: 16, needsAttention: false })).toMatch(/16 days/);
    expect(coachTip({ clientName: "Marcus Vance", carrier: "Mutual of Omaha", pipeline: "Underwriting", daysInStatus: 16, needsAttention: false })).not.toMatch(/—|supplemental/i);
  });
});

describe("pipeline nav counts", () => {
  it("counts active policies and deals sitting 14 days or more", async () => {
    const sql = createSql();
    const agent = await insertAgent(sql, {
      email: "nav@example.com",
      passwordHash: "x",
      name: "Nav Agent",
      phone: "",
      agencyName: "Premium Palace",
      subscriptionStatus: "active",
      trialEndsAt: null,
      now: "2026-11-23T18:00:00.000Z",
    });
    await submitDeal(sql, agent.id, {
      clientName: "Ada Example",
      phone: "555-010-2001",
      annualPremium: 1200,
      policyNumber: "NAV-1",
      carrier: "Aetna",
      product: "ACC Final Expense Level Benefit",
      soldDate: "2026-11-01",
      effectiveDate: "2026-12-01",
      needsCancel: false,
      pipeline: "Underwriting",
    }, "2026-11-23T18:00:00.000Z");
    const counts = await pipelineNavCounts(sql, agent.id, "2026-11-23");
    expect(counts).toEqual({ active: 1, stuck: 1 });
  });
});
