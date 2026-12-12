/**
 * Commission advance terms.
 *
 * A carrier either advances part of the first-year commission when the policy issues, or pays it
 * as earned, month by month. Advance terms are stated in months: a 9-month advance pays 9/12 of the
 * first-year commission up front (75%), and the other 3 months arrive in months 10 to 12.
 *
 * The Thrive commission board lists commission percentages only, not advance terms, so every carrier
 * starts on the Thrive standard 9-month advance and an agent can switch any carrier to its real term.
 */

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export const ADVANCE_MONTH_OPTIONS = [12, 9, 6, 0] as const;
export type AdvanceMonths = (typeof ADVANCE_MONTH_OPTIONS)[number];
export const STANDARD_ADVANCE_MONTHS: AdvanceMonths = 9;

export type AdvanceSource = "carrier" | "standard" | "agent";

export type AdvanceTerm = {
  months: AdvanceMonths;
  /** Share of first-year commission paid up front. */
  percent: number;
  label: string;
  /** One line explaining when the rest arrives. */
  detail: string;
  source: AdvanceSource;
};

/**
 * Carriers whose usual term differs from the Thrive standard. The Thrive board does not publish advance
 * terms, so this list is empty until a confirmed carrier term is added; agents set their own per carrier.
 */
export const CARRIER_ADVANCE_DEFAULTS: Record<string, AdvanceMonths> = {};

export function isAdvanceMonths(value: unknown): value is AdvanceMonths {
  return (ADVANCE_MONTH_OPTIONS as readonly number[]).includes(Number(value)) && value !== "" && value !== null;
}

export function advanceLabel(months: number): string {
  if (months <= 0) return "As-earned";
  return `${months}-month advance`;
}

export function advanceDetail(months: number): string {
  if (months <= 0) return "Paid monthly as the client pays, months 1 to 12";
  if (months >= 12) return "Full first year paid up front";
  return `Rest paid as earned, months ${months + 1} to 12`;
}

export function advancePercentOf(months: number): number {
  return round2((Math.max(0, Math.min(12, months)) / 12) * 100);
}

/** Turns an old "advance percent" setting into the nearest advance term (75% becomes 9 months). */
export function monthsFromPercent(percent: number | null | undefined): AdvanceMonths {
  if (percent == null || !Number.isFinite(percent)) return STANDARD_ADVANCE_MONTHS;
  const months = (percent / 100) * 12;
  let best: AdvanceMonths = STANDARD_ADVANCE_MONTHS;
  for (const option of ADVANCE_MONTH_OPTIONS) if (Math.abs(option - months) < Math.abs(best - months)) best = option;
  return best;
}

export function advanceTerm(months: number, source: AdvanceSource): AdvanceTerm {
  const safe = isAdvanceMonths(months) ? months : STANDARD_ADVANCE_MONTHS;
  return { months: safe, percent: advancePercentOf(safe), label: advanceLabel(safe), detail: advanceDetail(safe), source };
}

export function carrierDefaultMonths(carrier: string): AdvanceMonths | null {
  const key = carrier.trim().toLowerCase();
  for (const [name, months] of Object.entries(CARRIER_ADVANCE_DEFAULTS)) if (name.toLowerCase() === key) return months;
  return null;
}

/** Splits a commission into the advance and what is paid as earned afterwards. */
export function splitByTerm(commission: number, months: number): { advance: number; backend: number } {
  const advance = round2(commission * (advancePercentOf(months) / 100));
  return { advance, backend: round2(commission - advance) };
}

/** Months after issue when the as-earned part is paid: 10, 11, 12 for a 9-month advance; 1 to 12 for as-earned. */
export function earnedMonths(months: number): number[] {
  const start = Math.max(0, Math.min(12, Math.round(months)));
  const out: number[] = [];
  for (let month = start + 1; month <= 12; month += 1) out.push(month);
  return out;
}
