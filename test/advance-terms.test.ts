import { describe, expect, it } from "vitest";
import { advanceDetail, advanceLabel, advancePercentOf, earnedMonths, monthsFromPercent, splitByTerm } from "../src/domain/advance";
import { projectCommission } from "../src/domain/payout";
import { submitDeal } from "../src/server/desk";
import { advanceFor, commissionTotals, setCarrierAdvance, setCompSelection, snapshotMap, snapshotNewDeal } from "../src/server/comp";
import { insertAgent } from "../src/server/repo";
import { carrierLevels } from "../src/server/v3";
import { payoutBoard, previewProjection, syncPayouts } from "../src/server/v2";
import type { Sql } from "../src/server/sql";
import { createSql } from "./helpers";

const now = "2026-12-03T15:00:00.000Z";

async function person(sql: Sql, email: string) {
  return insertAgent(sql, { email, passwordHash: "x", name: email, phone: "+1 555-010-0100", agencyName: "Demo Agency", subscriptionStatus: "active", trialEndsAt: null, now });
}

const deal = {
  clientName: "Ada Example",
  phone: "555-010-0001",
  annualPremium: 1200,
  policyNumber: "D-1",
  carrier: "American Amicable",
  product: "SafeCare Term 20-30",
  soldDate: "2026-12-01",
  effectiveDate: "2026-12-05",
  needsCancel: false,
  pipeline: "Underwriting" as const,
};

describe("advance terms", () => {
  it("labels and converts every term", () => {
    expect([12, 9, 6, 0].map(advanceLabel)).toEqual(["12-month advance", "9-month advance", "6-month advance", "As-earned"]);
    expect(advanceDetail(9)).toBe("Back ends paid months 10 to 12");
    expect(advanceDetail(0)).toBe("Paid monthly as the client pays, months 1 to 12");
    expect([12, 9, 6, 0].map(advancePercentOf)).toEqual([100, 75, 50, 0]);
    expect(monthsFromPercent(75)).toBe(9);
    expect(monthsFromPercent(50)).toBe(6);
    expect(monthsFromPercent(100)).toBe(12);
    expect(monthsFromPercent(0)).toBe(0);
    expect(earnedMonths(9)).toEqual([10, 11, 12]);
    expect(earnedMonths(6)).toEqual([7, 8, 9, 10, 11, 12]);
    expect(earnedMonths(12)).toEqual([]);
    expect(earnedMonths(0)).toHaveLength(12);
    expect(splitByTerm(1260, 9)).toEqual({ advance: 945, backend: 315 });
    expect(splitByTerm(1260, 6)).toEqual({ advance: 630, backend: 630 });
    expect(splitByTerm(1260, 12)).toEqual({ advance: 1260, backend: 0 });
    expect(splitByTerm(1260, 0)).toEqual({ advance: 0, backend: 1260 });
  });

  it("schedules payouts to match the term", () => {
    const base = { annualPremium: 1200, soldDate: "2026-12-01", compLevel: 0, rate: null, fixed: { commission: 1200, advance: 600, backend: 600, rate: 100 } };
    const six = projectCommission({ ...base, advanceMonths: 6 });
    if (!six.ready) throw new Error("not ready");
    expect(six.advanceLabel).toBe("6-month advance");
    expect(six.lines.filter((line) => line.kind === "backend")).toHaveLength(6);
    expect(six.lines.filter((line) => line.kind === "backend").reduce((sum, line) => sum + line.amount, 0)).toBeCloseTo(600, 2);
    const earned = projectCommission({ ...base, advanceMonths: 0, fixed: { commission: 1200, advance: 0, backend: 1200, rate: 100 } });
    if (!earned.ready) throw new Error("not ready");
    expect(earned.advanceLabel).toBe("As-earned");
    expect(earned.lines.some((line) => line.kind === "advance")).toBe(false);
    expect(earned.lines).toHaveLength(12);
  });
});

