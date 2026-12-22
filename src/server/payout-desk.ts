import { round2 } from "../domain/production";
import { premiumOf } from "../domain/values";
import { refreshDealSnapshot, snapshotNewDeal } from "./comp";
import { ensureCatalog, listCatalog, submitDeal, updateDeal } from "./desk";
import { HttpError } from "./repo";
import type { Sql } from "./sql";
import { markPayout, syncPayouts } from "./v2";
import { ensurePayoutChargeback, reversePayoutChargeback } from "./v3";

export const PAYOUT_DISPOSITIONS = ["Expected", "Late", "Paid", "Charged back"] as const;
export type PayoutDeskDisposition = (typeof PAYOUT_DISPOSITIONS)[number];

type PolicyBits = {
  id: string;
  client_name: string;
  phone: string;
  phone_digits: string;
  carrier: string;
  product: string;
  policy_number: string;
  annual_premium: number | null;
  sold_date: string | null;
  effective_date: string | null;
  pipeline_status: string;
};

type PayoutBits = { id: string; policy_id: string; status: string; expected_date: string; charged_back: number };

async function ownedPayout(sql: Sql, agentId: string, payoutId: string) {
  const payout = await sql.get<PayoutBits>("SELECT id, policy_id, status, expected_date, charged_back FROM payouts WHERE id = ? AND agent_id = ?", [payoutId, agentId]);
  if (!payout) throw new HttpError("Payout not found.", 404);
  const policy = await sql.get<PolicyBits>(
    "SELECT id, client_name, phone, phone_digits, carrier, product, policy_number, annual_premium, sold_date, effective_date, pipeline_status FROM policies WHERE id = ? AND agent_id = ?",
    [payout.policy_id, agentId],
  );
  if (!policy) throw new HttpError("That policy was not found.", 404);
  return { payout, policy };
}

async function clientPolicies(sql: Sql, agentId: string, policy: PolicyBits) {
  if (policy.phone_digits) {
    return sql.all<PolicyBits>(
      "SELECT id, client_name, phone, phone_digits, carrier, product, policy_number, annual_premium, sold_date, effective_date, pipeline_status FROM policies WHERE agent_id = ? AND client_name = ? AND phone_digits = ? ORDER BY sold_date DESC, created_at DESC",
      [agentId, policy.client_name, policy.phone_digits],
    );
  }
  return sql.all<PolicyBits>(
    "SELECT id, client_name, phone, phone_digits, carrier, product, policy_number, annual_premium, sold_date, effective_date, pipeline_status FROM policies WHERE agent_id = ? AND client_name = ? ORDER BY sold_date DESC, created_at DESC",
    [agentId, policy.client_name],
  );
}

function dispositionOf(payout: PayoutBits, today: string): PayoutDeskDisposition {
  if (payout.charged_back) return "Charged back";
  if (payout.status === "paid") return "Paid";
  if (payout.expected_date < today) return "Late";
  return "Expected";
}

export async function payoutDesk(sql: Sql, agentId: string, payoutId: string, today: string, now: string) {
  const { payout, policy } = await ownedPayout(sql, agentId, payoutId);
  await ensureCatalog(sql, now);
  const [policies, notes, catalog] = await Promise.all([
    clientPolicies(sql, agentId, policy),
    sql.all<{ id: string; body: string; created_at: string }>(
      "SELECT id, body, created_at FROM payout_notes WHERE agent_id = ? AND policy_id = ? ORDER BY created_at DESC",
      [agentId, policy.id],
    ),
    listCatalog(sql, agentId),
  ]);
  const totalAp = round2(policies.reduce((sum, row) => sum + premiumOf(row.annual_premium), 0));
  return {
    payoutId: payout.id,
    policyId: policy.id,
    clientName: policy.client_name,
    carrier: policy.carrier,
    product: policy.product,
    policyNumber: policy.policy_number,
    disposition: dispositionOf(payout, today),
    totalAp,
    policies: policies.map((row) => ({
      id: row.id,
      carrier: row.carrier,
      product: row.product,
      policyNumber: row.policy_number,
      annualPremium: premiumOf(row.annual_premium),
      pipeline: row.pipeline_status,
    })),
    notes: notes.map((row) => ({ id: row.id, body: row.body, createdAt: row.created_at })),
    carriers: catalog.carriers,
  };
}

