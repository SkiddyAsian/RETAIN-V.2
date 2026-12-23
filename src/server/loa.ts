import { loaDealPay } from "../domain/loa";
import { THRIVE_GRID, THRIVE_LEVELS } from "../domain/thrive";
import { round2 } from "../domain/production";
import { premiumOf } from "../domain/values";
import { downline } from "./agency";
import { getCompSelection, setCompSelection } from "./comp";
import { HttpError } from "./repo";
import { getMembership } from "./teams";
import type { Sql } from "./sql";
import { canView } from "./v2";

type Deal = {
  id: string;
  agent_id: string;
  client_name: string;
  carrier: string;
  product: string;
  pipeline_status: string;
  annual_premium: number | null;
  sold_date: string | null;
};

export async function canUseLoaPortal(sql: Sql, actorId: string, platformOwner: boolean): Promise<boolean> {
  if (platformOwner) return true;
  const member = await getMembership(sql, actorId);
  if (member?.role === "manager") return true;
  const people = await downline(sql, actorId);
  return people.some((person) => person.id !== actorId);
}

async function loaPeople(sql: Sql, actorId: string, platformOwner: boolean) {
  if (!(await canUseLoaPortal(sql, actorId, platformOwner))) throw new HttpError("The LOA portal is for team leaders.", 403);
  const people = platformOwner && !(await getMembership(sql, actorId))
    ? await sql.all<{ id: string; name: string; email: string }>("SELECT id, name, email FROM agents ORDER BY name")
    : (await downline(sql, actorId)).filter((person) => person.id !== actorId);
  const rows = [];
  for (const person of people) {
    const comp = await getCompSelection(sql, person.id);
    rows.push({ id: person.id, name: person.name, division: comp.comp.division, level: comp.comp.level, advancePercent: comp.advancePercent });
  }
  return rows;
}

export async function loaPortalAccess(sql: Sql, actorId: string, platformOwner: boolean) {
  return { allowed: await canUseLoaPortal(sql, actorId, platformOwner) };
}

/** Same rule as the LOA switch: owner, manager, or anyone with a downline. */
export async function requireManagerPortal(sql: Sql, actorId: string, platformOwner: boolean) {
  if (!(await canUseLoaPortal(sql, actorId, platformOwner))) {
    throw new HttpError("Team production is for the manager portal.", 403);
  }
}

