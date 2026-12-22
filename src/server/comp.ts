import { HttpError } from "./repo";
import type { Sql } from "./sql";
import { DEFAULT_ADVANCE_PERCENT, pickRate, round2 } from "../domain/payout";
import { advanceLabel, advanceTerm, carrierDefaultMonths, isAdvanceMonths, monthsFromPercent, splitByTerm, STANDARD_ADVANCE_MONTHS, type AdvanceTerm } from "../domain/advance";
import {
  DEFAULT_COMP,
  commissionFromPercent,
  compLabel,
  isThriveDivision,
  splitAdvance,
  thriveLeadRate,
  THRIVE_LEVELS,
  thriveRate,
  validLevel,
  type CompSelection,
} from "../domain/thrive";

export type RateSource = "custom" | "thrive" | "example" | "legacy" | "none";

export type ResolvedRate = {
  /** Effective commission percent of annual premium. */
  percent: number | null;
  source: RateSource;
  boardProduct: string | null;
  comp: CompSelection;
  compLabel: string;
  advancePercent: number;
  /** Advance term for this carrier: the agent's choice, else the Thrive standard 9-month advance. */
  advance: AdvanceTerm;
};

type AgentCompRow = { comp_level: number; advance_percent: number; comp_division: string; comp_thrive_level: string };
type RateRow = { carrier: string; product: string; rate: number; issue_days: number; pay_lag_days: number; is_example: number };

export async function getCompSelection(sql: Sql, agentId: string): Promise<{ comp: CompSelection; advancePercent: number; legacyComp: number }> {
  const row = await sql.get<AgentCompRow>(
    "SELECT comp_level, advance_percent, comp_division, comp_thrive_level FROM agents WHERE id = ?",
    [agentId],
  );
  const division = isThriveDivision(row?.comp_division) ? row!.comp_division : DEFAULT_COMP.division;
  const level = row?.comp_thrive_level && validLevel(division, row.comp_thrive_level) ? row.comp_thrive_level : DEFAULT_COMP.level;
  return {
    comp: { division, level },
    advancePercent: row?.advance_percent && row.advance_percent > 0 ? row.advance_percent : DEFAULT_ADVANCE_PERCENT,
    legacyComp: Number(row?.comp_level ?? 0),
  };
}

export async function setCompSelection(sql: Sql, agentId: string, division: unknown, level: unknown, now: string) {
  if (!isThriveDivision(division)) throw new HttpError("Choose Brokerage or LOA.", 400);
  const text = String(level ?? "").trim();
  if (!validLevel(division, text)) throw new HttpError("Pick a comp level from the list.", 400);
  await sql.run("UPDATE agents SET comp_division = ?, comp_thrive_level = ?, updated_at = ? WHERE id = ?", [division, text, now, agentId]);
  return getCompSelection(sql, agentId);
}

/** Works out the commission percent for a carrier/product at the agent's selected Thrive level. */
export async function resolveRate(sql: Sql, agentId: string, carrier: string, product: string, atComp?: CompSelection): Promise<ResolvedRate> {
  const selected = await getCompSelection(sql, agentId);
  const comp = atComp ?? selected.comp;
  const advance = await advanceFor(sql, agentId, carrier, selected.advancePercent);
  const advancePercent = advance.percent;
  const base = { comp, compLabel: compLabel(comp), advancePercent, advance };
  const overrides = await sql.all<{ level: number }>(
    "SELECT level FROM carrier_levels WHERE agent_id = ? AND lower(carrier) = lower(?)",
    [agentId, carrier.trim()],
  );
  if (overrides.length) return { ...base, percent: overrides[0].level, source: "custom", boardProduct: null };
  const board = thriveRate(comp, carrier, product);
  if (board && board.percent != null) return { ...base, percent: board.percent, source: "thrive", boardProduct: board.product };
  const rates = await sql.all<RateRow>("SELECT * FROM commission_rates WHERE agent_id = ?", [agentId]);
  const own = pickRate(rates, carrier, product);
  if (own && !own.is_example) return { ...base, percent: own.rate, source: "custom", boardProduct: null };
  if (board) return { ...base, percent: null, source: "none", boardProduct: board.product };
  if (own) return { ...base, percent: own.rate, source: "example", boardProduct: null };
  return { ...base, percent: null, source: "none", boardProduct: null };
}

