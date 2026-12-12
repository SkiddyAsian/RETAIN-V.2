import { describe, expect, it } from "vitest";
import { commissionFromPercent, splitAdvance, thriveCarrier, thriveLeadRate, thriveRate, THRIVE_GRID, THRIVE_LEVELS } from "../src/domain/thrive";
import { projectCommission } from "../src/domain/payout";
import { submitDeal } from "../src/server/desk";
import { commissionTotals, getCompSelection, setCompSelection, snapshotMap, snapshotNewDeal } from "../src/server/comp";
import { insertAgent } from "../src/server/repo";
import { markPayout, payoutBoard, previewProjection, syncPayouts } from "../src/server/v2";
import { freezeLegacyDeals, refreshDealSnapshot } from "../src/server/comp";
import type { Sql } from "../src/server/sql";
import { createSql } from "./helpers";

const now = "2026-12-03T15:00:00.000Z";

async function person(sql: Sql, email: string) {
  return insertAgent(sql, { email, passwordHash: "x", name: email, phone: "+1 555-010-0100", agencyName: "Demo Agency", subscriptionStatus: "active", trialEndsAt: null, now });
}

const base = {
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

async function submit(sql: Sql, agentId: string, extra: Partial<typeof base> = {}) {
  const saved = await submitDeal(sql, agentId, { ...base, ...extra }, now);
  await snapshotNewDeal(sql, agentId, saved!.id, now);
  return saved!;
}

describe("Thrive grid and comp math", () => {
  it("holds the full board: 15 brokerage levels, 5 LOA levels, 29 carriers per division", () => {
    expect(THRIVE_LEVELS.brokerage).toHaveLength(15);
    expect(THRIVE_LEVELS.loa).toEqual(["50", "45", "40", "35", "30"]);
    expect(THRIVE_GRID.brokerage).toHaveLength(29);
    expect(THRIVE_GRID.loa).toHaveLength(29);
    for (const division of ["brokerage", "loa"] as const) {
      for (const carrier of THRIVE_GRID[division]) for (const product of carrier.products) expect(product.rates).toHaveLength(THRIVE_LEVELS[division].length);
    }
  });

  it("reads a rate off the board for a carrier, product and level", () => {
    expect(thriveRate({ division: "brokerage", level: "150" }, "Transamerica", "Express Select")?.percent).toBe(140);
    expect(thriveRate({ division: "brokerage", level: "80" }, "Transamerica", "Express Select")?.percent).toBe(70);
    expect(thriveRate({ division: "loa", level: "30" }, "Transamerica", "Express Select")?.percent).toBe(30);
    expect(thriveRate({ division: "brokerage", level: "100" }, "American Amicable", "SafeCare Term 20-30")?.percent).toBe(105);
    expect(thriveRate({ division: "brokerage", level: "100" }, "Nope Mutual", "Term")).toBeNull();
    expect(thriveCarrier("brokerage", "Chubb")?.carrier).toBe("Combined Insurance");
    // A generic product name that fits several board products with different rates is not guessed.
    expect(thriveRate({ division: "brokerage", level: "80" }, "Ethos", "Whole Life")).toBeNull();
    expect(thriveLeadRate({ division: "brokerage", level: "90" }, "Aflac")?.percent).toBeGreaterThan(0);
  });

  it("computes commission as annual premium times the board percent, with a 75% advance", () => {
    expect(commissionFromPercent(1200, 105)).toBe(1260);
    expect(splitAdvance(1260)).toEqual({ advance: 945, backend: 315 });
    expect(splitAdvance(1000, 50)).toEqual({ advance: 500, backend: 500 });
    const fixed = projectCommission({ annualPremium: 1200, soldDate: "2026-12-01", compLevel: 0, rate: null, fixed: { commission: 1260, advance: 945, backend: 315, rate: 105 } });
    expect(fixed.ready && fixed.lines.reduce((sum, line) => sum + line.amount, 0)).toBe(1260);
  });
});

describe("agent comp level", () => {
  it("defaults, validates and stores the selection per agent", async () => {
    const sql = createSql();
    const a = await person(sql, "a@example.com");
    const b = await person(sql, "b@example.com");
    expect((await getCompSelection(sql, a.id)).comp).toEqual({ division: "brokerage", level: "80" });
    await setCompSelection(sql, a.id, "brokerage", "120", now);
    await expect(setCompSelection(sql, a.id, "brokerage", "55", now)).rejects.toThrow();
    await expect(setCompSelection(sql, a.id, "loa", "120", now)).rejects.toThrow();
    await expect(setCompSelection(sql, a.id, "other", "80", now)).rejects.toThrow();
    expect((await getCompSelection(sql, a.id)).comp.level).toBe("120");
    expect((await getCompSelection(sql, b.id)).comp.level).toBe("80");
    await setCompSelection(sql, a.id, "loa", "35", now);
    expect((await getCompSelection(sql, a.id)).comp).toEqual({ division: "loa", level: "35" });
  });

  it("previews the deal commission at the selected level", async () => {
    const sql = createSql();
    const a = await person(sql, "a@example.com");
    await setCompSelection(sql, a.id, "brokerage", "100", now);
    const preview = await previewProjection(sql, a.id, { carrier: "American Amicable", product: "SafeCare Term 20-30", annualPremium: 1200, soldDate: "2026-12-01" });
    expect(preview.ready).toBe(true);
    if (preview.ready) {
      expect(preview.commission).toBe(1260);
      expect(preview.advance).toBe(945);
      expect(preview.backend).toBe(315);
    }
    expect(preview.thrive).toMatchObject({ compLabel: "Thrive 100", percent: 105, source: "thrive" });
    const unknown = await previewProjection(sql, a.id, { carrier: "Unlisted Life", product: "Whole", annualPremium: 1000, soldDate: "2026-12-01" });
    expect(unknown.ready).toBe(false);
  });
});

describe("deal commission snapshot", () => {
  it("freezes level, rate, advance and total when the deal is submitted", async () => {
    const sql = createSql();
    const a = await person(sql, "a@example.com");
    await setCompSelection(sql, a.id, "brokerage", "100", now);
    const deal = await submit(sql, a.id);
    const snap = (await snapshotMap(sql, a.id)).get(deal.id);
    expect(snap).toMatchObject({ division: "brokerage", level: "100", rate: 105, commission: 1260, advance: 945, backend: 315, source: "thrive" });
  });

  it("does not change past deals when the comp level changes, and prices new deals at the new level", async () => {
    const sql = createSql();
    const a = await person(sql, "a@example.com");
    await setCompSelection(sql, a.id, "brokerage", "100", now);
    const first = await submit(sql, a.id);
    await syncPayouts(sql, a.id, first.id, now);
    await setCompSelection(sql, a.id, "brokerage", "150", now);
    const second = await submit(sql, a.id, { policyNumber: "D-2", clientName: "Bo Example" });
    const snaps = await snapshotMap(sql, a.id);
    expect(snaps.get(first.id)).toMatchObject({ level: "100", rate: 105, commission: 1260 });
    expect(snaps.get(second.id)).toMatchObject({ level: "150", rate: 155, commission: 1860 });
    await syncPayouts(sql, a.id, first.id, now);
    const board = await payoutBoard(sql, a.id, "2026-12", "2026-12-03", now);
    const advance = board.items.find((item) => item.kind === "advance" && item.policyId === first.id);
    expect(advance?.expectedAmount).toBe(945);
    const totals = await commissionTotals(sql, a.id);
    expect(totals).toMatchObject({ deals: 2, expectedTotal: 3120, advance: 2340, remaining: 780 });
  });

  it("keeps the snapshot level when the premium is edited, and ignores later level changes", async () => {
    const sql = createSql();
    const a = await person(sql, "a@example.com");
    await setCompSelection(sql, a.id, "brokerage", "100", now);
    const deal = await submit(sql, a.id);
    await setCompSelection(sql, a.id, "brokerage", "80", now);
    await sql.run("UPDATE policies SET annual_premium = 2000 WHERE id = ?", [deal.id]);
    const snap = await refreshDealSnapshot(sql, a.id, deal.id, now, false);
    expect(snap).toMatchObject({ level: "100", rate: 105, commission: 2100, advance: 1575, backend: 525 });
  });

  it("leaves cancelled deals out of the running totals and keeps each agent's book separate", async () => {
    const sql = createSql();
    const a = await person(sql, "a@example.com");
    const b = await person(sql, "b@example.com");
    const keep = await submit(sql, a.id);
    const gone = await submit(sql, a.id, { policyNumber: "D-3" });
    await sql.run("UPDATE policies SET pipeline_status = 'Cancelled' WHERE id = ?", [gone.id]);
    expect((await commissionTotals(sql, a.id)).deals).toBe(1);
    expect((await commissionTotals(sql, b.id)).deals).toBe(0);
    expect((await snapshotMap(sql, b.id)).size).toBe(0);
    expect((await snapshotMap(sql, a.id)).has(keep.id)).toBe(true);
  });

  it("tracks paid commission against the frozen total", async () => {
    const sql = createSql();
    const a = await person(sql, "a@example.com");
    const deal = await submit(sql, a.id);
    await syncPayouts(sql, a.id, deal.id, now);
    const board = await payoutBoard(sql, a.id, "2026-12", "2026-12-20", now);
    const advance = board.items.find((item) => item.kind === "advance");
    await markPayout(sql, a.id, advance!.id, { paid: true }, now);
    const totals = await commissionTotals(sql, a.id);
    expect(totals.paid).toBe(advance!.expectedAmount);
  });
});

describe("deals that predate snapshots", () => {
  it("freezes them once at the agent's mapped Thrive level and never again", async () => {
    const sql = createSql();
    const a = await person(sql, "a@example.com");
    await sql.run("UPDATE agents SET comp_level = 103 WHERE id = ?", [a.id]);
    const old = await submitDeal(sql, a.id, base, now);
    expect(await freezeLegacyDeals(sql, now)).toBe(1);
    expect((await getCompSelection(sql, a.id)).comp).toEqual({ division: "brokerage", level: "105" });
    const frozen = (await snapshotMap(sql, a.id)).get(old!.id);
    expect(frozen).toMatchObject({ level: "105", rate: 110, commission: 1320, source: "thrive" });
    await setCompSelection(sql, a.id, "brokerage", "150", now);
    expect(await freezeLegacyDeals(sql, now)).toBe(0);
    expect((await snapshotMap(sql, a.id)).get(old!.id)).toMatchObject({ level: "105", commission: 1320 });
  });
});
