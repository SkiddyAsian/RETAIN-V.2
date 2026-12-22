import { describe, expect, it } from "vitest";
import { submitDeal } from "../src/server/desk";
import { addClientPolicy, addPolicyNote, policyEditor, removeClientPolicy, savePolicyEditor } from "../src/server/policy-editor";
import { insertAgent } from "../src/server/repo";
import { productionFor } from "../src/server/v2";
import { chargebackBoard } from "../src/server/v3";
import { commissionTotals, snapshotNewDeal } from "../src/server/comp";
import { createSql } from "./helpers";

const now = "2026-12-22T15:00:00.000Z";
const today = "2026-12-22";

async function agent(sql: ReturnType<typeof createSql>) {
  return insertAgent(sql, { email: "casey@example.com", passwordHash: "x", name: "Casey Mora", phone: "", agencyName: "Premium Palace", subscriptionStatus: "active", trialEndsAt: null, now });
}

const dealInput = {
  clientName: "Ada Example",
  phone: "555-010-2001",
  annualPremium: 1200,
  policyNumber: "AE-ED-1",
  carrier: "Aetna",
  product: "ACC Final Expense Level Benefit",
  soldDate: "2026-12-20",
  effectiveDate: "2026-12-28",
  needsCancel: false,
  pipeline: "Approved" as const,
};

describe("policy editor", () => {
  it("saves client, carrier, premium, dates, and issue paid date, and renames the client everywhere", async () => {
    const sql = createSql();
    const casey = await agent(sql);
    const deal = await submitDeal(sql, casey.id, dealInput, now);
    await snapshotNewDeal(sql, casey.id, deal!.id, now);
    await submitDeal(sql, casey.id, { ...dealInput, policyNumber: "AE-ED-2", annualPremium: 600 }, now);

    const saved = await savePolicyEditor(sql, casey.id, deal!.id, {
      clientName: "Ada Renamed",
      carrier: "Aflac",
      product: "FEX",
      annualPremium: 1500,
      soldDate: "2026-12-18",
      draftDate: "2026-12-21",
      pipeline: "Issue Paid",
      issuePaidDate: "2026-12-22",
    }, now);

    expect(saved.clientName).toBe("Ada Renamed");
    expect(saved.carrier).toBe("Aflac");
    expect(saved.annualPremium).toBe(1500);
    expect(saved.soldDate).toBe("2026-12-18");
    expect(saved.draftDate).toBe("2026-12-21");
    expect(saved.pipeline).toBe("Issue Paid");
    expect(saved.issuePaidDate).toBe("2026-12-22");
    expect(saved.policies.every((row) => row.id)).toBe(true);
    const names = await sql.all<{ client_name: string }>("SELECT client_name FROM policies WHERE agent_id = ?", [casey.id]);
    expect(names.every((row) => row.client_name === "Ada Renamed")).toBe(true);
    const tasks = await sql.all<{ client_name: string }>("SELECT client_name FROM crm_tasks WHERE agent_id = ?", [casey.id]);
    expect(tasks.every((row) => row.client_name === "Ada Renamed")).toBe(true);

    const view = await productionFor(sql, casey.id, casey.id, "month", today, now, false);
    expect(view.summary.totalAp).toBe(2100);
    expect((await commissionTotals(sql, casey.id)).expectedTotal).toBeGreaterThan(0);
  });

  it("adds and removes an extra policy, keeps notes, and still logs a cancel chargeback", async () => {
    const sql = createSql();
    const casey = await agent(sql);
    const other = await insertAgent(sql, { email: "other@example.com", passwordHash: "x", name: "Other Agent", phone: "", agencyName: "Premium Palace", subscriptionStatus: "active", trialEndsAt: null, now });
    const deal = await submitDeal(sql, casey.id, dealInput, now);
    await snapshotNewDeal(sql, casey.id, deal!.id, now);

    const added = await addClientPolicy(sql, casey.id, deal!.id, { carrier: "Aflac", product: "FEX", annualPremium: 800 }, now);
    expect(added.policies).toHaveLength(2);
    expect(added.totalAp).toBe(2000);
    const extra = added.policies.find((row) => row.id !== deal!.id)!;

    await addPolicyNote(sql, casey.id, deal!.id, "Called about the draft date.", now);
    expect((await policyEditor(sql, casey.id, deal!.id, now)).notes[0]?.body).toBe("Called about the draft date.");

    const removed = await removeClientPolicy(sql, casey.id, deal!.id, extra.id);
    expect(removed.policies).toHaveLength(1);
    expect(removed.totalAp).toBe(1200);

    await savePolicyEditor(sql, casey.id, deal!.id, { pipeline: "Surrendered", clientName: "Ada Still Editable", annualPremium: 1300 }, now);
    const surrendered = await policyEditor(sql, casey.id, deal!.id, now);
    expect(surrendered.pipeline).toBe("Surrendered");
    expect(surrendered.clientName).toBe("Ada Still Editable");
    expect(surrendered.annualPremium).toBe(1300);
    expect((await chargebackBoard(sql, casey.id, {}, today)).rows.some((row) => row.source === "pipeline")).toBe(true);
    await savePolicyEditor(sql, casey.id, deal!.id, { pipeline: "Approved" }, now);
    expect((await chargebackBoard(sql, casey.id, {}, today)).rows.some((row) => row.source === "pipeline")).toBe(false);

    await expect(policyEditor(sql, other.id, deal!.id, now)).rejects.toThrow(/not found/);
    await expect(savePolicyEditor(sql, other.id, deal!.id, { clientName: "Nope" }, now)).rejects.toThrow(/not found/);
  });
});