/** Advance term for one carrier: the agent's per-carrier choice, a known carrier term, or the agent's default (Thrive standard 9 months). */
export async function advanceFor(sql: Sql, agentId: string, carrier: string, agentDefaultPercent?: number): Promise<AdvanceTerm> {
  const row = await sql.get<{ months: number }>("SELECT months FROM carrier_advance WHERE agent_id = ? AND carrier = ?", [agentId, carrier.trim()]);
  if (row && isAdvanceMonths(row.months)) return advanceTerm(row.months, "carrier");
  const known = carrierDefaultMonths(carrier);
  if (known != null) return advanceTerm(known, "standard");
  let percent = agentDefaultPercent;
  if (percent == null) percent = (await getCompSelection(sql, agentId)).advancePercent;
  const months = monthsFromPercent(percent);
  return advanceTerm(months, months === STANDARD_ADVANCE_MONTHS ? "standard" : "agent");
}

export async function setCarrierAdvance(sql: Sql, agentId: string, carrier: string, months: number | null, now: string) {
  const name = carrier.trim().slice(0, 80);
  if (!name) throw new HttpError("Choose a carrier.", 400);
  if (months == null) {
    await sql.run("DELETE FROM carrier_advance WHERE agent_id = ? AND carrier = ?", [agentId, name]);
  } else {
    if (!isAdvanceMonths(months)) throw new HttpError("Pick 12-month, 9-month, 6-month, or as-earned.", 400);
    await sql.run(
      `INSERT INTO carrier_advance (agent_id, carrier, months, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(agent_id, carrier) DO UPDATE SET months = excluded.months, updated_at = excluded.updated_at`,
      [agentId, name, Number(months), now],
    );
  }
  return advanceFor(sql, agentId, name);
}

export type Snapshot = {
  division: string | null;
  level: string | null;
  rate: number | null;
  compPercent: number | null;
  commission: number | null;
  advance: number | null;
  backend: number | null;
  source: string | null;
  boardProduct: string | null;
  at: string | null;
  advanceMonths: number | null;
  advanceLabel: string | null;
};

type SnapRow = {
  id: string;
  carrier: string;
  product: string;
  annual_premium: number | null;
  snap_division: string | null;
  snap_level: string | null;
  snap_rate: number | null;
  snap_comp_percent: number | null;
  snap_commission: number | null;
  snap_advance: number | null;
  snap_backend: number | null;
  snap_source: string | null;
  snap_board_product: string | null;
  snap_at: string | null;
  snap_advance_months: number | null;
};

const SNAP_COLUMNS = `id, carrier, product, annual_premium, snap_division, snap_level, snap_rate, snap_comp_percent, snap_commission, snap_advance, snap_backend, snap_source, snap_board_product, snap_at, snap_advance_months`;

function present(row: SnapRow): Snapshot {
  const months = row.snap_advance_months ?? (row.snap_commission ? monthsFromPercent(((row.snap_advance ?? 0) / row.snap_commission) * 100) : null);
  return {
    division: row.snap_division,
    level: row.snap_level,
    rate: row.snap_rate,
    compPercent: row.snap_comp_percent,
    commission: row.snap_commission,
    advance: row.snap_advance,
    backend: row.snap_backend,
    source: row.snap_source,
    boardProduct: row.snap_board_product,
    at: row.snap_at,
    advanceMonths: months,
    advanceLabel: months != null ? advanceLabel(months) : null,
  };
}

