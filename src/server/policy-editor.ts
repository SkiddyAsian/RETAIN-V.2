import { round2 } from "../domain/production";
import { premiumOf } from "../domain/values";
import { refreshDealSnapshot, snapshotNewDeal } from "./comp";
import { ensureCatalog, listCatalog, submitDeal, updateDeal } from "./desk";
import { HttpError } from "./repo";
import type { Sql } from "./sql";
import { syncPayouts } from "./v2";

type PolicyRow = {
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
  issue_paid_at: string | null;
};

async function ownedPolicy(sql: Sql, agentId: string, policyId: string) {
  const policy = await sql.get<PolicyRow>(
    `SELECT id, client_name, phone, phone_digits, carrier, product, policy_number, annual_premium, sold_date, effective_date, pipeline_status, issue_paid_at
     FROM policies WHERE id = ? AND agent_id = ?`,
    [policyId, agentId],
  );
  if (!policy) throw new HttpError("That policy was not found.", 404);
  return policy;
}

async function clientPolicies(sql: Sql, agentId: string, policy: PolicyRow) {
  if (policy.phone_digits) {
    return sql.all<PolicyRow>(
      `SELECT id, client_name, phone, phone_digits, carrier, product, policy_number, annual_premium, sold_date, effective_date, pipeline_status, issue_paid_at
       FROM policies WHERE agent_id = ? AND client_name = ? AND phone_digits = ? ORDER BY sold_date DESC, created_at DESC`,
      [agentId, policy.client_name, policy.phone_digits],
    );
  }
  return sql.all<PolicyRow>(
    `SELECT id, client_name, phone, phone_digits, carrier, product, policy_number, annual_premium, sold_date, effective_date, pipeline_status, issue_paid_at
     FROM policies WHERE agent_id = ? AND client_name = ? ORDER BY sold_date DESC, created_at DESC`,
    [agentId, policy.client_name],
  );
}

async function renameClient(sql: Sql, agentId: string, policy: PolicyRow, nextName: string, now: string) {
  const name = nextName.trim();
  if (!name || name === policy.client_name) return;
  const siblings = await clientPolicies(sql, agentId, policy);
  const ids = siblings.map((row) => row.id);
  if (!ids.length) return;
  const marks = ids.map(() => "?").join(", ");
  await sql.run(`UPDATE policies SET client_name = ?, updated_at = ? WHERE agent_id = ? AND id IN (${marks})`, [name, now, agentId, ...ids]);
  await sql.run(`UPDATE crm_tasks SET client_name = ? WHERE agent_id = ? AND policy_id IN (${marks})`, [name, agentId, ...ids]);
  await sql.run(`UPDATE chargebacks SET client_name = ?, updated_at = ? WHERE agent_id = ? AND (policy_id IN (${marks}) OR client_name = ?)`, [name, now, agentId, ...ids, policy.client_name]);
  await sql.run("UPDATE retention_clients SET client_name = ?, updated_at = ? WHERE agent_id = ? AND client_name = ?", [name, now, agentId, policy.client_name]);
  await sql.run("UPDATE worksheets SET client_name = ?, updated_at = ? WHERE agent_id = ? AND client_name = ?", [name, now, agentId, policy.client_name]);
  await sql.run("UPDATE va_work_orders SET client_name = ? WHERE agent_id = ? AND (policy_id IN (" + marks + ") OR client_name = ?)", [name, agentId, ...ids, policy.client_name]);
}

