import { isHatTrick, mondayOf } from "./game";
import { addDays } from "./values";

export type HatTrickDay = { day: string; deals: number };

export type HatTrickPeriods = {
  today: number;
  week: number;
  month: number;
  quarter: number;
  half: number;
  year: number;
};

function monthStart(today: string): string {
  return `${today.slice(0, 7)}-01`;
}

function quarterStart(today: string): string {
  const month = Number(today.slice(5, 7));
  const start = Math.floor((month - 1) / 3) * 3 + 1;
  return `${today.slice(0, 4)}-${String(start).padStart(2, "0")}-01`;
}

function halfStart(today: string): string {
  return Number(today.slice(5, 7)) <= 6 ? `${today.slice(0, 4)}-01-01` : `${today.slice(0, 4)}-07-01`;
}

function inRange(day: string, from: string, to: string): boolean {
  return day >= from && day <= to;
}

/** Count hat trick days in each period. A team count is the sum of agent-days already expanded in `days`. */
export function hatTrickPeriods(days: HatTrickDay[], today: string): HatTrickPeriods {
  const hits = days.filter((day) => isHatTrick(day.deals) && day.day <= today);
  const count = (from: string) => hits.filter((day) => inRange(day.day, from, today)).length;
  return {
    today: hits.filter((day) => day.day === today).length,
    week: count(mondayOf(today)),
    month: count(monthStart(today)),
    quarter: count(quarterStart(today)),
    half: count(halfStart(today)),
    year: count(`${today.slice(0, 4)}-01-01`),
  };
}

export function hatTrickStreak(days: HatTrickDay[]): number {
  const hits = [...new Set(days.filter((day) => isHatTrick(day.deals)).map((day) => day.day))].sort();
  let best = 0;
  let run = 0;
  let last = "";
  for (const day of hits) {
    run = last && addDays(last, 1) === day ? run + 1 : 1;
    best = Math.max(best, run);
    last = day;
  }
  return best;
}

export function hatTrickNudge(dealsToday: number): string {
  if (isHatTrick(dealsToday)) return "Hat trick today";
  const need = 3 - dealsToday;
  return `${need} more ${need === 1 ? "deal" : "deals"} for a hat trick`;
}
