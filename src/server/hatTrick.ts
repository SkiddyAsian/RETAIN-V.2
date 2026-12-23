import { isHatTrick } from "../domain/game";
import { hatTrickNudge, hatTrickPeriods, hatTrickStreak, type HatTrickDay } from "../domain/hatTrick";
import { downline } from "./agency";
import { requireManagerPortal } from "./loa";
import { HttpError } from "./repo";
import type { Sql } from "./sql";
import { canView } from "./v2";

type Deal = { agent_id: string; pipeline_status: string; sold_date: string | null; created_at: string };

function soldDay(deal: Deal): string {
  return (deal.sold_date || deal.created_at).slice(0, 10);
}

/** Same deal rule as the Hat Trick badge: a pipeline deal that is not Cancelled or Surrendered, counted on its sold day. */
function countsAsDeal(deal: Deal): boolean {
  return Boolean(deal.pipeline_status) && deal.pipeline_status !== "Cancelled" && deal.pipeline_status !== "Surrendered";
}

async function daysFor(sql: Sql, agentIds: string[]): Promise<HatTrickDay[]> {
  if (!agentIds.length) return [];
  const deals = await sql.all<Deal>(
    `SELECT agent_id, pipeline_status, sold_date, created_at FROM policies WHERE agent_id IN (${agentIds.map(() => "?").join(",")})`,
    agentIds,
  );
  const map = new Map<string, HatTrickDay>();
  for (const deal of deals) {
    if (!countsAsDeal(deal)) continue;
    const day = soldDay(deal);
    const key = `${deal.agent_id}:${day}`;
    const row = map.get(key) ?? { day, deals: 0 };
    row.deals += 1;
    map.set(key, row);
  }
  return [...map.values()];
}

export async function hatTrickDaysByAgent(sql: Sql, agentIds: string[]): Promise<Map<string, { day: string; deals: number }[]>> {
  const map = new Map<string, { day: string; deals: number }[]>();
  if (!agentIds.length) return map;
  const deals = await sql.all<Deal>(
    `SELECT agent_id, pipeline_status, sold_date, created_at FROM policies WHERE agent_id IN (${agentIds.map(() => "?").join(",")})`,
    agentIds,
  );
  const counts = new Map<string, number>();
  for (const deal of deals) {
    if (!countsAsDeal(deal)) continue;
    const key = `${deal.agent_id}:${soldDay(deal)}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  for (const [key, deals] of counts) {
    const [agentId, day] = key.split(":");
    const list = map.get(agentId!) ?? [];
    list.push({ day: day!, deals });
    map.set(agentId!, list);
  }
  return map;
}

export async function hatTrickBoard(sql: Sql, actorId: string, targetId: string, scope: string, month: string, today: string, platformOwner: boolean) {
  const team = scope === "team";
  if (team || targetId !== actorId) {
    await requireManagerPortal(sql, actorId, platformOwner);
    if (!team && !(await canView(sql, actorId, targetId, platformOwner))) throw new HttpError("You can only view your own downline.", 403);
  }
  const subject = team ? actorId : targetId;
  const people = team ? await downline(sql, actorId) : [{ id: subject, name: "" }];
  const days = await daysFor(sql, people.map((person) => person.id));
  const monthKey = /^\d{4}-\d{2}$/.test(month) ? month : today.slice(0, 7);
  const calendar = new Map<string, number>();
  if (!team) {
    for (const row of days) if (row.day.startsWith(monthKey)) calendar.set(row.day, row.deals);
  } else {
    for (const row of days) {
      if (!row.day.startsWith(monthKey) || !isHatTrick(row.deals)) continue;
      calendar.set(row.day, (calendar.get(row.day) ?? 0) + 1);
    }
  }
  const periods = hatTrickPeriods(days, today);
  const todayDeals = team ? 0 : (days.find((row) => row.day === today)?.deals ?? 0);
  const roster = (await downline(sql, actorId)).length > 1 ? (await downline(sql, actorId)).map((person) => ({ id: person.id, name: person.name })) : [];
  return {
    today,
    month: monthKey,
    scope: team ? "team" : "personal",
    agentId: subject,
    days: [...calendar.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, deals]) => ({
      day,
      deals,
      hatTrick: team ? deals > 0 : isHatTrick(deals),
    })),
    periods,
    monthCount: periods.month,
    yearCount: periods.year,
    allTime: days.filter((row) => isHatTrick(row.deals)).length,
    bestStreak: team ? hatTrickStreak(days.filter((row) => isHatTrick(row.deals)).map((row) => ({ day: row.day, deals: 3 }))) : hatTrickStreak(days),
    todayDeals,
    nudge: team ? "" : hatTrickNudge(todayDeals),
    roster: team || targetId !== actorId || roster.length ? roster : [],
  };
}
