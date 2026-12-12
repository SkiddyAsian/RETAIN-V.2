import { useEffect, useState } from "react";
import { useAuth } from "../auth";
import { Notice } from "../components/Shell";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { ApiError, api } from "../lib/api";
import { formatMoney, formatPremium, missingPremiumLabel } from "../../domain/values";

type Status = "Underwriting" | "Approved" | "Issue Paid" | "Cancelled";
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

const frames = ["today", "yesterday", "wtd", "mtd", "last30", "ytd", "lastWeek", "lastMonth", "all", "custom"] as const;
const stages = ["Outreach", "Studying", "Exam passed", "Contracting", "Training", "Active Agent"];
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
  const [frame, setFrame] = useState<(typeof frames)[number]>(mode === "platform" ? "all" : "mtd");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [status, setStatus] = useState<Status | "">("");
  const [agentId, setAgentId] = useState("");
  const [teamId, setTeamId] = useState("");
  const [teams, setTeams] = useState<{ id: string; name: string }[]>([]);
  const [desk, setDesk] = useState<Desk | null>(null);
  const [building, setBuilding] = useState<Building | null>(null);
  const [tab, setTab] = useState("dashboard");
  const [name, setName] = useState("");
  const [error, setError] = useState("");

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
    const params = new URLSearchParams({ view, timeframe: frame, from, to });
    if (agentId) params.set("agentId", agentId);
    if (teamId) params.set("teamId", teamId);
    void api<Desk>(`${base}?${params}`)
      .then((result) => {
        setDesk(result);
        if (result.teams) setTeams(result.teams);
      })
      .catch((caught) => setError(caught instanceof ApiError ? caught.message : "Could not load My Pipeline."));
  }, [view, frame, from, to, agentId, teamId, mode]);

  const policies = (desk?.policies ?? []).filter((row) => !status || row.pipeline === status);
  const maxBar = Math.max(...(desk?.series.map((point) => point.premium) ?? [1]), 1);
  const showRep = mode === "platform" || view === "downline";
  const recruits = (building?.recruits ?? []).filter((recruit) => !agentId || recruit.ownerAgentId === agentId);
  const buildingAgents = building?.agents ?? [];
  const roster = view === "building" ? buildingAgents : desk?.agents ?? [];

  async function reload() {
    const base = mode === "platform" ? "/api/admin/pipeline" : "/api/pipeline";
    const params = new URLSearchParams({ view: "building" });
    if (teamId) params.set("teamId", teamId);
    const result = await api<Building>(`${base}?${params}`);
    setBuilding(result);
    if (result.teams) setTeams(result.teams);
  }

  async function move(row: Policy, pipeline: Status) {
    await api(`/api/deals/${row.id}`, { method: "PATCH", body: JSON.stringify({ pipeline }) });
    const base = mode === "platform" ? "/api/admin/pipeline" : "/api/pipeline";
    const params = new URLSearchParams({ view, timeframe: frame, from, to });
    if (agentId) params.set("agentId", agentId);
    if (teamId) params.set("teamId", teamId);
    setDesk(await api<Desk>(`${base}?${params}`));
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          {mode === "platform" ? <p className="text-xs uppercase tracking-[0.18em] text-muted">Owner</p> : null}
          <h1 className="font-display text-4xl">{mode === "platform" ? "Platform pipeline" : "My Pipeline"}</h1>
          <p className="mt-2 max-w-2xl text-base text-muted">{blurb(mode, view, building?.scope)}</p>
        </div>
        <div className="inline-flex rounded-full border border-line p-1">
          <button type="button" className={segment(view === "mine")} onClick={() => { setView("mine"); if (mode === "personal") setAgentId(""); setError(""); }}>My Policies</button>
          {showDownline ? <button type="button" className={segment(view === "downline")} onClick={() => { setView("downline"); setError(""); }}>My Downline</button> : null}
          <button type="button" className={segment(view === "building")} onClick={() => { setView("building"); setTab("dashboard"); setError(""); }}>Building</button>
        </div>
      </header>
      {error ? <Notice>{error}</Notice> : null}
      {mode === "platform" ? (
        <div className="flex flex-wrap gap-2">
          <select aria-label="Team" className="h-10 rounded-lg border border-line bg-card px-3 text-sm" value={teamId} onChange={(event) => { setTeamId(event.target.value); setAgentId(""); }}>
            <option value="">All teams</option>
            {teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
          </select>
          <select aria-label="Agent" className="h-10 rounded-lg border border-line bg-card px-3 text-sm" value={agentId} onChange={(event) => setAgentId(event.target.value)}>
            <option value="">All agents</option>
            {roster.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select>
        </div>
      ) : null}
      {view === "building" ? (
        <BuildingView
          building={building}
          tab={tab}
          setTab={setTab}
          recruits={recruits}
          name={name}
          setName={setName}
          onAdd={() => {
            void api("/api/pipeline/recruits", { method: "POST", body: JSON.stringify({ name, stage: "Outreach" }) })
              .then(() => { setName(""); return reload(); })
              .catch((caught) => setError(caught instanceof ApiError ? caught.message : "Could not add that recruit."));
          }}
        />
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {frames.map((item) => (
              <button key={item} type="button" className={`rounded-full px-2 py-1 text-xs uppercase ${frame === item ? "bg-teal text-[color:var(--color-on-accent,#0a0a0a)]" : "border border-line"}`} onClick={() => setFrame(item)}>{item}</button>
            ))}
            {frame === "custom" ? (
              <>
                <Input type="date" aria-label="From" value={from} onChange={(event) => setFrom(event.target.value)} />
                <Input type="date" aria-label="To" value={to} onChange={(event) => setTo(event.target.value)} />
              </>
            ) : null}
          </div>
          {desk ? (
            <>
              <section className="rounded-2xl border border-line bg-card p-5">
                <p className="text-xs uppercase tracking-wide text-muted">Premium in the pipeline</p>
                <p className="font-display text-5xl">{formatMoney(desk.summary.premium)}</p>
                <p className="mt-2 text-sm text-muted">{desk.summary.deals} active deals · average {formatMoney(desk.summary.averagePremium)}{missingPremiumLabel(desk.summary.missingPremium) ? ` · ${missingPremiumLabel(desk.summary.missingPremium)}` : ""}</p>
              </section>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {desk.summary.byStatus.map((item) => (
                  <button key={item.status} type="button" className={`rounded-2xl border p-4 text-left ${status === item.status ? "border-teal bg-teal/10" : "border-line bg-card"}`} onClick={() => setStatus((current) => current === item.status ? "" : item.status)}>
                    <p className="text-xs uppercase tracking-wide text-muted">{item.status}</p>
                    <p className="mt-2 font-display text-3xl">{item.count}</p>
                    <p className="text-sm text-muted">{formatMoney(item.premium)}</p>
                  </button>
                ))}
              </div>
              <div className="flex h-28 items-end gap-1" aria-label="Premium by day">
                {desk.series.map((point) => <div key={point.day} title={`${point.day} ${formatMoney(point.premium)}`} className="flex-1 rounded-t bg-teal" style={{ height: `${point.premium ? Math.max(8, (point.premium / maxBar) * 100) : 2}%` }} />)}
              </div>
              {view === "mine" && desk.attention.length ? (
                <section className="rounded-2xl border border-copper/40 bg-copper/10 p-4">
                  <h2 className="font-display text-2xl">Needs attention</h2>
                  <ul className="mt-2 space-y-1 text-sm">
                    {desk.attention.map((row) => <li key={row.id}>{row.clientName} · approved {row.daysInStatus} days · {formatPremium(row.annualPremium)} still unpaid</li>)}
                  </ul>
                </section>
              ) : null}
              {view === "downline" ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="font-display text-2xl">By agent</h2>
                    {mode === "personal" ? (
                      <label className="text-sm text-muted">Agent
                        <select className="ml-2 h-10 rounded-lg border border-line bg-card px-3 text-ink" aria-label="Filter by agent" value={agentId} onChange={(event) => setAgentId(event.target.value)}>
                          <option value="">All agents</option>
                          {desk.agents.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
                        </select>
                      </label>
                    ) : null}
                  </div>
                  <div className="overflow-x-auto rounded-2xl border border-line">
                    <table className="v2-table w-full min-w-[760px] text-left text-sm">
                      <thead className="text-xs uppercase text-muted"><tr>{["Agent", "Submitted", "Underwriting", "Approved", "Issue paid", "Cancelled", "Premium"].map((label) => <th key={label} className="px-3 py-3">{label}</th>)}</tr></thead>
                      <tbody>
                        {desk.agents.map((person) => (
                          <tr key={person.id} className="cursor-pointer border-t border-line" onClick={() => setAgentId(person.id)}>
                            <td className="px-3 py-3 font-medium">{person.name}</td>
                            <td>{person.submitted}</td>
                            <td>{person.underwriting}</td>
                            <td>{person.approved}</td>
                            <td>{person.issuePaid}</td>
                            <td>{person.cancelled}</td>
                            <td>{formatMoney(person.premium)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null}
              <div className="overflow-x-auto rounded-2xl border border-line">
                <table className="v2-table w-full min-w-[980px] text-left text-sm">
                  <thead className="text-xs uppercase text-muted"><tr>{["Sold", ...(showRep ? ["Rep"] : []), "Client", "Premium", "Carrier", "Status", "Days", ""].map((label) => <th key={label || "actions"} className="px-3 py-3">{label}</th>)}</tr></thead>
                  <tbody>
                    {policies.length === 0 ? <tr><td className="px-3 py-4 text-muted" colSpan={8}>No policies in this window.</td></tr> : null}
                    {policies.map((row) => (
                      <tr key={row.id} className="border-t border-line">
                        <td className="px-3 py-3">{row.soldDate}</td>
                        {showRep ? <td className="px-3 py-3">{row.agentName}{row.viewOnly ? " · view only" : ""}</td> : null}
                        <td className="px-3 py-3"><p className="font-medium">{row.clientName}</p><p className="text-xs text-muted">{row.policyNumber}</p></td>
                        <td className="px-3 py-3">{formatPremium(row.annualPremium)}</td>
                        <td className="px-3 py-3">{row.carrier}</td>
                        <td className="px-3 py-3">{row.pipeline}{row.needsAttention ? " · unpaid" : ""}</td>
                        <td className="px-3 py-3">{row.daysInStatus}</td>
                        <td className="px-3 py-3">
                          {row.viewOnly ? null : (
                            <div className="flex flex-wrap gap-2">
                              {nextStatus[row.pipeline].map((pipeline) => (
                                <button key={pipeline} type="button" className="text-teal" onClick={() => void move(row, pipeline)}>{pipeline === "Issue Paid" ? "Mark issue paid" : pipeline === "Approved" ? "Mark approved" : pipeline === "Cancelled" ? "Cancel" : pipeline}</button>
                              ))}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}
        </>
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
  if (mode === "platform" && view !== "building") return "Every agent and team on Retain.";
  if (view === "downline") return "Every agent in your downline. Log a deal with Submit Deal.";
  if (view === "building") {
    if (scope === "platform" || mode === "platform") return "Every recruit and nested team on the platform.";
    if (scope === "full") return "Your full downline, including nested teams.";
    return "Your own recruits.";
  }
  return "Your own policies. Log a deal with Submit Deal.";
}

function segment(active: boolean) {
  return `rounded-full px-3 py-1.5 text-sm ${active ? "bg-teal text-[color:var(--color-on-accent,#0a0a0a)]" : "text-muted"}`;
}
