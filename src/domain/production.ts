import { withoutLeadSource } from "./disposition";
import { isLostPipeline } from "./pipeline";
import { hasPremium } from "./values";

export const PRODUCTION_PERIODS = ["month", "ytd", "all"] as const;
export type ProductionPeriod = (typeof PRODUCTION_PERIODS)[number];

export type ProductionDealInput = {
  id: string;
  clientName: string;
  carrier: string;
  product: string;
  policyNumber: string;
  pipeline: string;
  soldDate: string;
  annualPremium: number | null;
  monthlyPremium: number | null;
};

export function isProductionPeriod(value: string): value is ProductionPeriod {
  return (PRODUCTION_PERIODS as readonly string[]).includes(value);
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function lastDayOfMonth(iso: string): string {
  const [year, month] = iso.slice(0, 7).split("-").map(Number);
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${iso.slice(0, 7)}-${String(last).padStart(2, "0")}`;
}

export function monthKey(iso: string): string {
  return iso.slice(0, 7);
}

export function monthLabel(iso: string): string {
  const [year, month] = iso.slice(0, 10).split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(year, month - 1, 1)),
  );
}

export function shortMonth(iso: string): string {
  const [year, month] = iso.slice(0, 10).split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1, 1)));
}

export function productionRange(period: ProductionPeriod, today: string): { from: string | null; to: string; label: string } {
  const year = today.slice(0, 4);
  if (period === "month") return { from: `${today.slice(0, 7)}-01`, to: lastDayOfMonth(today), label: monthLabel(today) };
  if (period === "ytd") return { from: `${year}-01-01`, to: today, label: `${year} year to date` };
  return { from: null, to: today, label: "All time" };
}

export function inProductionRange(day: string, from: string | null, to: string): boolean {
  if (from && day < from) return false;
  return day <= to;
}

export function isSubmittedDeal(pipeline: string): boolean {
  return Boolean(pipeline) && !isLostPipeline(pipeline);
}

export function monthlyPremiumOf(annualPremium: number | null | undefined, monthlyPremium: number | null | undefined): number | null {
  if (hasPremium(monthlyPremium)) return round2(monthlyPremium);
  if (hasPremium(annualPremium)) return round2(annualPremium / 12);
  return null;
}

function shiftMonth(key: string, delta: number): string {
  const [year, month] = key.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1 + delta, 1));
  return date.toISOString().slice(0, 7);
}

export function trailingMonths(today: string, count = 12): string[] {
  const end = monthKey(today);
  const months: string[] = [];
  for (let i = count - 1; i >= 0; i -= 1) months.push(shiftMonth(end, -i));
  return months;
}

export type ProductionSummary = {
  period: ProductionPeriod;
  from: string | null;
  to: string;
  label: string;
  totalAp: number;
  dealsInPeriod: number;
  dealsThisMonth: number;
  avgMonthlyPremium: number | null;
  policiesWithPremium: number;
  missingPremium: number;
  months: { month: string; label: string; premium: number; deals: number }[];
  daily: DailyPoint[];
  bestDay: DailyPoint | null;
  carriers: { carrier: string; premium: number; deals: number }[];
  statuses: { status: string; count: number; premium: number }[];
};

export type DailyPoint = { day: string; deals: number; premium: number };

function eachDay(from: string, to: string): string[] {
  const out: string[] = [];
  let cursor = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  while (cursor <= end && out.length < 4000) {
    out.push(new Date(cursor).toISOString().slice(0, 10));
    cursor += 86400000;
  }
  return out;
}

/**
 * One point per calendar day from the start of the range through today (or the end of a past range).
 * Days with no deals are kept as 0 deals and $0 AP. Cancelled deals are not counted, matching the totals.
 * Deals with no premium on file count as a deal but add no AP.
 */
export function dailySeries(deals: ProductionDealInput[], from: string | null, to: string, today: string): DailyPoint[] {
  const counted = deals.filter((deal) => isSubmittedDeal(deal.pipeline) && inProductionRange(deal.soldDate, from, to));
  const start = from ?? counted.reduce((min, deal) => (deal.soldDate < min ? deal.soldDate : min), today);
  const end = to < today ? to : today;
  if (start > end) return [];
  const map = new Map<string, DailyPoint>(eachDay(start, end).map((day) => [day, { day, deals: 0, premium: 0 }]));
  for (const deal of counted) {
    const point = map.get(deal.soldDate);
    if (!point) continue;
    point.deals += 1;
    if (hasPremium(deal.annualPremium)) point.premium = round2(point.premium + deal.annualPremium);
  }
  return [...map.values()];
}

export function bestDayOf(daily: DailyPoint[]): DailyPoint | null {
  let best: DailyPoint | null = null;
  for (const point of daily) {
    if (point.premium <= 0 && point.deals <= 0) continue;
    if (!best || point.premium > best.premium || (point.premium === best.premium && point.deals > best.deals)) best = point;
  }
  return best;
}

export function summarizeProduction(deals: ProductionDealInput[], today: string, period: ProductionPeriod): ProductionSummary {
  const range = productionRange(period, today);
  const monthRange = productionRange("month", today);
  const inPeriod = deals.filter((deal) => inProductionRange(deal.soldDate, range.from, range.to));
  const counted = inPeriod.filter((deal) => isSubmittedDeal(deal.pipeline));
  const thisMonth = deals.filter((deal) => isSubmittedDeal(deal.pipeline) && inProductionRange(deal.soldDate, monthRange.from, monthRange.to));

  let totalAp = 0;
  let missingPremium = 0;
  const monthlies: number[] = [];
  for (const deal of counted) {
    if (hasPremium(deal.annualPremium)) totalAp = round2(totalAp + deal.annualPremium);
    else missingPremium += 1;
    const monthly = monthlyPremiumOf(deal.annualPremium, deal.monthlyPremium);
    if (monthly != null) monthlies.push(monthly);
  }

  const monthMap = new Map<string, { premium: number; deals: number }>();
  for (const key of trailingMonths(today, 12)) monthMap.set(key, { premium: 0, deals: 0 });
  for (const deal of deals) {
    if (!isSubmittedDeal(deal.pipeline)) continue;
    const key = monthKey(deal.soldDate);
    const item = monthMap.get(key);
    if (!item) continue;
    item.deals += 1;
    if (hasPremium(deal.annualPremium)) item.premium = round2(item.premium + deal.annualPremium);
  }

  const carrierMap = new Map<string, { premium: number; deals: number }>();
  for (const deal of counted) {
    const name = deal.carrier.trim() || "Unlisted carrier";
    const item = carrierMap.get(name) ?? { premium: 0, deals: 0 };
    item.deals += 1;
    if (hasPremium(deal.annualPremium)) item.premium = round2(item.premium + deal.annualPremium);
    carrierMap.set(name, item);
  }

  const statusOrder = ["Underwriting", "Approved", "Issue Paid", "Cancelled", "Surrendered"];
  const statusMap = new Map<string, { count: number; premium: number }>();
  for (const name of statusOrder) statusMap.set(name, { count: 0, premium: 0 });
  for (const deal of inPeriod) {
    const name = statusOrder.includes(deal.pipeline) ? deal.pipeline : deal.pipeline || "Unlisted";
    const item = statusMap.get(name) ?? { count: 0, premium: 0 };
    item.count += 1;
    if (hasPremium(deal.annualPremium) && isSubmittedDeal(deal.pipeline)) item.premium = round2(item.premium + deal.annualPremium);
    statusMap.set(name, item);
  }

  const daily = dailySeries(deals, range.from, range.to, today);
  return {
    period,
    from: range.from,
    to: range.to,
    label: range.label,
    totalAp: round2(totalAp),
    dealsInPeriod: counted.length,
    dealsThisMonth: thisMonth.length,
    avgMonthlyPremium: monthlies.length ? round2(monthlies.reduce((sum, value) => sum + value, 0) / monthlies.length) : null,
    policiesWithPremium: monthlies.length,
    missingPremium,
    months: [...monthMap.entries()].map(([month, item]) => ({ month, label: shortMonth(`${month}-01`), ...item })),
    daily,
    bestDay: bestDayOf(daily),
    carriers: [...carrierMap.entries()]
      .map(([carrier, item]) => ({ carrier, ...item }))
      .sort((a, b) => b.premium - a.premium || b.deals - a.deals || a.carrier.localeCompare(b.carrier)),
    statuses: [...statusMap.entries()].map(([status, item]) => ({ status, ...item })),
  };
}

export function productionCsv(input: {
  agentName: string;
  label: string;
  generatedOn: string;
  summary: ProductionSummary;
  deals: ProductionDealInput[];
  custom?: { fields: { id: string; label: string }[]; values: Record<string, Record<string, string>> };
  chargebackMonth?: number;
}): string {
  const s = input.summary;
  const extra = withoutLeadSource(input.custom?.fields ?? []);
  const lines = [
    "Palace Desk personal production",
    `Agent,${csv(input.agentName)}`,
    `Period,${csv(s.label)}`,
    `Generated on,${csv(input.generatedOn)}`,
    `Total AP,${s.totalAp}`,
    `Average monthly premium,${s.avgMonthlyPremium ?? ""}`,
    `Policies used in average,${s.policiesWithPremium}`,
    `Policies missing premium,${s.missingPremium}`,
    `Deals in period,${s.dealsInPeriod}`,
    `Deals submitted this month,${s.dealsThisMonth}`,
    ...(input.chargebackMonth != null ? [`Chargebacks this month,${input.chargebackMonth}`] : []),
    "",
    ["Sold date,Client,Carrier,Product,Policy number,Status,Annual premium,Monthly premium", ...extra.map((field) => csv(field.label))].join(","),
  ];
  const inRange = input.deals
    .filter((deal) => inProductionRange(deal.soldDate, s.from, s.to))
    .sort((a, b) => b.soldDate.localeCompare(a.soldDate) || a.clientName.localeCompare(b.clientName));
  for (const deal of inRange) {
    const monthly = monthlyPremiumOf(deal.annualPremium, deal.monthlyPremium);
    lines.push(
      [deal.soldDate, csv(deal.clientName), csv(deal.carrier), csv(deal.product), csv(deal.policyNumber), csv(deal.pipeline), deal.annualPremium ?? "", monthly ?? "", ...extra.map((field) => csv(input.custom?.values[deal.id]?.[field.id] ?? ""))].join(","),
    );
  }
  return `${lines.join("\n")}\n`;
}

function csv(value: string): string {
  const text = value ?? "";
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
