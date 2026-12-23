import { ADVANCE_MONTH_OPTIONS, advanceTerm, carrierDefaultMonths, isAdvanceMonths, monthsFromPercent, STANDARD_ADVANCE_MONTHS } from "../domain/advance";
import { CARRIER_DIRECTORY, STARTER_CARRIERS, portalForCarrier } from "../domain/carriers";
import { PRODUCT_CATALOG } from "../domain/catalog";
import { PAYOUT_CHARGEBACK_NOTE, PAYOUT_CHARGEBACK_SOURCE, PIPELINE_CHARGEBACK_NOTE, PIPELINE_CHARGEBACK_SOURCE, chargebackTotals, filterChargebacks, type ChargebackFilters, type ChargebackRow } from "../domain/chargebacks";
import { CUSTOM_ENTITIES, CUSTOM_TYPES, MAX_CUSTOM_FIELDS, checkCustomValue, cleanOptions, defaultPrefs, sanitizePrefs, type CustomEntity, type CustomField, type CustomType, type Prefs } from "../domain/prefs";
import { RETENTION_STATUSES, type RetentionRow, type RetentionStatus } from "../domain/retention";
import { round2 } from "../domain/production";
import { THRIVE_GRID, THRIVE_LEVELS, compLabel, thriveCarrier, thriveLeadRate } from "../domain/thrive";
import { getCompSelection } from "./comp";
import { HttpError } from "./repo";
import type { Sql } from "./sql";

// ---------- Per-user preferences ----------

export async function getPrefs(sql: Sql, agentId: string): Promise<Prefs> {
  const row = await sql.get<{ prefs: string }>("SELECT prefs FROM user_prefs WHERE agent_id = ?", [agentId]);
  if (!row) return defaultPrefs();
  try {
    return sanitizePrefs(JSON.parse(row.prefs));
  } catch {
    return defaultPrefs();
  }
}

export async function savePrefs(sql: Sql, agentId: string, input: unknown, now: string): Promise<Prefs> {
  const current = await getPrefs(sql, agentId);
  const patch = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const merged = sanitizePrefs({ ...current, ...patch, widgets: { ...current.widgets, ...((patch.widgets as object) ?? {}) }, nav: { ...current.nav, ...((patch.nav as object) ?? {}) } });
  await sql.run(
    `INSERT INTO user_prefs (agent_id, prefs, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(agent_id) DO UPDATE SET prefs = excluded.prefs, updated_at = excluded.updated_at`,
    [agentId, JSON.stringify(merged), now],
  );
  return merged;
}

// ---------- Custom fields ----------

type FieldRow = { id: string; agent_id: string; entity: string; label: string; type: string; options: string; position: number };

function fieldOf(row: FieldRow): CustomField {
  let options: string[] = [];
  try {
    options = cleanOptions(JSON.parse(row.options));
  } catch {
    options = [];
  }
  return { id: row.id, entity: row.entity as CustomEntity, label: row.label, type: row.type as CustomType, options, position: row.position };
}

export async function listCustomFields(sql: Sql, agentId: string): Promise<CustomField[]> {
  const rows = await sql.all<FieldRow>("SELECT * FROM custom_fields WHERE agent_id = ? ORDER BY entity, position, created_at", [agentId]);
  return rows.map(fieldOf);
}

function parseFieldInput(input: { entity?: unknown; label?: unknown; type?: unknown; options?: unknown }, existing?: CustomField) {
  const entity = String(input.entity ?? existing?.entity ?? "");
  const type = String(input.type ?? existing?.type ?? "");
  const label = String(input.label ?? existing?.label ?? "").trim().slice(0, 40);
  if (!(CUSTOM_ENTITIES as readonly string[]).includes(entity)) throw new HttpError("Choose deal or client.", 400);
  if (!(CUSTOM_TYPES as readonly string[]).includes(type)) throw new HttpError("Choose text, number, date, or dropdown.", 400);
  if (!label) throw new HttpError("Give the field a name.", 400);
  const options = type === "dropdown" ? cleanOptions(input.options ?? existing?.options) : [];
  if (type === "dropdown" && options.length < 2) throw new HttpError("A dropdown needs at least two options.", 400);
  return { entity: entity as CustomEntity, type: type as CustomType, label, options };
}

