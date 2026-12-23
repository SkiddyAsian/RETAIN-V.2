import { useState } from "react";
import { Link, useParams } from "react-router";
import { ArrowRight, Flame } from "lucide-react";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { ApiError, api } from "../lib/api";
import { cn } from "../lib/cn";
import { Trend } from "./HomePage";
import { BuildingView, HierarchyView } from "./TeamDesk";
import { HatTrickCalendar } from "./HatTrick";
import type { Game, Goal, Metrics, PayoutTotals, Week } from "./types";
import { Bar, Card, Empty, METRIC_LABEL, PageHead, Pill, Ring, Stat, day, goalValue, money, pct, useApi } from "./ui";

type Progress = {
  agent: { id: string; name: string; email: string; compLevel: number; advancePercent: number; team: string; role: string };
  canEditComp: boolean;
  goals: Goal[];
  metrics: Metrics;
  game: Game;
  weeks: Week[];
  lastActive: string | null;
  payouts: PayoutTotals;
  pipeline: { underwriting: number; approved: number; issuePaid: number; cancelled: number; surrendered: number };
};

export function ProgressPage() {
  const { id } = useParams();
  const { data, error, reload } = useApi<Progress>(id ? `/api/v2/progress/${id}` : "/api/v2/progress");
  if (error) return <Empty>{error}</Empty>;
  if (!data) return <div className="h-64 animate-pulse rounded-3xl border border-line bg-card" />;
  const g = data.game;
  return (
    <div className="space-y-4">
      <PageHead
        eyebrow={id ? "Agent progress" : "My progress"}
        title={<>{data.agent.name}</>}
        right={<div className="flex flex-wrap items-center gap-2"><Link to={id ? `/production/${id}` : "/production"} className="text-sm text-teal">Production</Link><Pill className="px-3 py-1">Lv {g.level.level} {g.level.rank}</Pill><Pill className="px-3 py-1"><Flame className="h-3.5 w-3.5" /> {g.streak.current}</Pill>{data.agent.team ? <Pill tone="muted" className="px-3 py-1">{data.agent.team} · {data.agent.role}</Pill> : null}</div>}
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <h2 className="font-semibold text-ink">Goals</h2>
          {data.goals.length ? (
            <div className="mt-3 space-y-3">
              {data.goals.map((goal) => (
                <div key={goal.id}>
                  <div className="flex justify-between text-sm"><span className="text-ink">{METRIC_LABEL[goal.metric]} this {goal.period}</span><span className="text-muted">{goalValue(goal.metric, goal.actual)} / {goalValue(goal.metric, goal.target)}</span></div>
                  <Bar className="mt-1" value={goal.pace.percent} tone={goal.pace.status === "ahead" ? "green" : goal.pace.status === "behind" ? "red" : "gold"} />
                  <p className="mt-0.5 text-[11px] text-muted">{goal.pace.status === "ahead" ? "Ahead of pace" : goal.pace.status === "close" ? "On pace" : "Behind pace"}. Projected {goalValue(goal.metric, goal.pace.projected)}.</p>
                </div>
              ))}
            </div>
          ) : <p className="mt-2 text-sm text-muted">No goals set yet.</p>}
          <Trend weeks={data.weeks} />
          <Trend weeks={data.weeks} metric="dials" />
        </Card>
        <Card delay={60}>
          <h2 className="font-semibold text-ink">Business</h2>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Stat label="Month AP" value={money(data.metrics.premium)} />
            <Stat label="Closes" value={data.metrics.closes} />
            <Stat label="Next 30 days pay" value={<span className="text-teal">{money(data.payouts.next30)}</span>} />
            <Stat label="Paid YTD" value={money(data.payouts.paidYtd)} />
          </div>
          <div className="mt-3 grid grid-cols-5 gap-1 text-center text-[11px]">
            {([["UW", data.pipeline.underwriting], ["Approved", data.pipeline.approved], ["Issue paid", data.pipeline.issuePaid], ["Cancelled", data.pipeline.cancelled], ["Surrendered", data.pipeline.surrendered]] as const).map(([label, value]) => (
              <div key={label} className="rounded-xl border border-line p-2"><p className="text-lg font-semibold text-ink">{value}</p><p className="text-muted">{label}</p></div>
            ))}
          </div>
          <p className="mt-3 text-xs text-muted">Last activity {data.lastActive ? day(data.lastActive, true) : "none logged"}.</p>
          <CompEditor data={data} onSaved={() => void reload()} />
        </Card>
      </div>
      <HatTrickCalendar />
      <Card delay={100}>
        <h2 className="font-semibold text-ink">Metrics this month</h2>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
          <Stat label="Dials" value={data.metrics.dials} />
          <Stat label="Contacts" value={data.metrics.contacts} />
          <Stat label="Appointments" value={data.metrics.appointments} />
          <Stat label="Presentations" value={data.metrics.presentations} />
          <Stat label="Close rate" value={pct(data.metrics.closeRate)} />
          <Stat label="Placement" value={pct(data.metrics.placementRate)} />
          <Stat label="Persistency" value={pct(data.metrics.persistency)} />
          <Stat label="CPA" value={data.metrics.cpa == null ? "Not set" : money(data.metrics.cpa)} />
          <Stat label="ROI" value={pct(data.metrics.roi)} />
          <Stat label="Avg premium" value={data.metrics.avgPremium == null ? "Not set" : money(data.metrics.avgPremium)} />
          <Stat label="Chargeback risk" value={<span className="capitalize">{data.metrics.chargebackRisk.level}</span>} hint={money(data.metrics.chargebackRisk.amount)} />
          <Stat label="Badges" value={`${g.badges.filter((badge) => badge.earned).length}/${g.badges.length}`} />
        </div>
      </Card>
    </div>
  );
}

