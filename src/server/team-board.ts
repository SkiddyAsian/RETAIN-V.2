import {
  buildAgentBoard,
  daysInStage,
  isAgentStage,
  normalizeOnboarding,
  onboardingFromSteps,
  stageCounts,
  teamScope,
  type AgentSource,
  type RecruitSource,
  type TeamScope,
} from "../domain/agentPipeline";
import { buildHierarchy, hierarchyStats, reportsTo, type HierarchyInput } from "../domain/teamGraph";
import { descendantTeamIds, downline, saveOwnRecruit } from "./agency";
import { HttpError } from "./repo";
import type { Sql } from "./sql";
import { getMembership } from "./teams";

export { teamScope };

type PersonRow = {
  id: string;
  name: string;
  role: string;
  comp_level: number;
  team_id: string;
  parent_team_id: string | null;
  resident_state: string;
  created_at: string;
  member_since: string | null;
};

type RecruitRow = {
  id: string;
  owner_agent_id: string;
  name: string;
  city: string;
  state: string;
  stage: string;
  stage_changed_at: string;
  linked_agent_id: string | null;
  notes: string | null;
  onboarding_percent: number | null;
  sponsor_name: string | null;
};

type PolicyRow = {
  agent_id: string;
  annual_premium: number | null;
  pipeline_status: string;
  sold_date: string | null;
  created_at: string;
};

const PERSON_SQL = `
  SELECT a.id, a.name, a.comp_level, a.resident_state, a.created_at,
         COALESCE(m.role, 'agent') AS role,
         COALESCE(m.team_id, '') AS team_id,
         t.parent_team_id,
         m.created_at AS member_since
  FROM agents a
  LEFT JOIN team_members m ON m.agent_id = a.id
  LEFT JOIN teams t ON t.id = m.team_id
`;

export async function teamHierarchy(sql: Sql, actorId: string, scope: TeamScope, today: string, platform = false) {
  await assertAgent(sql, actorId);
  const { people, anchorId } = await visiblePeople(sql, actorId, scope, platform);
  const production = await ytdByAgent(sql, people.map((person) => person.id), today);
  const input: HierarchyInput[] = people.map((person) => {
    const mine = production.get(person.id);
    return {
      id: person.id,
      name: person.name,
      role: person.role === "manager" ? "manager" : "agent",
      compLevel: Number(person.comp_level) || 0,
      you: person.id === actorId,
      teamId: person.team_id,
      parentTeamId: person.parent_team_id,
      ownApYtd: mine?.ap ?? 0,
      ownDeals: mine?.deals ?? 0,
    };
  });
  const roots = buildHierarchy(input, anchorId);
  return { scope, roots, stats: hierarchyStats(roots) };
}

export async function agentPipeline(sql: Sql, actorId: string, scope: TeamScope, today: string, platform = false) {
  await assertAgent(sql, actorId);
  const { people } = await visiblePeople(sql, actorId, scope, platform);
  const editable = await editableIds(sql, actorId, platform);
  const recruits = await recruitSources(sql, people, editable, today);
  const agents = agentSources(people, editable, today);
  const cards = buildAgentBoard(recruits, agents);
  return { scope, stages: stageCounts(cards), cards };
}

type CardInput = {
  id?: string;
  name?: string;
  city?: string;
  state?: string;
  stage?: string;
  onboardingPercent?: number | null;
  notes?: string;
  sponsor?: string;
};

