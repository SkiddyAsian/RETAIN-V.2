import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router";
import { ArrowDownRight, ArrowUpRight, Award, Crown, Download, Flame, Image as ImageIcon, RotateCcw, Share2, Sparkles, Star, TrendingUp, Zap } from "lucide-react";
import { withoutLeadSource } from "../../domain/disposition";
import { isLostPipeline } from "../../domain/pipeline";
import { PolicyEditor } from "./PolicyEditor";
import { productionCsv, type DailyPoint, type ProductionDealInput, type ProductionPeriod, type ProductionSummary } from "../../domain/production";
import { THEME_ACCENTS, type CustomField } from "../../domain/prefs";
import { DEFAULT_ACCENT } from "../../domain/brand";
import { useAuth } from "../auth";
import { Button } from "../components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../components/ui/dialog";
import { cn } from "../lib/cn";
import { CARD_DESIGNS, cardFileName, drawMonthCard, monthCardBlob, type CardDesign, type CardFormat, type MonthCardInput } from "./monthCard";
import { DealDetailsDialog } from "./CustomFields";
import { DailyChart, type RangeKey } from "./DailyChart";
import { Scoreboard, type ScoreboardDeal } from "./Scoreboard";
import { HatTrickChip } from "./HatTrick";
import { CommissionTotalsCard, snapshotLabel, type CommissionTotals, type DealSnapshot } from "./comp";
import { CountUp, Odometer, Particles, Tilt, firstTimeThisSession, stagger, useMotion } from "./motion";
import { usePrefs } from "./prefs";
import { Bar, Card, Confetti, Empty, Ring, Segmented, money, useApi } from "./ui";

type Lite = { label: string; totalAp: number; dealsInPeriod: number; avgMonthlyPremium: number | null };
type TeamPayload = {
  summary: ProductionSummary;
  month: ProductionSummary;
  dailyAll: DailyPoint[];
  compare: { prevMonth: Lite; priorYtd: Lite; monthEnd: string };
  goals: { premiumMonth: { target: number; actual: number } | null };
  chargebacks: { month: number; monthCount: number; ytd: number; allTime: number };
  breakdown: { id: string; name: string; ap: number; deals: number; hatTricks: number; chargebacks: number; goal: number; goalPct: number | null }[];
  feed?: ScoreboardDeal[];
  monthAp?: number;
  goalTarget?: number | null;
};
type Payload = {
  today: string;
  you: boolean;
  agent: { id: string; name: string; team: string; role: string };
  summary: ProductionSummary;
  month: ProductionSummary;
  dailyAll: DailyPoint[];
  compare: { prevMonth: Lite; priorYtd: Lite; monthEnd: string };
  goals: { premiumMonth: { target: number; actual: number } | null; policiesMonth: { target: number; actual: number } | null };
  bests: { bestDayPremium: number; bestWeekPremium: number; mostDialsDay: number; mostDealsWeek: number };
  deals: (ProductionDealInput & { snapshot?: DealSnapshot | null })[];
  feed?: ScoreboardDeal[];
  commission: CommissionTotals | null;
  customFields: CustomField[];
  customValues: Record<string, Record<string, string>>;
  chargebacks: { month: number; monthCount: number; ytd: number; allTime: number };
  game: { level: number; rank: string; xp: number; xpFloor: number; xpNext: number; levelProgress: number; streak: number; bestStreak: number };
};

const RANGE_FOR: Record<ProductionPeriod, RangeKey> = { month: "month", ytd: "ytd", all: "all" };

function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function delta(current: number, previous: number | null | undefined): { text: string; dir: "up" | "down" | "flat" } | null {
  if (previous == null) return null;
  if (previous === 0) return current > 0 ? { text: "New", dir: "up" } : null;
  const change = ((current - previous) / previous) * 100;
  if (Math.abs(change) < 0.5) return { text: "0%", dir: "flat" };
  return { text: `${Math.abs(Math.round(change))}%`, dir: change > 0 ? "up" : "down" };
}

export function MomChip({ value, label }: { value: ReturnType<typeof delta>; label: string }) {
  if (!value) return null;
  const Icon = value.dir === "down" ? ArrowDownRight : ArrowUpRight;
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold", value.dir === "up" ? "border-[#3ddc97]/40 bg-[#3ddc97]/10 text-[#3ddc97]" : value.dir === "down" ? "border-danger/40 bg-danger/10 text-danger" : "border-line text-muted")} data-testid="mom-chip">
      {value.dir !== "flat" ? <Icon className="h-3 w-3" /> : null}
      {value.dir === "up" && value.text !== "New" ? "+" : value.dir === "down" ? "-" : ""}{value.text} <span className="font-normal opacity-70">{label}</span>
    </span>
  );
}

