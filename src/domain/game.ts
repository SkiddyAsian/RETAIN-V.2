import { addDays } from "./values";

export const XP = {
  dial: 1,
  contact: 3,
  appointment: 15,
  presentation: 25,
  deal: 150,
  issuePaid: 250,
  premiumPer: 50,
} as const;

export type DayActivity = {
  day: string;
  dials: number;
  contacts: number;
  appointments: number;
  presentations: number;
  deals: number;
  issuePaid: number;
  premium: number;
};

export const RANKS: { min: number; name: string }[] = [
  { min: 1, name: "Rookie" },
  { min: 3, name: "Closer" },
  { min: 5, name: "Producer" },
  { min: 8, name: "Rainmaker" },
  { min: 12, name: "Elite" },
  { min: 17, name: "Palace Legend" },
];

export function xpFor(day: Omit<DayActivity, "day">): number {
  return Math.round(
    day.dials * XP.dial +
      day.contacts * XP.contact +
      day.appointments * XP.appointment +
      day.presentations * XP.presentation +
      day.deals * XP.deal +
      day.issuePaid * XP.issuePaid +
      Math.floor(Math.max(0, day.premium) / XP.premiumPer),
  );
}

export function xpForLevel(level: number): number {
  return 250 * (level - 1) * level;
}

export function levelFor(xp: number): { level: number; rank: string; xp: number; floor: number; next: number; progress: number } {
  let level = 1;
  while (xpForLevel(level + 1) <= xp) level += 1;
  const floor = xpForLevel(level);
  const next = xpForLevel(level + 1);
  const rank = [...RANKS].reverse().find((item) => level >= item.min)?.name ?? "Rookie";
  return { level, rank, xp, floor, next, progress: next > floor ? (xp - floor) / (next - floor) : 0 };
}

export function isWeekday(iso: string): boolean {
  const day = new Date(`${iso}T00:00:00Z`).getUTCDay();
  return day !== 0 && day !== 6;
}

function previousWeekday(iso: string): string {
  let cursor = addDays(iso, -1);
  while (!isWeekday(cursor)) cursor = addDays(cursor, -1);
  return cursor;
}

export function active(day: DayActivity | undefined): boolean {
  return Boolean(day && (day.dials > 0 || day.contacts > 0 || day.appointments > 0 || day.presentations > 0 || day.deals > 0));
}

export function streakFor(days: Map<string, DayActivity>, today: string): { current: number; best: number; activeToday: boolean } {
  const activeToday = active(days.get(today));
  let cursor = activeToday ? today : isWeekday(today) ? previousWeekday(today) : previousWeekday(addDays(today, 1));
  if (!activeToday && !isWeekday(today)) cursor = previousWeekday(addDays(today, 1));
  let current = 0;
  while (active(days.get(cursor))) {
    current += 1;
    cursor = previousWeekday(cursor);
  }
  const sorted = [...days.keys()].filter((key) => active(days.get(key)) && isWeekday(key)).sort();
  let best = 0;
  let run = 0;
  let last = "";
  for (const key of sorted) {
    run = last && previousWeekday(key) === last ? run + 1 : 1;
    best = Math.max(best, run);
    last = key;
  }
  return { current, best: Math.max(best, current), activeToday };
}

/** One hat trick is a day with 3 or more deals, the same rule as the Hat Trick badge. */
export const HAT_TRICK_DEALS = 3;

export function isHatTrick(deals: number): boolean {
  return deals >= HAT_TRICK_DEALS;
}

export function mondayOf(iso: string): string {
  const day = new Date(`${iso}T00:00:00Z`).getUTCDay();
  return addDays(iso, -((day + 6) % 7));
}

export type Badge = { id: string; name: string; detail: string; earned: boolean; icon: string };

