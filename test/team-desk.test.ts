import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  AGENT_PIPELINE_STAGES,
  buildAgentBoard,
  daysPill,
  isStalled,
  normalizeOnboarding,
  onboardingPill,
  placeOnStage,
  type AgentSource,
  type BoardCard,
  type RecruitSource,
} from "../src/domain/agentPipeline";
import { pipelineScopeLabels } from "../src/domain/pipelineBoard";
import {
  HIERARCHY_CARD,
  buildHierarchy,
  fitView,
  flattenHierarchy,
  hierarchyIndicator,
  hierarchySearch,
  hierarchyStats,
  layoutHierarchy,
  nextZoom,
  resetView,
  roleLine,
  zoomLabel,
  type HierarchyInput,
} from "../src/domain/teamGraph";
import { saveOwnRecruit } from "../src/server/agency";
import { submitDeal } from "../src/server/desk";
import { insertAgent } from "../src/server/repo";
import { agentPipeline, savePipelineCard, teamHierarchy } from "../src/server/team-board";
import { createChildTeam, createTeam, getMembership, placeOnTeam } from "../src/server/teams";
import { createSql } from "./helpers";

const now = "2026-11-23T18:00:00.000Z";
const today = "2026-11-23";

function personInput(patch: Partial<HierarchyInput> & Pick<HierarchyInput, "id" | "name" | "role">): HierarchyInput {
  return {
    compLevel: 80,
    you: false,
    teamId: "palace",
    parentTeamId: null,
    ownApYtd: 0,
    ownDeals: 0,
    ...patch,
  };
}

function card(patch: Partial<BoardCard> & Pick<BoardCard, "id" | "stage">): BoardCard {
  return {
    name: patch.id,
    city: "",
    state: "",
    daysInStage: 3,
    onboardingPercent: 10,
    notes: "",
    sponsor: "Morgan",
    viewOnly: false,
    kind: "recruit",
    ...patch,
  };
}

describe("policy pipeline scopes", () => {
  it("keeps My Policies and My Downline and leaves Building off the policy page", () => {
    expect(pipelineScopeLabels(false)).toEqual(["My Policies"]);
    expect(pipelineScopeLabels(true)).toEqual(["My Policies", "My Downline"]);
    expect(pipelineScopeLabels(true).join(" ")).not.toMatch(/Building/);
    const page = readFileSync(new URL("../src/client/pages/PipelinePage.tsx", import.meta.url), "utf8");
    expect(page).not.toMatch(/Building/);
    expect(page).toContain("pipelineScopeLabels");
    expect(page).toContain('aria-label="Pipeline scope"');
    expect(page).toContain("Carrier mix");
    expect(page).toContain("AP money flow");
    expect(page).toContain('data-testid="deal-board"');
    expect(page).not.toContain("\u2014");
  });
});

