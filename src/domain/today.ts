/** Daily attention counts and the cards Home shows for them. Pure so tests can cover the copy. */

export type TodayWork = {
  atRisk: number;
  underwriting: number;
  followUpsDue: number;
  chargebacksThisMonth: number;
  chargebackRisk: { level: "low" | "medium" | "high"; count: number; amount: number };
  approvedStale: number;
  latePayouts: number;
};

export type TodayCard = {
  id: "lapses" | "chargebacks" | "underwriting" | "followups";
  to: string;
  label: string;
  count: number;
  detail: string;
  tone: "bad" | "warn" | "ok";
};

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

export function todayCards(work: TodayWork): TodayCard[] {
  const risk = work.chargebackRisk;
  return [
    {
      id: "lapses",
      to: "/at-risk",
      label: "Lapses and at risk",
      count: work.atRisk,
      detail: work.atRisk ? "Call these clients today" : "No lapse risk right now",
      tone: work.atRisk ? "bad" : "ok",
    },
    {
      id: "chargebacks",
      to: "/chargebacks",
      label: "Chargebacks",
      count: work.chargebacksThisMonth,
      detail: work.chargebacksThisMonth
        ? `${plural(work.chargebacksThisMonth, "chargeback", "chargebacks")} this month`
        : risk.count
          ? `${plural(risk.count, "policy", "policies")} still in the chargeback window`
          : "No chargeback exposure",
      tone: work.chargebacksThisMonth || risk.level === "high" ? "bad" : risk.count ? "warn" : "ok",
    },
    {
      id: "underwriting",
      to: "/pipeline",
      label: "Pending underwriting",
      count: work.underwriting,
      detail: work.underwriting ? "Deals waiting on a carrier decision" : "No deals in underwriting",
      tone: work.underwriting ? "warn" : "ok",
    },
    {
      id: "followups",
      to: "/retention",
      label: "Follow-ups due",
      count: work.followUpsDue,
      detail: work.followUpsDue ? "Retention calls due today or overdue" : "No follow-ups due",
      tone: work.followUpsDue ? "warn" : "ok",
    },
  ];
}

export function todayClear(work: TodayWork): boolean {
  return (
    work.atRisk + work.underwriting + work.followUpsDue + work.chargebacksThisMonth + work.approvedStale + work.latePayouts === 0 &&
    work.chargebackRisk.count === 0
  );
}

export function todayHeadline(work: TodayWork): string {
  if (todayClear(work)) return "Nothing needs attention today. Your book is clear.";
  const open = todayCards(work).filter((card) => card.count > 0).length + (work.approvedStale ? 1 : 0) + (work.latePayouts ? 1 : 0);
  return open === 1 ? "1 thing needs attention today." : `${open} things need attention today.`;
}
