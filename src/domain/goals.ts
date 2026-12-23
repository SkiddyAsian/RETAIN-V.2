/** Minimum monthly personal AP goal. Weekly premium goals use one quarter of that. There is no yearly goal period. */
export const MIN_PERSONAL_AP_MONTH = 30000;
export const MIN_PERSONAL_AP_WEEK = 7500;

export function personalPremiumMinimum(period: string): number {
  return period === "week" ? MIN_PERSONAL_AP_WEEK : MIN_PERSONAL_AP_MONTH;
}

export function effectivePersonalPremium(target: number, period: string): number {
  return Math.max(Number.isFinite(target) ? target : 0, personalPremiumMinimum(period));
}

/** A saved team monthly AP goal below the agency floor reads as $30,000. */
export function effectiveTeamPremium(target: number): number {
  if (!Number.isFinite(target) || target <= 0) return 0;
  return Math.max(target, MIN_PERSONAL_AP_MONTH);
}