export async function savePipelineCard(sql: Sql, actorId: string, input: CardInput, now: string, platform = false) {
  await assertAgent(sql, actorId);
  const editable = await editableIds(sql, actorId, platform);
  if (input.stage !== undefined && !isAgentStage(input.stage)) throw new HttpError("Pick a recruiting stage.", 400);
  let percent: number | null | undefined;
  if (input.onboardingPercent !== undefined) {
    try {
      percent = normalizeOnboarding(input.onboardingPercent);
    } catch (error) {
      throw new HttpError(error instanceof Error ? error.message : "Enter an onboarding percent from 0 to 100.", 400);
    }
  }
  if (!input.id) {
    const name = input.name?.trim() ?? "";
    if (!name) throw new HttpError("Enter the recruit's name.", 400);
    const stage = input.stage && isAgentStage(input.stage) ? input.stage : "Outreach";
    const id = await saveOwnRecruit(sql, actorId, {
      name,
      city: input.city ?? "",
      state: input.state ?? "",
      stage,
    }, now);
    await writeBoard(sql, id, {
      notes: input.notes ?? "",
      sponsor: input.sponsor ?? (await agentName(sql, actorId)),
      onboardingPercent: percent ?? null,
    });
    return id;
  }
  if (input.id.startsWith("agent:")) {
    return saveLinkedAgent(sql, actorId, input.id.slice("agent:".length), input, percent, editable, now);
  }
  const recruit = await sql.get<RecruitRow>(
    `SELECT r.*, b.notes, b.onboarding_percent, b.sponsor_name
     FROM recruits r LEFT JOIN recruit_board b ON b.recruit_id = r.id WHERE r.id = ?`,
    [input.id],
  );
  if (!recruit) throw new HttpError("That recruit was not found.", 404);
  if (!editable.has(recruit.owner_agent_id)) throw new HttpError("You can view that card, but only the sponsor can move it.", 403);
  await updateRecruit(sql, recruit, input, percent, now);
  return recruit.id;
}

async function saveLinkedAgent(sql: Sql, actorId: string, agentId: string, input: CardInput, percent: number | null | undefined, editable: Set<string>, now: string) {
  if (!editable.has(agentId)) throw new HttpError("You can view that card, but only the sponsor can move it.", 403);
  const agent = await sql.get<PersonRow>(`${PERSON_SQL} WHERE a.id = ?`, [agentId]);
  if (!agent) throw new HttpError("That agent was not found.", 404);
  const existing = await sql.all<{ id: string; owner_agent_id: string }>(
    "SELECT id, owner_agent_id FROM recruits WHERE linked_agent_id = ? ORDER BY updated_at DESC",
    [agentId],
  );
  const owned = existing.find((row) => editable.has(row.owner_agent_id));
  if (!owned && existing.length) throw new HttpError("You can view that card, but only the sponsor can move it.", 403);
  const stage = input.stage && isAgentStage(input.stage) ? input.stage : "Active Agent";
  if (!owned) {
    const id = await saveOwnRecruit(sql, actorId, {
      name: input.name?.trim() || agent.name,
      city: input.city ?? "",
      state: input.state ?? agent.resident_state ?? "",
      stage,
    }, now);
    await sql.run("UPDATE recruits SET linked_agent_id = ? WHERE id = ?", [agentId, id]);
    await writeBoard(sql, id, {
      notes: input.notes ?? "",
      sponsor: input.sponsor ?? "",
      onboardingPercent: percent ?? null,
    });
    return id;
  }
  const recruit = await sql.get<RecruitRow>(
    `SELECT r.*, b.notes, b.onboarding_percent, b.sponsor_name
     FROM recruits r LEFT JOIN recruit_board b ON b.recruit_id = r.id WHERE r.id = ?`,
    [owned.id],
  );
  if (!recruit) throw new HttpError("That recruit was not found.", 404);
  await updateRecruit(sql, recruit, { ...input, stage }, percent, now);
  return recruit.id;
}

