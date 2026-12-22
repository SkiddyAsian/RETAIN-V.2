import { describe, expect, it } from "vitest";
import { PIPELINE_CHARGEBACK_NOTE, PIPELINE_CHARGEBACK_SOURCE } from "../src/domain/chargebacks";
import { submitDeal, updateDeal } from "../src/server/desk";
import { insertAgent } from "../src/server/repo";
import { chargebackBoard, ensurePipelineChargeback, reversePipelineChargeback, saveChargeback } from "../src/server/v3";
import { createSql } from "./helpers";

const now = "2026-12-22T15:00:00.000Z";
const today = "2026-12-22";

async function agent(sql: ReturnType<typeof createSql>, email: string, name: string) {
  return insertAgent(sql, { email, passwordHash: "x", name, phone: "", agencyName: "Premium Palace", subscriptionStatus: "active", trialEndsAt: null, now });
}

const dealInput = {
  clientName: "Ada Example",
  phone: "555-010-2001",
  annualPremium: 1200,
  policyNumber: "AE-CB-1",
  carrier: "Aetna",
  product: "ACC Final Expense Level Benefit",
  soldDate: "2026-12-20",
  effectiveDate: "2026-12-28",
  needsCancel: false,
  pipeline: "Underwriting" as const,
};

describe("pipeline cancel logs a chargeback", () => {
  it("creates one chargeback when a deal moves to Cancelled and does not duplicate on a repeat cancel", async () => {
    const sql = createSql();
    const casey = await agent(sql, "casey@example.com", "Casey Mora");
    const other = await agent(sql, "jordan@example.com", "Jordan Pike");
    const deal = await submitDeal(sql, casey.id, dealInput, now);
    await sql.run("UPDATE policies SET snap_advance = ?, snap_commission = ? WHERE id = ?", [540, 720, deal!.id]);

    const cancelled = await updateDeal(sql, casey.id, deal!.id, { pipeline: "Cancelled" }, now);
    expect(cancelled?.pipeline_status).toBe("Cancelled");

    const board = await chargebackBoard(sql, casey.id, {}, today);
    expect(board.rows).toHaveLength(1);
    expect(board.rows[0]).toMatchObject({
      clientName: "Ada Example",
      policyNumber: "AE-CB-1",
      product: "ACC Final Expense Level Benefit",
      carrier: "Aetna",
      amount: 540,
      reason: "Cancelled by client",
      chargedOn: today,
      source: PIPELINE_CHARGEBACK_SOURCE,
      policyId: deal!.id,
    });
    expect(board.rows[0]?.notes).toContain(PIPELINE_CHARGEBACK_NOTE);
    expect(board.rows[0]?.notes).toContain("Casey Mora");
    expect((await chargebackBoard(sql, other.id, {}, today)).rows).toHaveLength(0);

    await updateDeal(sql, casey.id, deal!.id, { pipeline: "Cancelled" }, now);
    await updateDeal(sql, casey.id, deal!.id, { annualPremium: 1200 }, now);
    expect((await chargebackBoard(sql, casey.id, {}, today)).rows).toHaveLength(1);
  });

  it("reverses the auto-logged chargeback when a cancelled deal leaves Cancelled, and leaves a manual chargeback", async () => {
    const sql = createSql();
    const casey = await agent(sql, "casey@example.com", "Casey Mora");
    const deal = await submitDeal(sql, casey.id, { ...dealInput, policyNumber: "AE-CB-2" }, now);
    await updateDeal(sql, casey.id, deal!.id, { pipeline: "Cancelled" }, now);
    await saveChargeback(sql, casey.id, null, { clientName: "Ada Example", amount: 25, chargedOn: today, reason: "Other", notes: "Manual follow-up" }, now);

    const restored = await updateDeal(sql, casey.id, deal!.id, { pipeline: "Approved" }, now);
    expect(restored?.pipeline_status).toBe("Approved");
    const afterLeave = await chargebackBoard(sql, casey.id, {}, today);
    expect(afterLeave.rows).toHaveLength(1);
    expect(afterLeave.rows[0]?.notes).toBe("Manual follow-up");

    await updateDeal(sql, casey.id, deal!.id, { pipeline: "Cancelled" }, now);
    await reversePipelineChargeback(sql, casey.id, deal!.id, now);
    const afterReverse = await chargebackBoard(sql, casey.id, {}, today);
    expect(afterReverse.rows).toHaveLength(1);
    expect(afterReverse.rows[0]?.notes).toBe("Manual follow-up");
    expect(afterReverse.totals.allTime).toBe(25);

    await ensurePipelineChargeback(sql, casey.id, deal!.id, "2026-12-23T15:00:00.000Z");
    const relogged = await chargebackBoard(sql, casey.id, {}, today);
    expect(relogged.rows.filter((row) => row.source === PIPELINE_CHARGEBACK_SOURCE)).toHaveLength(1);
    expect(relogged.rows).toHaveLength(2);
    const stored = await sql.all<{ id: string }>("SELECT id FROM chargebacks WHERE agent_id = ? AND policy_id = ?", [casey.id, deal!.id]);
    expect(stored).toHaveLength(1);
  });

  it("treats Surrendered like Cancelled for the pipeline chargeback and keeps one row when switching between them", async () => {
    const sql = createSql();
    const casey = await agent(sql, "casey@example.com", "Casey Mora");
    const deal = await submitDeal(sql, casey.id, { ...dealInput, policyNumber: "AE-CB-3" }, now);
    await updateDeal(sql, casey.id, deal!.id, { pipeline: "Surrendered" }, now);
    expect((await chargebackBoard(sql, casey.id, {}, today)).rows.filter((row) => row.source === PIPELINE_CHARGEBACK_SOURCE)).toHaveLength(1);

    await updateDeal(sql, casey.id, deal!.id, { pipeline: "Cancelled" }, now);
    expect((await chargebackBoard(sql, casey.id, {}, today)).rows.filter((row) => row.source === PIPELINE_CHARGEBACK_SOURCE)).toHaveLength(1);
    const stored = await sql.all<{ id: string }>("SELECT id FROM chargebacks WHERE agent_id = ? AND policy_id = ?", [casey.id, deal!.id]);
    expect(stored).toHaveLength(1);

    const restored = await updateDeal(sql, casey.id, deal!.id, { pipeline: "Approved" }, now);
    expect(restored?.pipeline_status).toBe("Approved");
    expect((await chargebackBoard(sql, casey.id, {}, today)).rows.filter((row) => row.source === PIPELINE_CHARGEBACK_SOURCE)).toHaveLength(0);
  });
});