async function writeSnapshot(sql: Sql, dealId: string, snap: Snapshot) {
  await sql.run(
    `UPDATE policies SET snap_division = ?, snap_level = ?, snap_rate = ?, snap_comp_percent = ?, snap_commission = ?, snap_advance = ?, snap_backend = ?, snap_source = ?, snap_board_product = ?, snap_at = ?, snap_advance_months = ? WHERE id = ?`,
    [snap.division, snap.level, snap.rate, snap.compPercent, snap.commission, snap.advance, snap.backend, snap.source, snap.boardProduct, snap.at, snap.advanceMonths, dealId],
  );
}

async function buildSnapshot(sql: Sql, agentId: string, deal: SnapRow, now: string, atComp?: CompSelection, monthsOverride?: number | null): Promise<Snapshot> {
  const resolved = await resolveRate(sql, agentId, deal.carrier, deal.product, atComp);
  const ap = deal.annual_premium ?? 0;
  const commission = resolved.percent != null && ap > 0 ? commissionFromPercent(ap, resolved.percent) : null;
  const months = monthsOverride ?? resolved.advance.months;
  const split = commission != null ? splitByTerm(commission, months) : null;
  return {
    division: resolved.comp.division,
    level: resolved.comp.level,
    rate: resolved.percent,
    compPercent: null,
    commission,
    advance: split?.advance ?? null,
    backend: split?.backend ?? null,
    source: resolved.source,
    boardProduct: resolved.boardProduct,
    at: now,
    advanceMonths: months,
    advanceLabel: advanceLabel(months),
  };
}

/** Snapshot for a newly submitted deal, using the agent's current comp level. */
export async function snapshotNewDeal(sql: Sql, agentId: string, dealId: string, now: string): Promise<Snapshot | null> {
  const deal = await sql.get<SnapRow>(`SELECT ${SNAP_COLUMNS} FROM policies WHERE id = ? AND agent_id = ?`, [dealId, agentId]);
  if (!deal) return null;
  const snap = await buildSnapshot(sql, agentId, deal, now);
  await writeSnapshot(sql, dealId, snap);
  return snap;
}

/**
 * After a deal edit (premium, carrier, or product): recompute the amounts at the comp level the deal was
 * written at. The agent's current comp level is never used, unless the deal predates snapshots and its
 * carrier or product changed.
 */
export async function refreshDealSnapshot(sql: Sql, agentId: string, dealId: string, now: string, changedProduct: boolean): Promise<Snapshot | null> {
  const deal = await sql.get<SnapRow>(`SELECT ${SNAP_COLUMNS} FROM policies WHERE id = ? AND agent_id = ?`, [dealId, agentId]);
  if (!deal) return null;
  if (!deal.snap_at) return snapshotNewDeal(sql, agentId, dealId, now);
  if (deal.snap_source === "legacy") {
    if (changedProduct) return snapshotNewDeal(sql, agentId, dealId, now);
    const ap = deal.annual_premium ?? 0;
    const percent = deal.snap_rate;
    const comp = deal.snap_comp_percent;
    const commission = percent && comp && ap > 0 ? round2(ap * (percent / 100) * (comp / 100)) : null;
    const advancePercent = deal.snap_commission && deal.snap_advance != null && deal.snap_commission > 0 ? (deal.snap_advance / deal.snap_commission) * 100 : DEFAULT_ADVANCE_PERCENT;
    const split = commission != null ? splitAdvance(commission, advancePercent) : null;
    const snap: Snapshot = { ...present(deal), commission, advance: split?.advance ?? null, backend: split?.backend ?? null };
    await writeSnapshot(sql, dealId, snap);
    return snap;
  }
  const division = isThriveDivision(deal.snap_division) ? deal.snap_division : DEFAULT_COMP.division;
  const level = deal.snap_level && validLevel(division, deal.snap_level) ? deal.snap_level : DEFAULT_COMP.level;
  const frozenMonths = deal.snap_advance_months ?? (deal.snap_commission && deal.snap_advance != null && deal.snap_commission > 0 ? monthsFromPercent((deal.snap_advance / deal.snap_commission) * 100) : null);
  const snap = await buildSnapshot(sql, agentId, deal, deal.snap_at, { division, level }, frozenMonths);
  await writeSnapshot(sql, dealId, snap);
  return snap;
}

