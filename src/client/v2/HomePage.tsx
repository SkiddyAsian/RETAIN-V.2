import { CountText } from "./motion";
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { AlertTriangle, ArrowRight, Bot, CalendarClock, Flame, Pencil, Plus, RotateCcw, ShieldAlert, Sparkles, Target, TrendingDown, TrendingUp, Users, Zap, GitBranch, MessageSquare } from "lucide-react";
import { useAuth } from "../auth";
import { Button } from "../components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../components/ui/dialog";
import { Input } from "../components/ui/input";
import { ApiError, api } from "../lib/api";
import { cn } from "../lib/cn";
import { usePrefs } from "./prefs";
import type { Goal, Home } from "./types";
import { todayCards, todayClear, todayHeadline } from "../../domain/today";
import { HomeProduction } from "./HomeProduction";
import { HatTrickHomeCard } from "./HatTrick";
import { Bar, Card, Empty, METRIC_LABEL, Pill, Ring, Stat, compact, day, goalValue, money, pct, refreshAll, useApi } from "./ui";

function greeting() {
  const hour = new Date().getHours();
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

export function HomePage() {
  const { agent } = useAuth();
  const { prefs } = usePrefs();
  const { data, error } = useApi<Home>("/api/v2/home");
  const [statPeriod, setStatPeriod] = useState<"month" | "ytd">("month");
  const [editing, setEditing] = useState<null | "me" | "team">(null);
  if (error) return <Empty>{error}</Empty>;
  if (!data) return <HomeSkeleton />;
  const first = (agent?.name ?? "").split(" ")[0];
  const g = data.game;
  const isManager = Boolean(agent?.managerPortal || data.team?.role === "manager" || agent?.platformOwner);
  const hidden = new Set<string>(prefs.widgets.hidden);
  const widgets: Record<string, { span: string; node: ReactNode }> = {
    nudges: { span: "lg:col-span-3", node: <Nudges data={data} /> },
    goals: {
      span: "lg:col-span-3",
      node: (
    <Card className="relative overflow-hidden" delay={40}>
          <div className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-teal/10 blur-3xl" />
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2"><Target className="h-4 w-4 text-teal" /><h2 className="font-semibold text-ink">My goals</h2></div>
            <button type="button" className="flex items-center gap-1 text-xs text-muted hover:text-teal" onClick={() => setEditing("me")}><Pencil className="h-3.5 w-3.5" /> Edit</button>
          </div>
          {data.goals.length ? (
            <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
              {data.goals.slice(0, 4).map((goal) => <GoalRing key={goal.id} goal={goal} />)}
            </div>
          ) : (
            <div className="mt-3"><Empty>Set a monthly premium goal and I will track your pace every day.</Empty></div>
          )}
        </Card>
      ),
    },
    money: { span: "lg:col-span-2", node: (
  <Card delay={80} className="h-full">
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-2"><CalendarClock className="h-4 w-4 text-teal" /><h2 className="font-semibold text-ink">Money coming</h2></div>
      <Link to="/payouts" className="flex items-center gap-1 text-xs text-teal">Calendar <ArrowRight className="h-3 w-3" /></Link>
    </div>
    <div className="mt-3 grid grid-cols-3 gap-2">
      <Stat label="Next 30 days" value={<span className="text-teal">{money(data.payouts.totals.next30)}</span>} />
      <Stat label="In pipeline" value={money(data.payouts.totals.pipeline)} />
      <Stat label="Paid this year" value={money(data.payouts.totals.paidYtd)} />
    </div>
    <p className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line/70 bg-paper/40 px-3 py-2 text-xs text-muted" data-testid="home-commission">
      <span>Commission on your deals ({data.commission.compLabel} now)</span>
      <span className="text-ink"><b className="text-teal">{money(data.commission.expectedTotal)}</b> total · {money(data.commission.advance)} advanced · {money(data.commission.remaining)} back ends</span>
    </p>
    <ul className="mt-3 divide-y divide-line/70">
      {data.payouts.next.length ? data.payouts.next.map((item) => (
        <li key={item.id} className="flex items-center justify-between gap-2 py-2 text-sm">
          <span className="min-w-0">
            <span className="block truncate text-ink">{item.clientName}</span>
            <span className="text-[11px] text-muted">{item.carrier} · {item.kind === "advance" ? "Advance" : `Back ends ${item.installment}/3`}</span>
          </span>
          <span className="text-right">
            <span className="block font-semibold text-ink">{money(item.expectedAmount, true)}</span>
            <span className="text-[11px] text-muted">{day(item.expectedDate)}</span>
          </span>
        </li>
      )) : <li className="py-3 text-sm text-muted">{data.rates ? "No payouts expected yet. Submit a deal." : "Add your commission rates in Payouts to project pay."}</li>}
    </ul>
  </Card>
    ) },
    level: { span: "", node: (
  <Card delay={120}>
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-teal" /><h2 className="font-semibold text-ink">Level {g.level.level}</h2></div>
      {isManager ? <Link to="/arena" className="flex items-center gap-1 text-xs text-teal">Arena <ArrowRight className="h-3 w-3" /></Link> : null}
    </div>
    <p className="mt-2 font-display text-2xl text-ink">{g.level.rank}</p>
    <Bar className="mt-2" value={g.level.progress} />
    <p className="mt-1 text-[11px] text-muted">{g.xp.toLocaleString()} XP · {Math.max(0, g.level.next - g.xp).toLocaleString()} to level {g.level.level + 1}</p>
    <div className="mt-4 space-y-3">
      {g.challenges.filter((c) => !c.done).slice(0, 2).map((challenge) => (
        <div key={challenge.id}>
          <div className="flex items-start justify-between gap-2 text-xs"><span className="min-w-0 text-ink">{challenge.name}</span><span className="shrink-0 text-teal">+{challenge.xp} XP</span></div>
          <Bar className="mt-1" value={challenge.progress / challenge.target} />
          <p className="mt-0.5 text-[11px] text-muted">{challenge.id === "premium" ? money(challenge.progress) : challenge.progress} of {challenge.id === "premium" ? money(challenge.target) : challenge.target}</p>
        </div>
      ))}
    </div>
    <div className="mt-4 grid grid-cols-2 gap-2">
      <Button size="sm" onClick={() => window.dispatchEvent(new Event("retain:log"))}><Zap className="h-4 w-4" /> Log today</Button>
      <Button size="sm" variant="outline" onClick={() => window.dispatchEvent(new Event("retain:deal"))}><Plus className="h-4 w-4" /> Deal</Button>
    </div>
  </Card>
    ) },
    numbers: { span: "lg:col-span-3", node: (
<Card delay={160}>
  <div className="flex items-center justify-between">
    <h2 className="font-semibold text-ink">This month by the numbers</h2>
    <Link to="/progress" className="flex items-center gap-1 text-xs text-teal">My progress <ArrowRight className="h-3 w-3" /></Link>
  </div>
  <Funnel data={data} />
  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
    <Stat label="Close rate" value={pct(data.metrics.closeRate)} hint="closes / presentations" />
    <Stat label="Placement" value={pct(data.metrics.placementRate)} hint="issue paid / submitted" />
    <Stat label="Persistency" value={pct(data.metrics.persistency)} hint="in force across book" tone={data.metrics.persistency != null && data.metrics.persistency < 0.8 ? "bad" : undefined} />
    <Stat label="Avg premium" value={data.metrics.avgPremium == null ? "Not set" : money(data.metrics.avgPremium)} />
    <Stat label="CPA" value={data.metrics.cpa == null ? "Not set" : money(data.metrics.cpa)} hint="lead spend / close" />
    <Stat label="ROI" value={pct(data.metrics.roi)} hint="projected pay vs spend" tone={data.metrics.roi != null && data.metrics.roi > 0 ? "good" : undefined} />
    <Stat label="Contact rate" value={pct(data.metrics.contactRate)} />
    <Stat label="Chargeback risk" value={<span className="capitalize">{data.metrics.chargebackRisk.level}</span>} hint={data.metrics.chargebackRisk.count ? `${money(data.metrics.chargebackRisk.amount)} on ${data.metrics.chargebackRisk.count}` : "nothing exposed"} tone={data.metrics.chargebackRisk.level === "high" ? "bad" : data.metrics.chargebackRisk.level === "low" ? "good" : undefined} />
  </div>
  <Trend weeks={data.weeks} />
</Card>
    ) },
    team: { span: "lg:col-span-3", node: (
data.team ? (
  <Card delay={200}>
    <div className="flex items-center justify-between gap-2">
      <div className="flex items-center gap-2"><Users className="h-4 w-4 text-teal" /><h2 className="font-semibold text-ink">{data.team.name}</h2><Pill tone="muted">Team</Pill></div>
      <div className="flex items-center gap-3">
        {isManager ? <button type="button" className="flex items-center gap-1 text-xs text-muted hover:text-teal" onClick={() => setEditing("team")}><Pencil className="h-3.5 w-3.5" /> Team goals</button> : null}
        {isManager ? <Link to="/team" className="flex items-center gap-1 text-xs text-teal">Roster <ArrowRight className="h-3 w-3" /></Link> : null}
      </div>
    </div>
    <div className="mt-4 grid gap-4 lg:grid-cols-[auto_1fr]">
      <div className="flex gap-4">{data.team.goals.slice(0, 2).map((goal) => <GoalRing key={goal.id} goal={goal} size={104} />)}</div>
      <ul className="space-y-2">
        {data.team.roster.slice(0, 6).map((row, index) => (
          <li key={row.id}>
            <Link to={isManager ? `/progress/${row.id}` : "/arena"} className="block rounded-xl px-2 py-1.5 hover:bg-white/[0.03]">
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="flex min-w-0 items-center gap-2"><span className="w-4 text-xs text-muted">{index + 1}</span><span className="truncate text-ink">{row.name}</span>{row.streak >= 3 ? <Flame className="h-3.5 w-3.5 text-teal" /> : null}</span>
                <span className="text-xs text-muted">{money(row.premium)}{row.goal ? ` / ${compact(row.goal)}` : ""}</span>
              </div>
              <Bar className="mt-1" value={row.goal ? row.premium / row.goal : 0} tone={row.goal && row.premium >= row.goal ? "green" : "gold"} />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  </Card>
) : null
    ) },
    coach: { span: "lg:col-span-3", node: (
<button type="button" onClick={() => window.dispatchEvent(new Event("retain:coach"))} className="v2-card v2-rise v2-tap flex w-full items-center justify-between gap-3 p-4 text-left" style={{ animationDelay: "240ms" }}>
  <span className="flex items-center gap-3">
    <span className="grid h-10 w-10 place-items-center rounded-xl bg-teal/15 text-teal"><Bot className="h-5 w-5" /></span>
    <span><span className="block font-semibold text-ink">Ask Palace Coach</span><span className="text-xs text-muted">Retention saves, packets, surrenders, texts, payouts</span></span>
  </span>
  <ArrowRight className="h-4 w-4 text-teal" />
</button>
    ) },
  };
  const order = prefs.widgets.order.filter((id) => !hidden.has(id));
  return (
    <div className="space-y-4">
      <EntityHeader name={first} agencyLabel={agent?.brand?.agencyLabel || "Premium Palace"} role={agent?.platformOwner ? "Owner" : isManager ? "Manager" : "Agent"} streak={g.streak.current} level={g.level.level} rank={g.level.rank} />
      <TodayPanel data={data} />
      <StatRow data={data} period={statPeriod} setPeriod={setStatPeriod} />
      <HomeProduction />
      <HatTrickHomeCard />
      <div className="grid gap-4 lg:grid-cols-3">
        {order.map((id) => {
          const widget = widgets[id];
          if (!widget || (id === "team" && !data.team)) return null;
          if (id === "nudges" && !hasNudges(data)) return null;
          return <div key={id} className={cn("min-w-0", widget.span)} data-widget={id}>{widget.node}</div>;
        })}
      </div>
      <GoalEditor scope={editing} goals={editing === "team" ? data.team?.goals ?? [] : data.goals} onClose={() => setEditing(null)} />
    </div>
  );
}

function EntityHeader({ name, agencyLabel, role, streak, level, rank }: { name: string; agencyLabel: string; role: string; streak: number; level: number; rank: string }) {
  return (
    <header className="v2-rise flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-4">
        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[var(--g3)] to-[var(--g1)] font-display text-2xl text-[color:var(--color-on-accent)] shadow-[0_0_28px_-6px_var(--g2)]">{agencyLabel.slice(0, 1)}</span>
        <div>
          <p className="v2-eyebrow text-[11px] font-semibold uppercase tracking-[0.2em] text-teal">{greeting()}, {role}</p>
          <h1 className="mt-0.5 font-display text-2xl leading-tight text-ink sm:text-3xl">
            {name ? `${name}, ` : ""}<span className="v2-gold-text">here is today.</span>
          </h1>
          <p className="text-xs text-muted">{agencyLabel}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Pill className="px-3 py-1 text-xs"><Flame className="v2-flame h-3.5 w-3.5" /> {streak} day streak</Pill>
        <Pill className="px-3 py-1 text-xs"><Sparkles className="h-3.5 w-3.5" /> Lv {level} {rank}</Pill>
      </div>
    </header>
  );
}

function trend(current: number, previous: number | null | undefined): { text: string; up: boolean } | null {
  if (previous == null || previous === 0) return current > 0 && previous === 0 ? { text: "New", up: true } : null;
  const change = ((current - previous) / previous) * 100;
  return { text: `${Math.abs(Math.round(change))}%`, up: change >= 0 };
}

function StatCell({ label, children, foot, extra }: { label: string; children: ReactNode; foot?: ReactNode; extra?: ReactNode }) {
  return (
    <div className="v2-stat">
      <div className="flex items-center justify-between gap-2"><p className="v2-stat-label">{label}</p>{extra}</div>
      <div className="mt-2">{children}</div>
      {foot ? <div className="mt-3">{foot}</div> : null}
    </div>
  );
}

function Stripe({ value, marker }: { value: number; marker?: number }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const timer = window.setTimeout(() => setShown(Math.max(0, Math.min(1, value))), 80);
    return () => window.clearTimeout(timer);
  }, [value]);
  return (
    <div className="v2-stripe" role="progressbar" aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100}>
      <i style={{ width: `${shown * 100}%` }} />
      {marker != null ? <b style={{ left: `${Math.max(0, Math.min(1, marker)) * 100}%` }} title="Where you should be today" /> : null}
    </div>
  );
}

function TrendChip({ value, label }: { value: ReturnType<typeof trend>; label: string }) {
  if (!value) return <span className="text-xs text-muted">{label}</span>;
  return (
    <span className="flex items-center gap-2 text-xs"><span className={cn("v2-trend", value.up ? "up" : "down")}>{value.up ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}{value.text}</span><span className="text-muted">{label}</span></span>
  );
}

function StatRow({ data, period, setPeriod }: { data: Home; period: "month" | "ytd"; setPeriod: (value: "month" | "ytd") => void }) {
  const select = (
    <select className="v2-select" aria-label="Stat period" value={period} onChange={(event) => setPeriod(event.target.value as "month" | "ytd")}>
      <option value="month">This month</option>
      <option value="ytd">Year to date</option>
    </select>
  );
  const prod = data.production;
  const s = period === "month" ? prod.month : prod.ytd;
  const prev = period === "month" ? prod.compare.prevMonth : prod.compare.priorYtd;
  const prevName = period === "month" ? "vs last month" : "vs last year";
  const apGoal = period === "month" ? prod.goals.premiumMonth : null;
  const polGoal = period === "month" ? prod.goals.policiesMonth : null;
  const premiumGoal = data.goals.find((goal) => goal.metric === "premium" && goal.period === "month");
  const t = data.payouts.totals;
  const paidShare = t.monthExpected > 0 ? t.monthPaid / t.monthExpected : 0;
  return (
    <section className="v2-statrow v2-rise" data-testid="stat-row" style={{ animationDelay: "40ms" }}>
      <StatCell label="Total AP" extra={select} foot={apGoal ? <Stripe value={apGoal.actual / apGoal.target} marker={premiumGoal?.pace.expected ? premiumGoal.pace.expected / apGoal.target : undefined} /> : <TrendChip value={s ? trend(s.totalAp, prev?.totalAp) : null} label={prevName} />}>
        <p className="v2-bignum"><CountText text={s ? money(s.totalAp) : "$0"} />{apGoal ? <span className="dim"> / {compactMoney(apGoal.target)}</span> : null}</p>
        {apGoal ? <div className="mt-2"><TrendChip value={s ? trend(s.totalAp, prev?.totalAp) : null} label={prevName} /></div> : null}
      </StatCell>
      <StatCell label="Deals submitted" foot={polGoal ? <Stripe value={polGoal.actual / polGoal.target} /> : <TrendChip value={s ? trend(s.dealsInPeriod, prev?.dealsInPeriod) : null} label={prevName} />}>
        <p className="v2-bignum"><CountText text={String(s ? s.dealsInPeriod : 0)} />{polGoal ? <span className="dim"> / {polGoal.target}</span> : <span className="dim"> deals</span>}</p>
        {polGoal ? <div className="mt-2"><TrendChip value={s ? trend(s.dealsInPeriod, prev?.dealsInPeriod) : null} label={prevName} /></div> : null}
      </StatCell>
      <StatCell label="Avg premium" foot={<TrendChip value={s && s.avgMonthlyPremium != null ? trend(s.avgMonthlyPremium, prev?.avgMonthlyPremium) : null} label={prevName} />}>
        <p className="v2-bignum"><CountText text={s?.avgMonthlyPremium != null ? money(s.avgMonthlyPremium) : "Not set"} /><span className="dim"> /mo</span></p>
      </StatCell>
      <StatCell label="Money coming" foot={<Stripe value={paidShare} />}>
        <p className="v2-bignum"><CountText text={money(t.next30)} /><span className="dim"> / {compactMoney(t.pipeline)}</span></p>
        <p className="mt-2 text-xs text-muted">{t.monthExpected > 0 ? `${money(t.monthPaid)} of ${money(t.monthExpected)} paid this month` : "In pipeline shown after the slash"}</p>
      </StatCell>
    </section>
  );
}

function compactMoney(value: number): string {
  return value >= 1000 ? `$${compact(value)}` : money(value);
}

function TodayPanel({ data }: { data: Home }) {
  const work = data.todayWork ?? {
    atRisk: data.nudges.atRisk,
    underwriting: 0,
    followUpsDue: 0,
    chargebacksThisMonth: 0,
    chargebackRisk: data.metrics.chargebackRisk,
    approvedStale: data.nudges.approvedStale.length,
    latePayouts: data.nudges.lateCount,
  };
  const cards = todayCards(work);
  const extras = [
    work.approvedStale ? { to: "/book", text: `${work.approvedStale} approved, unpaid 15+ days`, icon: CalendarClock } : null,
    work.latePayouts ? { to: "/payouts", text: `${work.latePayouts} late payout${work.latePayouts === 1 ? "" : "s"}`, icon: AlertTriangle } : null,
    !data.game.activeToday ? { to: "#log", text: "Log today to keep your streak", icon: Flame } : null,
  ].filter((item): item is { to: string; text: string; icon: typeof AlertTriangle } => Boolean(item));
  const icons = { lapses: ShieldAlert, chargebacks: RotateCcw, underwriting: GitBranch, followups: MessageSquare };
  return (
    <section className="v2-card v2-rise p-4 sm:p-5" data-testid="today-panel">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-teal">Today</p>
          <h2 className="mt-1 text-lg font-semibold text-ink">{todayHeadline(work)}</h2>
        </div>
        {todayClear(work) ? <p className="text-xs text-muted">Check back after the morning lapse run.</p> : null}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
        {cards.map((card) => {
          const Icon = icons[card.id];
          return (
            <Link key={card.id} to={card.to} className={cn("v2-tap rounded-2xl border p-3", card.tone === "bad" ? "border-danger/40 bg-danger/5" : card.tone === "warn" ? "border-teal/40 bg-teal/5" : "border-line bg-paper/40")}>
              <span className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-muted"><Icon className="h-3.5 w-3.5 shrink-0" /> <span className="leading-tight">{card.label}</span></span>
              <span className="mt-2 block text-2xl font-semibold text-ink">{card.count}</span>
              <span className="mt-1 block text-xs text-muted">{card.detail}</span>
            </Link>
          );
        })}
      </div>
      {extras.length ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {extras.map((item) => (
            <Link
              key={item.text}
              to={item.to === "#log" ? "/" : item.to}
              onClick={(event) => { if (item.to === "#log") { event.preventDefault(); window.dispatchEvent(new Event("retain:log")); } }}
              className="v2-tap inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-3 py-1.5 text-xs font-medium text-ink"
            >
              <item.icon className="h-3.5 w-3.5 text-teal" /> {item.text}
            </Link>
          ))}
        </div>
      ) : null}
    </section>
  );
}