function CompEditor({ data, onSaved }: { data: Progress; onSaved: () => void }) {
  const [comp, setComp] = useState(String(data.agent.compLevel));
  const [advance, setAdvance] = useState(String(data.agent.advancePercent));
  const [message, setMessage] = useState("");
  if (!data.canEditComp) {
    return <div className="mt-3 grid grid-cols-2 gap-2"><Stat label="Comp level" value={`${data.agent.compLevel}%`} /><Stat label="Advance" value={`${data.agent.advancePercent}%`} /></div>;
  }
  async function save() {
    setMessage("");
    try {
      await api(`/api/v2/agents/${data.agent.id}/comp`, { method: "PATCH", body: JSON.stringify({ compLevel: Number(comp), advancePercent: Number(advance) }) });
      setMessage("Saved. Payouts re-projected.");
      onSaved();
    } catch (caught) {
      setMessage(caught instanceof ApiError ? caught.message : "Could not save.");
    }
  }
  return (
    <div className="mt-3 rounded-xl border border-teal/30 p-3">
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-teal">Comp (manager)</p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <label className="text-xs text-muted">Comp %<Input className="mt-1 h-9" inputMode="decimal" value={comp} onChange={(event) => setComp(event.target.value)} /></label>
        <label className="text-xs text-muted">Advance %<Input className="mt-1 h-9" inputMode="decimal" value={advance} onChange={(event) => setAdvance(event.target.value)} /></label>
      </div>
      <Button size="sm" className="mt-2 w-full" onClick={() => void save()}>Save comp</Button>
      {message ? <p className="mt-1 text-xs text-muted">{message}</p> : null}
    </div>
  );
}

type TeamRow = { id: string; name: string; role: string; you: boolean; compLevel: number; level: number; rank: string; streak: number; monthPremium: number; monthDeals: number; closeRate: number | null; goal: number; goalPercent: number; pace: string; lastActive: string | null; chargebackRisk: string };
type TeamTab = "hierarchy" | "building" | "roster";

export function TeamPage() {
  const [tab, setTab] = useState<TeamTab>("hierarchy");
  return (
    <div className="tm-desk" data-testid="team-desk">
      <div className="pp-seg tm-tabs" role="tablist" aria-label="Team sections">
        <button type="button" aria-pressed={tab === "hierarchy"} onClick={() => setTab("hierarchy")}>Hierarchy</button>
        <button type="button" aria-pressed={tab === "building"} onClick={() => setTab("building")}>Building</button>
        <button type="button" aria-pressed={tab === "roster"} onClick={() => setTab("roster")}>Roster</button>
      </div>
      {tab === "hierarchy" ? <HierarchyView /> : null}
      {tab === "building" ? <BuildingView /> : null}
      {tab === "roster" ? <TeamRoster /> : null}
    </div>
  );
}

function TeamRoster() {
  const { data, error } = useApi<{ rows: TeamRow[] }>("/api/v2/team");
  if (error) return <Empty>{error}</Empty>;
  if (!data) return <div className="h-64 animate-pulse rounded-3xl border border-line bg-card" />;
  const total = data.rows.reduce((sum, row) => sum + row.monthPremium, 0);
  const goal = data.rows.reduce((sum, row) => sum + row.goal, 0);
  return (
    <div className="space-y-4">
      <PageHead eyebrow="Team" title={<>Your <span className="v2-gold-text">downline</span></>} right={<Link to="/agency" className="flex items-center gap-1 text-sm text-teal">Agency HQ <ArrowRight className="h-4 w-4" /></Link>} />
      <Card>
        <div className="flex flex-wrap items-center gap-6">
          <Ring value={goal ? total / goal : 0} label={`${goal ? Math.round((total / goal) * 100) : 0}%`} sub="team month" />
          <div className="grid flex-1 grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="Team AP" value={money(total)} />
            <Stat label="Sum of goals" value={money(goal)} />
            <Stat label="Agents" value={data.rows.length} />
            <Stat label="On a streak" value={data.rows.filter((row) => row.streak >= 3).length} />
          </div>
        </div>
      </Card>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {data.rows.map((row, index) => (
          <Link key={row.id} to={`/production/${row.id}`} className="v2-card v2-rise v2-tap block p-4" style={{ animationDelay: `${index * 30}ms` }}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-semibold text-ink">{row.name}{row.you ? " (you)" : ""}</p>
                <p className="text-[11px] text-muted">Lv {row.level} {row.rank} · comp {row.compLevel}%</p>
              </div>
              <Pill tone={row.pace === "ahead" ? "green" : row.pace === "behind" ? "red" : row.pace === "unset" ? "muted" : "gold"}>{row.pace === "unset" ? "No goal" : row.pace === "close" ? "On pace" : row.pace}</Pill>
            </div>
            <div className="mt-3 flex items-baseline justify-between text-sm"><span className="font-semibold text-ink">{money(row.monthPremium)}</span><span className="text-xs text-muted">{row.goal ? `of ${money(row.goal)}` : ""}</span></div>
            <Bar className="mt-1" value={row.goalPercent} tone={row.goalPercent >= 1 ? "green" : "gold"} />
            <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-muted">
              <span className={cn("flex items-center gap-1", row.streak >= 3 && "text-teal")}><Flame className="h-3 w-3" />{row.streak}d</span>
              <span>{row.monthDeals} deals</span>
              <span>close {pct(row.closeRate)}</span>
              <span className={row.chargebackRisk === "high" ? "text-danger" : ""}>CB {row.chargebackRisk}</span>
              <span>active {row.lastActive ? day(row.lastActive) : "never"}</span>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