function nearestBrokerageLevel(legacy: number): string {
  const options = THRIVE_LEVELS.brokerage.map(Number);
  if (!legacy || legacy <= 0) return DEFAULT_COMP.level;
  let best = options[0]!;
  for (const option of options) if (Math.abs(option - legacy) < Math.abs(best - legacy)) best = option;
  return String(best);
}

/**
 * Deals that existed before snapshots get one now so later comp changes cannot move them.
 * The agent's old numeric comp level maps to the nearest Thrive brokerage level (and becomes their selected
 * level if they have not picked one). A deal is priced from the board at that level; when the board has
 * no rate for it, the old formula (AP x saved rate x comp level) is frozen instead.
 */
export async function freezeLegacyDeals(sql: Sql, now: string): Promise<number> {
  const flag = await sql.get("SELECT key FROM app_flags WHERE key = 'comp_snapshot_backfill'");
  if (flag) return 0;
  const deals = await sql.all<SnapRow & { agent_id: string }>(
    `SELECT ${SNAP_COLUMNS}, agent_id FROM policies WHERE pipeline_status != '' AND snap_at IS NULL`,
  );
  const agents = new Map<string, { comp: number; advance: number; rates: RateRow[]; level: string; division: "brokerage" | "loa" }>();
  let count = 0;
  for (const deal of deals) {
    if (!agents.has(deal.agent_id)) {
      const a = await sql.get<{ comp_level: number; advance_percent: number; comp_thrive_level: string; comp_division: string }>("SELECT comp_level, advance_percent, comp_thrive_level, comp_division FROM agents WHERE id = ?", [deal.agent_id]);
      const rates = await sql.all<RateRow>("SELECT * FROM commission_rates WHERE agent_id = ?", [deal.agent_id]);
      let level = a?.comp_thrive_level ?? "";
      let division: "brokerage" | "loa" = isThriveDivision(a?.comp_division) ? a!.comp_division as "brokerage" | "loa" : "brokerage";
      if (!level || !validLevel(division, level)) {
        level = nearestBrokerageLevel(Number(a?.comp_level ?? 0));
        division = "brokerage";
        await sql.run("UPDATE agents SET comp_division = 'brokerage', comp_thrive_level = ? WHERE id = ?", [level, deal.agent_id]);
      }
      agents.set(deal.agent_id, { comp: Number(a?.comp_level ?? 0), advance: a?.advance_percent && a.advance_percent > 0 ? a.advance_percent : DEFAULT_ADVANCE_PERCENT, rates, level, division });
    }
    const info = agents.get(deal.agent_id)!;
    const ap = deal.annual_premium ?? 0;
    const resolved = await resolveRate(sql, deal.agent_id, deal.carrier, deal.product, { division: info.division, level: info.level });
    if (resolved.percent != null && resolved.source !== "example" && ap > 0) {
      const commission = commissionFromPercent(ap, resolved.percent);
      const split = splitAdvance(commission, info.advance);
      await writeSnapshot(sql, deal.id, {
        division: info.division, level: info.level, rate: resolved.percent, compPercent: null, commission,
        advance: split.advance, backend: split.backend, source: resolved.source, boardProduct: resolved.boardProduct, at: now,
        advanceMonths: monthsFromPercent(info.advance), advanceLabel: null,
      });
      count += 1;
      continue;
    }
    const rate = pickRate(info.rates, deal.carrier, deal.product);
    let commission: number | null = null;
    if (rate && rate.rate > 0 && info.comp > 0 && ap > 0) commission = round2(ap * (rate.rate / 100) * (info.comp / 100));
    const split = commission != null ? splitAdvance(commission, info.advance) : null;
    await writeSnapshot(sql, deal.id, {
      division: null, level: null, rate: rate?.rate ?? null, compPercent: info.comp || null, commission,
      advance: split?.advance ?? null, backend: split?.backend ?? null, source: "legacy", boardProduct: null, at: now,
      advanceMonths: monthsFromPercent(info.advance), advanceLabel: null,
    });
    count += 1;
  }
  await sql.run("INSERT OR IGNORE INTO app_flags (key, value) VALUES ('comp_snapshot_backfill', ?)", [now]);
  return count;
}

