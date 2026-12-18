import { useEffect, useMemo, useState } from "react";
import { Check, ChevronDown, Plus, Search, Star, X } from "lucide-react";
import { useAuth } from "../auth";
import { Notice } from "../components/Shell";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { ApiError, api } from "../lib/api";
import { cn } from "../lib/cn";
import { formatDate } from "../../domain/values";
import type { PipelineStatus } from "../../domain/pipeline";
import {
  STAGE_FILTERS,
  boardSummary,
  carrierMix,
  cashflowSteps,
  checklistFor,
  coachTip,
  coverageLabel,
  dealCountLabel,
  dealNeedsAttention,
  expandedDealId,
  formatBoardMoney,
  initials,
  monthlyPremium,
  stageCards,
  stageLabel,
  toggleDeal,
  type FlowStep,
} from "../../domain/pipelineBoard";

type Status = PipelineStatus;
type Policy = {
  id: string;
  agentId: string;
  agentName: string;
  viewOnly: boolean;
  clientName: string;
  phone: string;
  carrier: string;
  product: string;
  policyNumber: string;
  pipeline: Status;
  soldDate: string;
  effectiveDate: string | null;
  annualPremium: number | null;
  daysInStatus: number;
  needsAttention: boolean;
};
type AgentRow = {
  id: string;
  name: string;
  viewOnly?: boolean;
  submitted: number;
  underwriting: number;
  approved: number;
  issuePaid: number;
  cancelled: number;
  premium: number;
  role?: string;
  teamName?: string;
  compLevel?: number;
};
type Desk = {
  view: "mine" | "downline";
  canSeeDownline: boolean;
  summary: { premium: number; deals: number; missingPremium: number; averagePremium: number; byStatus: { status: Status; count: number; premium: number }[] };
  attention: Policy[];
  series: { day: string; premium: number }[];
  agents: AgentRow[];
  policies: Policy[];
  teams?: { id: string; name: string }[];
};
type Recruit = { id: string; name: string; city: string; state: string; stage: string; daysInStage: number; progress: number; compLevel: number; ownerAgentId?: string };
type BuildingAgent = { id: string; name: string; email: string; role: string; teamName: string; compLevel: number; viewOnly: boolean };
type TreeNode = { id: string; name: string; role: string; depth: number; children: TreeNode[] };
type Building = {
  scope: "self" | "full" | "platform";
  teams?: { id: string; name: string }[];
  dashboard: { recruits: number; downline: number; stages: { stage: string; count: number }[] };
  recruits: Recruit[];
  agents: BuildingAgent[];
  hierarchy: TreeNode;
};
type CrmTask = { id: string; title: string; policy_id: string | null; done_at: string | null };

const frames = ["mtd", "ytd", "all"] as const;
type Frame = (typeof frames)[number];
const frameLabel: Record<Frame, string> = { mtd: "MTD", ytd: "YTD", all: "All time" };
const stages = ["Outreach", "Studying", "Exam passed", "Contracting", "Training", "Active Agent"];
const statusOrder: Status[] = ["Underwriting", "Approved", "Issue Paid", "Cancelled"];
const nextStatus: Record<Status, Status[]> = {
  Underwriting: ["Approved", "Cancelled"],
  Approved: ["Issue Paid", "Cancelled"],
  "Issue Paid": ["Cancelled"],
  Cancelled: [],
};
type Section = "mine" | "downline" | "building";

export function PipelinePage() {
  return <PipelineDesk mode="personal" />;
}

