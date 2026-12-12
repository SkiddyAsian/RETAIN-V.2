import { useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { ArrowDown, ArrowUp, Crown, Flame, Minus, Sparkles, Trophy, Users } from "lucide-react";
import { cn } from "../lib/cn";
import { useMotion } from "./motion";
import { ThemeChips } from "./ThemeQuick";
import { Empty, Segmented, money, useApi } from "./ui";

type Row = { key: string; id: string; name: string; team: string; members: number; premium: number; deals: number; priced: number; streak: number; level: number; rankName: string; you: boolean; rank: number; movement: number | null; isNew: boolean; avgPremium: number | null };
type Board = { period: string; scope: "individual" | "team"; label: string; prevLabel: string; from: string; to: string; today: string; rows: Row[] };
const PERIODS = [
  { value: "today", label: "Today" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
  { value: "ytd", label: "YTD" },
] as const;
type Period = (typeof PERIODS)[number]["value"];

const MEDAL: Record<number, { ring: string; glow: string; label: string }> = {
  1: { ring: "from-[var(--g4)] via-[var(--g2)] to-[var(--g0)]", glow: "var(--g2)", label: "1st" },
  2: { ring: "from-[#f1f1f4] via-[#b9bcc6] to-[#7c808c]", glow: "#b9bcc6", label: "2nd" },
  3: { ring: "from-[#f0c29a] via-[#c58a55] to-[#7d4f2a]", glow: "#c58a55", label: "3rd" },
};

function Movement({ row, prevLabel }: { row: Row; prevLabel: string }) {
  if (row.isNew) return <span className="rounded-full bg-[var(--g2)]/20 px-1.5 text-[10px] font-semibold text-teal" title={`New since ${prevLabel}`}>NEW</span>;
  if (row.movement == null) return <Minus className="h-3.5 w-3.5 text-muted/60" aria-label="No comparison yet" />;
  if (row.movement > 0) return <span className="inline-flex items-center text-[11px] font-semibold text-[#3ddc97]" title={`Up ${row.movement} since ${prevLabel}`}><ArrowUp className="h-3.5 w-3.5" />{row.movement}</span>;
  if (row.movement < 0) return <span className="inline-flex items-center text-[11px] font-semibold text-danger" title={`Down ${-row.movement} since ${prevLabel}`}><ArrowDown className="h-3.5 w-3.5" />{-row.movement}</span>;
  return <Minus className="h-3.5 w-3.5 text-muted" aria-label="Same rank" />;
}

export function LeaderboardPage() {
  const [period, setPeriod] = useState<Period>("month");
  const [scope, setScope] = useState<"individual" | "team">("individual");
  const { data, error } = useApi<Board>(`/api/v2/leaderboard?period=${period}&scope=${scope}`);
  const motion = useMotion();
  const list = useRef<HTMLUListElement>(null);
  const rects = useRef(new Map<string, number>());

  // FLIP: remember where each row was, then slide it from there to its new spot.
  useLayoutEffect(() => {
    const el = list.current;
    if (!el || !data) return;
    const items = [...el.querySelectorAll<HTMLElement>("[data-row-key]")];
    const next = new Map<string, number>();
    for (const item of items) next.set(item.dataset.rowKey!, item.getBoundingClientRect().top);
    if (motion) {
      for (const item of items) {
        const before = rects.current.get(item.dataset.rowKey!);
        const after = next.get(item.dataset.rowKey!)!;
        if (before == null || Math.abs(before - after) < 2) continue;
        item.style.transition = "none";
        item.style.transform = `translateY(${before - after}px)`;
        requestAnimationFrame(() => requestAnimationFrame(() => {
          item.style.transition = "transform 0.7s cubic-bezier(0.2, 0.8, 0.2, 1)";
          item.style.transform = "";
        }));
      }
    }
    rects.current = next;
  }, [data?.rows.map((row) => `${row.key}:${row.rank}`).join("|"), motion]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return <Empty>{error}</Empty>;
  const rows = data?.rows ?? [];
  const podium = [rows[1], rows[0], rows[2]];
  const top = rows[0]?.premium || 1;
  const empty = rows.length > 0 && rows.every((row) => row.premium === 0 && row.deals === 0);

  return (
    <div className="space-y-5" data-testid="leaderboard-page">
      <header className="v2-rise flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="v2-eyebrow text-[11px] font-semibold uppercase tracking-[0.2em] text-teal">Leaderboard</p>
          <h1 className="mt-1 font-display text-3xl leading-tight text-ink sm:text-4xl">Who is <span className="v2-gold-text">winning</span></h1>
          <p className="mt-1 text-sm text-muted">{data ? `${data.label}. Ranked by AP, then deals.` : "Loading..."}</p>
        </div>
        <ThemeChips />
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="v2-range" role="group" aria-label="Period">
          {PERIODS.map((item) => <button key={item.value} type="button" aria-pressed={period === item.value} onClick={() => setPeriod(item.value)}>{item.label}</button>)}
        </div>
        <Segmented value={scope} onChange={setScope} options={[{ value: "individual", label: "Individual" }, { value: "team", label: "Team" }]} />
      </div>

      {!data ? <div className="h-72 animate-pulse rounded-3xl border border-line bg-card" /> : null}

      {data && rows.length === 0 ? <Empty>No one to rank yet.</Empty> : null}

      {data && rows.length > 0 ? (
        <>
          <section className="v2-card relative overflow-hidden px-3 pb-0 pt-6 sm:px-8" data-testid="podium" key={`${period}-${scope}`}>
            <div className="pointer-events-none absolute inset-x-0 -top-24 mx-auto h-64 w-2/3 rounded-full bg-[var(--g2)]/15 blur-3xl" />
            <div className="relative mx-auto grid max-w-2xl grid-cols-3 items-end gap-2 sm:gap-5">
              {podium.map((row, slot) => {
                if (!row) return <div key={slot} />;
                const medal = MEDAL[row.rank]!;
                const height = row.rank === 1 ? 210 : row.rank === 2 ? 160 : 128;
                return (
                  <div key={row.key} className="flex min-w-0 flex-col items-center text-center" data-testid={`podium-${row.rank}`}>
                    {row.rank === 1 ? <Crown className="v2-crown mb-1 h-8 w-8 text-teal" /> : <Trophy className="mb-1 h-5 w-5 opacity-0" />}
                    <span className={cn("grid place-items-center rounded-full bg-gradient-to-br p-[3px]", medal.ring, row.rank === 1 ? "h-20 w-20" : "h-16 w-16")} style={{ boxShadow: `0 0 ${row.rank === 1 ? 36 : 20}px -4px ${medal.glow}` }}>
                      <span className="grid h-full w-full place-items-center rounded-full bg-[var(--color-paper)] font-display text-xl text-ink">{row.name.slice(0, 1).toUpperCase()}</span>
                    </span>
                    <p className={cn("mt-2 w-full truncate text-sm font-semibold text-ink", row.you && "text-teal")}>{row.name}{row.you ? " (you)" : ""}</p>
                    <p className="text-[11px] text-muted">{scope === "team" ? `${row.members} ${row.members === 1 ? "agent" : "agents"}` : `Lv ${row.level} ${row.rankName}`}</p>
                    <div className="v2-podium-col mt-3 flex w-full flex-col items-center justify-start rounded-t-2xl border border-b-0 px-1 pt-3" style={{ height, borderColor: medal.glow, background: `linear-gradient(180deg, color-mix(in srgb, ${medal.glow} 28%, transparent), transparent)`, animationDelay: `${slot === 1 ? 0 : slot === 0 ? 150 : 300}ms` }}>
                      <span className="font-display text-2xl text-ink sm:text-3xl">{medal.label}</span>
                      <span className="mt-1 text-base font-semibold text-ink tabular-nums" data-testid={`podium-ap-${row.rank}`}>{money(row.premium)}</span>
                      <span className="text-[11px] text-muted">{row.deals} {row.deals === 1 ? "deal" : "deals"}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {empty ? <p className="text-center text-sm text-muted">No deals posted {data.label.toLowerCase()} yet. The first deal takes the crown.</p> : null}

          <section className="v2-card overflow-hidden" aria-label="Full ranking">
            <div className="v2-th hidden grid-cols-[3rem_1fr_6rem_5rem_6.5rem_5rem] items-center gap-2 border-b border-line px-4 py-2 md:grid">
              <span>Rank</span><span>{scope === "team" ? "Team" : "Agent"}</span><span className="text-right">AP</span><span className="text-right">Deals</span><span className="text-right">Avg premium</span><span className="text-right">Streak</span>
            </div>
            <ul ref={list} className="divide-y divide-line/70">
              {rows.map((row) => (
                <li
                  key={row.key}
                  data-row-key={row.key}
                  data-you={row.you ? "true" : undefined}
                  className={cn("relative grid grid-cols-[2.5rem_1fr_auto] items-center gap-2 px-3 py-3 md:grid-cols-[3rem_1fr_6rem_5rem_6.5rem_5rem] md:px-4", row.you && "bg-[var(--g2)]/10 shadow-[inset_3px_0_0_var(--g2)]")}
                >
                  <span className="flex flex-col items-center gap-0.5">
                    <span className={cn("font-display text-lg tabular-nums", row.rank <= 3 ? "text-teal" : "text-ink")}>{row.rank}</span>
                    <Movement row={row} prevLabel={data.prevLabel} />
                  </span>
                  <span className="flex min-w-0 items-center gap-3">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[var(--g3)] to-[var(--g1)] text-sm font-semibold text-[color:var(--color-on-accent)]">
                      {scope === "team" ? <Users className="h-4 w-4" /> : row.name.slice(0, 1).toUpperCase()}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-ink">{row.name}{row.you ? <span className="ml-2 rounded-full bg-[var(--g2)] px-1.5 py-px text-[9px] font-bold uppercase tracking-wider text-[color:var(--color-on-accent)]">You</span> : null}</span>
                      <span className="block truncate text-[11px] text-muted">{scope === "team" ? `${row.members} ${row.members === 1 ? "agent" : "agents"}` : `${row.team} · Lv ${row.level} ${row.rankName}`}<span className="md:hidden">{row.avgPremium != null ? ` · avg ${money(row.avgPremium)}` : ""}{row.streak > 0 ? ` · ${row.streak}d streak` : ""}</span></span>
                    </span>
                  </span>
                  <span className="text-right md:contents">
                    <span className="block text-right text-sm font-semibold tabular-nums text-ink">{money(row.premium)}</span>
                    <span className="block text-right text-[11px] text-muted md:text-sm md:text-ink">{row.deals}<span className="md:hidden"> {row.deals === 1 ? "deal" : "deals"}</span></span>
                    <span className="hidden text-right text-sm tabular-nums text-ink md:block">{row.avgPremium != null ? money(row.avgPremium) : "n/a"}</span>
                    <span className="hidden items-center justify-end gap-1 text-sm text-ink md:flex">{row.streak > 0 ? <><Flame className="v2-flame h-3.5 w-3.5 text-teal" />{row.streak}d</> : <span className="text-muted">0</span>}</span>
                  </span>
                  <span className="col-span-3 -mt-1 h-1 overflow-hidden rounded-full bg-line/70 md:col-span-6"><span className="block h-full rounded-full bg-gradient-to-r from-[var(--g0)] to-[var(--g3)] transition-[width] duration-700" style={{ width: `${Math.max(1, (row.premium / top) * 100)}%` }} /></span>
                </li>
              ))}
            </ul>
          </section>
          <p className="flex items-center justify-center gap-1.5 text-center text-xs text-muted"><Sparkles className="h-3 w-3" /> Arrows compare with {data.prevLabel}. Cancelled deals do not count. <Link to="/leaderboard/classic" className="text-teal hover:underline">Classic leaderboard</Link></p>
        </>
      ) : null}
    </div>
  );
}