export function ProductionPage() {
  const { id } = useParams();
  const { agent } = useAuth();
  const { prefs, update } = usePrefs();
  const motion = useMotion();
  const [period, setPeriod] = useState<ProductionPeriod>(prefs.productionPeriod);
  const canManage = Boolean(agent?.managerPortal || agent?.teamRole === "manager" || agent?.platformOwner);
  const teamMode = canManage && !id && prefs.homeProductionScope === "team";
  const path = id ? `/api/v2/production/${id}?period=${period}` : `/api/v2/production?period=${period}`;
  const { data, error } = useApi<Payload>(path);
  const team = useApi<TeamPayload>(teamMode ? `/api/v2/home-production?scope=team&period=${period}` : null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState("");
  const [picked, setPicked] = useState<CardDesign | null>(null);
  const [format, setFormat] = useState<CardFormat>("post");
  const [detail, setDetail] = useState<(ProductionDealInput & { snapshot?: DealSnapshot | null }) | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [localValues, setLocalValues] = useState<Record<string, Record<string, string>>>({});
  const [party, setParty] = useState<string | null>(null);
  const design: CardDesign = picked ?? (prefs.theme as CardDesign);

  const brandAccent = agent?.brand?.accentColor && agent.brand.accentColor.toLowerCase() !== DEFAULT_ACCENT ? agent.brand.accentColor : null;
  const cardInput: MonthCardInput | null = useMemo(() => {
    if (!data) return null;
    const m = data.month;
    return {
      design,
      format,
      agentName: data.agent.name,
      team: data.agent.team,
      agencyLabel: agent?.brand?.agencyLabel || "Premium Palace",
      appName: agent?.brand?.appName || "Palace Desk",
      monthLabel: m.label,
      totalAp: m.totalAp,
      deals: m.dealsInPeriod,
      bestDay: m.bestDay,
      level: data.game.level,
      rank: data.game.rank,
      streak: data.game.streak,
      goalPct: data.goals.premiumMonth ? m.totalAp / data.goals.premiumMonth.target : null,
      accent: prefs.accent ?? (design === prefs.theme ? brandAccent : null) ?? THEME_ACCENTS[design],
    };
  }, [data, design, format, prefs.accent, prefs.theme, brandAccent, agent?.brand?.agencyLabel, agent?.brand?.appName]);

  // Celebration: monthly AP goal reached or a personal-best month, once per session per key.
  useEffect(() => {
    if (!data || !data.you) return;
    const monthKey = data.today.slice(0, 7);
    const m = data.month;
    const goal = data.goals.premiumMonth;
    const earlier = m.months.filter((row) => row.month !== monthKey).map((row) => row.premium);
    const bestBefore = Math.max(0, ...earlier);
    let message: string | null = null;
    if (goal && m.totalAp >= goal.target && firstTimeThisSession(`${data.agent.id}:${monthKey}:goal`)) message = "Monthly AP goal hit!";
    else if (m.totalAp > 0 && bestBefore > 0 && m.totalAp > bestBefore && firstTimeThisSession(`${data.agent.id}:${monthKey}:best`)) message = "New personal best month!";
    if (!message) return;
    setParty(message);
    const timer = window.setTimeout(() => setParty(null), 4200);
    return () => window.clearTimeout(timer);
  }, [data?.agent.id, data?.month.totalAp]); // eslint-disable-line react-hooks/exhaustive-deps

  function changePeriod(next: ProductionPeriod) {
    setPeriod(next);
    update({ productionPeriod: next });
  }

  async function downloadCard() {
    if (!cardInput) return;
    setBusy("card");
    try {
      downloadBlob(await monthCardBlob(cardInput), cardFileName(cardInput.agentName, cardInput.monthLabel, design, format));
    } finally {
      setBusy("");
    }
  }

  async function previewCard() {
    if (!cardInput) return;
    setBusy("preview");
    try {
      const canvas = await drawMonthCard(cardInput);
      setPreview(canvas.toDataURL("image/png"));
    } finally {
      setBusy("");
    }
  }

  function downloadCsv() {
    if (!data) return;
    const csv = productionCsv({
      agentName: data.agent.name,
      label: data.summary.label,
      generatedOn: data.today,
      summary: data.summary,
      deals: data.deals,
      custom: { fields: withoutLeadSource(data.customFields), values: { ...data.customValues, ...localValues } },
      chargebackMonth: data.chargebacks.month,
    });
    downloadBlob(new Blob([csv], { type: "text/csv;charset=utf-8" }), cardFileName(data.agent.name, data.summary.label).replace(/\.png$/, ".csv").replace("month-card", "production"));
  }

  if (error) return <Empty>{error}</Empty>;
  if (!data || (teamMode && !team.data && !team.error)) return <div className="h-80 animate-pulse rounded-3xl border border-line bg-card" />;
  if (teamMode && team.error) return <Empty>{team.error}</Empty>;

  const teamData = teamMode ? team.data : null;
  const s = teamData?.summary ?? data.summary;
  const m = teamData?.month ?? data.month;
  const monthKey = data.today.slice(0, 7);
  const compare = teamData?.compare ?? data.compare;
  const prev = period === "ytd" ? compare.priorYtd : period === "month" ? compare.prevMonth : null;
  const prevLabel = period === "ytd" ? "last year" : compare.prevMonth.label.split(" ")[0]!;
  const goal = teamData ? teamData.goals.premiumMonth : data.goals.premiumMonth;
  const chargebacks = teamData?.chargebacks ?? data.chargebacks;
  const g = data.game;
  const xpSpan = Math.max(1, g.xpNext - g.xpFloor);
  const xpIn = Math.max(0, g.xp - g.xpFloor);
  const bestMonthPremium = Math.max(0, ...m.months.map((row) => row.premium));
  const bestMonth = m.months.reduce((best, row) => (row.premium > (best?.premium ?? -1) ? row : best), m.months[0]);
  const title = teamData ? "Team production" : data.you ? "Your production" : `${data.agent.name}'s production`;
  const values = { ...data.customValues, ...localValues };
  const custom = withoutLeadSource(data.customFields);
  const monthBest = m.bestDay;

  const ticker: { icon: typeof Flame; text: string }[] = [
    ...(teamData ? [{ icon: Crown, text: `${teamData.breakdown.length} people on the team` }] : [
      { icon: Flame, text: `${g.streak} day streak${g.bestStreak > g.streak ? ` (best ${g.bestStreak})` : ""}` },
      { icon: Crown, text: `Level ${g.level} ${g.rank}, ${Math.max(0, g.xpNext - g.xp).toLocaleString()} XP to level ${g.level + 1}` },
    ]),
    ...(goal ? [{ icon: Award, text: `${Math.round((m.totalAp / goal.target) * 100)}% of the monthly AP goal (${money(goal.target)})` }] : []),
    ...(monthBest ? [{ icon: Star, text: `Best day this month: ${money(monthBest.premium)} on ${monthBest.day.slice(5)}` }] : []),
    { icon: Zap, text: `${m.dealsInPeriod} ${m.dealsInPeriod === 1 ? "deal" : "deals"} submitted in ${m.label}` },
    ...(m.totalAp > 0 && m.totalAp >= bestMonthPremium ? [{ icon: TrendingUp, text: teamData ? "Team best month of the last 12" : "Your best month of the last 12" }] : bestMonth && bestMonth.premium > 0 ? [{ icon: TrendingUp, text: `Best of the last 12: ${bestMonth.label} at ${money(bestMonth.premium)}` }] : []),
  ];

  return (
    <div className="space-y-5" data-testid="production-page">
      {party ? <Confetti pieces={110} /> : null}

      <header className="v2-rise flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="v2-eyebrow text-[11px] font-semibold uppercase tracking-[0.2em] text-teal" data-testid="production-eyebrow">{teamData ? "Team production" : "Personal production"}</p>
          <h1 className="mt-1 font-display text-3xl leading-snug text-ink sm:text-4xl">
            {teamData ? <span className="v2-gold-text">Team production</span> : data.you ? <>Your <span className="v2-gold-text">production</span></> : <span className="v2-gold-text">{data.agent.name}</span>}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
        {canManage && !id ? (
          <Segmented
            value={teamMode ? "team" : "personal"}
            onChange={(next) => update({ homeProductionScope: next })}
            options={[{ value: "personal", label: "Personal" }, { value: "team", label: "Team" }]}
          />
        ) : null}
        <Segmented
          value={period}
          onChange={changePeriod}
          options={[
            { value: "month", label: "This month" },
            { value: "ytd", label: "Year to date" },
            { value: "all", label: "All time" },
          ]}
        />
        </div>
      </header>

      {party ? (
        <div className="v2-pop flex justify-start" role="status" data-testid="celebration-banner">
          <p className="rounded-full border border-[var(--g2)] bg-[var(--color-card)] px-5 py-2.5 text-sm font-semibold text-teal shadow-[0_0_40px_-6px_var(--g2)]">
            <Sparkles className="mr-2 inline h-4 w-4" />{party}
          </p>
        </div>
      ) : null}

      {/* Hero */}
      <section className="v2-glowborder v2-sweep relative overflow-hidden border border-transparent bg-[var(--color-card)] p-5 sm:p-8" data-testid="production-hero" style={{ borderRadius: "var(--card-radius)" }}>
        <Particles className="absolute inset-0 h-full w-full" />
        <div className="pointer-events-none absolute -left-24 -top-28 h-72 w-72 rounded-full bg-[var(--g2)]/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -right-16 h-72 w-72 rounded-full bg-[var(--g2)]/10 blur-3xl" />
        <div className="relative grid gap-6 lg:grid-cols-[1fr_auto] lg:items-center" data-hat-trick-block="">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              {teamData ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--g2)]/60 bg-[var(--g2)]/15 px-3 py-1 text-xs font-semibold text-teal">{teamData.breakdown.length} people</span>
              ) : (
                <>
                  <span className="relative inline-flex items-center gap-1.5 overflow-hidden rounded-full border border-[var(--g2)]/60 bg-[var(--g2)]/15 px-3 py-1 text-xs font-semibold text-teal" data-testid="rank-badge">
                    <Crown className="h-3.5 w-3.5" /> Lv {g.level} {g.rank}
                    <span className="v2-shimmer pointer-events-none absolute inset-0" />
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1 text-xs text-ink"><Flame className="v2-flame h-3.5 w-3.5 text-teal" /> {g.streak} day streak</span>
                </>
              )}
              <span className="text-xs text-muted">{s.label}</span>
            </div>
            <p className="mt-5 text-[11px] font-semibold uppercase tracking-[0.22em] text-muted">Total AP</p>
            <div className="v2-bignum mt-1 !text-[clamp(3rem,9vw,6rem)] leading-none" data-testid="hero-ap">
              <Odometer text={money(s.totalAp)} replayKey={`${period}-${s.totalAp}`} className="font-display text-[var(--g3)] drop-shadow-[0_0_24px_var(--g2)]" />
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <MomChip value={prev ? delta(s.totalAp, prev.totalAp) : null} label={`vs ${prevLabel}`} />
              {prev ? <MomChip value={delta(s.dealsInPeriod, prev.dealsInPeriod)} label="deals" /> : null}
              {chargebacks.monthCount > 0 ? (
                <Link to="/chargebacks" className="inline-flex items-center gap-1 rounded-full border border-danger/40 bg-danger/10 px-2 py-0.5 text-[11px] font-semibold text-danger"><RotateCcw className="h-3 w-3" /> {chargebacks.monthCount} chargeback{chargebacks.monthCount === 1 ? "" : "s"} this month, {money(chargebacks.month)}</Link>
              ) : null}
              <HatTrickChip scope={teamData ? "team" : "personal"} />
            </div>
            <p className="mt-3 max-w-xl text-xs leading-relaxed text-muted">
              {s.missingPremium ? `${s.missingPremium} ${s.missingPremium === 1 ? "policy" : "policies"} missing premium, left out of the total.` : `${s.dealsInPeriod} submitted ${period === "month" ? "this month" : "in this period"}.`}
            </p>
          </div>
          <div className="flex items-center gap-5 lg:flex-col lg:items-end">
            <Ring value={goal ? m.totalAp / goal.target : teamData ? 0 : g.levelProgress} size={132} stroke={11} label={goal ? `${Math.min(999, Math.round((m.totalAp / goal.target) * 100))}%` : teamData ? "Team" : `Lv ${g.level}`} sub={goal ? "of goal" : teamData ? "no goal" : "to next"} />
            <p className="max-w-[10rem] text-xs text-muted lg:text-right">{goal ? `${money(m.totalAp)} of ${money(goal.target)} AP this month` : teamData ? "No team goal set" : `${xpIn.toLocaleString()} of ${xpSpan.toLocaleString()} XP`}</p>
          </div>
        </div>
        <Scoreboard
          points={teamData?.dailyAll ?? data.dailyAll}
          today={data.today}
          range={RANGE_FOR[period]}
          totalAp={s.totalAp}
          dealCount={s.dealsInPeriod}
          chargebackCount={chargebacks.monthCount}
          chargebackAmount={chargebacks.month}
          goal={goal?.target ?? null}
          monthAp={m.totalAp}
          feed={teamData?.feed ?? data.feed ?? data.deals.map((deal) => ({ id: deal.id, soldDate: deal.soldDate, clientName: deal.clientName, carrier: deal.carrier, ap: deal.annualPremium ?? 0 }))}
          teamMode={Boolean(teamData)}
          replayKey={`${teamData ? "team" : data.agent.id}-${period}-${s.totalAp}`}
        />
        {/* Milestone ticker and next-level XP bar */}
        <div className="relative mt-6 overflow-hidden rounded-xl border border-line/80 bg-[var(--color-paper)]/50 py-2" aria-label="Milestones">
          <div className={cn("flex w-max gap-10 px-4 text-xs text-ink", motion && "v2-marquee")} data-testid="ticker">
            {[...ticker, ...(motion ? ticker : [])].map((item, index) => (
              <span key={index} className="inline-flex items-center gap-2 whitespace-nowrap"><item.icon className={cn("h-3.5 w-3.5 text-teal", item.icon === Flame && "v2-flame")} /> {item.text}</span>
            ))}
          </div>
        </div>
        {teamData ? null : (
        <div className="relative mt-3">
          <div className="flex items-start justify-between gap-2 text-[11px] text-muted"><span className="shrink-0">Level {g.level}</span><span className="min-w-0 text-right">{Math.max(0, g.xpNext - g.xp).toLocaleString()} XP to level {g.level + 1}</span></div>
          <div className="v2-stripe mt-1"><i style={{ width: `${Math.max(2, Math.min(100, (xpIn / xpSpan) * 100))}%` }} /><b style={{ left: `${Math.max(2, Math.min(100, (xpIn / xpSpan) * 100))}%` }} /></div>
        </div>
        )}
      </section>

      {teamData ? <TeamBreakdown rows={teamData.breakdown} /> : null}

      {/* Stat cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="stat-cards">
        <StatCard index={0} label="Deals submitted this month" ring={data.goals.policiesMonth ? data.goals.policiesMonth.actual / data.goals.policiesMonth.target : m.dealsInPeriod / Math.max(1, ...m.months.map((row) => row.deals))} ringSub={data.goals.policiesMonth ? "of goal" : "of best"}>
          <CountUp value={s.dealsThisMonth} format={(value) => String(Math.round(value))} className="v2-bignum" replayKey={period} />
          <p className="mt-1 text-[11px] text-muted" data-testid="deals-card-scope">{period === "month" ? title : `${s.dealsInPeriod} in ${s.label.toLowerCase()}`}</p>
          {period === "month" ? <div className="mt-2"><MomChip value={delta(m.dealsInPeriod, data.compare.prevMonth.dealsInPeriod)} label={`vs ${data.compare.prevMonth.label.split(" ")[0]}`} /></div> : null}
        </StatCard>
        <StatCard index={1} label="Avg monthly premium" ring={s.avgMonthlyPremium != null && data.compare.prevMonth.avgMonthlyPremium ? s.avgMonthlyPremium / data.compare.prevMonth.avgMonthlyPremium : 0} ringSub="vs last mo">
          {s.avgMonthlyPremium == null ? <span className="v2-bignum text-muted">Not set</span> : <CountUp value={s.avgMonthlyPremium} format={(value) => money(value, true)} className="v2-bignum" replayKey={period} />}
          <p className="mt-1 text-[11px] text-muted">Monthly premium per policy. Annual premium divided by 12 if monthly is not on file.</p>
        </StatCard>
        <StatCard index={2} label="Best day" ring={data.bests.bestDayPremium ? (s.bestDay?.premium ?? 0) / data.bests.bestDayPremium : 0} ringSub="of record">
          <CountUp value={s.bestDay?.premium ?? 0} format={(value) => money(value)} className="v2-bignum" replayKey={period} />
          <p className="mt-1 text-[11px] text-muted">{s.bestDay ? `${s.bestDay.day} · ${s.bestDay.deals} ${s.bestDay.deals === 1 ? "deal" : "deals"}` : "No deals yet in this period"}</p>
        </StatCard>
        <StatCard index={3} label="Chargebacks this month" tone="danger">
          <CountUp value={data.chargebacks.month} format={(value) => money(value)} className="v2-bignum" replayKey={period} />
          <p className="mt-1 text-[11px] text-muted">{data.chargebacks.monthCount} logged · {money(data.chargebacks.ytd)} this year</p>
          <Link to="/chargebacks" className="mt-2 inline-block text-[11px] text-teal hover:underline">Open chargebacks</Link>
        </StatCard>
      </div>

      {data.commission ? <CommissionTotalsCard totals={data.commission} /> : null}

      {/* Month card */}
      <Card delay={60} className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-semibold text-ink"><ImageIcon className="h-4 w-4 text-teal" /> Month card</h2>
          <p className="text-xs text-muted">A shareable picture of {m.label}: total submitted AP, deals submitted, best day, goal progress and rank.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="card-design">Card design</label>
          <select id="card-design" className="v2-select !py-2 !text-sm" value={design} onChange={(event) => setPicked(Number(event.target.value) as CardDesign)} data-testid="card-design">
            {CARD_DESIGNS.map((item) => <option key={item.id} value={item.id}>{item.id === prefs.theme ? `${item.name} (current theme)` : item.name}</option>)}
          </select>
          <select className="v2-select !py-2 !text-sm" aria-label="Card size" value={format} onChange={(event) => setFormat(event.target.value as CardFormat)}>
            <option value="post">1080 x 1350 post</option>
            <option value="story">1080 x 1920 story</option>
          </select>
          <Button type="button" variant="outline" size="sm" disabled={busy === "preview"} onClick={() => void previewCard()} data-testid="preview-card"><Share2 className="h-4 w-4" /> Preview</Button>
          <Button type="button" size="sm" disabled={busy === "card"} onClick={() => void downloadCard()} data-testid="download-card"><ImageIcon className="h-4 w-4" /> {busy === "card" ? "Preparing..." : "Download month card"}</Button>
          <Button type="button" variant="outline" size="sm" onClick={downloadCsv} data-testid="download-csv"><Download className="h-4 w-4" /> CSV</Button>
        </div>
      </Card>

      {/* Daily chart */}
      <Card delay={100}>
        <div className="mb-1 flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-semibold text-ink"><TrendingUp className="h-4 w-4 text-teal" /> Daily production</h2>
          <p className="hidden text-xs text-muted sm:block">Hover, tap, or use the arrow keys to read any day</p>
        </div>
        <DailyChart points={data.dailyAll} today={data.today} initialRange={RANGE_FOR[period]} replayKey={`${data.agent.id}-${period}`} />
      </Card>

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3" delay={140}>
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-semibold text-ink"><TrendingUp className="h-4 w-4 text-teal" /> AP by month</h2>
            {bestMonth && bestMonth.premium > 0 ? <p className="text-xs text-muted">Best of the last 12: {bestMonth.label} {money(bestMonth.premium)}</p> : null}
          </div>
          <AreaBars months={s.months} current={monthKey} animated={motion} />
        </Card>
        <Card className="lg:col-span-2" delay={180}>
          <h2 className="font-semibold text-ink">Deals per month</h2>
          <DealBars months={s.months} current={monthKey} />
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card delay={200}>
          <h2 className="font-semibold text-ink">Carrier mix</h2>
          {s.carriers.length ? (
            <ul className="mt-4 space-y-3">
              {s.carriers.map((row) => (
                <li key={row.carrier}>
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="truncate text-ink">{row.carrier}</span>
                    <span className="text-teal">{money(row.premium)} · {row.deals}</span>
                  </div>
                  <Bar className="mt-1" value={s.totalAp ? row.premium / Math.max(s.totalAp, 1) : 0} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-muted">No submitted deals in this period.</p>
          )}
        </Card>
        <Card delay={240}>
          <h2 className="font-semibold text-ink">Status breakdown</h2>
          <StatusChart statuses={s.statuses} period={period} />
        </Card>
      </div>

      <Card delay={280}>
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-ink">Deals in this period</h2>
          <p className="text-xs text-muted">{s.dealsInPeriod} submitted{s.statuses.find((row) => row.status === "Cancelled")?.count ? ` · ${s.statuses.find((row) => row.status === "Cancelled")?.count} cancelled` : ""}{s.statuses.find((row) => row.status === "Surrendered")?.count ? ` · ${s.statuses.find((row) => row.status === "Surrendered")?.count} surrendered` : ""}</p>
        </div>
        <p className="mt-1 text-xs text-muted">{data.you ? "Click a row to edit that policy. Details stays on its own link." : "Downline deals stay view only. Stage changes stay with the writing agent."}</p>
        <DealTable deals={data.deals} fields={custom} values={values} editable={data.you} onDetails={setDetail} onEdit={(deal) => setEditing(deal.id)} />
      </Card>

      {!data.you ? (
        <p className="text-center text-sm text-muted">
          <Link to="/production" className="text-teal">Back to production</Link>
          {" · "}
          Viewing downline production. <Link to={`/progress/${data.agent.id}`} className="text-teal">Open progress</Link>
        </p>
      ) : null}

      <PolicyEditor policyId={data.you ? editing : null} onClose={() => setEditing(null)} />

      <DealDetailsDialog
        deal={detail}
        fields={custom}
        values={detail ? values[detail.id] ?? {} : {}}
        editable={data.you}
        onClose={() => setDetail(null)}
        onSaved={(dealId, next) => setLocalValues((current) => ({ ...current, [dealId]: next }))}
      />

      <Dialog open={Boolean(preview)} onOpenChange={(open) => { if (!open) setPreview(null); }}>
        <DialogContent className="max-h-[92vh] w-[min(560px,calc(100%-1rem))] overflow-y-auto p-4 sm:p-5">
          <DialogTitle>Month card</DialogTitle>
          <DialogDescription>{CARD_DESIGNS.find((item) => item.id === design)?.name}. Download a PNG to share.</DialogDescription>
          {preview ? <img src={preview} alt="Month card preview" className="mt-4 w-full rounded-xl border border-line" data-testid="production-card-preview" /> : null}
          <Button className="mt-4 w-full" disabled={busy === "card"} onClick={() => void downloadCard()}>Download PNG</Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function StatCard({ label, ring, ringSub, children, index, tone }: { label: string; ring?: number; ringSub?: string; children: React.ReactNode; index: number; tone?: "danger" }) {
  return (
    <Tilt className="v2-card v2-rise relative p-4" style={stagger(index, 80)}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className={cn("v2-stat-label", tone === "danger" && "!text-danger")}>{label}</p>
          <div className="mt-2">{children}</div>
        </div>
        {ring != null ? <div className="shrink-0"><Ring value={Math.max(0, Math.min(1, ring))} size={64} stroke={7} label={`${Math.round(Math.max(0, ring) * 100)}%`} sub={ringSub} /></div> : null}
      </div>
    </Tilt>
  );
}

function AreaBars({ months, current, animated }: { months: ProductionSummary["months"]; current: string; animated: boolean }) {
  const max = Math.max(1, ...months.map((row) => row.premium));
  const coords = months.map((row, index) => `${(index / Math.max(1, months.length - 1)) * 100},${100 - (row.premium / max) * 100}`);
  const line = coords.join(" ");
  return (
    <div className="mt-4">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-44 w-full overflow-visible">
        <defs>
          <linearGradient id="prodArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" style={{ stopColor: "var(--g2)" }} stopOpacity="0.45" />
            <stop offset="100%" style={{ stopColor: "var(--g2)" }} stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <polygon points={`0,100 ${line} 100,100`} fill="url(#prodArea)" className={animated ? "v2-fadein" : undefined} />
        <polyline points={line} fill="none" stroke="var(--g2)" strokeWidth="1.8" vectorEffect="non-scaling-stroke" pathLength={1} className={animated ? "v2-stroke" : undefined} />
      </svg>
      <div className="mt-2 flex">
        {months.map((row) => (
          <div key={row.month} className="min-w-0 flex-1 text-center" title={`${row.label}: ${money(row.premium)}`}>
            <p className={cn("truncate text-[10px]", row.month === current ? "font-semibold text-teal" : "text-muted")}>{row.label}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function DealBars({ months, current }: { months: ProductionSummary["months"]; current: string }) {
  const max = Math.max(1, ...months.map((row) => row.deals));
  return (
    <div className="mt-6 flex h-48 items-end gap-1.5">
      {months.map((row, index) => (
        <div key={row.month} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" title={`${row.label}: ${row.deals} deals`}>
          <span className={cn("text-[10px] font-semibold", row.deals ? "text-ink" : "text-transparent")}>{row.deals || 0}</span>
          <div className={cn("v2-rise-bar w-full rounded-t-md", row.month === current ? "bg-gradient-to-t from-[var(--g0)] to-[var(--g4)]" : "bg-teal/35")} style={{ height: `${Math.max(row.deals ? 8 : 3, (row.deals / max) * 100)}%`, animationDelay: `${index * 55}ms` }} />
          <span className={cn("text-[9px]", row.month === current ? "text-teal" : "text-muted")}>{row.label}</span>
        </div>
      ))}
    </div>
  );
}

function StatusChart({ statuses, period }: { statuses: ProductionSummary["statuses"]; period: string }) {
  const total = statuses.reduce((sum, row) => sum + row.count, 0);
  const tones: Record<string, string> = { Underwriting: "bg-[#8ea4ae]", Approved: "bg-[var(--g3)]", "Issue Paid": "bg-teal", Cancelled: "bg-danger/70", Surrendered: "bg-danger/50" };
  return (
    <div className="mt-4 space-y-3">
      <div className="flex h-3 overflow-hidden rounded-full bg-line">
        {statuses.filter((row) => row.count).map((row) => (
          <div key={row.status} className={cn("h-full", tones[row.status] ?? "bg-muted")} style={{ width: `${(row.count / Math.max(1, total)) * 100}%` }} title={row.status} />
        ))}
      </div>
      <ul className="grid grid-cols-2 gap-3">
        {statuses.map((row) => (
          <li key={row.status} className="rounded-xl border border-line p-3">
            <p className="text-[11px] uppercase tracking-wider text-muted">{row.status}</p>
            <p className="mt-1 font-display text-2xl text-ink"><CountUp value={row.count} format={(value) => String(Math.round(value))} replayKey={period} /></p>
            <p className="text-xs text-muted">{row.premium ? money(row.premium) : "No AP"}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function DealTable({ deals, fields, values, editable, onDetails, onEdit }: { deals: (ProductionDealInput & { snapshot?: DealSnapshot | null })[]; fields: CustomField[]; values: Record<string, Record<string, string>>; editable: boolean; onDetails: (deal: ProductionDealInput & { snapshot?: DealSnapshot | null }) => void; onEdit: (deal: ProductionDealInput & { snapshot?: DealSnapshot | null }) => void }) {
  const rows = [...deals].sort((a, b) => b.soldDate.localeCompare(a.soldDate));
  const showComm = rows.some((deal) => deal.snapshot);
  if (!rows.length) return <p className="mt-3 text-sm text-muted">No deals in this period.</p>;
  const open = (deal: (typeof rows)[number]) => { if (editable) onEdit(deal); };
  return (
    <>
    <ul className="mt-3 space-y-3 md:hidden" data-testid="deal-table-mobile">
      {rows.map((deal) => (
        <li key={deal.id}>
          <button
            type="button"
            className="w-full rounded-xl border border-line/70 p-3 text-left"
            data-testid="period-deal-row"
            onClick={() => open(deal)}
            disabled={!editable}
          >
            <span className="flex items-start justify-between gap-3">
              <span className="min-w-0">
                <span className="block font-medium text-ink">{deal.clientName}</span>
                <span className="block text-xs text-muted">{deal.soldDate} · {deal.carrier}</span>
              </span>
              <span className="shrink-0 text-sm text-ink">{deal.pipeline}</span>
            </span>
            <span className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
              <span>AP {deal.annualPremium ? money(deal.annualPremium, true) : "Not set"}</span>
              {showComm ? <span>Commission {isLostPipeline(deal.pipeline) ? "Not counted" : deal.snapshot?.commission != null ? money(deal.snapshot.commission, true) : "No rate"}</span> : null}
            </span>
          </button>
          {fields.length || showComm ? (
            <button type="button" className="mt-1 text-xs text-teal hover:underline" onClick={() => onDetails(deal)}>Details</button>
          ) : null}
        </li>
      ))}
    </ul>
    <div className="mt-3 hidden overflow-x-auto md:block">
      <table className="v2-table w-full min-w-[44rem] text-left text-sm" data-testid="deal-table">
        <thead className="v2-th">
          <tr>
            <th className="py-2 font-semibold">Sold</th>
            <th className="py-2 font-semibold">Client</th>
            <th className="py-2 font-semibold">Carrier</th>
            <th className="py-2 font-semibold">Status</th>
            <th className="py-2 text-right font-semibold">AP</th>
            {showComm ? <th className="py-2 pl-3 font-semibold">Comp level</th> : null}
            {showComm ? <th className="py-2 text-right font-semibold">Commission</th> : null}
            {fields.map((field) => <th key={field.id} className="py-2 pl-3 font-semibold">{field.label}</th>)}
            {fields.length || showComm ? <th className="py-2" /> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((deal) => (
            <tr
              key={deal.id}
              className={cn("border-t border-line/70", editable && "cursor-pointer hover:bg-white/[0.03]")}
              data-testid="period-deal-row"
              tabIndex={editable ? 0 : undefined}
              onClick={() => { if (editable) onEdit(deal); }}
              onKeyDown={(event) => {
                if (!editable) return;
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onEdit(deal);
                }
              }}
            >
              <td className="py-2 text-muted">{deal.soldDate}</td>
              <td className="py-2 text-ink">{deal.clientName}</td>
              <td className="py-2 text-muted">{deal.carrier}</td>
              <td className="py-2">{deal.pipeline}</td>
              <td className="py-2 text-right font-medium text-ink">{deal.annualPremium ? money(deal.annualPremium, true) : "Not set"}</td>
              {showComm ? <td className="py-2 pl-3 text-muted" data-testid="deal-comp-level">{snapshotLabel(deal.snapshot)}{deal.snapshot?.rate != null ? <span className="text-[11px]"> · {deal.snapshot.rate}%</span> : null}</td> : null}
              {showComm ? <td className="py-2 text-right font-medium text-teal" data-testid="deal-commission-cell" title={deal.snapshot?.commission != null ? `Advance ${money(deal.snapshot.advance ?? 0, true)} · Back ends ${money(deal.snapshot.backend ?? 0, true)}` : undefined}>{isLostPipeline(deal.pipeline) ? "Not counted" : deal.snapshot?.commission != null ? money(deal.snapshot.commission, true) : "No rate"}</td> : null}
              {fields.map((field) => <td key={field.id} className="py-2 pl-3 text-muted">{values[deal.id]?.[field.id] || "-"}</td>)}
              {fields.length || showComm ? <td className="py-2 pl-3 text-right"><button type="button" className="text-xs text-teal hover:underline" onClick={(event) => { event.stopPropagation(); onDetails(deal); }}>Details</button></td> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    </>
  );
}

function TeamBreakdown({ rows }: { rows: TeamPayload["breakdown"] }) {
  const [sort, setSort] = useState<"name" | "ap" | "deals" | "hatTricks" | "chargebacks" | "goalPct">("ap");
  const sorted = [...rows].sort((a, b) => {
    if (sort === "name") return a.name.localeCompare(b.name);
    return (b[sort] ?? -1) - (a[sort] ?? -1);
  });
  const heads: { key: typeof sort; label: string }[] = [
    { key: "name", label: "Agent" },
    { key: "ap", label: "AP" },
    { key: "deals", label: "Deals" },
    { key: "hatTricks", label: "Hat tricks" },
    { key: "chargebacks", label: "Chargebacks" },
    { key: "goalPct", label: "% of goal" },
  ];
  return (
    <div className="overflow-x-auto rounded-2xl border border-line" data-testid="team-breakdown">
      <table className="v2-table w-full min-w-[36rem] text-left text-sm">
        <thead className="v2-th">
          <tr>
            {heads.map((head) => (
              <th key={head.key} className="px-2 py-2">
                <button type="button" className="text-left" onClick={() => setSort(head.key)}>{head.label}</button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => (
            <tr key={row.id} className="border-t border-line/70">
              <td className="px-2 py-2"><Link to={`/production/${row.id}`} className="text-teal hover:underline">{row.name}</Link>{row.goalPct != null && row.goalPct > 1 ? <span className="ml-2 rounded-full border border-[#D4AF37] px-1.5 py-0.5 text-[10px] font-semibold text-[#D4AF37]">Over goal</span> : null}</td>
              <td className="px-2 py-2 tabular-nums text-ink">{money(row.ap)}</td>
              <td className="px-2 py-2 tabular-nums text-ink">{row.deals}</td>
              <td className="px-2 py-2 tabular-nums text-ink">{row.hatTricks}</td>
              <td className="px-2 py-2 tabular-nums text-ink">{row.chargebacks}</td>
              <td className="px-2 py-2 tabular-nums text-ink">{row.goalPct == null ? "No goal" : `${Math.round(row.goalPct * 100)}%`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