export function badgesFor(input: {
  days: DayActivity[];
  totals: { deals: number; issuePaid: number; premiumYtd: number; presentationsMonth: number; closesMonth: number };
  bestStreak: number;
  goalHit: boolean;
}): Badge[] {
  const weekPremium = new Map<string, number>();
  for (const day of input.days) weekPremium.set(mondayOf(day.day), (weekPremium.get(mondayOf(day.day)) ?? 0) + day.premium);
  const maxWeek = Math.max(0, ...weekPremium.values());
  const closeRate = input.totals.presentationsMonth ? input.totals.closesMonth / input.totals.presentationsMonth : 0;
  return [
    { id: "first-deal", name: "First Deal", detail: "Submit your first deal", icon: "rocket", earned: input.totals.deals >= 1 },
    { id: "hat-trick", name: "Hat Trick", detail: "Close 3 deals in one day", icon: "flame", earned: input.days.some((day) => isHatTrick(day.deals)) },
    { id: "dial-machine", name: "Dial Machine", detail: "Make 100 dials in one day", icon: "phone", earned: input.days.some((day) => day.dials >= 100) },
    { id: "five-figure-week", name: "Five Figure Week", detail: "Write $10,000 AP in one week", icon: "gem", earned: maxWeek >= 10000 },
    { id: "on-fire", name: "On Fire", detail: "5 day activity streak", icon: "zap", earned: input.bestStreak >= 5 },
    { id: "iron-streak", name: "Iron Streak", detail: "10 day activity streak", icon: "shield", earned: input.bestStreak >= 10 },
    { id: "issue-paid-club", name: "Issue Paid Club", detail: "5 policies issue paid", icon: "badge", earned: input.totals.issuePaid >= 5 },
    { id: "sharp-closer", name: "Sharp Closer", detail: "30% close rate on 10+ presentations this month", icon: "target", earned: input.totals.presentationsMonth >= 10 && closeRate >= 0.3 },
    { id: "goal-crusher", name: "Goal Crusher", detail: "Hit your monthly premium goal", icon: "trophy", earned: input.goalHit },
    { id: "six-figure-club", name: "Six Figure Club", detail: "$100,000 AP this year", icon: "crown", earned: input.totals.premiumYtd >= 100000 },
  ];
}

export type Challenge = { id: string; name: string; target: number; progress: number; xp: number; unit: string; done: boolean };

export function weeklyChallenges(week: Omit<DayActivity, "day">): Challenge[] {
  const list: [string, string, number, number, number, string][] = [
    ["dials", "Make 250 dials", week.dials, 250, 150, "dials"],
    ["appointments", "Book 8 appointments", week.appointments, 8, 200, "appts"],
    ["presentations", "Run 10 presentations", week.presentations, 10, 250, "pres"],
    ["deals", "Close 3 deals", week.deals, 3, 400, "deals"],
    ["premium", "Write $5,000 AP", week.premium, 5000, 500, "AP"],
  ];
  return list.map(([id, name, progress, target, xp, unit]) => ({ id, name, progress: Math.round(progress), target, xp, unit, done: progress >= target }));
}

export function personalBests(days: DayActivity[]) {
  const weeks = new Map<string, { premium: number; deals: number }>();
  for (const day of days) {
    const key = mondayOf(day.day);
    const item = weeks.get(key) ?? { premium: 0, deals: 0 };
    item.premium += day.premium;
    item.deals += day.deals;
    weeks.set(key, item);
  }
  const best = <T,>(items: T[], pick: (item: T) => number) => items.reduce((max, item) => Math.max(max, pick(item)), 0);
  return {
    bestDayPremium: best(days, (day) => day.premium),
    bestWeekPremium: best([...weeks.values()], (week) => week.premium),
    mostDialsDay: best(days, (day) => day.dials),
    mostDealsWeek: best([...weeks.values()], (week) => week.deals),
  };
}

export function sumDays(days: DayActivity[]): Omit<DayActivity, "day"> {
  return days.reduce(
    (total, day) => ({
      dials: total.dials + day.dials,
      contacts: total.contacts + day.contacts,
      appointments: total.appointments + day.appointments,
      presentations: total.presentations + day.presentations,
      deals: total.deals + day.deals,
      issuePaid: total.issuePaid + day.issuePaid,
      premium: total.premium + day.premium,
    }),
    { dials: 0, contacts: 0, appointments: 0, presentations: 0, deals: 0, issuePaid: 0, premium: 0 },
  );
}

export function pace(input: { actual: number; target: number; start: string; end: string; today: string }) {
  const total = dayCount(input.start, input.end);
  const elapsed = Math.min(total, Math.max(1, dayCount(input.start, input.today)));
  const expected = input.target * (elapsed / total);
  const projected = elapsed ? (input.actual / elapsed) * total : 0;
  return {
    percent: input.target > 0 ? input.actual / input.target : 0,
    expected,
    projected,
    status: input.target <= 0 ? "unset" : input.actual >= expected ? "ahead" : input.actual >= expected * 0.8 ? "close" : "behind",
  } as const;
}

function dayCount(start: string, end: string): number {
  return Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000) + 1;
}