export function PipelineDesk({ mode }: { mode: "personal" | "platform" }) {
  const { agent } = useAuth();
  const showDownline = mode === "platform" || Boolean(agent?.platformOwner || agent?.teamRole === "manager");
  const [view, setView] = useState<Section>("mine");
  const [frame, setFrame] = useState<Frame>(mode === "platform" ? "all" : "mtd");
  const [status, setStatus] = useState<Status | "">("");
  const [query, setQuery] = useState("");
  const [agentId, setAgentId] = useState("");
  const [teamId, setTeamId] = useState("");
  const [teams, setTeams] = useState<{ id: string; name: string }[]>([]);
  const [desk, setDesk] = useState<Desk | null>(null);
  const [building, setBuilding] = useState<Building | null>(null);
  const [tab, setTab] = useState("dashboard");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [choice, setChoice] = useState<{ key: string; id: string } | null>(null);
  const [tasks, setTasks] = useState<CrmTask[]>([]);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const bump = () => setRevision((value) => value + 1);
    window.addEventListener("retain:refresh", bump);
    return () => window.removeEventListener("retain:refresh", bump);
  }, []);

  useEffect(() => {
    const base = mode === "platform" ? "/api/admin/pipeline" : "/api/pipeline";
    if (view === "building") {
      const params = new URLSearchParams({ view: "building" });
      if (teamId) params.set("teamId", teamId);
      void api<Building>(`${base}?${params}`)
        .then((result) => {
          setBuilding(result);
          if (result.teams) setTeams(result.teams);
        })
        .catch((caught) => setError(caught instanceof ApiError ? caught.message : "Could not load Building."));
      return;
    }
    const params = new URLSearchParams({ view, timeframe: frame });
    if (agentId) params.set("agentId", agentId);
    if (teamId) params.set("teamId", teamId);
    void api<Desk>(`${base}?${params}`)
      .then((result) => {
        setDesk(result);
        if (result.teams) setTeams(result.teams);
        setError("");
      })
      .catch((caught) => setError(caught instanceof ApiError ? caught.message : "Could not load My Pipeline."));
  }, [view, frame, agentId, teamId, mode, revision]);

  useEffect(() => {
    if (mode === "platform" || view === "building") return;
    void api<{ tasks: CrmTask[] }>("/api/crm")
      .then((result) => setTasks(result.tasks ?? []))
      .catch(() => setTasks([]));
  }, [mode, view, revision]);

  const policies = desk?.policies ?? [];
  const needle = query.trim().toLowerCase();
  const searched = policies.filter((row) => !needle || `${row.clientName} ${row.carrier} ${row.product} ${row.policyNumber} ${row.agentName}`.toLowerCase().includes(needle));
  const filtered = searched.filter((row) => !status || row.pipeline === status);
  const summary = useMemo(() => boardSummary(policies), [policies]);
  const cards = useMemo(() => stageCards(policies), [policies]);
  const mix = useMemo(() => carrierMix(policies), [policies]);
  const showRep = mode === "platform" || view === "downline";
  const recruits = (building?.recruits ?? []).filter((recruit) => !agentId || recruit.ownerAgentId === agentId);
  const roster = view === "building" ? building?.agents ?? [] : desk?.agents ?? [];
  const groups = statusOrder
    .map((item) => ({ status: item, rows: sortDeals(filtered.filter((row) => row.pipeline === item)) }))
    .filter((group) => group.rows.length);
  const visibleKey = groups.flatMap((group) => group.rows.map((row) => row.id)).join("|");
  const visibleIds = visibleKey ? visibleKey.split("|") : [];
  // Keep the agent's pick for this list, including a collapse. A new list opens its first deal.
  const openId = choice?.id && visibleIds.includes(choice.id)
    ? choice.id
    : choice?.key === visibleKey
      ? ""
      : expandedDealId(visibleIds, "");

  async function reloadBuilding() {
    const base = mode === "platform" ? "/api/admin/pipeline" : "/api/pipeline";
    const params = new URLSearchParams({ view: "building" });
    if (teamId) params.set("teamId", teamId);
    const result = await api<Building>(`${base}?${params}`);
    setBuilding(result);
    if (result.teams) setTeams(result.teams);
  }

  async function move(row: Policy, pipeline: Status) {
    setError("");
    try {
      await api(`/api/deals/${row.id}`, { method: "PATCH", body: JSON.stringify({ pipeline }) });
      setRevision((value) => value + 1);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not update that policy.");
    }
  }

  async function toggleTask(id: string) {
    setError("");
    try {
      await api(`/api/crm/tasks/${id}/toggle`, { method: "POST" });
      setRevision((value) => value + 1);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not update that step.");
    }
  }

  function pickStatus(next: Status) {
    setStatus((current) => (current === next ? "" : next));
  }

  return (
    <div className="pp-deck" data-testid="pipeline-deck">
      <header className="pp-top">
        <div>
          {mode === "platform" ? <p className="pp-kicker">Owner</p> : null}
          <h1>{mode === "platform" ? "Platform pipeline" : "Pipeline"}</h1>
          <p className="pp-sub">{blurb(mode, view, building?.scope)}</p>
        </div>
        <div className="pp-actions">
          {view !== "building" ? (
            <label className="pp-search">
              <Search className="h-4 w-4 shrink-0" />
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search clients or carriers" aria-label="Search clients or carriers" />
            </label>
          ) : null}
          <button type="button" className="pp-add" onClick={() => window.dispatchEvent(new Event("retain:deal"))}>
            <Plus className="h-3.5 w-3.5" /> Add deal
          </button>
        </div>
      </header>

      <div className="pp-tools">
        <div className="pp-seg" role="tablist" aria-label="Pipeline scope">
          <button type="button" aria-pressed={view === "mine"} onClick={() => { setView("mine"); if (mode === "personal") setAgentId(""); setError(""); }}>My Policies</button>
          {showDownline ? <button type="button" aria-pressed={view === "downline"} onClick={() => { setView("downline"); setError(""); }}>My Downline</button> : null}
          <button type="button" aria-pressed={view === "building"} onClick={() => { setView("building"); setTab("dashboard"); setError(""); }}>Building</button>
        </div>
        {view !== "building" ? (
          <div className="pp-seg" aria-label="Timeframe">
            {frames.map((item) => (
              <button key={item} type="button" aria-pressed={frame === item} onClick={() => setFrame(item)}>{frameLabel[item]}</button>
            ))}
          </div>
        ) : null}
      </div>

      {mode === "platform" ? (
        <div className="pp-filters">
          <select aria-label="Team" value={teamId} onChange={(event) => { setTeamId(event.target.value); setAgentId(""); }}>
            <option value="">All teams</option>
            {teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
          </select>
          <select aria-label="Agent" value={agentId} onChange={(event) => setAgentId(event.target.value)}>
            <option value="">All agents</option>
            {roster.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select>
        </div>
      ) : null}
      {error ? <Notice>{error}</Notice> : null}

      {view === "building" ? (
        <div className="pp-build">
          <BuildingView
            building={building}
            tab={tab}
            setTab={setTab}
            recruits={recruits}
            name={name}
            setName={setName}
            onAdd={() => {
              void api("/api/pipeline/recruits", { method: "POST", body: JSON.stringify({ name, stage: "Outreach" }) })
                .then(() => { setName(""); return reloadBuilding(); })
                .catch((caught) => setError(caught instanceof ApiError ? caught.message : "Could not add that recruit."));
            }}
          />
        </div>
      ) : !desk ? (
        <p className="pp-quiet">Loading pipeline...</p>
      ) : (
        <>
          <section className="pp-overview">
            <div className="pp-kpis">
              <article className="pp-kpi"><small>Total pipeline AP</small><b>{formatBoardMoney(summary.premium)}</b></article>
              <article className="pp-kpi"><small>Active deals</small><b>{summary.deals}</b></article>
              <article className="pp-kpi"><small>Avg monthly premium</small><b>{formatBoardMoney(summary.averageMonthly)}<span className="unit">/mo</span></b></article>
              <article className="pp-kpi"><small>Issue paid{frame === "all" ? "" : ` ${frameLabel[frame]}`}</small><b>{formatBoardMoney(summary.issuePaid)}</b></article>
            </div>
            <CarrierMix rows={mix.rows} missing={mix.missing} />
          </section>

          <section className="pp-stages" aria-label="Stage totals">
            <div className="pp-stages-head">
              <b>AP money flow</b>
              <span>Annual premium by stage, {frameLabel[frame]}</span>
            </div>
            <div className="pp-flow-row">
              {cards.filter((card) => card.status !== "Cancelled").map((card) => (
                <button
                  key={card.status}
                  type="button"
                  className={cn("pp-stage", card.status === "Underwriting" ? "s1" : card.status === "Approved" ? "s2" : "s3", status === card.status && "on")}
                  aria-pressed={status === card.status}
                  title={card.hint ?? undefined}
                  data-testid={`stage-${card.status}`}
                  onClick={() => pickStatus(card.status)}
                >
                  <span className="lab">{card.status}</span>
                  <span className="amt">{formatBoardMoney(card.premium)} <small>AP</small></span>
                  <span className="sub"><span>{card.count} {card.count === 1 ? "deal" : "deals"}</span>{card.chip ? <span className="pp-chip">{card.chip}</span> : null}</span>
                </button>
              ))}
              {cards.filter((card) => card.status === "Cancelled").map((card) => (
                <button key={card.status} type="button" className={cn("pp-lost", status === card.status && "on")} aria-pressed={status === card.status} title={card.hint ?? undefined} data-testid="stage-Cancelled" onClick={() => pickStatus(card.status)}>
                  <span className="lab">Cancelled</span>
                  <span className="amt">{formatBoardMoney(card.premium)} <small>AP</small></span>
                  <span className="sub">{card.count} {card.count === 1 ? "deal" : "deals"}{card.chip ? ` · ${card.chip.toLowerCase()}` : ""}</span>
                </button>
              ))}
            </div>
          </section>

          {view === "downline" && desk.agents.length ? (
            <div className="pp-agents">
              <table>
                <thead>
                  <tr>{["Agent", "Submitted", "Underwriting", "Approved", "Issue paid", "Cancelled", "Premium"].map((label) => <th key={label}>{label}</th>)}</tr>
                </thead>
                <tbody>
                  {desk.agents.map((person) => (
                    <tr key={person.id} className={cn(agentId === person.id && "on")} onClick={() => setAgentId(person.id)}>
                      <td>{person.name}</td>
                      <td>{person.submitted}</td>
                      <td>{person.underwriting}</td>
                      <td>{person.approved}</td>
                      <td>{person.issuePaid}</td>
                      <td>{person.cancelled}</td>
                      <td>{formatBoardMoney(person.premium)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          <section className="pp-board" aria-label="Deals" data-testid="deal-board">
            <div className="pp-board-head">
              <div className="pp-head-meta">
                <span className="pp-count">{dealCountLabel(filtered.length, policies.length)}</span>
                {view === "downline" && mode === "personal" ? (
                  <select aria-label="Filter by agent" value={agentId} onChange={(event) => setAgentId(event.target.value)}>
                    <option value="">All agents</option>
                    {desk.agents.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
                  </select>
                ) : null}
              </div>
              <div className="pp-pills" role="group" aria-label="Stage filters">
                {STAGE_FILTERS.map((item) => {
                  const count = item.status === "" ? policies.length : cards.find((card) => card.status === item.status)?.count ?? 0;
                  const on = status === item.status;
                  return (
                    <button key={item.label} type="button" className={cn("pp-pill", on && "on")} aria-pressed={on} onClick={() => (item.status === "" ? setStatus("") : pickStatus(item.status))}>
                      {item.label}<em>{count}</em>
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="pp-feed" data-testid="deal-feed">
              {groups.length === 0 ? <p className="pp-quiet">{policies.length === 0 ? "No policies in this window." : "No policies match this search."}</p> : null}
              {groups.map((group) => (
                <div key={group.status} className="pp-group">
                  <div className="pp-gl">{stageLabel(group.status)}</div>
                  {group.rows.map((row) => {
                    const open = openId === row.id;
                    return (
                      <article key={row.id} className={cn("pp-row", open && "on")} data-testid="deal-row">
                        <button
                          type="button"
                          className="pp-row-sum"
                          aria-expanded={open}
                          aria-controls={`deal-panel-${row.id}`}
                          onClick={() => setChoice({ key: visibleKey, id: toggleDeal(openId, row.id) })}
                        >
                          <span className="pp-av">{initials(row.clientName)}</span>
                          <span className="pp-who">
                            <b>{row.clientName}</b>
                            <span>{[row.carrier || "Carrier not set", coverageLabel(row.product)].join(" · ")}{showRep ? ` · ${row.agentName}` : ""}</span>
                          </span>
                          <span className="pp-row-stage">
                            <span className={cn("pp-tag", stageTone(row.pipeline))}>{stageLabel(row.pipeline)}</span>
                            <span className={cn("pp-days", dealNeedsAttention(row) && "warn")}>{daysLabel(row.daysInStatus)}</span>
                          </span>
                          <PremiumBits annual={row.annualPremium} />
                          <Cashflow policy={row} compact />
                          <ChevronDown className="pp-chev" aria-hidden="true" />
                        </button>
                        {open ? (
                          <DealInspector
                            policy={row}
                            tasks={tasks.filter((task) => task.policy_id === row.id)}
                            showRep={showRep}
                            onMove={move}
                            onToggle={toggleTask}
                          />
                        ) : null}
                      </article>
                    );
                  })}
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function monthlyLabel(annual: number | null) {
  const monthly = monthlyPremium(annual);
  return monthly == null ? "Premium not set" : `${formatBoardMoney(monthly)}/mo`;
}

function annualLabel(annual: number | null) {
  return annual != null && annual > 0 ? `${formatBoardMoney(annual)} AP` : "Premium not set";
}

function daysLabel(days: number) {
  return `${days} ${days === 1 ? "day" : "days"}`;
}

function stageTone(status: Status) {
  if (status === "Issue Paid") return "paid";
  if (status === "Cancelled") return "dead";
  if (status === "Approved") return "warn";
  return "";
}

function PremiumBits({ annual }: { annual: number | null }) {
  const monthly = monthlyPremium(annual);
  if (monthly == null) return <span className="pp-money"><b>Premium not set</b></span>;
  return (
    <span className="pp-money">
      <b>{formatBoardMoney(monthly)}/mo</b>
      <span>{formatBoardMoney(annual)} AP</span>
    </span>
  );
}

function sortDeals(rows: Policy[]) {
  return [...rows].sort((a, b) => {
    const flag = Number(dealNeedsAttention(b)) - Number(dealNeedsAttention(a));
    if (flag) return flag;
    if (b.daysInStatus !== a.daysInStatus) return b.daysInStatus - a.daysInStatus;
    return a.clientName.localeCompare(b.clientName);
  });
}

function CarrierMix({ rows, missing }: { rows: { carrier: string; premium: number; percent: number; color: string }[]; missing: number }) {
  return (
    <section className="pp-mix" data-testid="carrier-mix" aria-label="Carrier mix">
      <div className="pp-mix-head"><span>Carrier mix</span><em>share of pipeline AP</em></div>
      {rows.length === 0 ? (
        <p className="pp-empty">No carrier mix yet. Annual premium on active life insurance policies in this window shows up here.</p>
      ) : (
        <>
          <div className="pp-bar" aria-hidden="true">
            {rows.map((row) => <i key={row.carrier} style={{ width: `${row.percent}%`, background: row.color }} />)}
          </div>
          <div className="pp-leg">
            {rows.map((row) => (
              <div key={row.carrier} style={{ ["--c" as string]: row.color }}>
                <u />
                <span>{row.carrier}</span>
                <b>{row.percent}%</b>
                <em>{formatBoardMoney(row.premium)}</em>
              </div>
            ))}
          </div>
        </>
      )}
      {missing > 0 ? <p className="pp-mix-note">{missing} active {missing === 1 ? "policy is" : "policies are"} missing premium, so {missing === 1 ? "it is" : "they are"} not in the share.</p> : null}
    </section>
  );
}

function Cashflow({ policy, compact = false }: { policy: Policy; compact?: boolean }) {
  const steps = cashflowSteps(policy);
  const current = steps.find((step) => step.state === "current" || step.state === "warn" || step.state === "fin");
  return (
    <div className={cn("pp-flow", compact && "is-compact", policy.pipeline === "Cancelled" && "is-cancelled")} data-testid={compact ? undefined : "cashflow"} aria-label={`Cash flow progress${current?.note ? `, ${current.note}` : ""}`}>
      {steps.map((step) => <FlowDot key={step.label} step={step} compact={compact} />)}
    </div>
  );
}

function FlowDot({ step, compact }: { step: FlowStep; compact: boolean }) {
  return (
    <div className={cn("pp-step", step.state)} title={compact ? `${step.label}${step.note ? ` · ${step.note}` : ""}` : undefined}>
      <i>{!compact && (step.state === "done" || step.state === "fin") ? <Check className="h-3 w-3" strokeWidth={3} /> : null}</i>
      {compact ? null : <b>{step.label}</b>}
      {compact ? null : <span>{step.note}</span>}
    </div>
  );
}

function DealInspector({ policy, tasks, showRep, onMove, onToggle }: {
  policy: Policy;
  tasks: CrmTask[];
  showRep: boolean;
  onMove: (row: Policy, pipeline: Status) => void;
  onToggle: (id: string) => void;
}) {
  const checks = checklistFor(policy, tasks.map((task) => ({ id: task.id, title: task.title, done: Boolean(task.done_at) })));
  const next = nextStatus[policy.pipeline];
  return (
    <div className="pp-insp" id={`deal-panel-${policy.id}`} data-testid="deal-inspector" role="region" aria-label={`${policy.clientName} deal inspector`}>
      <div className="pp-cov">
        <div className="pp-cv"><small>Carrier</small><b>{policy.carrier || "Not set"}</b></div>
        <div className="pp-cv"><small>Policy type</small><b>{coverageLabel(policy.product)}</b></div>
        <div className="pp-cv gold"><small>Monthly premium</small><b>{monthlyLabel(policy.annualPremium)}</b></div>
        <div className="pp-cv gold"><small>Annual premium</small><b>{annualLabel(policy.annualPremium)}</b></div>
        <div className="pp-cv"><small>Sold date</small><b>{policy.soldDate ? formatDate(policy.soldDate) : "Not set"}</b></div>
        <div className="pp-cv"><small>Phone</small><b>{policy.phone || "Not set"}</b></div>
        <div className="pp-cv"><small>Policy number</small><b>{policy.policyNumber || "Not set"}</b></div>
      </div>
      {showRep ? <p className="pp-rep">Writing agent: {policy.agentName}</p> : null}
      <div className="pp-sec">Cash flow progress</div>
      <Cashflow policy={policy} />
      <div className="pp-split">
        <div className="pp-checks">
          <div className="pp-sec">Next-step checklist for agents</div>
          {checks.map((item) => (
            <button key={item.id ?? item.title} type="button" className={cn("pp-check", item.done && "done")} disabled={!item.id || policy.viewOnly} onClick={() => item.id && onToggle(item.id)}>
              <span className="pp-box">{item.done ? <Check className="h-3 w-3" strokeWidth={3} /> : null}</span>
              <span className="pp-copy"><b>{item.title}</b><span>{item.detail}</span></span>
            </button>
          ))}
        </div>
        <aside className="pp-tip">
          <div className="t"><Star className="h-3.5 w-3.5 fill-[#E8C85A] text-[#E8C85A]" /> Palace Coach tip</div>
          <p>{coachTip(policy)}</p>
        </aside>
      </div>
      {policy.viewOnly ? <p className="pp-quiet pp-viewonly">View only. Stage changes stay with the writing agent.</p> : (
        <div className="pp-acts">
          <button type="button" className="pp-act primary" disabled={!next.includes("Approved")} onClick={() => onMove(policy, "Approved")}><Check className="h-4 w-4" /> Mark approved</button>
          <button type="button" className="pp-act good" disabled={!next.includes("Issue Paid")} onClick={() => onMove(policy, "Issue Paid")}>Mark issue paid</button>
          <button type="button" className="pp-act bad" disabled={!next.includes("Cancelled")} onClick={() => onMove(policy, "Cancelled")}><X className="h-3.5 w-3.5" /> Cancel</button>
        </div>
      )}
    </div>
  );
}

function BuildingView({ building, tab, setTab, recruits, name, setName, onAdd }: {
  building: Building | null;
  tab: string;
  setTab: (tab: string) => void;
  recruits: Recruit[];
  name: string;
  setName: (name: string) => void;
  onAdd: () => void;
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {["dashboard", "pipeline", "agents", "hierarchy"].map((id) => (
          <button key={id} type="button" className={`rounded-full px-3 py-1 text-sm capitalize ${tab === id ? "bg-ink text-paper" : "border border-line"}`} onClick={() => setTab(id)}>{id}</button>
        ))}
      </div>
      <form className="flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); if (name.trim()) onAdd(); }}>
        <Input placeholder="Add agent" value={name} onChange={(event) => setName(event.target.value)} />
        <Button type="submit">Add agent</Button>
      </form>
      {tab === "dashboard" && building ? (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <article className="rounded-2xl border border-line bg-card p-5">
              <p className="text-xs uppercase tracking-wide text-muted">Recruits</p>
              <p className="font-display text-5xl">{building.dashboard.recruits}</p>
            </article>
            <article className="rounded-2xl border border-line bg-card p-5">
              <p className="text-xs uppercase tracking-wide text-muted">Downline</p>
              <p className="font-display text-5xl">{building.dashboard.downline}</p>
            </article>
          </div>
          <ul className="grid gap-2 sm:grid-cols-2">
            {building.dashboard.stages.filter((stage) => stage.stage !== "Archived").map((stage) => (
              <li key={stage.stage} className="flex items-center justify-between rounded-xl border border-line px-4 py-3 text-sm">
                <span>{stage.stage}</span>
                <span className="font-medium">{stage.count}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {tab === "pipeline" ? (
        <div className="grid gap-3 md:grid-cols-3">
          {stages.map((stage) => (
            <section key={stage} className="rounded-2xl border border-line bg-card p-3">
              <h3 className="text-sm font-medium">{stage}</h3>
              {recruits.filter((recruit) => recruit.stage === stage).map((recruit) => (
                <article key={recruit.id} className="mt-2 rounded-xl bg-paper p-2 text-sm">
                  <p className="font-medium">{recruit.name}</p>
                  <p className="text-xs text-muted">{recruit.city} {recruit.state} · {recruit.daysInStage} days · {Math.round(recruit.progress * 100)}%</p>
                </article>
              ))}
            </section>
          ))}
        </div>
      ) : null}
      {tab === "agents" ? (
        <ul className="space-y-2 text-sm">
          {(building?.agents ?? []).map((person) => (
            <li key={person.id} className="rounded-xl border border-line px-3 py-2">
              <span className="font-medium">{person.name}</span>
              <span className="text-muted"> · {person.role} · {person.teamName || "No team"} · {person.compLevel}%{person.viewOnly ? " · view only" : ""}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {tab === "hierarchy" && building ? (
        <div className="rounded-2xl border border-line bg-card p-4">
          <Tree node={building.hierarchy} />
        </div>
      ) : null}
      <p className="text-xs uppercase tracking-wide text-muted">
        {building?.scope === "platform" ? "Everyone on the platform · view only" : building?.scope === "full" ? "Your downline · view only" : "Your recruits"}
      </p>
    </div>
  );
}

function Tree({ node }: { node: TreeNode }) {
  return (
    <div className="text-sm" style={{ marginLeft: node.depth ? 16 : 0 }}>
      <p className="py-1"><span className="font-medium">{node.name}</span> <span className="text-xs text-muted">{node.role}</span></p>
      {node.children.map((child) => <Tree key={child.id} node={child} />)}
    </div>
  );
}

function blurb(mode: "personal" | "platform", view: Section, scope: Building["scope"] | undefined) {
  if (mode === "platform" && view !== "building") return "Every agent and team on Retain. Every deal from underwriting to issue paid.";
  if (view === "downline") return "Every life insurance policy in your downline, from underwriting to issue paid.";
  if (view === "building") {
    if (scope === "platform" || mode === "platform") return "Every recruit and nested team on the platform.";
    if (scope === "full") return "Your full downline, including nested teams.";
    return "Your own recruits.";
  }
  return "Your life insurance policies, from submission to issue paid.";
}
