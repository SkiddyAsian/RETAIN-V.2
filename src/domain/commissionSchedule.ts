import { advancePercentOf, earnedMonths, splitByTerm } from "./advance";
import { commissionFromPercent, round2 } from "./thrive";

export type ScheduleRate = { level: string; rate: number | null };

export function scheduleRate(rates: ScheduleRate[], level: string): number | null {
  return rates.find((row) => row.level === level)?.rate ?? null;
}

export function scheduleQuote(input: {
  annualPremium: number;
  rate: number | null;
  advanceMonths: number;
}) {
  if (input.rate == null || !(input.annualPremium > 0)) {
    return { commission: null, advance: null, remaining: null, advancePercent: advancePercentOf(input.advanceMonths), months: [] as { month: number; amount: number }[] };
  }
  const commission = commissionFromPercent(input.annualPremium, input.rate);
  const split = splitByTerm(commission, input.advanceMonths);
  const earned = earnedMonths(input.advanceMonths);
  const each = earned.length ? round2(split.backend / earned.length) : 0;
  const months = earned.map((month, index) => ({
    month,
    amount: index === earned.length - 1 ? round2(split.backend - each * (earned.length - 1)) : each,
  }));
  return {
    commission,
    advance: split.advance,
    remaining: split.backend,
    advancePercent: advancePercentOf(input.advanceMonths),
    months,
  };
}
