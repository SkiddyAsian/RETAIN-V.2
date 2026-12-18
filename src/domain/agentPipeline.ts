/** Six-stage agent recruiting and onboarding board. */

export const STALL_DAYS = 45;

export const AGENT_PIPELINE_STAGES = [
  { id: "Outreach", label: "Outreach", tint: "slate" },
  { id: "Studying", label: "Studying", tint: "blue" },
  { id: "Exam passed", label: "Exam passed · applying for license", tint: "teal" },
  { id: "Contracting", label: "Contracting", tint: "gold" },
  { id: "Training", label: "Training", tint: "emerald" },
  { id: "Active Agent", label: "Active Agent", tint: "green" },
] as const;

export type AgentStage = (typeof AGENT_PIPELINE_STAGES)[number]["id"];
export type TeamScope = "team" | "agency";

export type BoardCard = {
  id: string;
  name: string;
  city: string;
  state: string;
  stage: AgentStage;
  daysInStage: number;
  onboardingPercent: number | null;
  notes: string;
  sponsor: string;
  viewOnly: boolean;
  kind: "recruit" | "agent";
};

export type RecruitSource = {
  id: string;
  name: string;
  city: string;
  state: string;
  stage: string;
  daysInStage: number;
  onboardingPercent: number | null;
  notes: string;
  sponsor: string;
  ownerAgentId: string;
  linkedAgentId: string | null;
  viewOnly: boolean;
};

export type AgentSource = {
  id: string;
  name: string;
  city: string;
  state: string;
  daysInStage: number;
  sponsor: string;
  viewOnly: boolean;
};

export function teamScope(value: string | null | undefined): TeamScope {
  return value === "agency" ? "agency" : "team";
}

export function isAgentStage(stage: string): stage is AgentStage {
  return AGENT_PIPELINE_STAGES.some((item) => item.id === stage);
}

export function agentStageLabel(stage: string): string {
  return AGENT_PIPELINE_STAGES.find((item) => item.id === stage)?.label ?? stage;
}

export function daysInStage(changedAt: string, today: string): number {
  const start = changedAt.slice(0, 10);
  const end = today.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end) || start >= end) return 0;
  return Math.max(0, Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000));
}

export function onboardingFromSteps(done: number, total: number): number {
  if (!total || done <= 0) return 0;
  return Math.round((Math.min(done, total) / total) * 100);
}

export function normalizeOnboarding(value: number | null): number | null {
  if (value == null) return null;
  if (!Number.isFinite(value) || value < 0 || value > 100) throw new Error("Enter an onboarding percent from 0 to 100.");
  return Math.round(value);
}

export function locationLabel(city: string, state: string): string {
  const left = city.trim();
  const right = state.trim();
  if (left && right) return `${left}, ${right}`;
  return left || right;
}

export function daysPill(days: number): string {
  return `${Math.max(0, Math.round(days))}d`;
}

export function onboardingPill(percent: number | null): string | null {
  if (percent == null || !Number.isFinite(percent)) return null;
  return `${Math.round(percent)}% onboarding`;
}

/** Long stays outside Active Agent read as stalled. Active agents are already placed. */
export function isStalled(days: number, stage: string): boolean {
  return stage !== "Active Agent" && days >= STALL_DAYS;
}

function stageIndex(stage: string): number {
  const index = AGENT_PIPELINE_STAGES.findIndex((item) => item.id === stage);
  return index < 0 ? AGENT_PIPELINE_STAGES.length : index;
}

/**
 * Recruits keep the stage already saved for them.
 * An active agent with no linked recruit lands in Active Agent.
 * A linked recruit replaces that synthetic card so the person is not listed twice.
 */
export function buildAgentBoard(recruits: RecruitSource[], agents: AgentSource[]): BoardCard[] {
  const linked = new Set<string>();
  const cards: BoardCard[] = [];
  for (const recruit of recruits) {
    if (!isAgentStage(recruit.stage)) continue;
    if (recruit.linkedAgentId) {
      if (linked.has(recruit.linkedAgentId)) continue;
      linked.add(recruit.linkedAgentId);
    }
    cards.push({
      id: recruit.id,
      name: recruit.name,
      city: recruit.city,
      state: recruit.state,
      stage: recruit.stage,
      daysInStage: recruit.daysInStage,
      onboardingPercent: recruit.onboardingPercent,
      notes: recruit.notes,
      sponsor: recruit.sponsor,
      viewOnly: recruit.viewOnly,
      kind: "recruit",
    });
  }
  for (const agent of agents) {
    if (linked.has(agent.id)) continue;
    cards.push({
      id: `agent:${agent.id}`,
      name: agent.name,
      city: agent.city,
      state: agent.state,
      stage: "Active Agent",
      daysInStage: agent.daysInStage,
      onboardingPercent: null,
      notes: "",
      sponsor: agent.sponsor,
      viewOnly: agent.viewOnly,
      kind: "agent",
    });
  }
  return cards.sort((a, b) => stageIndex(a.stage) - stageIndex(b.stage) || b.daysInStage - a.daysInStage || a.name.localeCompare(b.name));
}

export function stageCounts(cards: BoardCard[]): { stage: AgentStage; label: string; count: number }[] {
  return AGENT_PIPELINE_STAGES.map((item) => ({
    stage: item.id,
    label: item.label,
    count: cards.filter((card) => card.stage === item.id).length,
  }));
}

/** Move one editable card. A new stage starts its days-in-stage count over. */
export function placeOnStage(cards: BoardCard[], id: string, stage: string): BoardCard[] {
  if (!isAgentStage(stage)) throw new Error("Pick a recruiting stage.");
  const current = cards.find((card) => card.id === id);
  if (!current) throw new Error("That recruit was not found.");
  if (current.viewOnly) throw new Error("You can view that card, but only the sponsor can move it.");
  if (current.stage === stage) return cards;
  return cards.map((card) => (card.id === id ? { ...card, stage, daysInStage: 0 } : card));
}
