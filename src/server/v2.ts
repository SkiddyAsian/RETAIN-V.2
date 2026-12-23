import { computeKpis, isAtRisk } from "../domain/book";
import {
  active,
  badgesFor,
  levelFor,
  mondayOf,
  pace,
  personalBests,
  streakFor,
  sumDays,
  weeklyChallenges,
  xpFor,
  type DayActivity,
} from "../domain/game";
import { commissionFromPercent } from "../domain/thrive";
import { splitByTerm } from "../domain/advance";
import { commissionTotals, dealSnapshot, resolveRate, snapshotMap, snapshotNewDeal } from "./comp";
import { DEFAULT_ADVANCE_PERCENT, DEFAULT_ISSUE_DAYS, DEFAULT_PAY_LAG_DAYS, payoutState, pickRate, projectCommission, round2, type Projection } from "../domain/payout";
import { dailySeries, isProductionPeriod, isSubmittedDeal, lastDayOfMonth, productionRange, summarizeProduction, type ProductionPeriod } from "../domain/production";
import { isHatTrick } from "../domain/game";
import { effectivePersonalPremium, effectiveTeamPremium, personalPremiumMinimum, MIN_PERSONAL_AP_MONTH } from "../domain/goals";
import { hatTrickDaysByAgent } from "./hatTrick";
import { chargebackImpact, customValuesFor, listCustomFields, listRetention } from "./v3";
import { addDays, premiumOf } from "../domain/values";
import { descendantTeamIds, downline } from "./agency";
import { requireManagerPortal } from "./loa";
import { MOOD_WORDS, daysInMonthOf, helpReason, heroSentence, moodOf, moodRank, todayList, topDog } from "../domain/agencyHq";
import { retentionSummary } from "../domain/retention";
import { HttpError } from "./repo";
import { getMembership } from "./teams";
import type { Sql } from "./sql";

export const GOAL_METRICS = ["premium", "policies", "dials", "contacts", "appointments", "presentations", "closes"] as const;
export type GoalMetric = (typeof GOAL_METRICS)[number];
export const GOAL_PERIODS = ["week", "month"] as const;
export type GoalPeriod = (typeof GOAL_PERIODS)[number];

type RateRow = { id: string; agent_id: string; carrier: string; product: string; rate: number; issue_days: number; pay_lag_days: number; is_example: number; updated_at: string };
type DealRow = {
  id: string;
  agent_id: string;
  client_name: string;
  phone: string;
  carrier: string;
  product: string;
  policy_number: string;
  status: string;
  potential_lapse: number;
  pipeline_status: string;
  sold_date: string | null;
  effective_date: string | null;
  annual_premium: number | null;
  monthly_premium: number | null;
  approved_at: string | null;
  issue_paid_at: string | null;
  created_at: string;
  sms_consent: number;
  sms_opted_out: number;
};
type PayoutRow = {
  id: string;
  agent_id: string;
  policy_id: string;
  kind: "advance" | "backend";
  installment: number;
  expected_date: string;
  expected_amount: number;
  status: string;
  paid_at: string | null;
  paid_amount: number | null;
  charged_back?: number;
};
type AgentComp = { id: string; name: string; email: string; comp_level: number; advance_percent: number; advance_months: number; monthly_goal: number };

const DEAL_COLUMNS = `id, agent_id, client_name, phone, carrier, product, policy_number, status, potential_lapse, pipeline_status, sold_date,
  effective_date, annual_premium, monthly_premium, approved_at, issue_paid_at, created_at, sms_consent, sms_opted_out`;

export function localToday(now = new Date(), timeZone = "America/New_York"): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  return parts.slice(0, 10);
}

function soldDay(row: { sold_date: string | null; created_at: string }): string {
  return (row.sold_date || row.created_at).slice(0, 10);
}

function inside(day: string, from: string, to: string): boolean {
  return day >= from && day <= to;
}

export function periodRange(period: GoalPeriod, today: string): { from: string; to: string } {
  if (period === "week") {
    const from = mondayOf(today);
    return { from, to: addDays(from, 6) };
  }
  const from = `${today.slice(0, 7)}-01`;
  const [year, month] = today.split("-").map(Number);
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { from, to: `${today.slice(0, 7)}-${String(last).padStart(2, "0")}` };
}

async function agentComp(sql: Sql, agentId: string): Promise<AgentComp> {
  const row = await sql.get<AgentComp>(
    "SELECT id, name, email, comp_level, advance_percent, advance_months, monthly_goal FROM agents WHERE id = ?",
    [agentId],
  );
  if (!row) throw new HttpError("Account not found.", 404);
  return row;
}

// ---------- Commission rates ----------

export async function listRates(sql: Sql, agentId: string) {
  const rows = await sql.all<RateRow>("SELECT * FROM commission_rates WHERE agent_id = ? ORDER BY carrier, product", [agentId]);
  return rows.map(presentRate);
}

function presentRate(row: RateRow) {
  return {
    id: row.id,
    carrier: row.carrier,
    product: row.product,
    rate: row.rate,
    issueDays: row.issue_days,
    payLagDays: row.pay_lag_days,
    example: Boolean(row.is_example),
  };
}