function hasNudges(data: Home): boolean {
  return Boolean(data.payouts.totals.lateCount || data.nudges.atRisk || data.nudges.approvedStale.length || !data.game.activeToday);
}

const SHORT: Record<string, string> = { premium: "Premium", policies: "Policies", dials: "Dials", contacts: "Contacts", appointments: "Appts", presentations: "Pres", closes: "Closes" };

function GoalRing({ goal, size = 112 }: { goal: Goal; size?: number }) {
  const tone = goal.pace.status === "ahead" ? "green" : goal.pace.status === "behind" ? "red" : "gold";
  const word = goal.pace.status === "ahead" ? "Ahead" : goal.pace.status === "close" ? "On pace" : goal.pace.status === "behind" ? "Behind" : "";
  return (
    <div className="flex min-w-[120px] flex-col items-center text-center">
      <Ring value={goal.pace.percent} size={size} label={`${Math.round(goal.pace.percent * 100)}%`} sub={`${SHORT[goal.metric] ?? goal.metric} · ${goal.period === "week" ? "wk" : "mo"}`} />
      <p className="mt-2 text-sm font-medium text-ink">{goalValue(goal.metric, goal.actual)} <span className="text-muted">/ {goalValue(goal.metric, goal.target)}</span></p>
      <Pill tone={tone} className="mt-1">{word} · proj {goal.metric === "premium" ? compact(goal.pace.projected) : Math.round(goal.pace.projected)}</Pill>
    </div>
  );
}

