import { addDays } from "./values";
import { advanceLabel, earnedMonths, monthsFromPercent } from "./advance";

export const DEFAULT_ADVANCE_PERCENT = 75;
export const DEFAULT_ISSUE_DAYS = 14;
export const DEFAULT_PAY_LAG_DAYS = 7;
export const BACKEND_MONTHS = [10, 11, 12] as const;

export type RateInput = { rate: number; issueDays?: number | null; payLagDays?: number | null } | null;

export type ProjectionInput = {
  annualPremium: number | null;
  soldDate: string;
  effectiveDate?: string | null;
  issuePaidAt?: string | null;
  compLevel: number;
  advancePercent?: number | null;
  /** Advance term in months (12, 9, 6, or 0 for as-earned). Sets when the as-earned part is paid. */
  advanceMonths?: number | null;
  rate: RateInput;
  /** A commission already frozen on the deal (Thrive snapshot). When set, the rate and comp level are not used. */
  fixed?: { commission: number; advance: number; backend: number; rate: number | null } | null;
};

export type PayoutLine = { kind: "advance" | "backend"; installment: number; expectedDate: string; amount: number };

export type Projection =
  | {
      ready: true;
      commission: number;
      advance: number;
      backend: number;
      advancePercent: number;
      advanceMonths: number;
      advanceLabel: string;
      productRate: number;
      compLevel: number;
      issueDate: string;
      advanceDate: string;
      lines: PayoutLine[];
    }
  | { ready: false; reason: "no_premium" | "no_rate" | "no_comp"; message: string };

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function addMonths(iso: string, months: number): string {
  const [year, month, day] = iso.slice(0, 10).split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, last));
  return target.toISOString().slice(0, 10);
}

export function clampPercent(value: number | null | undefined, fallback: number): number {
  if (value == null || !Number.isFinite(value) || value < 0) return fallback;
  return Math.min(value, 100);
}

export function projectedIssueDate(input: { soldDate: string; effectiveDate?: string | null; issuePaidAt?: string | null; issueDays?: number | null }): string {
  if (input.issuePaidAt) return input.issuePaidAt.slice(0, 10);
  const byLag = addDays(input.soldDate.slice(0, 10), positive(input.issueDays, DEFAULT_ISSUE_DAYS));
  const effective = input.effectiveDate ? input.effectiveDate.slice(0, 10) : "";
  return effective && effective > byLag ? effective : byLag;
}

export function projectCommission(input: ProjectionInput): Projection {
  if (input.fixed) return projectFixed(input, input.fixed);
  if (input.annualPremium == null || !Number.isFinite(input.annualPremium) || input.annualPremium <= 0) {
    return { ready: false, reason: "no_premium", message: "Add the annual premium to see your projected pay." };
  }
  if (!input.rate || !Number.isFinite(input.rate.rate) || input.rate.rate <= 0) {
    return { ready: false, reason: "no_rate", message: "Add your commission rate for this carrier to see your projected pay." };
  }
  if (!Number.isFinite(input.compLevel) || input.compLevel <= 0) {
    return { ready: false, reason: "no_comp", message: "Your comp level is not set yet. Ask your manager to set it." };
  }
  const advancePercent = clampPercent(input.advancePercent, DEFAULT_ADVANCE_PERCENT);
  const commission = round2(input.annualPremium * (input.rate.rate / 100) * (input.compLevel / 100));
  const advance = round2(commission * (advancePercent / 100));
  const backend = round2(commission - advance);
  const issueDate = projectedIssueDate({
    soldDate: input.soldDate,
    effectiveDate: input.effectiveDate,
    issuePaidAt: input.issuePaidAt,
    issueDays: input.rate.issueDays,
  });
  const advanceDate = addDays(issueDate, positive(input.rate.payLagDays, DEFAULT_PAY_LAG_DAYS));
  const months = input.advanceMonths ?? monthsFromPercent(advancePercent);
  const lines = buildLines(advance, backend, issueDate, advanceDate, months);
  return {
    ready: true,
    commission,
    advance,
    backend,
    advancePercent,
    advanceMonths: months,
    advanceLabel: advanceLabel(months),
    productRate: input.rate.rate,
    compLevel: input.compLevel,
    issueDate,
    advanceDate,
    lines,
  };
}

function projectFixed(input: ProjectionInput, fixed: NonNullable<ProjectionInput["fixed"]>): Projection {
  const advancePercent = fixed.commission > 0 ? round2((fixed.advance / fixed.commission) * 100) : DEFAULT_ADVANCE_PERCENT;
  const issueDate = projectedIssueDate({
    soldDate: input.soldDate,
    effectiveDate: input.effectiveDate,
    issuePaidAt: input.issuePaidAt,
    issueDays: input.rate?.issueDays,
  });
  const advanceDate = addDays(issueDate, positive(input.rate?.payLagDays, DEFAULT_PAY_LAG_DAYS));
  const months = input.advanceMonths ?? monthsFromPercent(advancePercent);
  return {
    ready: true,
    commission: fixed.commission,
    advance: fixed.advance,
    backend: fixed.backend,
    advancePercent,
    advanceMonths: months,
    advanceLabel: advanceLabel(months),
    productRate: fixed.rate ?? 0,
    compLevel: 0,
    issueDate,
    advanceDate,
    lines: buildLines(fixed.advance, fixed.backend, issueDate, advanceDate, months),
  };
}

function buildLines(advance: number, backend: number, issueDate: string, advanceDate: string, advanceMonths: number): PayoutLine[] {
  const lines: PayoutLine[] = [];
  if (advance > 0) lines.push({ kind: "advance", installment: 0, expectedDate: advanceDate, amount: advance });
  if (backend > 0) {
    const months = earnedMonths(advanceMonths);
    const schedule = months.length ? months : [...BACKEND_MONTHS];
    const each = round2(backend / schedule.length);
    schedule.forEach((month, index) => {
      const amount = index === schedule.length - 1 ? round2(backend - each * (schedule.length - 1)) : each;
      lines.push({ kind: "backend", installment: index + 1, expectedDate: addMonths(issueDate, month), amount });
    });
  }
  return lines;
}

export function payoutState(input: { expectedDate: string; paidAt: string | null; status: string }, today: string): "paid" | "late" | "upcoming" | "void" {
  if (input.status === "void") return "void";
  if (input.paidAt || input.status === "paid") return "paid";
  return input.expectedDate < today ? "late" : "upcoming";
}

export function pickRate<T extends { carrier: string; product: string }>(rates: T[], carrier: string, product: string): T | null {
  const c = carrier.trim().toLowerCase();
  const p = product.trim().toLowerCase();
  return (
    rates.find((row) => row.carrier.trim().toLowerCase() === c && row.product.trim().toLowerCase() === p && p !== "") ??
    rates.find((row) => row.carrier.trim().toLowerCase() === c && row.product.trim() === "") ??
    null
  );
}

export function confirmationLine(projection: Projection, formatMoney: (value: number) => string, formatDay: (iso: string) => string): string {
  if (!projection.ready) return projection.message;
  const advance = projection.lines.find((line) => line.kind === "advance");
  const parts = [`You're projected to earn ${formatMoney(projection.commission)}`];
  if (advance) parts.push(`${formatMoney(advance.amount)} advance expected around ${formatDay(advance.expectedDate)}`);
  return `${parts.join(", ")}.`;
}

function positive(value: number | null | undefined, fallback: number): number {
  return value != null && Number.isFinite(value) && value >= 0 ? Math.floor(value) : fallback;
}
