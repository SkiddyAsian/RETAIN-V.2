import { useState } from "react";
import type { DailyPoint, ProductionPeriod } from "../../domain/production";
import { useAuth } from "../auth";
import { Odometer, Particles } from "./motion";
import { usePrefs } from "./prefs";
import { HatTrickChip } from "./HatTrick";
import { Scoreboard, type ScoreboardDeal } from "./Scoreboard";
import { Segmented, money, useApi } from "./ui";

type Payload = {
  scope: "personal" | "team";
  period: ProductionPeriod;
  today: string;
  label: string;
  totalAp: number;
  dealsInPeriod: number;
  missingPremium: number;
  dailyAll: DailyPoint[];
  goal: number | null;
  people: number;
  feed?: ScoreboardDeal[];
  monthAp?: number;
  goalTarget?: number | null;
  month?: { totalAp: number };
  goals?: { premiumMonth: { target: number } | null };
  chargebacks?: { month: number; monthCount: number };
};

const RANGE_FOR: Record<ProductionPeriod, "month" | "ytd" | "all"> = { month: "month", ytd: "ytd", all: "all" };

export function HomeProduction() {
  const { agent } = useAuth();
  const { prefs, update } = usePrefs();
  const canManage = Boolean(agent?.managerPortal || agent?.teamRole === "manager" || agent?.platformOwner);
  const scope = canManage && prefs.homeProductionScope === "team" ? "team" : "personal";
  const [period, setPeriod] = useState<ProductionPeriod>(prefs.productionPeriod);
  const { data, error } = useApi<Payload>(`/api/v2/home-production?scope=${scope}&period=${period}`);

  function changePeriod(next: ProductionPeriod) {
    setPeriod(next);
    update({ productionPeriod: next });
  }

  return (
    <section className="v2-glowborder v2-sweep relative overflow-hidden border border-transparent bg-[var(--color-card)] p-4 sm:p-6" data-testid="home-production" style={{ borderRadius: "var(--card-radius)" }}>
      <Particles className="absolute inset-0 h-full w-full" />
      <div className="pointer-events-none absolute -left-20 -top-24 h-56 w-56 rounded-full bg-[var(--g2)]/20 blur-3xl" />
      <div className="relative flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="v2-eyebrow text-[11px] font-semibold uppercase tracking-[0.2em] text-teal">{scope === "team" ? "Team production" : "Personal production"}</p>
          <h2 className="mt-1 font-display text-2xl text-ink sm:text-3xl">Total AP, <span className="v2-gold-text">running</span></h2>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          {canManage ? (
            <Segmented
              value={scope}
              onChange={(next) => update({ homeProductionScope: next })}
              options={[{ value: "personal", label: "Personal" }, { value: "team", label: "Team" }]}
            />
          ) : null}
          <div className="flex max-w-full flex-wrap rounded-full border border-line bg-paper/40 p-1">
            {([
              ["month", "This month"],
              ["ytd", "Year to date"],
              ["all", "All time"],
            ] as const).map(([value, label]) => (
              <button key={value} type="button" onClick={() => changePeriod(value)} className={`v2-tap rounded-full px-3 py-1 text-xs font-medium ${period === value ? "bg-teal text-[color:var(--color-on-accent,#0a0a0a)]" : "text-muted hover:text-ink"}`}>
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>
      {error ? <p className="relative mt-4 text-sm text-danger">{error}</p> : null}
      {!data && !error ? <div className="relative mt-4 h-40 animate-pulse rounded-2xl bg-paper/40" /> : null}
      {data ? (
        <div className="relative mt-4">
          <div data-hat-trick-block="">
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-muted">Total AP</p>
          <div className="v2-bignum mt-1 !text-[clamp(2.4rem,8vw,4.5rem)] leading-none" data-testid="home-hero-ap">
            <Odometer text={money(data.totalAp)} replayKey={`${scope}-${period}-${data.totalAp}`} className="font-display text-[var(--g3)] drop-shadow-[0_0_24px_var(--g2)]" />
          </div>
          <div className="mt-2"><HatTrickChip scope={scope} /></div>
          <p className="mt-2 text-xs text-muted" data-testid="home-deals-line">
            {data.dealsInPeriod} {data.dealsInPeriod === 1 ? "deal" : "deals"} in {data.label.toLowerCase()}
            {scope === "team" ? ` · ${data.people} ${data.people === 1 ? "person" : "people"}` : ""}
            {data.missingPremium ? ` · ${data.missingPremium} missing premium` : ""}
          </p>
          </div>
          <Scoreboard
            points={data.dailyAll}
            today={data.today}
            range={RANGE_FOR[period]}
            totalAp={data.totalAp}
            dealCount={data.dealsInPeriod}
            chargebackCount={data.chargebacks?.monthCount ?? 0}
            chargebackAmount={data.chargebacks?.month ?? 0}
            goal={data.goalTarget ?? data.goals?.premiumMonth?.target ?? data.goal}
            monthAp={data.monthAp ?? data.month?.totalAp ?? data.totalAp}
            feed={data.feed ?? []}
            teamMode={scope === "team"}
            replayKey={`home-${scope}-${period}-${data.totalAp}`}
          />
        </div>
      ) : null}
    </section>
  );
}