function Funnel({ data }: { data: Home }) {
  const steps = [
    ["Dials", data.metrics.dials],
    ["Contacts", data.metrics.contacts],
    ["Appts", data.metrics.appointments],
    ["Pres", data.metrics.presentations],
    ["Closes", data.metrics.closes],
  ] as const;
  const max = Math.max(1, ...steps.map((step) => step[1]));
  return (
    <div className="mt-3 grid grid-cols-5 gap-2">
      {steps.map(([label, value]) => (
        <div key={label} className="text-center">
          <div className="mx-auto flex h-20 items-end justify-center">
            <div className="v2-bar-fill v2-rise-bar w-8 rounded-t-lg bg-gradient-to-t from-[var(--g0)] to-[var(--g3)]" style={{ height: `${Math.max(6, (Math.sqrt(value) / Math.sqrt(max)) * 100)}%` }} />
          </div>
          <p className="mt-1 text-base font-semibold text-ink"><CountText text={String(value)} /></p>
          <p className="text-[10px] uppercase tracking-wider text-muted">{label}</p>
        </div>
      ))}
    </div>
  );
}

export function Trend({ weeks, metric = "premium" }: { weeks: Home["weeks"]; metric?: "premium" | "dials" }) {
  const max = Math.max(1, ...weeks.map((week) => week[metric]));
  return (
    <div className="mt-4">
      <p className="text-[11px] uppercase tracking-wider text-muted">{metric === "premium" ? "Premium" : "Dials"}, last 8 weeks</p>
      <div className="mt-2 flex h-20 items-end gap-1.5">
        {weeks.map((week, index) => (
          <div key={week.week} className="group flex flex-1 flex-col items-center gap-1" title={`${day(week.week)}: ${metric === "premium" ? money(week.premium) : week.dials}`}>
            <div className={cn("v2-rise-bar w-full rounded-t-md transition-[height] duration-500", index === weeks.length - 1 ? "bg-teal" : "bg-teal/35")} style={{ animationDelay: `${index * 45}ms`, height: `${Math.max(4, (week[metric] / max) * 72)}px` }} />
            <span className="text-[9px] text-muted">{day(week.week).split(" ")[1]}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Nudges({ data }: { data: Home }) {
  const items = [] as { to: string; text: string; icon: typeof AlertTriangle; tone: string }[];
  if (data.payouts.totals.lateCount) items.push({ to: "/payouts", text: `${data.payouts.totals.lateCount} late payout${data.payouts.totals.lateCount === 1 ? "" : "s"}, ${money(data.payouts.totals.lateAmount)}`, icon: AlertTriangle, tone: "border-danger/40 text-danger" });
  if (data.nudges.atRisk) items.push({ to: "/coach?q=Who%20is%20at%20risk%20of%20lapsing%3F", text: `${data.nudges.atRisk} at risk. Save them`, icon: ShieldAlert, tone: "border-danger/40 text-danger" });
  if (data.nudges.approvedStale.length) items.push({ to: "/book", text: `${data.nudges.approvedStale.length} approved, unpaid 15+ days`, icon: CalendarClock, tone: "border-teal/40 text-teal" });
  if (!data.game.activeToday) items.push({ to: "#log", text: "Log today to keep your streak", icon: Flame, tone: "border-teal/40 text-teal" });
  if (!items.length) return null;
  return (
    <div className="v2-rise flex flex-wrap gap-2">
      {items.map((item) => (
        <Link
          key={item.text}
          to={item.to === "#log" ? "/" : item.to}
          onClick={(event) => { if (item.to === "#log") { event.preventDefault(); window.dispatchEvent(new Event("retain:log")); } }}
          className={cn("v2-tap flex shrink-0 items-center gap-1.5 rounded-full border bg-card px-3 py-1.5 text-xs font-medium", item.tone)}
        >
          <item.icon className="h-3.5 w-3.5" /> {item.text}
        </Link>
      ))}
    </div>
  );
}

const EDITABLE: { metric: string; period: "week" | "month" }[] = [
  { metric: "premium", period: "month" },
  { metric: "policies", period: "month" },
  { metric: "dials", period: "week" },
  { metric: "appointments", period: "week" },
  { metric: "presentations", period: "week" },
];

function GoalEditor({ scope, goals, onClose }: { scope: null | "me" | "team"; goals: Goal[]; onClose: () => void }) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const key = (metric: string, period: string) => `${metric}:${period}`;
  const current = (metric: string, period: string) => values[key(metric, period)] ?? String(goals.find((goal) => goal.metric === metric && goal.period === period)?.target ?? "");
  async function save() {
    setPending(true);
    setError("");
    try {
      for (const item of EDITABLE) {
        const raw = values[key(item.metric, item.period)];
        if (raw == null || raw === "") continue;
        await api("/api/v2/goals", { method: "POST", body: JSON.stringify({ scope, metric: item.metric, period: item.period, target: Number(raw) }) });
      }
      setValues({});
      refreshAll();
      onClose();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not save goals.");
    } finally {
      setPending(false);
    }
  }
  return (
    <Dialog open={scope != null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="w-[min(460px,calc(100%-1rem))]">
        <DialogTitle>{scope === "team" ? "Team goals" : "My goals"}</DialogTitle>
        <DialogDescription>Set the numbers. Pace and rings update instantly.</DialogDescription>
        <div className="mt-4 grid gap-2">
          {EDITABLE.map((item) => (
            <label key={key(item.metric, item.period)} className="flex items-center justify-between gap-3 rounded-xl border border-line p-2 pl-3 text-sm">
              <span>{METRIC_LABEL[item.metric]} per {item.period}</span>
              <span className="flex flex-col items-end gap-1">
                <Input className="h-9 w-32 text-right" inputMode="decimal" min={item.metric === "premium" ? (scope === "team" ? (item.period === "month" ? 30000 : undefined) : item.period === "week" ? 7500 : 30000) : undefined} value={current(item.metric, item.period)} onChange={(event) => setValues({ ...values, [key(item.metric, item.period)]: event.target.value })} placeholder="0" />
                {item.metric === "premium" && (scope !== "team" || item.period === "month") ? <span className="text-[11px] text-muted">{scope !== "team" && item.period === "week" ? "Minimum $7,500" : "Minimum $30,000"}</span> : null}
              </span>
            </label>
          ))}
        </div>
        {error ? <p className="mt-2 text-sm text-danger">{error}</p> : null}
        <Button className="mt-4 w-full" disabled={pending} onClick={() => void save()}>{pending ? "Saving..." : "Save goals"}</Button>
      </DialogContent>
    </Dialog>
  );
}

function HomeSkeleton() {
  return (
    <div className="space-y-4">
      {[0, 1, 2].map((item) => <div key={item} className="h-40 animate-pulse rounded-3xl border border-line bg-card" />)}
    </div>
  );
}