export async function addPayoutNote(sql: Sql, agentId: string, payoutId: string, body: string, now: string) {
  const { policy } = await ownedPayout(sql, agentId, payoutId);
  const text = body.trim().slice(0, 2000);
  if (!text) throw new HttpError("Write a note before saving.", 400);
  const id = crypto.randomUUID();
  await sql.run(
    "INSERT INTO payout_notes (id, agent_id, policy_id, body, created_at) VALUES (?, ?, ?, ?, ?)",
    [id, agentId, policy.id, text, now],
  );
  return { id, body: text, createdAt: now };
}

export async function savePayoutCarrier(sql: Sql, agentId: string, payoutId: string, carrier: string, product: string | undefined, now: string) {
  const { policy } = await ownedPayout(sql, agentId, payoutId);
  await ensureCatalog(sql, now);
  const catalog = await listCatalog(sql, agentId);
  const nextCarrier = carrier.trim();
  const allowed = catalog.carriers.find((item) => item.carrier.toLowerCase() === nextCarrier.toLowerCase());
  if (!allowed) throw new HttpError("Pick a carrier from the list.", 400);
  const nextProduct = (product ?? policy.product).trim();
  const productName = allowed.products.find((item) => item.toLowerCase() === nextProduct.toLowerCase()) ?? allowed.products[0];
  if (!productName) throw new HttpError("Pick a product from the list for that carrier.", 400);
  const deal = await updateDeal(sql, agentId, policy.id, { carrier: allowed.carrier, product: productName }, now);
  await refreshDealSnapshot(sql, agentId, policy.id, now, true);
  await syncPayouts(sql, agentId, policy.id, now);
  return deal;
}

export async function addPayoutPolicy(
  sql: Sql,
  agentId: string,
  payoutId: string,
  input: { carrier?: string; product?: string; annualPremium?: number; policyNumber?: string },
  now: string,
) {
  const { policy } = await ownedPayout(sql, agentId, payoutId);
  const soldDate = (policy.sold_date || now).slice(0, 10);
  const deal = await submitDeal(sql, agentId, {
    clientName: policy.client_name,
    phone: policy.phone.trim() || "Not provided",
    annualPremium: Number(input.annualPremium),
    policyNumber: String(input.policyNumber ?? "").trim() || `ADD-${crypto.randomUUID().slice(0, 8)}`,
    carrier: String(input.carrier ?? ""),
    product: String(input.product ?? ""),
    soldDate,
    effectiveDate: (policy.effective_date || soldDate).slice(0, 10),
    needsCancel: false,
    pipeline: "Underwriting",
  }, now);
  if (deal) {
    await snapshotNewDeal(sql, agentId, deal.id, now);
    await syncPayouts(sql, agentId, deal.id, now);
  }
  return deal;
}

export async function savePayoutDisposition(sql: Sql, agentId: string, payoutId: string, disposition: string, today: string, now: string) {
  if (!(PAYOUT_DISPOSITIONS as readonly string[]).includes(disposition)) throw new HttpError("Pick Expected, Late, Paid, or Charged back.", 400);
  const { payout, policy } = await ownedPayout(sql, agentId, payoutId);
  if (disposition === "Paid") {
    await markPayout(sql, agentId, payoutId, { paid: true }, now);
  } else if (disposition === "Expected" || disposition === "Late") {
    await markPayout(sql, agentId, payoutId, { paid: false }, now);
  }
  if (disposition === "Charged back") {
    await sql.run("UPDATE payouts SET charged_back = 1, updated_at = ? WHERE id = ? AND agent_id = ?", [now, payoutId, agentId]);
    await ensurePayoutChargeback(sql, agentId, policy.id, now);
  } else if (payout.charged_back) {
    await sql.run("UPDATE payouts SET charged_back = 0, updated_at = ? WHERE policy_id = ? AND agent_id = ?", [now, policy.id, agentId]);
    await reversePayoutChargeback(sql, agentId, policy.id, now);
  }
  return payoutDesk(sql, agentId, payoutId, today, now);
}