describe("advance terms per carrier", () => {
  it("defaults to the Thrive standard 9-month advance and lets an agent change one carrier", async () => {
    const sql = createSql();
    const agent = await person(sql, "a@example.com");
    expect((await advanceFor(sql, agent.id, "Americo")).label).toBe("9-month advance");
    await setCarrierAdvance(sql, agent.id, "Americo", 6, now);
    expect(await advanceFor(sql, agent.id, "americo")).toMatchObject({ months: 6, percent: 50, source: "carrier" });
    expect((await advanceFor(sql, agent.id, "Aetna")).months).toBe(9);
    await expect(setCarrierAdvance(sql, agent.id, "Americo", 7, now)).rejects.toThrow();
    const list = await carrierLevels(sql, agent.id, now);
    expect(list.carriers.find((row) => row.carrier === "Americo")?.advance.label).toBe("6-month advance");
    expect(list.advanceOptions.map((option) => option.label)).toEqual(["12-month advance", "9-month advance", "6-month advance", "As-earned"]);
    await setCarrierAdvance(sql, agent.id, "Americo", null, now);
    expect((await advanceFor(sql, agent.id, "Americo")).months).toBe(9);
  });

  it("previews, snapshots and pays out each deal on its carrier's term, across comp levels", async () => {
    const sql = createSql();
    const agent = await person(sql, "b@example.com");
    await setCompSelection(sql, agent.id, "brokerage", "100", now);
    const nine = await previewProjection(sql, agent.id, { carrier: deal.carrier, product: deal.product, annualPremium: 1200, soldDate: deal.soldDate });
    expect(nine.thrive).toMatchObject({ commission: 1260, advance: 945, remaining: 315, advanceLabel: "9-month advance" });

    await setCarrierAdvance(sql, agent.id, "American Amicable", 0, now);
    await setCompSelection(sql, agent.id, "brokerage", "150", now);
    const earned = await previewProjection(sql, agent.id, { carrier: deal.carrier, product: deal.product, annualPremium: 1200, soldDate: deal.soldDate });
    expect(earned.thrive?.advanceLabel).toBe("As-earned");
    expect(earned.thrive?.advance).toBe(0);
    expect(earned.thrive?.remaining).toBe(earned.thrive?.commission);

    const saved = await submitDeal(sql, agent.id, deal, now);
    await snapshotNewDeal(sql, agent.id, saved!.id, now);
    await syncPayouts(sql, agent.id, saved!.id, now);
    const snap = (await snapshotMap(sql, agent.id)).get(saved!.id);
    expect(snap).toMatchObject({ advanceMonths: 0, advanceLabel: "As-earned", advance: 0, level: "150" });

    // Changing the carrier's term later does not move a deal that was already submitted.
    await setCarrierAdvance(sql, agent.id, "American Amicable", 12, now);
    await syncPayouts(sql, agent.id, saved!.id, now);
    const still = (await snapshotMap(sql, agent.id)).get(saved!.id);
    expect(still?.advanceMonths).toBe(0);
    const board = await payoutBoard(sql, agent.id, "2026-12", "2026-12-03", now);
    expect(board).toBeTruthy();

    const second = await submitDeal(sql, agent.id, { ...deal, policyNumber: "D-2", clientName: "Bo Example" }, now);
    await snapshotNewDeal(sql, agent.id, second!.id, now);
    const totals = await commissionTotals(sql, agent.id);
    expect(totals.terms.map((term) => term.label)).toEqual(["12-month advance", "As-earned"]);
    expect(totals.advance).toBe(totals.terms[0].advance);
  });
});

import { appAccess, BILLING_ENABLED } from "../src/domain/billing";
describe("billing switched off", () => {
  it("gives every account full access", () => {
    expect(BILLING_ENABLED).toBe(false);
    expect(appAccess({ subscriptionStatus: "inactive", trialEndsAt: null, now: "2026-12-11T00:00:00.000Z" })).toBe(true);
  });
});