describe("agent hierarchy", () => {
  const people: HierarchyInput[] = [
    personInput({ id: "mgr", name: "Morgan Hale", role: "manager", compLevel: 115, you: true, ownApYtd: 0, ownDeals: 0 }),
    personInput({ id: "ada", name: "Ada Cole", role: "agent", compLevel: 80, ownApYtd: 1200, ownDeals: 1 }),
    personInput({ id: "ben", name: "Ben Cole", role: "manager", compLevel: 100, teamId: "child", parentTeamId: "palace", ownApYtd: 800, ownDeals: 1 }),
    personInput({ id: "cy", name: "Cy Cole", role: "agent", compLevel: 70, teamId: "child", parentTeamId: "palace", ownApYtd: 0, ownDeals: 0 }),
  ];

  it("rolls team production up the tree without counting a policy twice", () => {
    const roots = buildHierarchy(people, "mgr");
    expect(roots).toHaveLength(1);
    expect(roots[0]?.children.map((node) => node.name)).toEqual(["Ben Cole", "Ada Cole"]);
    expect(roots[0]?.children[0]?.children.map((node) => node.name)).toEqual(["Cy Cole"]);
    expect(roots[0]).toMatchObject({ teamApYtd: 2000, teamDeals: 2, teamSize: 3, depth: 0 });
    expect(roots[0]?.children[0]).toMatchObject({ teamApYtd: 800, teamDeals: 1, teamSize: 1 });
    expect(roots[0]?.children[1]).toMatchObject({ teamApYtd: 1200, teamSize: 0 });
    expect(hierarchyStats(roots)).toEqual({ agents: 4, levels: 3, totalApYtd: 2000, totalDeals: 2 });
    expect(roleLine("manager", 115)).toBe("MANAGER · 115%");
    expect(roleLine("agent", 80)).toBe("AGENT · 80%");
    expect(hierarchyIndicator("team")).toBe("Your downline");
    expect(hierarchyIndicator("agency")).toBe("Whole agency");
  });

  it("lays cards under their manager with curved connectors and honors collapse, search, and zoom", () => {
    const roots = buildHierarchy(people, "mgr");
    const layout = layoutHierarchy(roots, new Set());
    const manager = layout.nodes.find((node) => node.id === "mgr");
    const ada = layout.nodes.find((node) => node.id === "ada");
    const ben = layout.nodes.find((node) => node.id === "ben");
    const cy = layout.nodes.find((node) => node.id === "cy");
    expect(manager && ada && ben && cy).toBeTruthy();
    expect(ada!.y).toBe(manager!.y + HIERARCHY_CARD.height + HIERARCHY_CARD.gapY);
    expect(cy!.y).toBeGreaterThan(ben!.y);
    const kids = [ben!, ada!].sort((a, b) => a.x - b.x);
    const mid = (kids[0]!.x + kids[1]!.x) / 2 + HIERARCHY_CARD.width / 2;
    expect(manager!.x + HIERARCHY_CARD.width / 2).toBeCloseTo(mid, 0);
    expect(layout.edges).toHaveLength(3);
    expect(layout.edges.every((edge) => edge.d.startsWith("M ") && edge.d.includes(" C "))).toBe(true);

    const collapsed = layoutHierarchy(roots, new Set(["ben"]));
    expect(collapsed.nodes.map((node) => node.id).sort()).toEqual(["ada", "ben", "mgr"]);
    expect(collapsed.edges.map((edge) => edge.to).sort()).toEqual(["ada", "ben"]);

    const found = hierarchySearch(roots, "cy");
    expect(found.matchIds).toEqual(["cy"]);
    expect(found.visibleIds.sort()).toEqual(["ben", "cy", "mgr"]);
    expect(hierarchySearch(roots, "").visibleIds).toHaveLength(4);

    expect(nextZoom(0.7, "in")).toBe(0.8);
    expect(nextZoom(1.6, "in")).toBe(1.6);
    expect(nextZoom(0.4, "out")).toBe(0.4);
    expect(zoomLabel(0.7)).toBe("70%");
    expect(zoomLabel(1)).toBe("100%");
    expect(resetView()).toEqual({ zoom: 1, panX: 24, panY: 24 });
    const fitted = fitView(1000, 400, 760, 420);
    expect(fitted.zoom).toBeLessThan(1);
    expect(fitted.zoom).toBeGreaterThanOrEqual(0.4);
  });
});

describe("agent recruiting pipeline", () => {
  const recruit = (patch: Partial<RecruitSource> & Pick<RecruitSource, "id" | "stage">): RecruitSource => ({
    name: "Nia Cole",
    city: "Austin",
    state: "TX",
    daysInStage: 10,
    onboardingPercent: 7,
    notes: "",
    sponsor: "Morgan Hale",
    ownerAgentId: "mgr",
    linkedAgentId: null,
    viewOnly: false,
    ...patch,
  });
  const agent = (patch: Partial<AgentSource> & Pick<AgentSource, "id" | "name">): AgentSource => ({
    city: "",
    state: "TX",
    daysInStage: 12,
    sponsor: "Morgan Hale",
    viewOnly: false,
    ...patch,
  });

  it("uses the six onboarding stages and keeps saved recruits beside active agents", () => {
    expect(AGENT_PIPELINE_STAGES.map((stage) => stage.label)).toEqual([
      "Outreach",
      "Studying",
      "Exam passed · applying for license",
      "Contracting",
      "Training",
      "Active Agent",
    ]);
    expect(AGENT_PIPELINE_STAGES.map((stage) => stage.label).join(" ")).not.toContain("\u2014");
    const cards = buildAgentBoard(
      [
        recruit({ id: "r1", stage: "Studying", daysInStage: 49, onboardingPercent: 64 }),
        recruit({ id: "r2", name: "Jon Hale", stage: "Active Agent", linkedAgentId: "jon", onboardingPercent: 100 }),
        recruit({ id: "old", stage: "Archived" }),
      ],
      [agent({ id: "jon", name: "Jon Hale" }), agent({ id: "ada", name: "Ada Cole", city: "Dallas" })],
    );
    expect(cards.map((item) => [item.name, item.stage, item.id])).toEqual([
      ["Nia Cole", "Studying", "r1"],
      ["Ada Cole", "Active Agent", "agent:ada"],
      ["Jon Hale", "Active Agent", "r2"],
    ]);
    expect(isStalled(49, "Studying")).toBe(true);
    expect(isStalled(44, "Studying")).toBe(false);
    expect(isStalled(120, "Active Agent")).toBe(false);
    expect(daysPill(49)).toBe("49d");
    expect(onboardingPill(64)).toBe("64% onboarding");
    expect(onboardingPill(7)).toBe("7% onboarding");
    expect(onboardingPill(null)).toBeNull();
    expect(normalizeOnboarding(64.4)).toBe(64);
    expect(() => normalizeOnboarding(140)).toThrow(/0 to 100/);
  });

  it("moves a card through every stage and refuses a stage that is not on the board", () => {
    let cards = [card({ id: "r1", stage: "Outreach", daysInStage: 73 })];
    for (const stage of AGENT_PIPELINE_STAGES) {
      cards = placeOnStage(cards, "r1", stage.id);
      expect(cards[0]?.stage).toBe(stage.id);
    }
    expect(cards[0]?.daysInStage).toBe(0);
    expect(() => placeOnStage(cards, "r1", "Archived")).toThrow(/recruiting stage/);
    expect(() => placeOnStage([{ ...cards[0]!, viewOnly: true }], "r1", "Training")).toThrow(/sponsor/);
  });
});

