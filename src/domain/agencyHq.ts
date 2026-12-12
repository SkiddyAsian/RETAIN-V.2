/**
 * Plain-English logic behind the simplified Agency HQ page.
 * Everything here is pure so it can be tested without a database.
 */

export type Mood = "fire" | "keep" | "help" | "new";

export const MOOD_WORDS: Record<Mood, string> = {
  fire: "On fire",
  keep: "Keep going",
  help: "Needs help",
  new: "Just starting",
};

export type MoodInput = {
  /** Monthly AP goal. 0 means no goal set. */
  goal: number;
  /** AP so far this month. */
  premium: number;
  monthDeals: number;
  /** Deals closed in the last 7 days. */
  weekDeals: number;
  /** Day of the month today (1 to 31) and how many days the month has. */
  dayOfMonth: number;
  daysInMonth: number;
  /** True when the agent has never logged any activity. */
  neverActive: boolean;
};

/** One word-and-colour status for a person. */
export function moodOf(input: MoodInput): Mood {
  const { goal, premium, monthDeals, weekDeals, dayOfMonth, daysInMonth, neverActive } = input;
  if (neverActive && monthDeals === 0 && premium <= 0) return "new";
  if (goal > 0) {
    const percent = premium / goal;
    if (percent >= 1) return "fire";
    const expected = Math.max(0.05, dayOfMonth / Math.max(28, daysInMonth));
    const ratio = percent / expected;
    // The first days of a month are too early to call anyone behind.
    if (dayOfMonth <= 3) return monthDeals > 0 || weekDeals > 0 ? "fire" : "keep";
    if (ratio >= 1) return "fire";
    // A whole week with no deals while behind pace is the clearest sign someone needs help.
    if (weekDeals === 0 && ratio < 0.9) return "help";
    if (ratio >= 0.55 || (weekDeals > 0 && ratio >= 0.35)) return "keep";
    return "help";
  }
  // No goal to measure against, so judge by recent deals.
  if (weekDeals >= 2) return "fire";
  if (monthDeals > 0 || weekDeals > 0) return "keep";
  return dayOfMonth <= 3 ? "keep" : "help";
}

