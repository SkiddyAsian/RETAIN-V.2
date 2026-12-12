import { useState } from "react";
import { Award, Crown, Flame, Gem, Medal, Phone, Rocket, Shield, Sparkles, Target, Trophy, Zap, type LucideIcon } from "lucide-react";
import { cn } from "../lib/cn";
import type { Game } from "./types";
import { Bar, Card, Empty, PageHead, Pill, Ring, Segmented, Stat, money, useApi } from "./ui";

type Row = { id: string; name: string; you: boolean; level: number; rank: string; weekXp: number; weekPremium: number; monthPremium: number; monthDeals: number; streak: number; team: string };
type ArenaData = { me: Game & { name: string }; boards: { weekXp: Row[]; monthPremium: Row[]; streak: Row[]; teams: { name: string; monthPremium: number; weekXp: number; members: number }[] } };

const ICONS: Record<string, LucideIcon> = { rocket: Rocket, flame: Flame, phone: Phone, gem: Gem, zap: Zap, shield: Shield, badge: Award, target: Target, trophy: Trophy, crown: Crown };

export function ArenaPage() {
  const { data, error } = useApi<ArenaData>("/api/v2/arena");
  const [board, setBoard] = useState<"weekXp" | "monthPremium" | "streak" | "teams">("weekXp");
  if (error) return <Empty>{error}</Empty>;
  if (!data) return <div className="h-64 animate-pulse rounded-3xl border border-line bg-card" />;
  const me = data.me;
  return (
    <div className="space-y-4">
      <PageHead eyebrow="Arena" title={<>Climb the <span className="v2-gold-text">Palace</span></>} />
      <Card className="relative overflow-hidden">
        <div className="pointer-events-none absolute -left-16 -top-20 h-56 w-56 rounded-full bg-teal/10 blur-3xl" />
        <div className="flex flex-wrap items-center gap-6">
          <Ring value={me.level.progress} size={132} stroke={12} label={<span className="font-display text-3xl">{me.level.level}</span>} sub="Level" />
          <div className="min-w-0 flex-1">
            <p className="font-display text-3xl text-ink">{me.level.rank}</p>
            <p className="text-sm text-muted">{me.xp.toLocaleString()} XP · {Math.max(0, me.level.next - me.xp).toLocaleString()} XP to level {me.level.level + 1}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Pill className="px-3 py-1 text-sm"><Flame className="v2-flame h-4 w-4" /> {me.streak.current} day streak</Pill>
              <Pill tone="muted" className="px-3 py-1 text-sm">Best {me.streak.best}</Pill>
              <Pill className="px-3 py-1 text-sm"><Sparkles className="h-4 w-4" /> {me.weekXp.toLocaleString()} XP this week</Pill>
              <Pill tone="muted" className="px-3 py-1 text-sm">+{me.todayXp} today</Pill>
            </div>
          </div>
        </div>
        <p className="mt-4 text-[11px] text-muted">XP: dial 1 · contact 3 · appointment 15 · presentation 25 · deal 150 · issue paid 250 · +1 per $50 AP</p>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card delay={60}>
          <h2 className="font-semibold text-ink">Weekly challenges</h2>
          <div className="mt-3 space-y-3">
            {me.challenges.map((challenge) => (
              <div key={challenge.id}>
                <div className="flex items-center justify-between text-sm">
                  <span className={cn("text-ink", challenge.done && "line-through decoration-teal")}>{challenge.name}</span>
                  {challenge.done ? <Pill tone="green">Done</Pill> : <span className="text-xs text-teal">+{challenge.xp} XP</span>}
                </div>
                <Bar className="mt-1" value={challenge.progress / challenge.target} tone={challenge.done ? "green" : "gold"} />
                <p className="mt-0.5 text-[11px] text-muted">{challenge.id === "premium" ? money(challenge.progress) : challenge.progress} / {challenge.id === "premium" ? money(challenge.target) : challenge.target}</p>
              </div>
            ))}
          </div>
        </Card>
        <Card delay={100}>
          <h2 className="font-semibold text-ink">Personal bests</h2>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Stat label="Best day AP" value={money(me.bests.bestDayPremium)} />
            <Stat label="Best week AP" value={money(me.bests.bestWeekPremium)} />
            <Stat label="Most dials, 1 day" value={me.bests.mostDialsDay} />
            <Stat label="Most deals, 1 week" value={me.bests.mostDealsWeek} />
          </div>
        </Card>
      </div>

      <Card delay={140}>
        <div className="flex items-center justify-between"><h2 className="font-semibold text-ink">Badges</h2><span className="text-xs text-muted">{me.badges.filter((badge) => badge.earned).length} of {me.badges.length}</span></div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
          {me.badges.map((badge, index) => {
            const Icon = ICONS[badge.icon] ?? Medal;
            return (
              <div key={badge.id} className={cn("v2-pop rounded-2xl border p-3 text-center", badge.earned ? "border-teal/50 bg-teal/10" : "border-line opacity-45 grayscale")} style={{ animationDelay: `${index * 40}ms` }}>
                <span className={cn("mx-auto grid h-10 w-10 place-items-center rounded-full", badge.earned ? "bg-teal text-[color:var(--color-on-accent,#0a0a0a)]" : "bg-line text-muted")}><Icon className="h-5 w-5" /></span>
                <p className="mt-2 text-xs font-semibold text-ink">{badge.name}</p>
                <p className="text-[10px] text-muted">{badge.detail}</p>
              </div>
            );
          })}
        </div>
      </Card>

      <Card delay={180}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-ink">Leaderboards</h2>
          <Segmented value={board} onChange={setBoard} options={[{ value: "weekXp", label: "Week XP" }, { value: "monthPremium", label: "Month AP" }, { value: "streak", label: "Streaks" }, { value: "teams", label: "Teams" }]} />
        </div>
        {board === "teams" ? (
          <ol className="mt-3 space-y-2">
            {data.boards.teams.map((team, index) => (
              <li key={team.name} className="flex items-center justify-between rounded-xl border border-line px-3 py-2">
                <span className="flex items-center gap-3"><Place index={index} /><span><span className="block text-sm text-ink">{team.name}</span><span className="text-[11px] text-muted">{team.members} agents · {team.weekXp.toLocaleString()} XP this week</span></span></span>
                <span className="font-semibold text-teal">{money(team.monthPremium)}</span>
              </li>
            ))}
          </ol>
        ) : (
          <ol className="mt-3 space-y-2">
            {data.boards[board].map((row, index) => (
              <li key={row.id} className={cn("flex items-center justify-between gap-2 rounded-xl border px-3 py-2", row.you ? "border-teal bg-teal/10" : "border-line")}>
                <span className="flex min-w-0 items-center gap-3">
                  <Place index={index} />
                  <span className="min-w-0"><span className="block truncate text-sm text-ink">{row.name}{row.you ? " (you)" : ""}</span><span className="text-[11px] text-muted">Lv {row.level} {row.rank}{row.team ? ` · ${row.team}` : ""}</span></span>
                </span>
                <span className="text-right font-semibold text-teal">
                  {board === "weekXp" ? `${row.weekXp.toLocaleString()} XP` : board === "monthPremium" ? money(row.monthPremium) : <span className="flex items-center gap-1"><Flame className="h-4 w-4" />{row.streak}</span>}
                </span>
              </li>
            ))}
          </ol>
        )}
      </Card>
    </div>
  );
}

function Place({ index }: { index: number }) {
  if (index < 3) {
    const colors = ["bg-gradient-to-br from-[var(--g4)] to-[var(--g1)] text-[#0a0a0a]", "bg-[#c9c9c9] text-[#0a0a0a]", "bg-[#a0703c] text-white"];
    return <span className={cn("grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold", colors[index])}>{index + 1}</span>;
  }
  return <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-line text-xs text-muted">{index + 1}</span>;
}