export async function loaPortal(sql: Sql, actorId: string, platformOwner: boolean, today: string) {
  const roster = await loaPeople(sql, actorId, platformOwner);
  const agents = roster.filter((agent) => agent.division === "loa");
  const leader = await getCompSelection(sql, actorId);
  const ids = agents.map((agent) => agent.id);
  const deals = ids.length
    ? await sql.all<Deal>(
      `SELECT id, agent_id, client_name, carrier, product, pipeline_status, annual_premium, sold_date FROM policies WHERE agent_id IN (${ids.map(() => "?").join(",")}) AND pipeline_status != ''`,
      ids,
    )
    : [];
  const chargebacks = ids.length
    ? await sql.all<{ agent_id: string; amount: number }>(
      `SELECT agent_id, amount FROM chargebacks WHERE agent_id IN (${ids.map(() => "?").join(",")}) AND (reversed_at IS NULL OR reversed_at = '')`,
      ids,
    )
    : [];
  const month = today.slice(0, 7);
  const commissions = deals.filter((deal) => deal.pipeline_status !== "Cancelled" && deal.pipeline_status !== "Surrendered").map((deal) => {
    const agent = agents.find((item) => item.id === deal.agent_id)!;
    const pay = loaDealPay({
      annualPremium: premiumOf(deal.annual_premium),
      carrier: deal.carrier,
      product: deal.product,
      agent: { division: "loa", level: agent.level },
      leader: leader.comp,
      advancePercent: agent.advancePercent,
    });
    return {
      id: deal.id,
      agentId: deal.agent_id,
      agentName: agent.name,
      clientName: deal.client_name,
      carrier: deal.carrier,
      product: deal.product,
      pipeline: deal.pipeline_status,
      annualPremium: premiumOf(deal.annual_premium),
      soldDate: (deal.sold_date || "").slice(0, 10),
      ...pay,
    };
  });
  const active = deals.filter((deal) => deal.pipeline_status !== "Cancelled" && deal.pipeline_status !== "Surrendered");
  const monthDeals = active.filter((deal) => (deal.sold_date || "").startsWith(month));
  const monthPay = commissions.filter((row) => row.soldDate.startsWith(month));
  const sum = (list: typeof commissions, pick: (row: (typeof commissions)[number]) => number | null) => round2(list.reduce((total, row) => total + (pick(row) ?? 0), 0));
  return {
    today,
    leader: { division: leader.comp.division, level: leader.comp.level },
    assumption: "LOA commission uses the Thrive LOA board rate at the agent's LOA level. Leader override uses the leader's own board rate at the leader's current division and level, minus that LOA rate. Level numbers are shown as a spread only. Missing board rates are left blank. Advance uses the agent's advance percent, 75% when none is saved.",
    summary: {
      agents: agents.length,
      deals: monthDeals.length,
      ap: round2(monthDeals.reduce((total, deal) => total + premiumOf(deal.annual_premium), 0)),
      issuePaid: monthDeals.filter((deal) => deal.pipeline_status === "Issue Paid").length,
      chargebacks: round2(chargebacks.reduce((total, row) => total + row.amount, 0)),
      agentCommission: sum(monthPay, (row) => row.agentCommission),
      override: sum(monthPay, (row) => row.overrideAmount),
      overrideMissing: monthPay.filter((row) => row.overrideAmount == null).length,
    },
    roster: roster.map((agent) => ({ id: agent.id, name: agent.name, division: agent.division, level: agent.level })),
    agents: agents.map((agent) => {
      const mine = commissions.filter((row) => row.agentId === agent.id && row.soldDate.startsWith(month));
      return {
        ...agent,
        deals: mine.length,
        ap: round2(mine.reduce((total, row) => total + row.annualPremium, 0)),
        issuePaid: mine.filter((row) => row.pipeline === "Issue Paid").length,
        commission: sum(mine, (row) => row.agentCommission),
        override: sum(mine, (row) => row.overrideAmount),
        overrideMissing: mine.filter((row) => row.overrideAmount == null).length,
      };
    }),
    pipeline: deals.map((deal) => ({
      id: deal.id,
      agentName: agents.find((agent) => agent.id === deal.agent_id)?.name ?? "",
      clientName: deal.client_name,
      carrier: deal.carrier,
      product: deal.product,
      pipeline: deal.pipeline_status,
      annualPremium: premiumOf(deal.annual_premium),
    })),
    commissions,
    rates: THRIVE_GRID.loa.map((carrier) => {
      const lead = carrier.products.find((product) => product.lead) ?? carrier.products[0];
      return {
        carrier: carrier.carrier,
        product: lead?.name ?? "",
        levels: THRIVE_LEVELS.loa.map((level, index) => ({ level, rate: lead?.rates[index] ?? null })),
      };
    }),
  };
}

export async function setLoaAgentComp(sql: Sql, actorId: string, targetId: string, division: unknown, level: unknown, now: string, platformOwner: boolean) {
  if (!(await canUseLoaPortal(sql, actorId, platformOwner))) throw new HttpError("The LOA portal is for team leaders.", 403);
  if (actorId === targetId) throw new HttpError("Change another agent's contract from the LOA portal.", 400);
  if (!(await canView(sql, actorId, targetId, platformOwner))) throw new HttpError("You can only change agents in your downline.", 403);
  const member = await getMembership(sql, actorId);
  if (!platformOwner && member?.role !== "manager") throw new HttpError("Only a team leader can change an agent's contract.", 403);
  return setCompSelection(sql, targetId, division, level, now);
}
