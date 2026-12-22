export type Pace = { percent: number; expected: number; projected: number; status: "ahead" | "close" | "behind" | "unset" };
export type Goal = { id: string; scope: "me" | "team"; metric: string; period: "week" | "month"; target: number; actual: number; from: string; to: string; pace: Pace };
export type Badge = { id: string; name: string; detail: string; earned: boolean; icon: string };
export type Challenge = { id: string; name: string; target: number; progress: number; xp: number; unit: string; done: boolean };
export type Game = {
  xp: number;
  weekXp: number;
  todayXp: number;
  level: { level: number; rank: string; xp: number; floor: number; next: number; progress: number };
  streak: { current: number; best: number; activeToday: boolean };
  challenges: Challenge[];
  badges: Badge[];
  bests: { bestDayPremium: number; bestWeekPremium: number; mostDialsDay: number; mostDealsWeek: number };
  activeToday: boolean;
};
export type Metrics = {
  dials: number;
  contacts: number;
  appointments: number;
  presentations: number;
  closes: number;
  premium: number;
  closeRate: number | null;
  contactRate: number | null;
  leadSpend: number;
  cpa: number | null;
  roi: number | null;
  persistency: number | null;
  placementRate: number | null;
  avgPremium: number | null;
  chargebackRisk: { amount: number; count: number; level: "low" | "medium" | "high"; policies: { id: string; clientName: string; amount: number }[] };
};
export type PayoutItem = {
  id: string;
  policyId: string;
  clientName: string;
  carrier: string;
  product: string;
  pipeline: string;
  kind: "advance" | "backend";
  installment: number;
  expectedDate: string;
  expectedAmount: number;
  paidAt: string | null;
  paidAmount: number | null;
  chargedBack?: boolean;
  state: "paid" | "late" | "upcoming" | "void";
};
export type PayoutTotals = { monthExpected: number; monthPaid: number; lateAmount: number; lateCount: number; next30: number; pipeline: number; paidYtd: number; expectedYtd: number; chargebackMonth: number; chargebackYtd: number; netPaidYtd: number };
export type Week = { week: string; premium: number; dials: number; deals: number; xp: number };
export type Home = {
  today: string;
  todayKpi: { dials: number; answers: number; presentations: number; appointments: number; leadSpend: number; deposits: number };
  agent: { id: string; name: string; compLevel: number; advancePercent: number };
  goals: Goal[];
  metrics: Metrics;
  game: Game;
  weeks: Week[];
  payouts: { next: PayoutItem[]; totals: PayoutTotals; late: PayoutItem[] };
  team: null | { name: string; role: string; goals: Goal[]; roster: { id: string; name: string; premium: number; deals: number; goal: number; percent: number; streak: number }[] };
  nudges: { approvedStale: { id: string; clientName: string; carrier: string; approvedAt: string }[]; atRisk: number; lateCount: number };
  todayWork: {
    atRisk: number;
    underwriting: number;
    followUpsDue: number;
    chargebacksThisMonth: number;
    chargebackRisk: Metrics["chargebackRisk"];
    approvedStale: number;
    latePayouts: number;
  };
  production: {
    month: { label: string; totalAp: number; dealsInPeriod: number; avgMonthlyPremium: number | null };
    ytd: { label: string; totalAp: number; dealsInPeriod: number; avgMonthlyPremium: number | null };
    compare: {
      prevMonth: { label: string; totalAp: number; dealsInPeriod: number; avgMonthlyPremium: number | null };
      priorYtd: { label: string; totalAp: number; dealsInPeriod: number; avgMonthlyPremium: number | null };
    };
    goals: { premiumMonth: { target: number; actual: number } | null; policiesMonth: { target: number; actual: number } | null };
  };
  rates: number;
  commission: { expectedTotal: number; advance: number; remaining: number; paid: number; deals: number; missingRate: number; compLabel: string; terms?: { months: number; label: string; deals: number; advance: number; remaining: number }[] };
};
export type Projection =
  | { ready: true; commission: number; advance: number; backend: number; advancePercent: number; advanceMonths?: number; advanceLabel?: string; productRate: number; compLevel: number; issueDate: string; advanceDate: string; lines: { kind: string; installment: number; expectedDate: string; amount: number }[]; rateExample?: boolean; thrive?: ThrivePreview }
  | { ready: false; reason: string; message: string; rateExample?: boolean; thrive?: ThrivePreview };
export type ThrivePreview = { compLabel: string; division: string; level: string; percent: number | null; source: string; boardProduct: string | null; commission: number | null; advance: number | null; remaining: number | null; advanceMonths?: number; advancePercent?: number; advanceLabel?: string; advanceDetail?: string; advanceSource?: string };
export type Celebration = {
  projection: Projection | null;
  xpGained: number;
  level: Game["level"];
  leveledUp: boolean;
  newBadges: Badge[];
  streak: Game["streak"];
  monthPremium: number;
};