async function updateRecruit(sql: Sql, recruit: RecruitRow, input: CardInput, percent: number | null | undefined, now: string) {
  const name = input.name === undefined ? recruit.name : input.name.trim();
  if (!name) throw new HttpError("Enter the recruit's name.", 400);
  const city = input.city === undefined ? recruit.city : input.city.trim();
  const state = input.state === undefined ? recruit.state : input.state.trim();
  const stage = input.stage && isAgentStage(input.stage) ? input.stage : recruit.stage;
  const changed = stage !== recruit.stage;
  await sql.run(
    `UPDATE recruits SET name = ?, city = ?, state = ?, stage = ?, stage_changed_at = ?, updated_at = ? WHERE id = ?`,
    [name.slice(0, 120), city.slice(0, 80), state.slice(0, 40), stage, changed ? now : recruit.stage_changed_at, now, recruit.id],
  );
  await writeBoard(sql, recruit.id, {
    notes: input.notes === undefined ? recruit.notes ?? "" : input.notes,
    sponsor: input.sponsor === undefined ? recruit.sponsor_name ?? "" : input.sponsor,
    onboardingPercent: percent === undefined ? recruit.onboarding_percent : percent,
  });
}

async function writeBoard(sql: Sql, recruitId: string, board: { notes: string; sponsor: string; onboardingPercent: number | null }) {
  await sql.run(
    `INSERT INTO recruit_board (recruit_id, notes, onboarding_percent, sponsor_name)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(recruit_id) DO UPDATE SET
       notes = excluded.notes,
       onboarding_percent = excluded.onboarding_percent,
       sponsor_name = excluded.sponsor_name`,
    [recruitId, board.notes.trim().slice(0, 2000), board.onboardingPercent, board.sponsor.trim().slice(0, 120)],
  );
}

async function visiblePeople(sql: Sql, actorId: string, scope: TeamScope, platform: boolean) {
  if (scope === "agency" && platform) {
    return { people: await sql.all<PersonRow>(`${PERSON_SQL} ORDER BY a.name`), anchorId: "" };
  }
  if (scope === "agency") {
    const member = await getMembership(sql, actorId);
    if (!member) {
      const self = await sql.all<PersonRow>(`${PERSON_SQL} WHERE a.id = ?`, [actorId]);
      return { people: self, anchorId: actorId };
    }
    const root = await rootTeamId(sql, member.team_id);
    const teamIds = await descendantTeamIds(sql, root);
    return { people: await peopleOnTeams(sql, teamIds), anchorId: "" };
  }
  const line = await downline(sql, actorId);
  return { people: await peopleByIds(sql, line.map((person) => person.id)), anchorId: actorId };
}

async function peopleByIds(sql: Sql, ids: string[]) {
  if (!ids.length) return [];
  return sql.all<PersonRow>(`${PERSON_SQL} WHERE a.id IN (${ids.map(() => "?").join(", ")})`, ids);
}

async function peopleOnTeams(sql: Sql, teamIds: string[]) {
  if (!teamIds.length) return [];
  return sql.all<PersonRow>(`${PERSON_SQL} WHERE m.team_id IN (${teamIds.map(() => "?").join(", ")})`, teamIds);
}

async function rootTeamId(sql: Sql, teamId: string) {
  const teams = await sql.all<{ id: string; parent_team_id: string | null }>("SELECT id, parent_team_id FROM teams");
  const byId = new Map(teams.map((team) => [team.id, team]));
  let cursor = teamId;
  const seen = new Set<string>();
  while (byId.get(cursor)?.parent_team_id && !seen.has(cursor)) {
    seen.add(cursor);
    cursor = byId.get(cursor)?.parent_team_id ?? cursor;
  }
  return cursor;
}

async function editableIds(sql: Sql, actorId: string, platform: boolean) {
  if (platform) {
    const rows = await sql.all<{ id: string }>("SELECT id FROM agents");
    return new Set(rows.map((row) => row.id));
  }
  const line = await downline(sql, actorId);
  return new Set(line.map((person) => person.id));
}