export async function dealSnapshot(sql: Sql, agentId: string, dealId: string): Promise<Snapshot | null> {
  const row = await sql.get<SnapRow>(`SELECT ${SNAP_COLUMNS} FROM policies WHERE id = ? AND agent_id = ?`, [dealId, agentId]);
  return row && row.snap_at ? present(row) : null;
}

/**
 * Running commission totals from deal snapshots. Cancelled deals are left out.
 * advance = the advance share of every deal, remaining = the share still to come, expectedTotal = both.
 * paid = what has been marked received on the Payouts page.
 */
export async function commissionTotals(sql: Sql, agentId: string) {
  const rows = await sql.all<SnapRow & { pipeline_status: string }>(
    `SELECT ${SNAP_COLUMNS}, pipeline_status FROM policies WHERE agent_id = ? AND pipeline_status != ''`,
    [agentId],
  );
  const sum = { total: 0, advance: 0, backend: 0, deals: 0, missing: 0 };
  const terms = new Map<number, { months: number; label: string; deals: number; advance: number; remaining: number }>();
  for (const row of rows) {
    if (row.pipeline_status === "Cancelled" || row.pipeline_status === "Surrendered") continue;
    if (row.snap_commission == null) {
      sum.missing += 1;
      continue;
    }
    sum.deals += 1;
    sum.total += row.snap_commission;
    sum.advance += row.snap_advance ?? 0;
    sum.backend += row.snap_backend ?? 0;
    const months = present(row).advanceMonths ?? STANDARD_ADVANCE_MONTHS;
    const term = terms.get(months) ?? { months, label: advanceLabel(months), deals: 0, advance: 0, remaining: 0 };
    term.deals += 1;
    term.advance = round2(term.advance + (row.snap_advance ?? 0));
    term.remaining = round2(term.remaining + (row.snap_backend ?? 0));
    terms.set(months, term);
  }
  const paid = await sql.get<{ amount: number | null }>(
    `SELECT SUM(COALESCE(paid_amount, expected_amount)) AS amount FROM payouts x JOIN policies p ON p.id = x.policy_id
      WHERE x.agent_id = ? AND x.status = 'paid' AND p.pipeline_status NOT IN ('Cancelled', 'Surrendered')`,
    [agentId],
  );
  const { comp } = await getCompSelection(sql, agentId);
  return {
    expectedTotal: round2(sum.total),
    advance: round2(sum.advance),
    remaining: round2(sum.backend),
    paid: round2(paid?.amount ?? 0),
    deals: sum.deals,
    missingRate: sum.missing,
    compLabel: compLabel(comp),
    terms: [...terms.values()].sort((a, b) => b.months - a.months),
  };
}

export async function leadRateForCarrier(sql: Sql, agentId: string, carrier: string) {
  const { comp } = await getCompSelection(sql, agentId);
  return thriveLeadRate(comp, carrier);
}

/** Snapshots for every deal this agent has, keyed by policy id. */
export async function snapshotMap(sql: Sql, agentId: string): Promise<Map<string, Snapshot>> {
  const rows = await sql.all<SnapRow>(`SELECT ${SNAP_COLUMNS} FROM policies WHERE agent_id = ? AND snap_at IS NOT NULL`, [agentId]);
  return new Map(rows.map((row) => [row.id, present(row)]));
}

export async function compOverview(sql: Sql, agentId: string) {
  const selected = await getCompSelection(sql, agentId);
  return {
    division: selected.comp.division,
    level: selected.comp.level,
    label: compLabel(selected.comp),
    advancePercent: selected.advancePercent,
    options: THRIVE_LEVELS,
    totals: await commissionTotals(sql, agentId),
  };
}