export async function createCustomField(sql: Sql, agentId: string, input: { entity?: unknown; label?: unknown; type?: unknown; options?: unknown }, now: string): Promise<CustomField> {
  const parsed = parseFieldInput(input);
  const existing = await listCustomFields(sql, agentId);
  if (existing.length >= MAX_CUSTOM_FIELDS) throw new HttpError(`You can add up to ${MAX_CUSTOM_FIELDS} custom fields.`, 400);
  if (existing.some((field) => field.entity === parsed.entity && field.label.toLowerCase() === parsed.label.toLowerCase())) throw new HttpError("You already have a field with that name.", 409);
  const id = crypto.randomUUID();
  const position = existing.filter((field) => field.entity === parsed.entity).length;
  await sql.run(
    "INSERT INTO custom_fields (id, agent_id, entity, label, type, options, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    [id, agentId, parsed.entity, parsed.label, parsed.type, JSON.stringify(parsed.options), position, now, now],
  );
  return { id, ...parsed, position };
}

export async function updateCustomField(sql: Sql, agentId: string, id: string, input: { label?: unknown; options?: unknown }, now: string): Promise<CustomField> {
  const row = await sql.get<FieldRow>("SELECT * FROM custom_fields WHERE id = ? AND agent_id = ?", [id, agentId]);
  if (!row) throw new HttpError("Field not found.", 404);
  const current = fieldOf(row);
  const parsed = parseFieldInput({ label: input.label, options: input.options }, current);
  await sql.run("UPDATE custom_fields SET label = ?, options = ?, updated_at = ? WHERE id = ?", [parsed.label, JSON.stringify(parsed.options), now, id]);
  return { ...current, label: parsed.label, options: parsed.options };
}

export async function deleteCustomField(sql: Sql, agentId: string, id: string): Promise<void> {
  const row = await sql.get<{ id: string }>("SELECT id FROM custom_fields WHERE id = ? AND agent_id = ?", [id, agentId]);
  if (!row) throw new HttpError("Field not found.", 404);
  await sql.run("DELETE FROM custom_values WHERE field_id = ?", [id]);
  await sql.run("DELETE FROM custom_fields WHERE id = ?", [id]);
}

export async function customValuesFor(sql: Sql, ownerId: string, entityIds: string[]): Promise<Record<string, Record<string, string>>> {
  const out: Record<string, Record<string, string>> = {};
  if (!entityIds.length) return out;
  for (let start = 0; start < entityIds.length; start += 80) {
    const chunk = entityIds.slice(start, start + 80);
    const rows = await sql.all<{ field_id: string; entity_id: string; value: string }>(
      `SELECT field_id, entity_id, value FROM custom_values WHERE agent_id = ? AND entity_id IN (${chunk.map(() => "?").join(",")})`,
      [ownerId, ...chunk],
    );
    for (const row of rows) (out[row.entity_id] ??= {})[row.field_id] = row.value;
  }
  return out;
}