export async function saveRate(
  sql: Sql,
  agentId: string,
  input: { carrier: string; product?: string; rate: number; issueDays?: number | null; payLagDays?: number | null },
  now: string,
) {
  const carrier = input.carrier.trim();
  const product = (input.product ?? "").trim();
  if (!carrier) throw new HttpError("Pick a carrier.", 400);
  if (!Number.isFinite(input.rate) || input.rate <= 0 || input.rate > 200) throw new HttpError("Enter a rate between 1 and 200 percent of annual premium.", 400);
  const issueDays = wholeDays(input.issueDays, DEFAULT_ISSUE_DAYS);
  const payLag = wholeDays(input.payLagDays, DEFAULT_PAY_LAG_DAYS);
  const existing = await sql.get<{ id: string }>("SELECT id FROM commission_rates WHERE agent_id = ? AND carrier = ? AND product = ?", [agentId, carrier, product]);
  if (existing) {
    await sql.run(
      "UPDATE commission_rates SET rate = ?, issue_days = ?, pay_lag_days = ?, is_example = 0, updated_at = ? WHERE id = ?",
      [input.rate, issueDays, payLag, now, existing.id],
    );
  } else {
    await sql.run(
      `INSERT INTO commission_rates (id, agent_id, carrier, product, rate, issue_days, pay_lag_days, is_example, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      [crypto.randomUUID(), agentId, carrier, product, input.rate, issueDays, payLag, now, now],
    );
  }
  await resyncCarrier(sql, agentId, carrier, now);
  return listRates(sql, agentId);
}

export async function deleteRate(sql: Sql, agentId: string, id: string, now: string) {
  const row = await sql.get<RateRow>("SELECT * FROM commission_rates WHERE agent_id = ? AND id = ?", [agentId, id]);
  if (!row) throw new HttpError("Rate not found.", 404);
  await sql.run("DELETE FROM commission_rates WHERE id = ?", [id]);
  await resyncCarrier(sql, agentId, row.carrier, now);
  return listRates(sql, agentId);
}

function wholeDays(value: number | null | undefined, fallback: number): number {
  if (value == null || !Number.isFinite(value)) return fallback;
  if (value < 0 || value > 365) throw new HttpError("Days must be between 0 and 365.", 400);
  return Math.floor(value);
}

async function resyncCarrier(sql: Sql, agentId: string, carrier: string, now: string) {
  const deals = await sql.all<{ id: string }>(
    "SELECT id FROM policies WHERE agent_id = ? AND lower(carrier) = lower(?) AND pipeline_status != ''",
    [agentId, carrier],
  );
  for (const deal of deals) await syncPayouts(sql, agentId, deal.id, now);
}

// ---------- Projection and payouts ----------

export type ProjectionPreview = Projection & {
  rateExample?: boolean;
  thrive?: {
    compLabel: string;
    division: string;
    level: string;
    percent: number | null;
    source: string;
    boardProduct: string | null;
    commission: number | null;
    advance: number | null;
    remaining: number | null;
    advanceMonths: number;
    advancePercent: number;
    advanceLabel: string;
    advanceDetail: string;
    advanceSource: string;
  };
};

export async function previewProjection(
  sql: Sql,
  agentId: string,
  input: { carrier: string; product: string; annualPremium: number | null; soldDate: string; effectiveDate?: string | null },
): Promise<ProjectionPreview> {
  const agent = await agentComp(sql, agentId);
  const rates = await sql.all<RateRow>("SELECT * FROM commission_rates WHERE agent_id = ?", [agentId]);
  const timing = pickRate(rates, input.carrier, input.product);
  const resolved = await resolveRate(sql, agentId, input.carrier, input.product);
  const ap = input.annualPremium;
  const commission = resolved.percent != null && ap != null && Number.isFinite(ap) && ap > 0 ? commissionFromPercent(ap, resolved.percent) : null;
  const split = commission != null ? splitByTerm(commission, resolved.advance.months) : null;
  const thrive = {
    compLabel: resolved.compLabel,
    division: resolved.comp.division,
    level: resolved.comp.level,
    percent: resolved.percent,
    source: resolved.source,
    boardProduct: resolved.boardProduct,
    commission,
    advance: split?.advance ?? null,
    remaining: split?.backend ?? null,
    advanceMonths: resolved.advance.months,
    advancePercent: resolved.advance.percent,
    advanceLabel: resolved.advance.label,
    advanceDetail: resolved.advance.detail,
    advanceSource: resolved.advance.source,
  };
  const timingInput = timing ? { rate: timing.rate, issueDays: timing.issue_days, payLagDays: timing.pay_lag_days } : null;
  if (ap == null || !Number.isFinite(ap) || ap <= 0) {
    return { ...projectCommission({ annualPremium: ap, soldDate: input.soldDate, compLevel: 0, advancePercent: agent.advance_percent, rate: null }), thrive };
  }
  if (resolved.percent == null || !split || commission == null) {
    return {
      ready: false,
      reason: "no_rate",
      message: `No ${resolved.compLabel} rate is listed for this carrier and product. Add your own rate under Payouts, Rates, or pick a listed product.`,
      thrive,
    };
  }
  const projection = projectCommission({
    annualPremium: ap,
    soldDate: input.soldDate,
    effectiveDate: input.effectiveDate,
    compLevel: 0,
    advancePercent: resolved.advancePercent,
    advanceMonths: resolved.advance.months,
    rate: timingInput,
    fixed: { commission, advance: split.advance, backend: split.backend, rate: resolved.percent },
  });
  return { ...projection, rateExample: resolved.source === "example", thrive };
}

async function projectionForDeal(rates: RateRow[], deal: DealRow, snap: { commission: number | null; advance: number | null; backend: number | null; rate: number | null; advanceMonths?: number | null }): Promise<Projection> {
  const timing = pickRate(rates, deal.carrier, deal.product);
  const timingInput = timing ? { rate: timing.rate, issueDays: timing.issue_days, payLagDays: timing.pay_lag_days } : null;
  const fixed = snap.commission != null && snap.advance != null && snap.backend != null
    ? { commission: snap.commission, advance: snap.advance, backend: snap.backend, rate: snap.rate }
    : null;
  if (!fixed) {
    return deal.annual_premium && deal.annual_premium > 0
      ? { ready: false, reason: "no_rate", message: "No commission rate is listed for this carrier and product. Add your own rate under Payouts, Rates." }
      : { ready: false, reason: "no_premium", message: "Add the annual premium to see your projected pay." };
  }
  return projectCommission({
    annualPremium: deal.annual_premium,
    soldDate: soldDay(deal),
    effectiveDate: deal.effective_date,
    issuePaidAt: deal.issue_paid_at,
    compLevel: 0,
    advanceMonths: snap.advanceMonths ?? null,
    rate: timingInput,
    fixed,
  });
}

export async function syncPayouts(sql: Sql, agentId: string, policyId: string, now: string): Promise<Projection | null> {
  const deal = await sql.get<DealRow>(`SELECT ${DEAL_COLUMNS} FROM policies WHERE agent_id = ? AND id = ?`, [agentId, policyId]);
  if (!deal) return null;
  const existing = await sql.all<PayoutRow>("SELECT * FROM payouts WHERE agent_id = ? AND policy_id = ?", [agentId, policyId]);
  const paidKeys = new Set(existing.filter((row) => row.status === "paid").map((row) => `${row.kind}:${row.installment}`));
  const prior = new Map(existing.map((row) => [`${row.kind}:${row.installment}`, row]));
  await sql.run("DELETE FROM payouts WHERE agent_id = ? AND policy_id = ? AND status != 'paid'", [agentId, policyId]);
  if (deal.pipeline_status === "Cancelled" || deal.pipeline_status === "Surrendered") return null;
  const rates = await sql.all<RateRow>("SELECT * FROM commission_rates WHERE agent_id = ?", [agentId]);
  let snapRow = await dealSnapshot(sql, agentId, policyId);
  if (!snapRow) snapRow = await snapshotNewDeal(sql, agentId, policyId, now);
  const projection = await projectionForDeal(rates, deal, {
    commission: snapRow?.commission ?? null,
    advance: snapRow?.advance ?? null,
    backend: snapRow?.backend ?? null,
    rate: snapRow?.rate ?? null,
    advanceMonths: snapRow?.advanceMonths ?? null,
  });
  if (!projection.ready) return projection;
  for (const line of projection.lines) {
    if (paidKeys.has(`${line.kind}:${line.installment}`)) continue;
    const previous = prior.get(`${line.kind}:${line.installment}`);
    await sql.run(
      `INSERT INTO payouts (id, agent_id, policy_id, kind, installment, expected_date, expected_amount, status, paid_at, paid_amount, created_at, updated_at, charged_back)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'expected', NULL, NULL, ?, ?, ?)`,
      [previous?.id ?? crypto.randomUUID(), agentId, policyId, line.kind, line.installment, line.expectedDate, line.amount, now, now, previous?.charged_back ? 1 : 0],
    );
  }
  return projection;
}

export async function ensurePayouts(sql: Sql, agentId: string, now: string) {
  const missing = await sql.all<{ id: string }>(
    `SELECT p.id FROM policies p WHERE p.agent_id = ? AND p.pipeline_status IN ('Underwriting', 'Approved', 'Issue Paid')
       AND NOT EXISTS (SELECT 1 FROM payouts x WHERE x.policy_id = p.id)`,
    [agentId],
  );
  for (const row of missing) await syncPayouts(sql, agentId, row.id, now);
}

export async function payoutBoard(sql: Sql, agentId: string, month: string, today: string, now: string) {
  await ensurePayouts(sql, agentId, now);
  const rows = await sql.all<PayoutRow & { client_name: string; carrier: string; product: string; pipeline_status: string; charged_back: number }>(
    `SELECT x.*, p.client_name, p.carrier, p.product, p.pipeline_status FROM payouts x JOIN policies p ON p.id = x.policy_id
     WHERE x.agent_id = ? ORDER BY x.expected_date ASC`,
    [agentId],
  );
  const items = rows.map((row) => ({
    id: row.id,
    policyId: row.policy_id,
    clientName: row.client_name,
    carrier: row.carrier,
    product: row.product,
    pipeline: row.pipeline_status,
    kind: row.kind,
    installment: row.installment,
    expectedDate: row.expected_date,
    expectedAmount: row.expected_amount,
    paidAt: row.paid_at,
    paidAmount: row.paid_amount,
    chargedBack: Boolean(row.charged_back),
    state: payoutState({ expectedDate: row.expected_date, paidAt: row.paid_at, status: row.status }, today),
  }));
  const monthKey = /^\d{4}-\d{2}$/.test(month) ? month : today.slice(0, 7);
  const inMonth = items.filter((item) => item.expectedDate.startsWith(monthKey));
  const days: Record<string, { expected: number; paid: number; late: number; count: number }> = {};
  for (const item of inMonth) {
    const day = (days[item.expectedDate] ??= { expected: 0, paid: 0, late: 0, count: 0 });
    day.count += 1;
    day.expected = round2(day.expected + item.expectedAmount);
    if (item.state === "paid") day.paid = round2(day.paid + (item.paidAmount ?? item.expectedAmount));
    if (item.state === "late") day.late = round2(day.late + item.expectedAmount);
  }
  const sumOf = (list: typeof items, pick: (item: (typeof items)[number]) => number) => round2(list.reduce((total, item) => total + pick(item), 0));
  const late = items.filter((item) => item.state === "late");
  const upcoming = items.filter((item) => item.state === "upcoming");
  const paid = items.filter((item) => item.state === "paid");
  const year = today.slice(0, 4);
  const taken = await chargebackImpact(sql, agentId, today);
  const paidYtdAmount = sumOf(paid.filter((item) => (item.paidAt ?? "").startsWith(year)), (item) => item.paidAmount ?? item.expectedAmount);
  return {
    month: monthKey,
    days,
    items: inMonth,
    late,
    next: upcoming.slice(0, 8),
    totals: {
      monthExpected: sumOf(inMonth, (item) => item.expectedAmount),
      monthPaid: sumOf(inMonth.filter((item) => item.state === "paid"), (item) => item.paidAmount ?? item.expectedAmount),
      lateAmount: sumOf(late, (item) => item.expectedAmount),
      lateCount: late.length,
      next30: sumOf(upcoming.filter((item) => item.expectedDate <= addDays(today, 30)), (item) => item.expectedAmount),
      pipeline: sumOf(upcoming, (item) => item.expectedAmount),
      paidYtd: paidYtdAmount,
      chargebackMonth: taken.month,
      chargebackYtd: taken.ytd,
      netPaidYtd: round2(paidYtdAmount - taken.ytd),
      expectedYtd: sumOf(items.filter((item) => item.expectedDate.startsWith(year) && item.expectedDate <= today), (item) => item.expectedAmount),
    },
  };
}

export async function markPayout(sql: Sql, agentId: string, id: string, input: { paid: boolean; amount?: number | null; paidOn?: string | null }, now: string) {
  const row = await sql.get<PayoutRow>("SELECT * FROM payouts WHERE agent_id = ? AND id = ?", [agentId, id]);
  if (!row) throw new HttpError("Payout not found.", 404);
  if (input.paid) {
    const amount = input.amount != null && Number.isFinite(input.amount) && input.amount >= 0 ? input.amount : row.expected_amount;
    const paidOn = input.paidOn && /^\d{4}-\d{2}-\d{2}$/.test(input.paidOn) ? input.paidOn : now.slice(0, 10);
    await sql.run("UPDATE payouts SET status = 'paid', paid_at = ?, paid_amount = ?, updated_at = ? WHERE id = ?", [paidOn, amount, now, id]);
  } else {
    await sql.run("UPDATE payouts SET status = 'expected', paid_at = NULL, paid_amount = NULL, updated_at = ? WHERE id = ?", [now, id]);
  }
  return { ok: true };
}

// ---------- Activity, metrics, game ----------

async function dealsFor(sql: Sql, ids: string[]): Promise<DealRow[]> {
  if (!ids.length) return [];
  return sql.all<DealRow>(`SELECT ${DEAL_COLUMNS} FROM policies WHERE agent_id IN (${ids.map(() => "?").join(",")})`, ids);
}

type KpiRow = { agent_id: string; day: string; dials: number; answers: number; presentations: number; appointments: number; lead_spend: number; deposits: number };

async function kpisFor(sql: Sql, ids: string[], from: string): Promise<KpiRow[]> {
  if (!ids.length) return [];
  return sql.all<KpiRow>(
    `SELECT agent_id, day, dials, answers, presentations, appointments, lead_spend, deposits FROM daily_kpis
     WHERE agent_id IN (${ids.map(() => "?").join(",")}) AND day >= ?`,
    [...ids, from],
  );
}

function activityMap(agentId: string, deals: DealRow[], kpis: KpiRow[]): Map<string, DayActivity> {
  const map = new Map<string, DayActivity>();
  const get = (day: string) => {
    let item = map.get(day);
    if (!item) {
      item = { day, dials: 0, contacts: 0, appointments: 0, presentations: 0, deals: 0, issuePaid: 0, premium: 0 };
      map.set(day, item);
    }
    return item;
  };
  for (const row of kpis) {
    if (row.agent_id !== agentId) continue;
    const item = get(row.day);
    item.dials += row.dials || 0;
    item.contacts += row.answers || 0;
    item.appointments += row.appointments || 0;
    item.presentations += row.presentations || 0;
  }
  for (const deal of deals) {
    if (deal.agent_id !== agentId || !deal.pipeline_status) continue;
    if (deal.pipeline_status !== "Cancelled" && deal.pipeline_status !== "Surrendered") {
      const item = get(soldDay(deal));
      item.deals += 1;
      item.premium += premiumOf(deal.annual_premium);
    }
    if (deal.issue_paid_at && deal.pipeline_status === "Issue Paid") get(deal.issue_paid_at.slice(0, 10)).issuePaid += 1;
  }
  return map;
}

function totalsIn(days: DayActivity[], from: string, to: string) {
  return sumDays(days.filter((day) => inside(day.day, from, to)));
}

export function gameFrom(days: DayActivity[], today: string, extras: { goalHit: boolean; issuePaidTotal: number; dealsTotal: number }) {
  const map = new Map(days.map((day) => [day.day, day]));
  const xp = days.reduce((total, day) => total + xpFor(day), 0);
  const level = levelFor(xp);
  const streak = streakFor(map, today);
  const week = periodRange("week", today);
  const month = periodRange("month", today);
  const weekTotals = totalsIn(days, week.from, week.to);
  const monthTotals = totalsIn(days, month.from, month.to);
  const challenges = weeklyChallenges(weekTotals);
  const badges = badgesFor({
    days,
    totals: {
      deals: extras.dealsTotal,
      issuePaid: extras.issuePaidTotal,
      premiumYtd: totalsIn(days, `${today.slice(0, 4)}-01-01`, today).premium,
      presentationsMonth: monthTotals.presentations,
      closesMonth: monthTotals.deals,
    },
    bestStreak: streak.best,
    goalHit: extras.goalHit,
  });
  const weekXp = days.filter((day) => inside(day.day, week.from, week.to)).reduce((total, day) => total + xpFor(day), 0);
  const todayXp = xpFor(map.get(today) ?? { dials: 0, contacts: 0, appointments: 0, presentations: 0, deals: 0, issuePaid: 0, premium: 0 });
  return { xp, weekXp, todayXp, level, streak, challenges, badges, bests: personalBests(days), activeToday: active(map.get(today)) };
}

export function metricsFrom(input: {
  days: DayActivity[];
  deals: DealRow[];
  kpis: KpiRow[];
  from: string;
  to: string;
  book: { status: string; potentialLapse: boolean }[];
  projectedCommission: number;
  chargeback: { amount: number; count: number; level: "low" | "medium" | "high"; policies: { id: string; clientName: string; amount: number }[] };
}) {
  const totals = totalsIn(input.days, input.from, input.to);
  const spend = input.kpis.filter((row) => inside(row.day, input.from, input.to)).reduce((total, row) => total + (row.lead_spend || 0), 0);
  const submitted = input.deals.filter((deal) => deal.pipeline_status && inside(soldDay(deal), input.from, input.to));
  const issuePaid = submitted.filter((deal) => deal.pipeline_status === "Issue Paid").length;
  const kpis = computeKpis(input.book);
  return {
    dials: totals.dials,
    contacts: totals.contacts,
    appointments: totals.appointments,
    presentations: totals.presentations,
    closes: totals.deals,
    premium: round2(totals.premium),
    closeRate: totals.presentations ? totals.deals / totals.presentations : null,
    contactRate: totals.dials ? totals.contacts / totals.dials : null,
    leadSpend: round2(spend),
    cpa: totals.deals && spend ? round2(spend / totals.deals) : null,
    roi: spend ? (input.projectedCommission - spend) / spend : null,
    persistency: kpis.persistency,
    placementRate: submitted.length ? issuePaid / submitted.length : null,
    avgPremium: totals.deals ? round2(totals.premium / totals.deals) : null,
    chargebackRisk: input.chargeback,
  };
}

async function chargebackRisk(sql: Sql, agentId: string, deals: DealRow[], today: string, advanceMonths: number) {
  const risky = deals.filter(
    (deal) =>
      deal.agent_id === agentId &&
      deal.issue_paid_at &&
      deal.issue_paid_at.slice(0, 10) >= addDays(today, -Math.max(1, advanceMonths) * 30) &&
      (isAtRisk(deal.status, Boolean(deal.potential_lapse)) || deal.status === "Lapse pending" || deal.pipeline_status === "Cancelled" || deal.pipeline_status === "Surrendered"),
  );
  if (!risky.length) return { amount: 0, count: 0, level: "low" as const, policies: [] as { id: string; clientName: string; amount: number }[] };
  const rows = await sql.all<{ policy_id: string; expected_amount: number; paid_amount: number | null }>(
    `SELECT policy_id, expected_amount, paid_amount FROM payouts WHERE agent_id = ? AND kind = 'advance' AND policy_id IN (${risky.map(() => "?").join(",")})`,
    [agentId, ...risky.map((deal) => deal.id)],
  );
  const policies = risky.map((deal) => {
    const amount = rows.filter((row) => row.policy_id === deal.id).reduce((total, row) => total + (row.paid_amount ?? row.expected_amount), 0);
    return { id: deal.id, clientName: deal.client_name, amount: round2(amount) };
  });
  const amount = round2(policies.reduce((total, item) => total + item.amount, 0));
  return { amount, count: risky.length, level: amount >= 1500 || risky.length >= 3 ? ("high" as const) : ("medium" as const), policies };
}

// ---------- Goals ----------

type GoalRow = { id: string; owner_id: string; scope: "me" | "team"; metric: GoalMetric; period: GoalPeriod; target: number };

function metricValue(totals: ReturnType<typeof sumDays>, metric: GoalMetric): number {
  if (metric === "premium") return round2(totals.premium);
  if (metric === "policies" || metric === "closes") return totals.deals;
  if (metric === "contacts") return totals.contacts;
  return totals[metric];
}

export async function saveGoal(
  sql: Sql,
  actorId: string,
  input: { scope: string; metric: string; period: string; target: number },
  now: string,
  options: { platformOwner?: boolean } = {},
) {
  if (!GOAL_METRICS.includes(input.metric as GoalMetric)) throw new HttpError("Pick a goal metric.", 400);
  if (!GOAL_PERIODS.includes(input.period as GoalPeriod)) throw new HttpError("Pick week or month.", 400);
  if (!Number.isFinite(input.target) || input.target < 0) throw new HttpError("Enter a goal of 0 or more.", 400);
  let ownerId = actorId;
  const scope = input.scope === "team" ? "team" : "me";
  if (scope === "me" && input.metric === "premium" && input.target < personalPremiumMinimum(input.period)) {
    throw new HttpError(input.period === "week" ? "Personal weekly premium goal must be at least $7,500." : "Personal monthly premium goal must be at least $30,000.", 400);
  }
  if (scope === "team") {
    const member = await getMembership(sql, actorId);
    if (!member || (member.role !== "manager" && !options.platformOwner)) throw new HttpError("Only a manager can set team goals.", 403);
    if (input.metric === "premium" && input.period === "month" && input.target < MIN_PERSONAL_AP_MONTH) {
      throw new HttpError("Team monthly premium goal must be at least $30,000.", 400);
    }
    ownerId = member.team_id;
  }
  const existing = await sql.get<{ id: string }>("SELECT id FROM goals WHERE owner_id = ? AND scope = ? AND metric = ? AND period = ?", [ownerId, scope, input.metric, input.period]);
  if (existing) {
    await sql.run("UPDATE goals SET target = ?, set_by = ?, updated_at = ? WHERE id = ?", [input.target, actorId, now, existing.id]);
  } else {
    await sql.run(
      "INSERT INTO goals (id, owner_id, scope, metric, period, target, set_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [crypto.randomUUID(), ownerId, scope, input.metric, input.period, input.target, actorId, now, now],
    );
  }
  if (scope === "me" && input.metric === "premium" && input.period === "month") {
    await sql.run("UPDATE agents SET monthly_goal = ?, updated_at = ? WHERE id = ?", [input.target, now, actorId]);
  }
  return { ok: true };
}

async function teamPeopleIds(sql: Sql, teamId: string): Promise<string[]> {
  const ids = await descendantTeamIds(sql, teamId);
  const rows = await sql.all<{ agent_id: string }>(`SELECT agent_id FROM team_members WHERE team_id IN (${ids.map(() => "?").join(",")})`, ids);
  return [...new Set(rows.map((row) => row.agent_id))];
}

async function rootTeamId(sql: Sql, teamId: string): Promise<string> {
  let current = teamId;
  for (let guard = 0; guard < 20; guard += 1) {
    const row = await sql.get<{ parent_team_id: string | null }>("SELECT parent_team_id FROM teams WHERE id = ?", [current]);
    if (!row?.parent_team_id) return current;
    current = row.parent_team_id;
  }
  return current;
}

const METRIC_ORDER = ["premium", "policies", "closes", "appointments", "presentations", "dials", "contacts"];
export function sortGoals<T extends { metric: string; period: string }>(goals: T[]): T[] {
  return [...goals].sort((a, b) => METRIC_ORDER.indexOf(a.metric) - METRIC_ORDER.indexOf(b.metric) || (a.period === b.period ? 0 : a.period === "month" ? -1 : 1));
}

function goalView(goal: { id: string; scope: string; metric: GoalMetric; period: GoalPeriod; target: number }, days: DayActivity[], today: string) {
  const range = periodRange(goal.period, today);
  const actual = metricValue(totalsIn(days, range.from, range.to), goal.metric);
  return { ...goal, actual, from: range.from, to: range.to, pace: pace({ actual, target: goal.target, start: range.from, end: range.to, today }) };
}

// ---------- Home, arena, progress ----------

async function personSnapshot(sql: Sql, agentId: string, today: string, now: string) {
  const agent = await agentComp(sql, agentId);
  const deals = await dealsFor(sql, [agentId]);
  const kpis = await kpisFor(sql, [agentId], addDays(today, -400));
  const map = activityMap(agentId, deals, kpis);
  const days = [...map.values()].sort((a, b) => a.day.localeCompare(b.day));
  const goals = await sql.all<GoalRow>("SELECT * FROM goals WHERE owner_id = ? AND scope = 'me'", [agentId]);
  const premiumMonth = goals.find((goal) => goal.metric === "premium" && goal.period === "month");
  const mine = goals.map((goal) => goalView(goal.metric === "premium" ? { ...goal, target: effectivePersonalPremium(goal.target, goal.period) } : goal, days, today));
  if (!premiumMonth) {
    mine.unshift(goalView({ id: "monthly-goal", scope: "me", metric: "premium", period: "month", target: effectivePersonalPremium(agent.monthly_goal, "month") }, days, today));
  }
  const goalHit = mine.some((goal) => goal.metric === "premium" && goal.period === "month" && goal.target > 0 && goal.actual >= goal.target);
  const dealRows = deals.filter((deal) => deal.pipeline_status);
  const game = gameFrom(days, today, {
    goalHit,
    issuePaidTotal: dealRows.filter((deal) => deal.pipeline_status === "Issue Paid").length,
    dealsTotal: dealRows.filter((deal) => deal.pipeline_status !== "Cancelled" && deal.pipeline_status !== "Surrendered").length,
  });
  await ensurePayouts(sql, agentId, now);
  const month = periodRange("month", today);
  const projected = await sql.get<{ total: number | null }>(
    `SELECT SUM(x.expected_amount) AS total FROM payouts x JOIN policies p ON p.id = x.policy_id
     WHERE x.agent_id = ? AND COALESCE(p.sold_date, substr(p.created_at, 1, 10)) BETWEEN ? AND ?`,
    [agentId, month.from, month.to],
  );
  const chargeback = await chargebackRisk(sql, agentId, deals, today, agent.advance_months || 9);
  const book = deals.map((deal) => ({ status: deal.status, potentialLapse: Boolean(deal.potential_lapse) }));
  const metrics = metricsFrom({ days, deals, kpis, from: month.from, to: month.to, book, projectedCommission: projected?.total ?? 0, chargeback });
  const weeks = [] as { week: string; premium: number; dials: number; deals: number; xp: number }[];
  for (let back = 7; back >= 0; back -= 1) {
    const from = addDays(mondayOf(today), -7 * back);
    const slice = days.filter((day) => inside(day.day, from, addDays(from, 6)));
    const totals = sumDays(slice);
    weeks.push({ week: from, premium: round2(totals.premium), dials: totals.dials, deals: totals.deals, xp: slice.reduce((total, day) => total + xpFor(day), 0) });
  }
  const lastActive = [...days].reverse().find((day) => active(day))?.day ?? null;
  return { agent, deals, days, goals: sortGoals(mine), game, metrics, weeks, lastActive };
}

export async function homeData(sql: Sql, agentId: string, today: string, now: string, platformOwner = false) {
  const me = await personSnapshot(sql, agentId, today, now);
  const payouts = await payoutBoard(sql, agentId, today.slice(0, 7), today, now);
  const member = await getMembership(sql, agentId);
  let team = null as null | {
    name: string;
    role: string;
    goals: ReturnType<typeof goalView>[];
    roster: { id: string; name: string; premium: number; deals: number; goal: number; percent: number; streak: number; level: number }[];
  };
  const managerPortal = platformOwner || member?.role === "manager" || (await downline(sql, agentId)).some((person) => person.id !== agentId);
  if (member && managerPortal) {
    const peopleIds = await teamPeopleIds(sql, member.team_id);
    const deals = await dealsFor(sql, peopleIds);
    const kpis = await kpisFor(sql, peopleIds, addDays(today, -40));
    const all: DayActivity[] = [];
    const roster = [];
    const month = periodRange("month", today);
    const people = await sql.all<{ id: string; name: string; monthly_goal: number }>(
      `SELECT id, name, monthly_goal FROM agents WHERE id IN (${peopleIds.map(() => "?").join(",")})`,
      peopleIds,
    );
    for (const person of people) {
      const map = activityMap(person.id, deals, kpis);
      const days = [...map.values()];
      all.push(...days);
      const totals = totalsIn(days, month.from, month.to);
      roster.push({
        id: person.id,
        name: person.name,
        premium: round2(totals.premium),
        deals: totals.deals,
        goal: effectivePersonalPremium(person.monthly_goal, "month"),
        percent: totals.premium / effectivePersonalPremium(person.monthly_goal, "month"),
        streak: streakFor(map, today).current,
        level: 0,
      });
    }
    const teamGoals = await sql.all<GoalRow>("SELECT * FROM goals WHERE owner_id = ? AND scope = 'team'", [member.team_id]);
    const merged = mergeDays(all);
    const goals = teamGoals.map((goal) => goalView(goal.metric === "premium" && goal.period === "month" ? { ...goal, target: effectiveTeamPremium(goal.target) || goal.target } : goal, merged, today));
    if (!goals.some((goal) => goal.metric === "premium" && goal.period === "month")) {
      const sumGoals = people.reduce((total, person) => total + effectivePersonalPremium(person.monthly_goal, "month"), 0);
      if (sumGoals > 0) goals.unshift(goalView({ id: "team-sum", scope: "team", metric: "premium", period: "month", target: sumGoals }, merged, today));
    }
    roster.sort((a, b) => b.premium - a.premium);
    team = { name: member.team.name, role: member.role, goals: sortGoals(goals), roster: member.role === "manager" ? roster : roster.slice(0, 5) };
  }
  const approvedStale = me.deals
    .filter((deal) => deal.pipeline_status === "Approved" && deal.approved_at && deal.approved_at.slice(0, 10) <= addDays(today, -15))
    .map((deal) => ({ id: deal.id, clientName: deal.client_name, carrier: deal.carrier, approvedAt: deal.approved_at }));
  const atRisk = me.deals.filter((deal) => isAtRisk(deal.status, Boolean(deal.potential_lapse))).length;
  const todayKpi = await sql.get<{ dials: number; answers: number; presentations: number; appointments: number; lead_spend: number; deposits: number }>(
    "SELECT dials, answers, presentations, appointments, lead_spend, deposits FROM daily_kpis WHERE agent_id = ? AND day = ?",
    [agentId, today],
  );
  const retention = await listRetention(sql, agentId);
  const chargebacks = await chargebackImpact(sql, agentId, today);
  const productionDeals = me.deals
    .filter((deal) => deal.pipeline_status)
    .map((deal) => ({
      id: deal.id,
      clientName: deal.client_name,
      carrier: deal.carrier,
      product: deal.product,
      policyNumber: deal.policy_number,
      pipeline: deal.pipeline_status,
      soldDate: soldDay(deal),
      annualPremium: deal.annual_premium,
      monthlyPremium: deal.monthly_premium,
    }));
  const lite = (period: ProductionPeriod) => {
    const item = summarizeProduction(productionDeals, today, period);
    return { label: item.label, totalAp: item.totalAp, dealsInPeriod: item.dealsInPeriod, avgMonthlyPremium: item.avgMonthlyPremium };
  };
  const goalOf = (metric: string) => {
    const goal = me.goals.find((item) => item.metric === metric && item.period === "month");
    return goal && goal.target > 0 ? { target: goal.target, actual: goal.actual } : null;
  };
  const prevMonthEnd = addDays(`${today.slice(0, 7)}-01`, -1);
  return {
    today,
    todayKpi: {
      dials: todayKpi?.dials ?? 0,
      answers: todayKpi?.answers ?? 0,
      presentations: todayKpi?.presentations ?? 0,
      appointments: todayKpi?.appointments ?? 0,
      leadSpend: todayKpi?.lead_spend ?? 0,
      deposits: todayKpi?.deposits ?? 0,
    },
    agent: { id: me.agent.id, name: me.agent.name, compLevel: me.agent.comp_level, advancePercent: me.agent.advance_percent ?? DEFAULT_ADVANCE_PERCENT },
    goals: me.goals,
    metrics: me.metrics,
    game: me.game,
    weeks: me.weeks,
    payouts: { next: payouts.next.slice(0, 4), totals: payouts.totals, late: payouts.late.slice(0, 4) },
    team,
    nudges: { approvedStale, atRisk, lateCount: payouts.totals.lateCount },
    todayWork: {
      atRisk,
      underwriting: me.deals.filter((deal) => deal.pipeline_status === "Underwriting").length,
      followUpsDue: retentionSummary(retention, today).due,
      chargebacksThisMonth: chargebacks.monthCount,
      chargebackRisk: me.metrics.chargebackRisk,
      approvedStale: approvedStale.length,
      latePayouts: payouts.totals.lateCount,
    },
    production: {
      month: lite("month"),
      ytd: lite("ytd"),
      compare: {
        prevMonth: (() => {
          const item = summarizeProduction(productionDeals, prevMonthEnd, "month");
          return { label: item.label, totalAp: item.totalAp, dealsInPeriod: item.dealsInPeriod, avgMonthlyPremium: item.avgMonthlyPremium };
        })(),
        priorYtd: (() => {
          const item = summarizeProduction(productionDeals, `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`, "ytd");
          return { label: item.label, totalAp: item.totalAp, dealsInPeriod: item.dealsInPeriod, avgMonthlyPremium: item.avgMonthlyPremium };
        })(),
      },
      goals: { premiumMonth: goalOf("premium"), policiesMonth: goalOf("policies") },
    },
    rates: (await listRates(sql, agentId)).length,
    commission: await commissionTotals(sql, agentId),
  };
}

function mergeDays(days: DayActivity[]): DayActivity[] {
  const map = new Map<string, DayActivity>();
  for (const day of days) {
    const item = map.get(day.day) ?? { day: day.day, dials: 0, contacts: 0, appointments: 0, presentations: 0, deals: 0, issuePaid: 0, premium: 0 };
    item.dials += day.dials;
    item.contacts += day.contacts;
    item.appointments += day.appointments;
    item.presentations += day.presentations;
    item.deals += day.deals;
    item.issuePaid += day.issuePaid;
    item.premium += day.premium;
    map.set(day.day, item);
  }
  return [...map.values()];
}

export async function arena(sql: Sql, agentId: string, today: string, now: string) {
  const me = await personSnapshot(sql, agentId, today, now);
  const member = await getMembership(sql, agentId);
  const peopleIds = member ? await teamPeopleIds(sql, await rootTeamId(sql, member.team_id)) : [agentId];
  const deals = await dealsFor(sql, peopleIds);
  const kpis = await kpisFor(sql, peopleIds, addDays(today, -400));
  const people = await sql.all<{ id: string; name: string }>(`SELECT id, name FROM agents WHERE id IN (${peopleIds.map(() => "?").join(",")})`, peopleIds);
  const memberships = await sql.all<{ agent_id: string; team_id: string; name: string }>(
    `SELECT m.agent_id, m.team_id, t.name FROM team_members m JOIN teams t ON t.id = m.team_id WHERE m.agent_id IN (${peopleIds.map(() => "?").join(",")})`,
    peopleIds,
  );
  const week = periodRange("week", today);
  const month = periodRange("month", today);
  const individuals = people.map((person) => {
    const days = [...activityMap(person.id, deals, kpis).values()];
    const xp = days.reduce((total, day) => total + xpFor(day), 0);
    const weekDays = days.filter((day) => inside(day.day, week.from, week.to));
    const monthTotals = totalsIn(days, month.from, month.to);
    const map = new Map(days.map((day) => [day.day, day]));
    return {
      id: person.id,
      name: person.name,
      you: person.id === agentId,
      level: levelFor(xp).level,
      rank: levelFor(xp).rank,
      weekXp: weekDays.reduce((total, day) => total + xpFor(day), 0),
      weekPremium: round2(sumDays(weekDays).premium),
      monthPremium: round2(monthTotals.premium),
      monthDeals: monthTotals.deals,
      streak: streakFor(map, today).current,
      team: memberships.find((row) => row.agent_id === person.id)?.name ?? "",
    };
  });
  const teams = new Map<string, { name: string; monthPremium: number; weekXp: number; members: number }>();
  for (const person of individuals) {
    const key = person.team || "Independent";
    const item = teams.get(key) ?? { name: key, monthPremium: 0, weekXp: 0, members: 0 };
    item.monthPremium = round2(item.monthPremium + person.monthPremium);
    item.weekXp += person.weekXp;
    item.members += 1;
    teams.set(key, item);
  }
  return {
    me: { name: me.agent.name, ...me.game },
    boards: {
      weekXp: [...individuals].sort((a, b) => b.weekXp - a.weekXp),
      monthPremium: [...individuals].sort((a, b) => b.monthPremium - a.monthPremium),
      streak: [...individuals].sort((a, b) => b.streak - a.streak),
      teams: [...teams.values()].sort((a, b) => b.monthPremium - a.monthPremium),
    },
  };
}

export async function canView(sql: Sql, actorId: string, targetId: string, platformOwner: boolean): Promise<boolean> {
  if (actorId === targetId || platformOwner) return true;
  const people = await downline(sql, actorId);
  return people.some((person) => person.id === targetId);
}

export async function progressFor(sql: Sql, actorId: string, targetId: string, today: string, now: string, platformOwner: boolean) {
  if (!(await canView(sql, actorId, targetId, platformOwner))) throw new HttpError("You can only view your own downline.", 403);
  const snap = await personSnapshot(sql, targetId, today, now);
  const payouts = await payoutBoard(sql, targetId, today.slice(0, 7), today, now);
  const member = await getMembership(sql, targetId);
  const actorMember = await getMembership(sql, actorId);
  return {
    agent: {
      id: snap.agent.id,
      name: snap.agent.name,
      email: snap.agent.email,
      compLevel: snap.agent.comp_level,
      advancePercent: snap.agent.advance_percent,
      team: member?.team.name ?? "",
      role: member?.role ?? "agent",
    },
    canEditComp: platformOwner || (actorId !== targetId && actorMember?.role === "manager"),
    goals: snap.goals,
    metrics: snap.metrics,
    game: snap.game,
    weeks: snap.weeks,
    lastActive: snap.lastActive,
    payouts: payouts.totals,
    pipeline: {
      underwriting: snap.deals.filter((deal) => deal.pipeline_status === "Underwriting").length,
      approved: snap.deals.filter((deal) => deal.pipeline_status === "Approved").length,
      issuePaid: snap.deals.filter((deal) => deal.pipeline_status === "Issue Paid").length,
      cancelled: snap.deals.filter((deal) => deal.pipeline_status === "Cancelled").length,
      surrendered: snap.deals.filter((deal) => deal.pipeline_status === "Surrendered").length,
    },
  };
}

type FeedDeal = { id: string; soldDate: string; clientName: string; carrier: string; annualPremium: number | null; pipeline: string; agentId?: string };

function scoreboardFeed(deals: FeedDeal[], names?: Map<string, string>) {
  return deals
    .filter((deal) => isSubmittedDeal(deal.pipeline))
    .sort((a, b) => b.soldDate.localeCompare(a.soldDate) || a.clientName.localeCompare(b.clientName))
    .slice(0, 40)
    .map((deal) => ({
      id: deal.id,
      soldDate: deal.soldDate,
      clientName: deal.clientName,
      agentName: deal.agentId ? names?.get(deal.agentId) ?? null : null,
      carrier: deal.carrier,
      ap: deal.annualPremium ?? 0,
    }));
}

export async function productionFor(
  sql: Sql,
  actorId: string,
  targetId: string,
  period: string,
  today: string,
  now: string,
  platformOwner: boolean,
) {
  if (!(await canView(sql, actorId, targetId, platformOwner))) throw new HttpError("You can only view your own downline.", 403);
  if (!isProductionPeriod(period)) throw new HttpError("Pick this month, year to date, or all time.", 400);
  const snap = await personSnapshot(sql, targetId, today, now);
  const member = await getMembership(sql, targetId);
  const deals = snap.deals
    .filter((deal) => deal.pipeline_status)
    .map((deal) => ({
      id: deal.id,
      clientName: deal.client_name,
      carrier: deal.carrier,
      product: deal.product,
      policyNumber: deal.policy_number,
      pipeline: deal.pipeline_status,
      soldDate: soldDay(deal),
      annualPremium: deal.annual_premium,
      monthlyPremium: deal.monthly_premium,
    }));
  const summary = summarizeProduction(deals, today, period as ProductionPeriod);
  const monthSummary = summarizeProduction(deals, today, "month");
  const prevMonthEnd = addDays(`${today.slice(0, 7)}-01`, -1);
  const prevMonth = summarizeProduction(deals, prevMonthEnd, "month");
  const priorYtd = summarizeProduction(deals, `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`, "ytd");
  const lite = (item: typeof summary) => ({ label: item.label, totalAp: item.totalAp, dealsInPeriod: item.dealsInPeriod, avgMonthlyPremium: item.avgMonthlyPremium });
  const inRange = deals.filter((deal) => deal.soldDate <= summary.to && (!summary.from || deal.soldDate >= summary.from));
  const goalOf = (metric: string) => {
    const goal = snap.goals.find((item) => item.metric === metric && item.period === "month");
    return goal && goal.target > 0 ? { target: goal.target, actual: goal.actual } : null;
  };
  const fields = await listCustomFields(sql, targetId);
  const values = fields.length ? await customValuesFor(sql, targetId, inRange.map((deal) => deal.id)) : {};
  const mine = actorId === targetId;
  const snaps = mine ? await snapshotMap(sql, targetId) : new Map();
  return {
    today,
    you: actorId === targetId,
    agent: {
      id: snap.agent.id,
      name: snap.agent.name,
      team: member?.team.name ?? "",
      role: member?.role ?? "agent",
    },
    summary,
    month: monthSummary,
    dailyAll: dailySeries(deals, null, today, today),
    compare: { prevMonth: lite(prevMonth), priorYtd: lite(priorYtd), monthEnd: lastDayOfMonth(today) },
    goals: { premiumMonth: goalOf("premium"), policiesMonth: goalOf("policies") },
    bests: snap.game.bests,
    deals: mine ? inRange.map((deal) => ({ ...deal, snapshot: snaps.get(deal.id) ?? null })) : inRange,
    feed: scoreboardFeed(inRange),
    commission: mine ? await commissionTotals(sql, targetId) : null,
    customFields: fields,
    customValues: values,
    chargebacks: await chargebackImpact(sql, targetId, today),
    game: {
      level: snap.game.level.level,
      rank: snap.game.level.rank,
      xp: snap.game.xp,
      xpFloor: snap.game.level.floor,
      xpNext: snap.game.level.next,
      levelProgress: snap.game.level.progress,
      streak: snap.game.streak.current,
      bestStreak: snap.game.streak.best,
    },
  };
}

/** Home running Total AP. Personal matches the Production page. Team uses the same downline as Agency HQ. */
export async function homeProduction(sql: Sql, actorId: string, scope: string, period: string, today: string, now: string, platformOwner: boolean) {
  if (!isProductionPeriod(period)) throw new HttpError("Pick this month, year to date, or all time.", 400);
  if (scope === "team") {
    await requireManagerPortal(sql, actorId, platformOwner);
    const people = await downline(sql, actorId);
    const rows = await dealsFor(sql, people.map((person) => person.id));
    const deals = rows.filter((deal) => deal.pipeline_status).map((deal) => ({
      id: deal.id,
      agentId: deal.agent_id,
      clientName: deal.client_name,
      carrier: deal.carrier,
      product: deal.product,
      policyNumber: deal.policy_number,
      pipeline: deal.pipeline_status,
      soldDate: soldDay(deal),
      annualPremium: deal.annual_premium,
      monthlyPremium: deal.monthly_premium,
    }));
    const summary = summarizeProduction(deals, today, period);
    const month = summarizeProduction(deals, today, "month");
    const prevMonthEnd = addDays(`${today.slice(0, 7)}-01`, -1);
    const prevMonth = summarizeProduction(deals, prevMonthEnd, "month");
    const priorYtd = summarizeProduction(deals, `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`, "ytd");
    const lite = (item: typeof summary) => ({ label: item.label, totalAp: item.totalAp, dealsInPeriod: item.dealsInPeriod, avgMonthlyPremium: item.avgMonthlyPremium });
    const member = await getMembership(sql, actorId);
    const teamGoal = member
      ? await sql.get<{ target: number }>("SELECT target FROM goals WHERE owner_id = ? AND scope = 'team' AND metric = 'premium' AND period = 'month'", [member.team_id])
      : null;
    const summed = people.reduce((total, person) => total + effectivePersonalPremium(person.monthly_goal, "month"), 0);
    const goalTarget = teamGoal && teamGoal.target > 0 ? effectiveTeamPremium(teamGoal.target) : summed;
    const range = productionRange(period, today);
    const hatDays = await hatTrickDaysByAgent(sql, people.map((person) => person.id));
    const breakdown = [];
    let chargeMonth = 0;
    let chargeCount = 0;
    let chargeYtd = 0;
    let chargeAll = 0;
    for (const person of people) {
      const own = deals.filter((deal) => deal.agentId === person.id);
      const personSummary = summarizeProduction(own, today, period);
      const hits = (hatDays.get(person.id) ?? []).filter((day) => isHatTrick(day.deals) && day.day <= today && (!range.from || day.day >= range.from)).length;
      const impact = await chargebackImpact(sql, person.id, today);
      chargeMonth += impact.month;
      chargeCount += impact.monthCount;
      chargeYtd += impact.ytd;
      chargeAll += impact.allTime;
      breakdown.push({
        id: person.id,
        name: person.name,
        ap: personSummary.totalAp,
        deals: personSummary.dealsInPeriod,
        hatTricks: hits,
        chargebacks: impact.monthCount,
        goal: effectivePersonalPremium(person.monthly_goal, "month"),
        goalPct: summarizeProduction(own, today, "month").totalAp / effectivePersonalPremium(person.monthly_goal, "month"),
      });
    }
    return {
      scope: "team" as const,
      period,
      today,
      label: summary.label,
      totalAp: summary.totalAp,
      dealsInPeriod: summary.dealsInPeriod,
      missingPremium: summary.missingPremium,
      dailyAll: dailySeries(deals, null, today, today),
      goal: period === "month" && goalTarget > 0 ? goalTarget : null,
      people: people.length,
      summary,
      month,
      compare: { prevMonth: lite(prevMonth), priorYtd: lite(priorYtd), monthEnd: lastDayOfMonth(today) },
      goals: { premiumMonth: goalTarget > 0 ? { target: goalTarget, actual: month.totalAp } : null },
      chargebacks: { month: chargeMonth, monthCount: chargeCount, ytd: chargeYtd, allTime: chargeAll },
      breakdown,
      monthAp: month.totalAp,
      goalTarget: goalTarget > 0 ? goalTarget : null,
      feed: scoreboardFeed(
        deals.filter((deal) => deal.soldDate <= summary.to && (!summary.from || deal.soldDate >= summary.from)),
        new Map(people.map((person) => [person.id, person.name])),
      ),
    };
  }
  const mine = await productionFor(sql, actorId, actorId, period, today, now, platformOwner);
  return {
    scope: "personal" as const,
    period,
    today,
    label: mine.summary.label,
    totalAp: mine.summary.totalAp,
    dealsInPeriod: mine.summary.dealsInPeriod,
    missingPremium: mine.summary.missingPremium,
    dailyAll: mine.dailyAll,
    goal: period === "month" ? mine.goals.premiumMonth?.target ?? null : null,
    people: 1,
    feed: mine.feed,
    monthAp: mine.month.totalAp,
    goalTarget: mine.goals.premiumMonth?.target ?? null,
    chargebacks: mine.chargebacks,
  };
}

export async function teamProgress(sql: Sql, actorId: string, today: string, now: string) {
  const people = await downline(sql, actorId);
  const rows = [];
  for (const person of people) {
    const snap = await personSnapshot(sql, person.id, today, now);
    const goal = snap.goals.find((item) => item.metric === "premium" && item.period === "month");
    rows.push({
      id: person.id,
      name: person.name,
      role: person.role,
      you: person.id === actorId,
      compLevel: snap.agent.comp_level,
      level: snap.game.level.level,
      rank: snap.game.level.rank,
      streak: snap.game.streak.current,
      monthPremium: snap.metrics.premium,
      monthDeals: snap.metrics.closes,
      closeRate: snap.metrics.closeRate,
      goal: goal?.target ?? 0,
      goalPercent: goal && goal.target > 0 ? goal.actual / goal.target : 0,
      pace: goal?.pace.status ?? "unset",
      lastActive: snap.lastActive,
      chargebackRisk: snap.metrics.chargebackRisk.level,
      weekDeals: snap.days.filter((day) => inside(day.day, addDays(today, -6), today)).reduce((total, day) => total + day.deals, 0),
    });
  }
  rows.sort((a, b) => b.monthPremium - a.monthPremium);
  return { rows };
}

/** Everything the simplified Agency HQ page shows: my month, my team, and a short to-do list. */
export async function agencyHq(sql: Sql, actorId: string, today: string, now: string) {
  const [home, team, retention, impact] = await Promise.all([
    homeData(sql, actorId, today, now),
    teamProgress(sql, actorId, today, now),
    listRetention(sql, actorId),
    chargebackImpact(sql, actorId, today),
  ]);
  const dayOfMonth = Number(today.slice(8, 10));
  const daysInMonth = daysInMonthOf(today);
  const monthGoal = home.goals.find((goal) => goal.metric === "premium" && goal.period === "month");
  const goal = monthGoal?.target ?? 0;
  const premium = home.metrics.premium;
  const eightWeeks = home.weeks.reduce((sum, week) => ({ premium: sum.premium + week.premium, deals: sum.deals + week.deals }), { premium: 0, deals: 0 });
  const typicalDeal = home.metrics.closes > 0 ? premium / home.metrics.closes : eightWeeks.deals > 0 ? eightWeeks.premium / eightWeeks.deals : 0;
  const hero = heroSentence({ goal, premium, typicalDeal, monthDeals: home.metrics.closes, daysLeft: daysInMonth - dayOfMonth });
  const meRow = team.rows.find((row) => row.you);
  const meMood = moodOf({ goal, premium, monthDeals: home.metrics.closes, weekDeals: meRow?.weekDeals ?? 0, dayOfMonth, daysInMonth, neverActive: false });
  const people = team.rows
    .filter((row) => !row.you)
    .map((row) => {
      const mood = moodOf({ goal: row.goal, premium: row.monthPremium, monthDeals: row.monthDeals, weekDeals: row.weekDeals, dayOfMonth, daysInMonth, neverActive: !row.lastActive });
      const lastActiveDays = row.lastActive ? Math.max(0, Math.round((Date.parse(today) - Date.parse(row.lastActive.slice(0, 10))) / 86400000)) : null;
      return {
        id: row.id,
        name: row.name,
        role: row.role,
        mood,
        moodWord: MOOD_WORDS[mood],
        percent: row.goal > 0 ? Math.min(1, row.monthPremium / row.goal) : 0,
        hasGoal: row.goal > 0,
        premium: row.monthPremium,
        monthDeals: row.monthDeals,
        weekDeals: row.weekDeals,
        streak: row.streak,
        lastActive: row.lastActive,
        lastActiveDays,
        helpReason: mood === "help" ? helpReason({ weekDeals: row.weekDeals, monthDeals: row.monthDeals, lastActiveDays }) : null,
      };
    })
    // Best to worst: most sold this month first, ties go to the happier status.
    .sort((a, b) => b.premium - a.premium || moodRank(a.mood) - moodRank(b.mood));
  const top = topDog(people);
  const groupGoal = team.rows.reduce((sum, row) => sum + row.goal, 0);
  const groupPremium = team.rows.reduce((sum, row) => sum + row.monthPremium, 0);
  const idle = people.filter((person) => person.weekDeals === 0 && person.mood === "help").sort((a, b) => a.premium - b.premium).map((person) => person.name.split(" ")[0]);
  const todos = todayList({
    followUpsDue: retentionSummary(retention, today).due,
    chargebacksThisMonth: impact.monthCount,
    idleAgents: idle,
    atRiskPolicies: home.nudges.atRisk,
    approvedStale: home.nudges.approvedStale.length,
    latePayouts: home.nudges.lateCount,
  });
  return {
    today,
    me: {
      name: home.agent.name,
      firstName: home.agent.name.split(" ")[0],
      mood: meMood,
      moodWord: MOOD_WORDS[meMood],
      percent: hero.percent,
      hasGoal: goal > 0,
      sentence: hero.sentence,
      dealsToGo: hero.dealsToGo,
      premium,
      goal,
      monthDeals: home.metrics.closes,
      streak: home.game.streak.current,
      level: home.game.level.level,
      rank: home.game.level.rank,
    },
    group: { percent: groupGoal > 0 ? Math.min(1, groupPremium / groupGoal) : 0, hasGoal: groupGoal > 0, premium: groupPremium, size: team.rows.length },
    hasTeam: people.length > 0,
    people,
    top: top ? { id: top.id, name: top.name, premium: top.premium, monthDeals: top.monthDeals, streak: top.streak } : null,
    needHelp: people.filter((person) => person.mood === "help").map((person) => ({ id: person.id, name: person.name, reason: person.helpReason })),
    todos,
  };
}

export async function updateComp(
  sql: Sql,
  actorId: string,
  targetId: string,
  input: { compLevel?: number; advancePercent?: number },
  now: string,
  platformOwner: boolean,
) {
  const actorMember = await getMembership(sql, actorId);
  const allowed = platformOwner || (actorId !== targetId && actorMember?.role === "manager" && (await canView(sql, actorId, targetId, false)));
  if (!allowed) throw new HttpError("Only the owner or this agent's manager can change comp.", 403);
  const agent = await agentComp(sql, targetId);
  const comp = input.compLevel == null ? agent.comp_level : input.compLevel;
  const advance = input.advancePercent == null ? agent.advance_percent : input.advancePercent;
  if (!Number.isFinite(comp) || comp < 0 || comp > 200) throw new HttpError("Comp level must be between 0 and 200 percent.", 400);
  if (!Number.isFinite(advance) || advance < 0 || advance > 100) throw new HttpError("Advance must be between 0 and 100 percent.", 400);
  await sql.run("UPDATE agents SET comp_level = ?, advance_percent = ?, updated_at = ? WHERE id = ?", [comp, advance, now, targetId]);
  const deals = await sql.all<{ id: string }>("SELECT id FROM policies WHERE agent_id = ? AND pipeline_status != ''", [targetId]);
  for (const deal of deals) await syncPayouts(sql, targetId, deal.id, now);
  return { ok: true, compLevel: comp, advancePercent: advance };
}

export async function updateOwnAdvance(sql: Sql, agentId: string, advancePercent: number, now: string) {
  if (!Number.isFinite(advancePercent) || advancePercent < 0 || advancePercent > 100) throw new HttpError("Advance must be between 0 and 100 percent.", 400);
  await sql.run("UPDATE agents SET advance_percent = ?, updated_at = ? WHERE id = ?", [advancePercent, now, agentId]);
  const deals = await sql.all<{ id: string }>("SELECT id FROM policies WHERE agent_id = ? AND pipeline_status != ''", [agentId]);
  for (const deal of deals) await syncPayouts(sql, agentId, deal.id, now);
  return { ok: true };
}

export async function celebration(sql: Sql, agentId: string, policyId: string, before: { xp: number; level: number; badges: string[] }, today: string, now: string) {
  const projection = await syncPayouts(sql, agentId, policyId, now);
  const snap = await personSnapshot(sql, agentId, today, now);
  const earned = snap.game.badges.filter((badge) => badge.earned && !before.badges.includes(badge.id));
  return {
    projection,
    xpGained: Math.max(0, snap.game.xp - before.xp),
    level: snap.game.level,
    leveledUp: snap.game.level.level > before.level,
    newBadges: earned,
    streak: snap.game.streak,
    monthPremium: snap.metrics.premium,
  };
}

export async function gameBefore(sql: Sql, agentId: string, today: string, now: string) {
  const snap = await personSnapshot(sql, agentId, today, now);
  return { xp: snap.game.xp, level: snap.game.level.level, badges: snap.game.badges.filter((badge) => badge.earned).map((badge) => badge.id) };
}

export async function coachSnapshot(sql: Sql, agentId: string, today: string, now: string) {
  const snap = await personSnapshot(sql, agentId, today, now);
  const payouts = await payoutBoard(sql, agentId, today.slice(0, 7), today, now);
  return { snap, payouts };
}

// ---------- Leaderboard ----------

export const LEADERBOARD_PERIODS = ["today", "week", "month", "ytd"] as const;
export type LeaderboardPeriod = (typeof LEADERBOARD_PERIODS)[number];

/** Current range and the matching earlier range used to show rank movement. */
export function leaderboardRanges(period: LeaderboardPeriod, today: string) {
  if (period === "today") return { cur: { from: today, to: today }, prev: { from: addDays(today, -1), to: addDays(today, -1) }, label: "Today", prevLabel: "yesterday" };
  if (period === "week") {
    const from = mondayOf(today);
    const elapsed = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
    const prevFrom = addDays(from, -7);
    return { cur: { from, to: today }, prev: { from: prevFrom, to: addDays(prevFrom, elapsed) }, label: "This week", prevLabel: "last week" };
  }
  if (period === "month") {
    const from = `${today.slice(0, 7)}-01`;
    const dayNo = Number(today.slice(8, 10));
    const prevFrom = `${addDays(from, -1).slice(0, 7)}-01`;
    const prevLast = addDays(from, -1);
    const prevTo = `${prevLast.slice(0, 7)}-${String(Math.min(dayNo, Number(prevLast.slice(8, 10)))).padStart(2, "0")}`;
    return { cur: { from, to: today }, prev: { from: prevFrom, to: prevTo }, label: "This month", prevLabel: "last month" };
  }
  const year = Number(today.slice(0, 4));
  return { cur: { from: `${year}-01-01`, to: today }, prev: { from: `${year - 1}-01-01`, to: `${year - 1}${today.slice(4)}` }, label: "Year to date", prevLabel: "last year" };
}

export type LeaderRow = { key: string; name: string; premium: number; deals: number };

/** Orders by AP, then deals, then name. Movement is previous rank minus current rank; null when there is no earlier AP to compare. */
export function rankWithMovement<T extends LeaderRow>(current: T[], previous: LeaderRow[]) {
  const order = <R extends LeaderRow>(list: R[]) => [...list].sort((a, b) => b.premium - a.premium || b.deals - a.deals || a.name.localeCompare(b.name));
  const ranked = order(current);
  const prevRank = new Map(order(previous).map((row, index) => [row.key, index + 1]));
  const hadActivity = previous.some((row) => row.premium > 0 || row.deals > 0);
  return ranked.map((row, index) => {
    const before = prevRank.get(row.key);
    const wasActive = previous.find((item) => item.key === row.key);
    return { ...row, rank: index + 1, movement: hadActivity && before != null ? before - (index + 1) : null, isNew: hadActivity && !(wasActive && (wasActive.premium > 0 || wasActive.deals > 0)) && (row.premium > 0 || row.deals > 0) };
  });
}

export async function leaderboard(sql: Sql, agentId: string, period: string, scope: string, today: string, now: string) {
  if (!(LEADERBOARD_PERIODS as readonly string[]).includes(period)) throw new HttpError("Pick today, this week, this month, or year to date.", 400);
  if (scope !== "individual" && scope !== "team") throw new HttpError("Pick individual or team.", 400);
  const ranges = leaderboardRanges(period as LeaderboardPeriod, today);
  const member = await getMembership(sql, agentId);
  const peopleIds = member ? await teamPeopleIds(sql, await rootTeamId(sql, member.team_id)) : [agentId];
  const deals = await dealsFor(sql, peopleIds);
  const kpis = await kpisFor(sql, peopleIds, addDays(today, -400));
  const people = await sql.all<{ id: string; name: string }>(`SELECT id, name FROM agents WHERE id IN (${peopleIds.map(() => "?").join(",")})`, peopleIds);
  const memberships = await sql.all<{ agent_id: string; name: string }>(
    `SELECT m.agent_id, t.name FROM team_members m JOIN teams t ON t.id = m.team_id WHERE m.agent_id IN (${peopleIds.map(() => "?").join(",")})`,
    peopleIds,
  );
  const stats = people.map((person) => {
    const map = activityMap(person.id, deals, kpis);
    const days = [...map.values()];
    const cur = totalsIn(days, ranges.cur.from, ranges.cur.to);
    const prev = totalsIn(days, ranges.prev.from, ranges.prev.to);
    const xp = days.reduce((total, day) => total + xpFor(day), 0);
    const withPremium = deals.filter((deal) => deal.agent_id === person.id && deal.pipeline_status && deal.pipeline_status !== "Cancelled" && deal.pipeline_status !== "Surrendered" && inside(soldDay(deal), ranges.cur.from, ranges.cur.to) && premiumOf(deal.annual_premium) > 0).length;
    return {
      id: person.id,
      name: person.name,
      team: memberships.find((row) => row.agent_id === person.id)?.name ?? "Independent",
      cur: { premium: round2(cur.premium), deals: cur.deals, priced: withPremium },
      prev: { premium: round2(prev.premium), deals: prev.deals },
      streak: streakFor(new Map(days.map((day) => [day.day, day])), today).current,
      level: levelFor(xp).level,
      rankName: levelFor(xp).rank,
    };
  });
  type Entry = LeaderRow & { id: string; team: string; members: number; streak: number; level: number; rankName: string; priced: number; you: boolean };
  let current: Entry[];
  let previous: LeaderRow[];
  if (scope === "individual") {
    current = stats.map((row) => ({ key: row.id, id: row.id, name: row.name, team: row.team, members: 1, premium: row.cur.premium, deals: row.cur.deals, priced: row.cur.priced, streak: row.streak, level: row.level, rankName: row.rankName, you: row.id === agentId }));
    previous = stats.map((row) => ({ key: row.id, name: row.name, premium: row.prev.premium, deals: row.prev.deals }));
  } else {
    const groups = new Map<string, typeof stats>();
    for (const row of stats) groups.set(row.team, [...(groups.get(row.team) ?? []), row]);
    const myTeam = stats.find((row) => row.id === agentId)?.team;
    current = [...groups.entries()].map(([name, list]) => ({
      key: name,
      id: name,
      name,
      team: name,
      members: list.length,
      premium: round2(list.reduce((sum, row) => sum + row.cur.premium, 0)),
      deals: list.reduce((sum, row) => sum + row.cur.deals, 0),
      priced: list.reduce((sum, row) => sum + row.cur.priced, 0),
      streak: Math.max(0, ...list.map((row) => row.streak)),
      level: Math.max(...list.map((row) => row.level)),
      rankName: "",
      you: name === myTeam,
    }));
    previous = [...groups.entries()].map(([name, list]) => ({ key: name, name, premium: round2(list.reduce((sum, row) => sum + row.prev.premium, 0)), deals: list.reduce((sum, row) => sum + row.prev.deals, 0) }));
  }
  const rows = rankWithMovement(current, previous).map((row) => ({ ...row, avgPremium: row.priced ? round2(row.premium / row.priced) : null }));
  return { period, scope, label: ranges.label, prevLabel: ranges.prevLabel, from: ranges.cur.from, to: ranges.cur.to, today, rows, now };
}
