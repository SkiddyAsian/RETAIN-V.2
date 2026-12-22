import { describe, expect, it } from "vitest";
import { PAYOUT_CHARGEBACK_SOURCE } from "../src/domain/chargebacks";
import { submitDeal } from "../src/server/desk";
import { addPayoutNote, addPayoutPolicy, payoutDesk, savePayoutCarrier, savePayoutDisposition } from "../src/server/payout-desk";
import { insertAgent } from "../src/server/repo";
import { payoutBoard } from "../src/server/v2";
import { chargebackBoard } from "../src/server/v3";
import { createSql } from "./helpers";

const now = "2026-12-22T15:00:00.000Z";
const today = "2026-12-22";

async function agent(sql: ReturnType<typeof createSql>, email: string, name: string) {
  return insertAgent(sql, { email, passwordHash: "x", name, phone: "", agencyName: "Premium Palace", subscriptionStatus: "active", trialEndsAt: null, now });
}

const dealInput = {
  clientName: "Client 6 Example",
  phone: "555-010-2006",
  annualPremium: 1200,
  policyNumber: "PP-6",
  carrier: "Chubb",
  product: "GL Preferred 0-75",
  soldDate: "2026-12-01",
  effectiveDate: "2026-12-10",
  needsCancel: false,
  pipeline: "Approved" as const,
};

async function payoutFor(sql: ReturnType<typeof createSql>, agentId: string, policyId: string) {
  await payoutBoard(sql, agentId, "", today, now);
  const existing = await sql.get<{ id: string }>("SELECT id FROM payouts WHERE agent_id = ? AND policy_id = ? LIMIT 1", [agentId, policyId]);
  if (existing) return existing.id;
  const id = crypto.randomUUID();
  await sql.run(
    "INSERT INTO payouts (id, agent_id, policy_id, kind, installment, expected_date, expected_amount, status, paid_at, paid_amount, created_at, updated_at, charged_back) VALUES (?, ?, ?, 'advance', 0, '2026-12-10', 470.25, 'expected', NULL, NULL, ?, ?, 0)",
    [id, agentId, policyId, now, now],
  );
  return id;
}

describe("payout client disposition editor", () => {
  it("saves timestamped notes, updates the carrier, and adds policy AP to the client total", async () => {
    const sql = createSql();
    const casey = await agent(sql, "casey@example.com", "Casey Mora");
    const other = await agent(sql, "jordan@example.com", "Jordan Pike");
    const deal = await submitDeal(sql, casey.id, dealInput, now);
    const payoutId = await payoutFor(sql, casey.id, deal!.id);

    const note = await addPayoutNote(sql, casey.id, payoutId, "Called the carrier about the late advance.", now);
    expect(note.body).toContain("late advance");
    expect(note.createdAt).toBe(now);

    await savePayoutCarrier(sql, casey.id, payoutId, "Aetna", "ACC Final Expense Level Benefit", now);
    const moved = await sql.get<{ carrier: string; product: string }>("SELECT carrier, product FROM policies WHERE id = ?", [deal!.id]);
    expect(moved).toMatchObject({ carrier: "Aetna", product: "ACC Final Expense Level Benefit" });

    await addPayoutPolicy(sql, casey.id, payoutId, { carrier: "Aflac", product: "FEX", annualPremium: 800 }, now);
    const desk = await payoutDesk(sql, casey.id, payoutId, today, now);
    expect(desk.notes).toHaveLength(1);
    expect(desk.carrier).toBe("Aetna");
    expect(desk.policies).toHaveLength(2);
    expect(desk.totalAp).toBe(2000);
    const pipelineAp = await sql.get<{ total: number }>("SELECT COALESCE(SUM(annual_premium), 0) AS total FROM policies WHERE agent_id = ? AND client_name = ? AND pipeline_status != '' AND pipeline_status != 'Cancelled'", [casey.id, "Client 6 Example"]);
    expect(pipelineAp?.total).toBe(2000);

    await expect(payoutDesk(sql, other.id, payoutId, today, now)).rejects.toThrow(/not found/);
  });

  it("marks a payout paid, then logs one chargeback and reverses it when charged back is cleared", async () => {
    const sql = createSql();
    const casey = await agent(sql, "casey@example.com", "Casey Mora");
    const deal = await submitDeal(sql, casey.id, { ...dealInput, policyNumber: "PP-6B" }, now);
    const payoutId = await payoutFor(sql, casey.id, deal!.id);

    const paid = await savePayoutDisposition(sql, casey.id, payoutId, "Paid", today, now);
    expect(paid.disposition).toBe("Paid");
    expect((await sql.get<{ status: string }>("SELECT status FROM payouts WHERE id = ?", [payoutId]))?.status).toBe("paid");

    const charged = await savePayoutDisposition(sql, casey.id, payoutId, "Charged back", today, now);
    expect(charged.disposition).toBe("Charged back");
    const board = await chargebackBoard(sql, casey.id, { q: "Client 6 Example" }, today);
    expect(board.rows).toHaveLength(1);
    expect(board.rows[0]?.source).toBe(PAYOUT_CHARGEBACK_SOURCE);
    expect(board.rows[0]?.policyId).toBe(deal!.id);

    await savePayoutDisposition(sql, casey.id, payoutId, "Charged back", today, now);
    expect((await chargebackBoard(sql, casey.id, { q: "Client 6 Example" }, today)).rows).toHaveLength(1);

    const cleared = await savePayoutDisposition(sql, casey.id, payoutId, "Paid", today, now);
    expect(cleared.disposition).toBe("Paid");
    expect((await chargebackBoard(sql, casey.id, { q: "Client 6 Example" }, today)).rows).toHaveLength(0);
    const stored = await sql.all<{ reversed_at: string | null }>("SELECT reversed_at FROM chargebacks WHERE agent_id = ? AND policy_id = ?", [casey.id, deal!.id]);
    expect(stored).toHaveLength(1);
    expect(stored[0]?.reversed_at).toBeTruthy();
  });
});