export async function setCustomValues(sql: Sql, agentId: string, entityId: string, values: Record<string, unknown>, now: string): Promise<Record<string, string>> {
  const policy = await sql.get<{ id: string }>("SELECT id FROM policies WHERE id = ? AND agent_id = ?", [entityId, agentId]);
  if (!policy) throw new HttpError("Deal not found.", 404);
  const fields = await listCustomFields(sql, agentId);
  for (const [fieldId, raw] of Object.entries(values)) {
    const field = fields.find((item) => item.id === fieldId);
    if (!field) throw new HttpError("That custom field no longer exists.", 400);
    const checked = checkCustomValue(field, raw);
    if (!checked.ok) throw new HttpError(checked.error, 400);
    if (!checked.value) await sql.run("DELETE FROM custom_values WHERE field_id = ? AND entity_id = ?", [fieldId, entityId]);
    else {
      await sql.run(
        `INSERT INTO custom_values (field_id, entity_id, agent_id, value, updated_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(field_id, entity_id) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
        [fieldId, entityId, agentId, checked.value, now],
      );
    }
  }
  return (await customValuesFor(sql, agentId, [entityId]))[entityId] ?? {};
}

// ---------- Carriers with the agent's commission level ----------

export const ADVANCE_NOTE = "The Thrive board lists commission percentages, not advance terms. Every carrier starts on the standard 9-month advance (75% up front, back ends paid months 10 to 12). Switch a carrier to 12-month, 6-month, or as-earned if its contract says so.";

export const EXAMPLE_NOTE = "Rates come from the Thrive commission board at your selected comp level. Example means the board does not list that carrier.";

export async function carrierLevels(sql: Sql, agentId: string, now: string) {
  const selected = await getCompSelection(sql, agentId);
  const agent = await sql.get<{ comp_level: number }>("SELECT comp_level FROM agents WHERE id = ?", [agentId]);
  const base = agent?.comp_level && agent.comp_level > 0 ? agent.comp_level : 80;
  const mine = await sql.all<{ id: string; name: string; portal_url: string; appointment_status: string }>(
    "SELECT id, name, portal_url, appointment_status FROM agent_carriers WHERE agent_id = ? ORDER BY name COLLATE NOCASE",
    [agentId],
  );
  const levels = await sql.all<{ carrier: string; level: number }>("SELECT carrier, level FROM carrier_levels WHERE agent_id = ?", [agentId]);
  const levelOf = new Map(levels.map((row) => [row.carrier.toLowerCase(), row.level]));
  const advances = await sql.all<{ carrier: string; months: number }>("SELECT carrier, months FROM carrier_advance WHERE agent_id = ?", [agentId]);
  const advanceOf = new Map(advances.filter((row) => isAdvanceMonths(row.months)).map((row) => [row.carrier.toLowerCase(), row.months]));
  const agentMonths = monthsFromPercent(selected.advancePercent);
  const names = new Map<string, string>();
  for (const item of STARTER_CARRIERS) names.set(item.name.toLowerCase(), item.name);
  for (const item of PRODUCT_CATALOG) if (!names.has(item.carrier.toLowerCase())) names.set(item.carrier.toLowerCase(), item.carrier);
  for (const item of mine) names.set(item.name.toLowerCase(), item.name);
  const onBoard = new Set<string>();
  for (const item of THRIVE_GRID[selected.comp.division]) {
    const known = [...names.values()].some((name) => thriveCarrier(selected.comp.division, name)?.carrier === item.carrier);
    if (!known) names.set(item.carrier.toLowerCase(), item.carrier);
  }
  const rows = [...names.values()]
    .sort((a, b) => a.localeCompare(b))
    .map((name) => {
      const own = mine.find((item) => item.name.toLowerCase() === name.toLowerCase());
      const set = levelOf.get(name.toLowerCase());
      const board = thriveLeadRate(selected.comp, name);
      const portalUrl = own?.portal_url || portalForCarrier(name);
      if (board) onBoard.add(board.carrier);
      const source = set != null ? "custom" : board && board.percent != null ? "thrive" : "example";
      return {
        carrier: name,
        level: set ?? board?.percent ?? base,
        isExample: source === "example",
        source,
        boardProduct: board?.product ?? null,
        boardLevel: board?.percent ?? null,
        portalUrl,
        appointment: own?.appointment_status ?? "",
        website: CARRIER_DIRECTORY.find((entry) => entry.name.toLowerCase() === name.toLowerCase())?.website ?? "",
        advance: (() => {
          const chosen = advanceOf.get(name.toLowerCase());
          if (chosen != null) return advanceTerm(chosen, "carrier");
          const known = carrierDefaultMonths(name);
          if (known != null) return advanceTerm(known, "standard");
          return advanceTerm(agentMonths, agentMonths === STANDARD_ADVANCE_MONTHS ? "standard" : "agent");
        })(),
      };
    });
  void now;
  return {
    baseLevel: base,
    note: EXAMPLE_NOTE,
    comp: { division: selected.comp.division, level: selected.comp.level, label: compLabel(selected.comp) },
    compOptions: THRIVE_LEVELS,
    advanceOptions: ADVANCE_MONTH_OPTIONS.map((months) => advanceTerm(months, "standard")),
    advanceNote: ADVANCE_NOTE,
    boardCarriers: onBoard.size,
    carriers: rows,
  };
}

export async function setCarrierLevel(sql: Sql, agentId: string, carrier: string, level: number | null, now: string): Promise<void> {
  const name = carrier.trim().slice(0, 80);
  if (!name) throw new HttpError("Choose a carrier.", 400);
  if (level == null) {
    await sql.run("DELETE FROM carrier_levels WHERE agent_id = ? AND carrier = ?", [agentId, name]);
    return;
  }
  if (!Number.isFinite(level) || level < 0 || level > 200) throw new HttpError("Enter a level between 0 and 200.", 400);
  await sql.run(
    `INSERT INTO carrier_levels (agent_id, carrier, level, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(agent_id, carrier) DO UPDATE SET level = excluded.level, updated_at = excluded.updated_at`,
    [agentId, name, round2(level), now],
  );
}

export async function setCarrierPortal(sql: Sql, agentId: string, carrier: string, url: string, now: string): Promise<void> {
  const name = carrier.trim().slice(0, 80);
  const clean = url.trim();
  if (clean && !/^https:\/\/[^\s]+$/i.test(clean)) throw new HttpError("Use a full https link.", 400);
  const row = await sql.get<{ id: string }>("SELECT id FROM agent_carriers WHERE agent_id = ? AND name = ? COLLATE NOCASE", [agentId, name]);
  if (row) await sql.run("UPDATE agent_carriers SET portal_url = ?, updated_at = ? WHERE id = ?", [clean, now, row.id]);
  else {
    await sql.run(
      `INSERT INTO agent_carriers (id, agent_id, name, writing_number, appointment_status, portal_url, notes, last_import_at, created_at, updated_at)
       VALUES (?, ?, ?, '', 'Appointed', ?, '', NULL, ?, ?)`,
      [crypto.randomUUID(), agentId, name, clean, now, now],
    );
  }
}

// ---------- Retention desk ----------

type RetentionDb = {
  id: string;
  client_name: string;
  phone: string;
  carrier: string;
  monthly_premium: number | null;
  total_coverage: number | null;
  held_months: number | null;
  reason: string;
  notes: string;
  general_notes: string;
  status: string;
  follow_up_on: string | null;
  created_at: string;
  updated_at: string;
};

function retentionOf(row: RetentionDb): RetentionRow {
  return {
    id: row.id,
    clientName: row.client_name,
    phone: row.phone,
    carrier: row.carrier,
    monthlyPremium: row.monthly_premium,
    totalCoverage: row.total_coverage,
    heldMonths: row.held_months,
    reason: row.reason,
    notes: row.notes,
    generalNotes: row.general_notes,
    status: ((RETENTION_STATUSES as readonly string[]).includes(row.status) ? row.status : "New") as RetentionStatus,
    followUpOn: row.follow_up_on,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listRetention(sql: Sql, agentId: string): Promise<RetentionRow[]> {
  const rows = await sql.all<RetentionDb>("SELECT * FROM retention_clients WHERE agent_id = ? ORDER BY updated_at DESC", [agentId]);
  return rows.map(retentionOf);
}

function optionalMoney(value: unknown, label: string): number | null {
  if (value == null || value === "") return null;
  const parsed = Number(String(value).replace(/[$,\s]/g, ""));
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100_000_000) throw new HttpError(`${label} needs a number.`, 400);
  return round2(parsed);
}

function parseRetention(input: Record<string, unknown>) {
  const clientName = String(input.clientName ?? "").trim().slice(0, 120);
  if (!clientName) throw new HttpError("Add the client's name.", 400);
  const status = String(input.status ?? "New");
  if (!(RETENTION_STATUSES as readonly string[]).includes(status)) throw new HttpError("Pick a valid status.", 400);
  const held = input.heldMonths == null || input.heldMonths === "" ? null : Math.round(Number(input.heldMonths));
  if (held != null && (!Number.isFinite(held) || held < 0 || held > 1200)) throw new HttpError("How long they have had it needs a valid length.", 400);
  const followUp = input.followUpOn ? String(input.followUpOn) : null;
  if (followUp && !/^\d{4}-\d{2}-\d{2}$/.test(followUp)) throw new HttpError("Follow-up needs a date.", 400);
  return {
    clientName,
    phone: String(input.phone ?? "").trim().slice(0, 40),
    carrier: String(input.carrier ?? "").trim().slice(0, 80),
    monthlyPremium: optionalMoney(input.monthlyPremium, "Monthly premium"),
    totalCoverage: optionalMoney(input.totalCoverage, "Total coverage"),
    heldMonths: held,
    reason: String(input.reason ?? "").trim().slice(0, 120),
    notes: String(input.notes ?? "").trim().slice(0, 2000),
    generalNotes: String(input.generalNotes ?? "").trim().slice(0, 4000),
    status: status as RetentionStatus,
    followUpOn: followUp,
  };
}

export async function saveRetention(sql: Sql, agentId: string, id: string | null, input: Record<string, unknown>, now: string): Promise<RetentionRow> {
  const v = parseRetention(input);
  const rowId = id ?? crypto.randomUUID();
  if (id) {
    const existing = await sql.get<{ id: string }>("SELECT id FROM retention_clients WHERE id = ? AND agent_id = ?", [id, agentId]);
    if (!existing) throw new HttpError("Client not found.", 404);
    await sql.run(
      `UPDATE retention_clients SET client_name = ?, phone = ?, carrier = ?, monthly_premium = ?, total_coverage = ?, held_months = ?, reason = ?, notes = ?, general_notes = ?, status = ?, follow_up_on = ?, updated_at = ? WHERE id = ?`,
      [v.clientName, v.phone, v.carrier, v.monthlyPremium, v.totalCoverage, v.heldMonths, v.reason, v.notes, v.generalNotes, v.status, v.followUpOn, now, id],
    );
  } else {
    await sql.run(
      `INSERT INTO retention_clients (id, agent_id, client_name, phone, carrier, monthly_premium, total_coverage, held_months, reason, notes, general_notes, status, follow_up_on, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [rowId, agentId, v.clientName, v.phone, v.carrier, v.monthlyPremium, v.totalCoverage, v.heldMonths, v.reason, v.notes, v.generalNotes, v.status, v.followUpOn, now, now],
    );
  }
  const saved = await sql.get<RetentionDb>("SELECT * FROM retention_clients WHERE id = ?", [rowId]);
  return retentionOf(saved!);
}

export async function deleteRetention(sql: Sql, agentId: string, id: string): Promise<void> {
  const existing = await sql.get<{ id: string }>("SELECT id FROM retention_clients WHERE id = ? AND agent_id = ?", [id, agentId]);
  if (!existing) throw new HttpError("Client not found.", 404);
  await sql.run("DELETE FROM retention_clients WHERE id = ?", [id]);
}

// ---------- Chargebacks ----------

type ChargebackDb = {
  id: string;
  client_name: string;
  policy_number: string;
  product: string;
  carrier: string;
  amount: number;
  reason: string;
  charged_on: string;
  notes: string;
  source?: string | null;
  policy_id?: string | null;
  reversed_at?: string | null;
};

function chargebackOf(row: ChargebackDb): ChargebackRow {
  return {
    id: row.id,
    clientName: row.client_name,
    policyNumber: row.policy_number,
    product: row.product,
    carrier: row.carrier,
    amount: row.amount,
    reason: row.reason,
    chargedOn: row.charged_on,
    notes: row.notes,
    source: row.source || "",
    policyId: row.policy_id || "",
  };
}

export async function allChargebacks(sql: Sql, agentId: string): Promise<ChargebackRow[]> {
  const rows = await sql.all<ChargebackDb>(
    "SELECT * FROM chargebacks WHERE agent_id = ? AND (reversed_at IS NULL OR reversed_at = '') ORDER BY charged_on DESC, created_at DESC",
    [agentId],
  );
  return rows.map(chargebackOf);
}

type PipelineDeal = {
  id: string;
  client_name: string;
  policy_number: string;
  product: string;
  carrier: string;
  annual_premium: number | null;
  snap_commission: number | null;
  snap_advance: number | null;
  writing_agent: string;
};

async function pipelineChargebackAmount(sql: Sql, agentId: string, deal: PipelineDeal): Promise<number> {
  const paid = await sql.get<{ amount: number }>(
    `SELECT COALESCE(SUM(COALESCE(paid_amount, expected_amount)), 0) AS amount
     FROM payouts WHERE agent_id = ? AND policy_id = ? AND kind = 'advance'`,
    [agentId, deal.id],
  );
  if (paid && paid.amount > 0) return round2(paid.amount);
  if (deal.snap_advance && deal.snap_advance > 0) return round2(deal.snap_advance);
  if (deal.snap_commission && deal.snap_commission > 0) return round2(deal.snap_commission);
  const premium = Number(deal.annual_premium ?? 0);
  return premium > 0 ? round2(premium) : 0;
}

function pipelineChargebackNotes(agentName: string): string {
  const agent = agentName.trim();
  return agent ? `${PIPELINE_CHARGEBACK_NOTE} Writing agent: ${agent}.` : PIPELINE_CHARGEBACK_NOTE;
}

/** Create or restore the one auto-logged chargeback for a cancelled pipeline deal. */
export async function ensurePipelineChargeback(sql: Sql, agentId: string, policyId: string, now: string): Promise<ChargebackRow | null> {
  const deal = await sql.get<PipelineDeal>(
    `SELECT id, client_name, policy_number, product, carrier, annual_premium, snap_commission, snap_advance, writing_agent
     FROM policies WHERE id = ? AND agent_id = ?`,
    [policyId, agentId],
  );
  if (!deal) return null;
  const existing = await sql.get<ChargebackDb>(
    "SELECT * FROM chargebacks WHERE agent_id = ? AND policy_id = ? AND policy_id != ''",
    [agentId, policyId],
  );
  const chargedOn = now.slice(0, 10);
  if (existing) {
    if (existing.reversed_at) {
      await sql.run(
        "UPDATE chargebacks SET reversed_at = NULL, charged_on = ?, updated_at = ? WHERE id = ? AND agent_id = ?",
        [chargedOn, now, existing.id, agentId],
      );
    }
    return chargebackOf((await sql.get<ChargebackDb>("SELECT * FROM chargebacks WHERE id = ?", [existing.id]))!);
  }
  const agent = await sql.get<{ name: string }>("SELECT name FROM agents WHERE id = ?", [agentId]);
  const amount = await pipelineChargebackAmount(sql, agentId, deal);
  const id = crypto.randomUUID();
  await sql.run(
    `INSERT INTO chargebacks (id, agent_id, client_name, policy_number, product, carrier, amount, reason, charged_on, notes, created_at, updated_at, policy_id, source, reversed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
    [
      id,
      agentId,
      deal.client_name,
      deal.policy_number,
      deal.product,
      deal.carrier,
      amount,
      "Cancelled by client",
      chargedOn,
      pipelineChargebackNotes(deal.writing_agent || agent?.name || ""),
      now,
      now,
      policyId,
      PIPELINE_CHARGEBACK_SOURCE,
    ],
  );
  return chargebackOf((await sql.get<ChargebackDb>("SELECT * FROM chargebacks WHERE id = ?", [id]))!);
}

/**
 * Hide the auto-logged chargeback when a deal leaves Cancelled.
 * The row stays in the table so a later cancel can restore it without a duplicate.
 * Manual chargebacks for the same client are left alone.
 */
export async function reversePipelineChargeback(sql: Sql, agentId: string, policyId: string, now: string): Promise<void> {
  await sql.run(
    `UPDATE chargebacks SET reversed_at = ?, updated_at = ?
     WHERE agent_id = ? AND policy_id = ? AND source = ? AND (reversed_at IS NULL OR reversed_at = '')`,
    [now, now, agentId, policyId, PIPELINE_CHARGEBACK_SOURCE],
  );
}

/** Keep the Chargeback tab in step with the deal's pipeline status. */
export async function syncPipelineChargeback(sql: Sql, agentId: string, policyId: string, pipeline: string, now: string): Promise<void> {
  if (pipeline === "Cancelled" || pipeline === "Surrendered") await ensurePipelineChargeback(sql, agentId, policyId, now);
  else await reversePipelineChargeback(sql, agentId, policyId, now);
}

/** Create or restore the one auto-logged chargeback for a payout marked charged back. */
export async function ensurePayoutChargeback(sql: Sql, agentId: string, policyId: string, now: string): Promise<ChargebackRow | null> {
  const existing = await sql.get<ChargebackDb>(
    "SELECT * FROM chargebacks WHERE agent_id = ? AND policy_id = ? AND policy_id != ''",
    [agentId, policyId],
  );
  if (existing) {
    if (existing.reversed_at) {
      await sql.run(
        "UPDATE chargebacks SET reversed_at = NULL, charged_on = ?, updated_at = ? WHERE id = ? AND agent_id = ?",
        [now.slice(0, 10), now, existing.id, agentId],
      );
    }
    return chargebackOf((await sql.get<ChargebackDb>("SELECT * FROM chargebacks WHERE id = ?", [existing.id]))!);
  }
  const created = await ensurePipelineChargeback(sql, agentId, policyId, now);
  if (!created) return null;
  const agent = await sql.get<{ name: string }>("SELECT name FROM agents WHERE id = ?", [agentId]);
  const notes = agent?.name ? `${PAYOUT_CHARGEBACK_NOTE} Writing agent: ${agent.name}.` : PAYOUT_CHARGEBACK_NOTE;
  await sql.run(
    "UPDATE chargebacks SET source = ?, notes = ?, reason = ?, updated_at = ? WHERE id = ? AND agent_id = ?",
    [PAYOUT_CHARGEBACK_SOURCE, notes, "Other", now, created.id, agentId],
  );
  return chargebackOf((await sql.get<ChargebackDb>("SELECT * FROM chargebacks WHERE id = ?", [created.id]))!);
}

/** Reverse a payout chargeback unless the deal is still cancelled on the pipeline. */
export async function reversePayoutChargeback(sql: Sql, agentId: string, policyId: string, now: string): Promise<void> {
  const deal = await sql.get<{ pipeline_status: string }>("SELECT pipeline_status FROM policies WHERE id = ? AND agent_id = ?", [policyId, agentId]);
  if (deal?.pipeline_status === "Cancelled" || deal?.pipeline_status === "Surrendered") return;
  await sql.run(
    `UPDATE chargebacks SET reversed_at = ?, updated_at = ?
     WHERE agent_id = ? AND policy_id = ? AND source IN (?, ?) AND (reversed_at IS NULL OR reversed_at = '')`,
    [now, now, agentId, policyId, PAYOUT_CHARGEBACK_SOURCE, PIPELINE_CHARGEBACK_SOURCE],
  );
}

export async function chargebackBoard(sql: Sql, agentId: string, filters: ChargebackFilters, today: string) {
  const all = await allChargebacks(sql, agentId);
  const rows = filterChargebacks(all, filters);
  return {
    rows,
    totals: chargebackTotals(rows, today),
    overall: chargebackTotals(all, today),
    carriers: [...new Set(all.map((row) => row.carrier).filter(Boolean))].sort(),
    reasons: [...new Set(all.map((row) => row.reason).filter(Boolean))].sort(),
  };
}

function parseChargeback(input: Record<string, unknown>) {
  const clientName = String(input.clientName ?? "").trim().slice(0, 120);
  if (!clientName) throw new HttpError("Add the client's name.", 400);
  const amount = Number(String(input.amount ?? "").replace(/[$,\s]/g, ""));
  if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) throw new HttpError("Enter the amount that was charged back.", 400);
  const chargedOn = String(input.chargedOn ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(chargedOn)) throw new HttpError("Add the chargeback date.", 400);
  return {
    clientName,
    policyNumber: String(input.policyNumber ?? "").trim().slice(0, 60),
    product: String(input.product ?? "").trim().slice(0, 80),
    carrier: String(input.carrier ?? "").trim().slice(0, 80),
    amount: round2(amount),
    reason: String(input.reason ?? "").trim().slice(0, 120),
    chargedOn,
    notes: String(input.notes ?? "").trim().slice(0, 1000),
  };
}

export async function saveChargeback(sql: Sql, agentId: string, id: string | null, input: Record<string, unknown>, now: string): Promise<ChargebackRow> {
  const v = parseChargeback(input);
  const rowId = id ?? crypto.randomUUID();
  if (id) {
    const existing = await sql.get<{ id: string }>("SELECT id FROM chargebacks WHERE id = ? AND agent_id = ?", [id, agentId]);
    if (!existing) throw new HttpError("Chargeback not found.", 404);
    await sql.run(
      "UPDATE chargebacks SET client_name = ?, policy_number = ?, product = ?, carrier = ?, amount = ?, reason = ?, charged_on = ?, notes = ?, updated_at = ? WHERE id = ?",
      [v.clientName, v.policyNumber, v.product, v.carrier, v.amount, v.reason, v.chargedOn, v.notes, now, id],
    );
  } else {
    await sql.run(
      `INSERT INTO chargebacks (id, agent_id, client_name, policy_number, product, carrier, amount, reason, charged_on, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [rowId, agentId, v.clientName, v.policyNumber, v.product, v.carrier, v.amount, v.reason, v.chargedOn, v.notes, now, now],
    );
  }
  return chargebackOf((await sql.get<ChargebackDb>("SELECT * FROM chargebacks WHERE id = ?", [rowId]))!);
}

export async function deleteChargeback(sql: Sql, agentId: string, id: string): Promise<void> {
  const existing = await sql.get<{ id: string }>("SELECT id FROM chargebacks WHERE id = ? AND agent_id = ?", [id, agentId]);
  if (!existing) throw new HttpError("Chargeback not found.", 404);
  await sql.run("DELETE FROM chargebacks WHERE id = ?", [id]);
}

/** Chargeback totals used by Payouts and Production so net pay reflects money taken back. */
export async function chargebackImpact(sql: Sql, agentId: string, today: string) {
  const totals = chargebackTotals(await allChargebacks(sql, agentId), today);
  return { month: totals.thisMonth, monthCount: totals.thisMonthCount, ytd: totals.ytd, allTime: totals.allTime };
}
