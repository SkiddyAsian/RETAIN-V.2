import { useCallback, useEffect, useState } from "react";
import { BadgeDollarSign } from "lucide-react";
import { api } from "../lib/api";
import { cn } from "../lib/cn";
import { money, refreshAll } from "./ui";

export type AdvanceTermTotal = { months: number; label: string; deals: number; advance: number; remaining: number };
export type CommissionTotals = { expectedTotal: number; advance: number; remaining: number; paid: number; deals: number; missingRate: number; compLabel: string; terms?: AdvanceTermTotal[] };
export type CompOverview = {
  division: "brokerage" | "loa";
  level: string;
  label: string;
  advancePercent: number;
  options: { brokerage: string[]; loa: string[] };
  totals: CommissionTotals;
};
export type DealSnapshot = {
  division: string | null;
  level: string | null;
  rate: number | null;
  compPercent: number | null;
  commission: number | null;
  advance: number | null;
  backend: number | null;
  source: string | null;
  boardProduct: string | null;
  at: string | null;
  advanceMonths?: number | null;
  advanceLabel?: string | null;
};

export function snapshotLabel(snap: DealSnapshot | null | undefined): string {
  if (!snap) return "Not set";
  if (snap.source === "legacy") return snap.compPercent ? `Comp ${snap.compPercent}%` : "Earlier rate";
  if (!snap.level) return "Not set";
  return snap.division === "loa" ? `Thrive LOA ${snap.level}` : `Thrive ${snap.level}`;
}

export function useComp() {
  const [comp, setComp] = useState<CompOverview | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => {
    api<CompOverview>("/api/v2/comp").then(setComp).catch(() => setError("Could not load your comp level."));
  }, []);
  useEffect(() => {
    load();
    window.addEventListener("retain:refresh", load);
    return () => window.removeEventListener("retain:refresh", load);
  }, [load]);
  async function choose(division: string, level: string) {
    try {
      setComp(await api<CompOverview>("/api/v2/comp", { method: "PUT", body: JSON.stringify({ division, level }) }));
      setError("");
      refreshAll();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save.");
    }
  }
  return { comp, error, choose };
}

/** Division switch plus a level dropdown. Saved per agent, so it follows them everywhere. */
export function CompPicker({ compact = false, className, testId = "comp-picker" }: { compact?: boolean; className?: string; testId?: string }) {
  const { comp, error, choose } = useComp();
  if (!comp) return <div className={cn("h-10 animate-pulse rounded-lg bg-white/5", className)} />;
  const levels = comp.options[comp.division];
  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)} data-testid={testId}>
      <div className="inline-flex rounded-full border border-line bg-paper/40 p-0.5" role="group" aria-label="Comp division">
        {(["brokerage", "loa"] as const).map((division) => (
          <button
            key={division}
            type="button"
            aria-pressed={comp.division === division}
            onClick={() => comp.division !== division && void choose(division, comp.options[division][0]!)}
            className={cn("v2-tap rounded-full px-3 py-1 text-xs font-medium", comp.division === division ? "bg-teal text-[color:var(--color-on-accent,#0a0a0a)]" : "text-muted hover:text-ink")}
          >
            {division === "brokerage" ? "Brokerage" : "LOA"}
          </button>
        ))}
      </div>
      <label className="sr-only" htmlFor={`${testId}-level`}>Comp level</label>
      <select
        id={`${testId}-level`}
        className={cn("v2-select !py-1.5 !text-sm", compact ? "w-24" : "w-32")}
        value={comp.level}
        onChange={(event) => void choose(comp.division, event.target.value)}
        data-testid={`${testId}-level`}
      >
        {levels.map((level) => <option key={level} value={level}>{comp.division === "loa" ? `LOA ${level}` : `Level ${level}`}</option>)}
      </select>
      {error ? <span className="text-xs text-danger">{error}</span> : null}
    </div>
  );
}

/** Running commission totals: advanced, still to come, and the total expected from every deal's frozen snapshot. */
export function CommissionTotalsCard({ totals, className }: { totals: CommissionTotals; className?: string }) {
  const paidShare = totals.expectedTotal > 0 ? Math.min(1, totals.paid / totals.expectedTotal) : 0;
  const advShare = totals.expectedTotal > 0 ? totals.advance / totals.expectedTotal : 0;
  return (
    <div className={cn("v2-card p-4 sm:p-5", className)} data-testid="commission-totals">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold text-ink"><BadgeDollarSign className="h-4 w-4 text-teal" /> Commission on your deals</h2>
        <p className="text-xs text-muted">{totals.deals} {totals.deals === 1 ? "deal" : "deals"} · each at the comp level it was written</p>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Figure label="Total expected" value={money(totals.expectedTotal, true)} tone="gold" testId="comm-total" />
        <Figure label="Advanced up front" value={money(totals.advance, true)} testId="comm-advanced" />
        <Figure label="Paid as earned" value={money(totals.remaining, true)} testId="comm-pending" />
        <Figure label="Received" value={money(totals.paid, true)} testId="comm-paid" />
      </div>
      <div className="mt-4 h-2 overflow-hidden rounded-full bg-line" aria-hidden>
        <div className="relative h-full" style={{ width: `${Math.max(2, advShare * 100)}%` }}>
          <div className="absolute inset-0 rounded-full bg-gradient-to-r from-[var(--g1)] to-[var(--g3)] opacity-60" />
          <div className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-[var(--g2)] to-[var(--g4)]" style={{ width: `${Math.min(100, (paidShare / Math.max(advShare, 0.001)) * 100)}%` }} />
        </div>
      </div>
      {totals.terms && totals.terms.length ? (
        <div className="mt-3 flex flex-wrap gap-2" data-testid="comm-terms">
          {totals.terms.map((term) => (
            <span key={term.months} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-paper/40 px-2.5 py-1 text-[11px] text-muted">
              <span className="font-semibold text-ink">{term.label}</span> {term.deals} {term.deals === 1 ? "deal" : "deals"}
            </span>
          ))}
        </div>
      ) : null}
      {totals.missingRate ? <p className="mt-3 text-xs text-muted">{totals.missingRate} {totals.missingRate === 1 ? "deal has" : "deals have"} no rate on the board and {totals.missingRate === 1 ? "is" : "are"} left out. Add your own rate under Payouts, Rates.</p> : null}
    </div>
  );
}

function Figure({ label, value, tone, testId }: { label: string; value: string; tone?: "gold"; testId: string }) {
  return (
    <div className="rounded-xl border border-line/80 bg-paper/40 p-3">
      <p className="text-[11px] uppercase tracking-wider text-muted">{label}</p>
      <p className={cn("mt-1 font-display text-2xl leading-tight", tone === "gold" ? "v2-gold-text" : "text-ink")} data-testid={testId}>{value}</p>
    </div>
  );
}