export async function policyEditor(sql: Sql, agentId: string, policyId: string, now: string) {
  const policy = await ownedPolicy(sql, agentId, policyId);
  await ensureCatalog(sql, now);
  const [policies, notes, catalog] = await Promise.all([
    clientPolicies(sql, agentId, policy),
    sql.all<{ id: string; body: string; created_at: string }>(
      "SELECT id, body, created_at FROM payout_notes WHERE agent_id = ? AND policy_id = ? ORDER BY created_at DESC",
      [agentId, policy.id],
    ),
    listCatalog(sql, agentId),
  ]);
  return {
    id: policy.id,
    clientName: policy.client_name,
    carrier: policy.carrier,
    product: policy.product,
    policyNumber: policy.policy_number,
    annualPremium: policy.annual_premium,
    soldDate: (policy.sold_date || "").slice(0, 10),
    draftDate: (policy.effective_date || "").slice(0, 10),
    pipeline: policy.pipeline_status,
    issuePaidDate: (policy.issue_paid_at || "").slice(0, 10),
    totalAp: round2(policies.filter((row) => row.pipeline_status !== "Cancelled" && row.pipeline_status !== "Surrendered").reduce((sum, row) => sum + premiumOf(row.annual_premium), 0)),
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

export async function savePolicyEditor(
  sql: Sql,
  agentId: string,
  policyId: string,
  input: {
    clientName?: string;
    carrier?: string;
    product?: string;
    annualPremium?: number;
    soldDate?: string;
    draftDate?: string;
    pipeline?: string;
    issuePaidDate?: string;
  },
  now: string,
) {
  const policy = await ownedPolicy(sql, agentId, policyId);
  if (input.carrier || input.product) {
    await ensureCatalog(sql, now);
    const catalog = await listCatalog(sql, agentId);
    const carrier = (input.carrier ?? policy.carrier).trim();
    const allowed = catalog.carriers.find((item) => item.carrier.toLowerCase() === carrier.toLowerCase());
    if (!allowed) throw new HttpError("Pick a carrier from the list.", 400);
    const product = (input.product ?? policy.product).trim();
    if (!allowed.products.some((item) => item.toLowerCase() === product.toLowerCase())) {
      throw new HttpError("Pick a product from the list for that carrier.", 400);
    }
    input = { ...input, carrier: allowed.carrier, product };
  }
  if (input.clientName != null) await renameClient(sql, agentId, policy, input.clientName, now);
  const deal = await updateDeal(sql, agentId, policyId, {
    clientName: input.clientName,
    carrier: input.carrier,
    product: input.product,
    annualPremium: input.annualPremium,
    soldDate: input.soldDate,
    effectiveDate: input.draftDate,
    pipeline: input.pipeline,
    issuePaidAt: input.issuePaidDate,
  }, now);
  const productChanged = Boolean(deal) && (deal!.carrier !== policy.carrier || deal!.product !== policy.product || deal!.annual_premium !== policy.annual_premium);
  await refreshDealSnapshot(sql, agentId, policyId, now, productChanged || deal?.annual_premium !== policy.annual_premium);
  await syncPayouts(sql, agentId, policyId, now);
  return policyEditor(sql, agentId, policyId, now);
}

export async function addClientPolicy(
  sql: Sql,
  agentId: string,
  policyId: string,
  input: { carrier?: string; product?: string; annualPremium?: number },
  now: string,
) {
  const policy = await ownedPolicy(sql, agentId, policyId);
  const soldDate = (policy.sold_date || now).slice(0, 10);
  const deal = await submitDeal(sql, agentId, {
    clientName: policy.client_name,
    phone: policy.phone.trim() || "Not provided",
    annualPremium: Number(input.annualPremium),
    policyNumber: `ADD-${crypto.randomUUID().slice(0, 8)}`,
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
  return policyEditor(sql, agentId, policyId, now);
}

export async function removeClientPolicy(sql: Sql, agentId: string, policyId: string, removeId: string) {
  const policy = await ownedPolicy(sql, agentId, policyId);
  const siblings = await clientPolicies(sql, agentId, policy);
  if (!siblings.some((row) => row.id === removeId)) throw new HttpError("That policy is not on this client.", 404);
  if (siblings.length < 2) throw new HttpError("Keep at least one policy for this client.", 400);
  await sql.run("DELETE FROM payouts WHERE agent_id = ? AND policy_id = ?", [agentId, removeId]);
  await sql.run("DELETE FROM crm_tasks WHERE agent_id = ? AND policy_id = ?", [agentId, removeId]);
  await sql.run("DELETE FROM payout_notes WHERE agent_id = ? AND policy_id = ?", [agentId, removeId]);
  await sql.run("DELETE FROM custom_values WHERE agent_id = ? AND entity_id = ?", [agentId, removeId]);
  await sql.run("DELETE FROM policies WHERE agent_id = ? AND id = ?", [agentId, removeId]);
  const stayId = removeId === policyId ? siblings.find((row) => row.id !== removeId)!.id : policyId;
  return policyEditor(sql, agentId, stayId, new Date().toISOString());
}

export async function addPolicyNote(sql: Sql, agentId: string, policyId: string, body: string, now: string) {
  await ownedPolicy(sql, agentId, policyId);
  const text = body.trim().slice(0, 2000);
  if (!text) throw new HttpError("Write a note before saving.", 400);
  const id = crypto.randomUUID();
  await sql.run(
    "INSERT INTO payout_notes (id, agent_id, policy_id, body, created_at) VALUES (?, ?, ?, ?, ?)",
    [id, agentId, policyId, text, now],
  );
  return { id, body: text, createdAt: now };
}