describe("team hierarchy and pipeline data", () => {
  it("builds the downline tree from policies and persists stage moves for recruits and active agents", async () => {
    const sql = createSql();
    const migration = readFileSync(new URL("../migrations/0020_recruit_board.sql", import.meta.url), "utf8");
    for (const statement of migration.split(";").map((item) => item.trim()).filter(Boolean)) await sql.run(statement);

    async function person(email: string) {
      return insertAgent(sql, { email, passwordHash: "x", name: email.split("@")[0] ?? email, phone: "555-010-1111", agencyName: "North Desk", subscriptionStatus: "active", trialEndsAt: null, now });
    }
    const manager = await person("manager@example.com");
    const agent = await person("agent@example.com");
    const peer = await person("peer@example.com");
    const child = await person("child@example.com");
    const grand = await person("grand@example.com");
    const outsider = await person("outsider@example.com");
    const owner = await person("owner@example.com");
    await sql.run("UPDATE agents SET comp_level = 115 WHERE id = ?", [manager.id]);
    await sql.run("UPDATE agents SET comp_level = 80, resident_state = 'TX' WHERE id = ?", [agent.id]);
    await createTeam(sql, manager.id, "North", now);
    const root = await getMembership(sql, manager.id);
    await placeOnTeam(sql, agent.id, root!.team.id, "agent", now);
    await placeOnTeam(sql, peer.id, root!.team.id, "agent", now);
    const childTeam = await createChildTeam(sql, child.id, root!.team, "Child desk", now);
    await createChildTeam(sql, grand.id, childTeam, "Grand desk", now);
    await createTeam(sql, outsider.id, "Other", now);

    const deal = { annualPremium: 1200, carrier: "Aetna", product: "ACC Final Expense Level Benefit", effectiveDate: "2026-12-01", needsCancel: false as const, pipeline: "Underwriting" as const };
    await submitDeal(sql, agent.id, { ...deal, clientName: "Agent Client", phone: "555-010-2222", policyNumber: "A-1", soldDate: "2026-06-01" }, now);
    await submitDeal(sql, child.id, { ...deal, annualPremium: 800, clientName: "Child Client", phone: "555-010-2224", policyNumber: "C-1", soldDate: "2026-03-02" }, now);
    await submitDeal(sql, grand.id, { ...deal, annualPremium: 5000, clientName: "Grand Client", phone: "555-010-2225", policyNumber: "G-1", soldDate: "2025-12-01" }, now);
    await submitDeal(sql, peer.id, { ...deal, annualPremium: 9999, clientName: "Cancelled Client", phone: "555-010-2223", policyNumber: "P-1", soldDate: "2026-04-04" }, now);
    await sql.run("UPDATE policies SET pipeline_status = 'Cancelled' WHERE policy_number = 'P-1'");
    await submitDeal(sql, outsider.id, { ...deal, clientName: "Outside Client", phone: "555-010-2226", policyNumber: "O-1", soldDate: "2026-05-05" }, now);

    await saveOwnRecruit(sql, agent.id, { name: "Nia Cole", city: "Austin", state: "TX", stage: "Studying" }, "2026-10-05T00:00:00.000Z");
    await saveOwnRecruit(sql, outsider.id, { name: "Outside Recruit", stage: "Outreach" }, now);

    const tree = await teamHierarchy(sql, manager.id, "team", today);
    expect(tree.roots.map((node) => node.name)).toEqual(["manager"]);
    expect(roleLine(tree.roots[0]!.role, tree.roots[0]!.compLevel)).toBe("MANAGER · 115%");
    expect(tree.roots[0]?.children.map((node) => node.name)).toEqual(["child", "agent", "peer"]);
    expect(tree.roots[0]?.children[0]?.children.map((node) => node.name)).toEqual(["grand"]);
    expect(tree.stats).toEqual({ agents: 5, levels: 3, totalApYtd: 2000, totalDeals: 2 });
    expect(flattenHierarchy(tree.roots).map((node) => node.name)).not.toContain("outsider");

    const childTeamView = await teamHierarchy(sql, child.id, "team", today);
    expect(childTeamView.roots.map((node) => node.name)).toEqual(["child"]);
    expect(childTeamView.stats.agents).toBe(2);
    expect(childTeamView.stats.totalApYtd).toBe(800);

    const agency = await teamHierarchy(sql, child.id, "agency", today);
    expect(agency.roots.map((node) => node.name)).toEqual(["manager"]);
    expect(agency.stats.agents).toBe(5);
    expect(flattenHierarchy(agency.roots).map((node) => node.name)).not.toContain("outsider");

    const platform = await teamHierarchy(sql, owner.id, "agency", today, true);
    expect(flattenHierarchy(platform.roots).map((node) => node.name)).toEqual(expect.arrayContaining(["manager", "outsider", "owner"]));

    const board = await agentPipeline(sql, manager.id, "team", today);
    const nia = board.cards.find((item) => item.name === "Nia Cole");
    expect(nia).toMatchObject({ stage: "Studying", city: "Austin", state: "TX", daysInStage: 49, onboardingPercent: 0 });
    expect(isStalled(nia!.daysInStage, nia!.stage)).toBe(true);
    expect(board.cards.find((item) => item.name === "Outside Recruit")).toBeUndefined();
    expect(board.cards.find((item) => item.id === `agent:${peer.id}`)?.stage).toBe("Active Agent");
    expect(board.cards.find((item) => item.id === `agent:${agent.id}`)?.stage).toBe("Active Agent");
    expect(board.stages.map((stage) => stage.stage)).toEqual(AGENT_PIPELINE_STAGES.map((stage) => stage.id));

    await savePipelineCard(sql, manager.id, { id: nia!.id, onboardingPercent: 64, notes: "Licensing class on Tuesdays", sponsor: "Morgan Hale" }, now);
    let moved = nia!.id;
    for (const stage of ["Exam passed", "Contracting", "Training", "Active Agent"] as const) {
      moved = await savePipelineCard(sql, manager.id, { id: moved, stage }, now);
    }
    const after = await agentPipeline(sql, manager.id, "team", today);
    expect(after.cards.find((item) => item.id === nia!.id)).toMatchObject({
      stage: "Active Agent",
      daysInStage: 0,
      onboardingPercent: 64,
      notes: "Licensing class on Tuesdays",
      sponsor: "Morgan Hale",
    });

    const linked = await savePipelineCard(sql, manager.id, { id: `agent:${peer.id}`, stage: "Training", city: "Dallas", state: "TX" }, now);
    const trained = await agentPipeline(sql, manager.id, "team", today);
    expect(trained.cards.find((item) => item.id === linked)).toMatchObject({ name: "peer", stage: "Training", city: "Dallas", state: "TX" });
    expect(trained.cards.some((item) => item.id === `agent:${peer.id}`)).toBe(false);
    const row = await sql.get<{ linked_agent_id: string }>("SELECT linked_agent_id FROM recruits WHERE id = ?", [linked]);
    expect(row?.linked_agent_id).toBe(peer.id);

    await expect(savePipelineCard(sql, agent.id, { id: linked, stage: "Outreach" }, now)).rejects.toThrow(/sponsor/);
    const created = await savePipelineCard(sql, agent.id, { name: "Riley Quinn", city: "Denver", state: "CO", stage: "Outreach", onboardingPercent: 7, notes: "Intro call" }, now);
    const mine = await agentPipeline(sql, agent.id, "team", today);
    expect(mine.cards.find((item) => item.id === created)).toMatchObject({ stage: "Outreach", onboardingPercent: 7, city: "Denver", state: "CO" });
    expect(mine.cards.map((item) => item.name)).not.toContain("peer");
  });
});