async function recruitSources(sql: Sql, people: PersonRow[], editable: Set<string>, today: string): Promise<RecruitSource[]> {
  const ids = people.map((person) => person.id);
  if (!ids.length) return [];
  const rows = await sql.all<RecruitRow>(
    `SELECT r.id, r.owner_agent_id, r.name, r.city, r.state, r.stage, r.stage_changed_at, r.linked_agent_id,
            b.notes, b.onboarding_percent, b.sponsor_name
     FROM recruits r
     LEFT JOIN recruit_board b ON b.recruit_id = r.id
     WHERE r.owner_agent_id IN (${ids.map(() => "?").join(", ")})
     ORDER BY r.name`,
    ids,
  );
  if (!rows.length) return [];
  const steps = await sql.all<{ recruit_id: string; done_at: string | null }>(
    `SELECT recruit_id, done_at FROM recruit_steps WHERE recruit_id IN (${rows.map(() => "?").join(", ")})`,
    rows.map((row) => row.id),
  );
  const names = new Map(people.map((person) => [person.id, person.name]));
  return rows.map((row) => {
    const mine = steps.filter((step) => step.recruit_id === row.id);
    const done = mine.filter((step) => step.done_at).length;
    const derived = onboardingFromSteps(done, mine.length || 4);
    return {
      id: row.id,
      name: row.name,
      city: row.city,
      state: row.state,
      stage: row.stage,
      daysInStage: daysInStage(row.stage_changed_at, today),
      onboardingPercent: row.onboarding_percent == null ? derived : Number(row.onboarding_percent),
      notes: row.notes ?? "",
      sponsor: (row.sponsor_name ?? "").trim() || names.get(row.owner_agent_id) || "",
      ownerAgentId: row.owner_agent_id,
      linkedAgentId: row.linked_agent_id,
      viewOnly: !editable.has(row.owner_agent_id),
    };
  });
}

function agentSources(people: PersonRow[], editable: Set<string>, today: string): AgentSource[] {
  const input: HierarchyInput[] = people.map((person) => ({
    id: person.id,
    name: person.name,
    role: person.role,
    compLevel: Number(person.comp_level) || 0,
    you: false,
    teamId: person.team_id,
    parentTeamId: person.parent_team_id,
    ownApYtd: 0,
    ownDeals: 0,
  }));
  const parents = reportsTo(input);
  const names = new Map(people.map((person) => [person.id, person.name]));
  return people.map((person) => ({
    id: person.id,
    name: person.name,
    city: "",
    state: person.resident_state ?? "",
    daysInStage: daysInStage(person.member_since || person.created_at, today),
    sponsor: names.get(parents.get(person.id) ?? "") ?? "",
    viewOnly: !editable.has(person.id),
  }));
}

async function ytdByAgent(sql: Sql, ids: string[], today: string) {
  const map = new Map<string, { ap: number; deals: number }>();
  if (!ids.length) return map;
  const rows = await sql.all<PolicyRow>(
    `SELECT agent_id, annual_premium, pipeline_status, sold_date, created_at FROM policies WHERE agent_id IN (${ids.map(() => "?").join(", ")})`,
    ids,
  );
  const year = today.slice(0, 4);
  for (const row of rows) {
    if (row.pipeline_status === "Cancelled" || row.pipeline_status === "Surrendered") continue;
    const day = (row.sold_date || row.created_at || "").slice(0, 10);
    if (!day.startsWith(year) || day > today) continue;
    const current = map.get(row.agent_id) ?? { ap: 0, deals: 0 };
    current.deals += 1;
    current.ap += Number(row.annual_premium) > 0 ? Number(row.annual_premium) : 0;
    map.set(row.agent_id, current);
  }
  for (const value of map.values()) value.ap = Math.round(value.ap * 100) / 100;
  return map;
}

async function agentName(sql: Sql, id: string) {
  const row = await sql.get<{ name: string }>("SELECT name FROM agents WHERE id = ?", [id]);
  return row?.name ?? "";
}

async function assertAgent(sql: Sql, actorId: string) {
  const row = await sql.get("SELECT id FROM agents WHERE id = ?", [actorId]);
  if (!row) throw new HttpError("That account was not found.", 404);
}