export function daysInMonthOf(today: string): number {
  const [year, month] = today.split("-").map(Number);
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

export type HeroInput = {
  goal: number;
  premium: number;
  /** Typical AP of one deal (this month, or all time as a fallback). 0 when unknown. */
  typicalDeal: number;
  monthDeals: number;
  daysLeft: number;
};

/** The one sentence under the big ring. */
export function heroSentence(input: HeroInput): { percent: number; sentence: string; dealsToGo: number | null } {
  const { goal, premium, typicalDeal, monthDeals, daysLeft } = input;
  if (!(goal > 0)) {
    return { percent: 0, sentence: "Pick a monthly goal and this page will show how close you are.", dealsToGo: null };
  }
  const percent = Math.min(1, premium / goal);
  const whole = Math.round((premium / goal) * 100);
  if (premium >= goal) {
    return { percent: 1, sentence: "You hit your goal! Everything you sell from here is a bonus.", dealsToGo: 0 };
  }
  if (monthDeals === 0 && premium <= 0) {
    return { percent: 0, sentence: "Fresh month. Your first deal gets the ring moving.", dealsToGo: typicalDeal > 0 ? Math.ceil(goal / typicalDeal) : null };
  }
  const dealsToGo = typicalDeal > 0 ? Math.max(1, Math.ceil((goal - premium) / typicalDeal)) : null;
  const left = daysLeft <= 0 ? "" : ` ${plural(daysLeft, "day")} left.`;
  if (dealsToGo == null) return { percent, sentence: `You're ${whole}% of the way to your goal. Keep going!${left}`, dealsToGo };
  return { percent, sentence: `You're ${whole}% of the way to your goal. ${plural(dealsToGo, "more deal")} gets you there.${left}`, dealsToGo };
}

export type TodoTone = "red" | "gold" | "green";
export type Todo = { id: string; icon: "money" | "phone" | "people" | "shield" | "check" | "clock"; title: string; detail: string; to: string; tone: TodoTone };

export type TodoInput = {
  followUpsDue: number;
  chargebacksThisMonth: number;
  /** First names of agents with no deals in the last 7 days, most behind first. */
  idleAgents: string[];
  atRiskPolicies: number;
  approvedStale: number;
  latePayouts: number;
};

/** At most three things to do today, most urgent first. Always returns at least one. */
export function todayList(input: TodoInput): Todo[] {
  const list: Todo[] = [];
  if (input.chargebacksThisMonth > 0) {
    list.push({
      id: "chargebacks",
      icon: "money",
      title: input.chargebacksThisMonth === 1 ? "A client cancelled and money came back" : "Some clients cancelled and money came back",
      detail: "A chargeback is when a carrier takes back pay on a policy that was cancelled. See which ones.",
      to: "/chargebacks",
      tone: "red",
    });
  }
  if (input.followUpsDue > 0) {
    list.push({
      id: "follow-ups",
      icon: "phone",
      title: input.followUpsDue === 1 ? "Call 1 client who is waiting" : `Call ${input.followUpsDue} clients who are waiting`,
      detail: "These clients are at risk of cancelling. A quick friendly call can save the policy.",
      to: "/retention",
      tone: "gold",
    });
  }
  if (input.idleAgents.length > 0) {
    const names = input.idleAgents.slice(0, 2);
    const rest = input.idleAgents.length - names.length;
    const who = names.join(" and ") + (rest > 0 ? ` and ${plural(rest, "other")}` : "");
    list.push({
      id: "idle-agents",
      icon: "people",
      title: `Check in with ${who}`,
      detail: "No deals in the last 7 days. A quick chat can get them moving.",
      to: "/team",
      tone: "gold",
    });
  }
  if (input.atRiskPolicies > 0) {
    list.push({
      id: "at-risk",
      icon: "shield",
      title: input.atRiskPolicies === 1 ? "1 policy might cancel soon" : `${input.atRiskPolicies} policies might cancel soon`,
      detail: "Reach out before they lapse.",
      to: "/at-risk",
      tone: "gold",
    });
  }
  if (input.approvedStale > 0) {
    list.push({
      id: "stale",
      icon: "clock",
      title: input.approvedStale === 1 ? "1 approved deal is still not paid" : `${input.approvedStale} approved deals are still not paid`,
      detail: "They were approved over two weeks ago. Ask the carrier what is holding them up.",
      to: "/pipeline",
      tone: "gold",
    });
  }
  if (input.latePayouts > 0) {
    list.push({
      id: "late-pay",
      icon: "money",
      title: input.latePayouts === 1 ? "1 paycheck is late" : `${input.latePayouts} paychecks are late`,
      detail: "Money you expected has not shown up yet.",
      to: "/payouts",
      tone: "gold",
    });
  }
  if (list.length === 0) {
    return [{ id: "all-clear", icon: "check", title: "You're all caught up", detail: "Nothing is waiting on you. Go write a new deal!", to: "/", tone: "green" }];
  }
  return list.slice(0, 3);
}

export type Spotlight = { id: string; name: string; premium: number };

/** The person who sold the most this month. Nobody counts as top dog with zero sales. */
export function topDog<T extends { premium: number }>(people: T[]): T | null {
  const best = [...people].sort((a, b) => b.premium - a.premium)[0];
  return best && best.premium > 0 ? best : null;
}

export function moodRank(mood: Mood): number {
  return { fire: 0, keep: 1, new: 2, help: 3 }[mood];
}

/** Plain sentence for a person who needs help. */
export function helpReason(input: { weekDeals: number; monthDeals: number; lastActiveDays: number | null }): string {
  if (input.monthDeals === 0) return "No deals yet this month.";
  if (input.weekDeals === 0) return "No deals in the last 7 days.";
  if (input.lastActiveDays != null && input.lastActiveDays >= 3) return `Quiet for ${plural(input.lastActiveDays, "day")}.`;
  return "Behind where they should be this month.";
}
