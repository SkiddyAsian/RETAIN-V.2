import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { api } from "../lib/api";
import { cn } from "../lib/cn";
import { CompPicker } from "./comp";

type AdvanceTerm = { months: number; percent: number; label: string; detail: string; source: "carrier" | "standard" | "agent" };
type Row = { carrier: string; level: number; isExample: boolean; source: "thrive" | "custom" | "example"; boardProduct: string | null; advance: AdvanceTerm };
type Board = { comp: { label: string }; carriers: Row[]; advanceNote?: string; advanceOptions?: AdvanceTerm[] };

const OPTIONS = [12, 9, 6, 0];
const LABEL: Record<number, string> = { 12: "12-month", 9: "9-month", 6: "6-month", 0: "As-earned" };

/** Every carrier with its Thrive rate at the agent's level and the advance term it pays on. */
export function CarrierTerms() {
  const [board, setBoard] = useState<Board | null>(null);
  const [filter, setFilter] = useState("");
  const [error, setError] = useState("");
  const [all, setAll] = useState(false);
  useEffect(() => {
    const load = () => api<Board>("/api/v2/carrier-levels").then(setBoard).catch(() => setError("Could not load carriers."));
    void load();
    window.addEventListener("retain:refresh", load);
    return () => window.removeEventListener("retain:refresh", load);
  }, []);
  const rows = useMemo(() => (board?.carriers ?? []).filter((row) => row.carrier.toLowerCase().includes(filter.trim().toLowerCase())), [board, filter]);
  const counts = useMemo(() => OPTIONS.map((months) => ({ months, count: (board?.carriers ?? []).filter((row) => row.advance.months === months).length })), [board]);
  const searching = filter.trim().length > 0;
  const shown = searching || all ? rows : rows.slice(0, 8);
  async function choose(carrier: string, months: number) {
    try {
      setBoard(await api<Board>("/api/v2/carrier-levels", { method: "PUT", body: JSON.stringify({ carrier, advanceMonths: months }) }));
      setError("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save.");
    }
  }
  return (
    <section className="v2-card v2-rise p-4 sm:p-6" data-testid="carrier-terms">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="v2-eyebrow text-[11px] font-semibold uppercase tracking-[0.2em] text-teal">Commission and advance</p>
          <h2 className="mt-1 font-display text-2xl text-ink">What each carrier pays you</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">{board?.advanceNote ?? ""}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2"><span className="text-xs text-muted">Comp level</span><CompPicker compact testId="terms-comp-picker" /></div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2" data-testid="terms-summary">
        {counts.map(({ months, count }) => (
          <span key={months} className={cn("rounded-full border px-3 py-1 text-xs", count ? "border-teal/40 bg-teal/10 text-ink" : "border-line text-muted")}>
            <b className="tabular-nums text-teal">{count}</b> {LABEL[months] === "As-earned" ? "as-earned" : `on ${LABEL[months]}`}
          </span>
        ))}
      </div>
      <label className="mt-3 flex items-center gap-2 rounded-xl border border-line bg-paper/40 px-3 py-2">
        <Search className="h-4 w-4 text-muted" />
        <input className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none" placeholder="Find a carrier" value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Find a carrier" />
      </label>
      {error ? <p className="mt-2 text-sm text-danger">{error}</p> : null}
      <ul className="mt-4 grid gap-2.5 md:grid-cols-2 2xl:grid-cols-3">
        {shown.map((row, index) => (
          <li key={row.carrier} className="v2-rise flex flex-col gap-2 rounded-2xl border border-line/80 bg-paper/30 p-3 transition-colors hover:border-teal/40" style={{ animationDelay: `${Math.min(index, 20) * 18}ms` }}>
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate font-medium text-ink">{row.carrier}</span>
              <span className="flex shrink-0 items-center gap-1.5">
                <span className="font-semibold tabular-nums text-teal">{row.level}%</span>
                <span className={cn("rounded px-1 text-[9px] uppercase tracking-wider", row.isExample ? "bg-white/10 text-muted" : "bg-teal/15 text-teal")}>{row.isExample ? "Example" : row.source === "custom" ? "Yours" : board?.comp.label ?? "Thrive"}</span>
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1 sm:flex sm:flex-wrap" role="radiogroup" aria-label={`${row.carrier} advance term`}>
              {OPTIONS.map((months) => {
                const on = row.advance.months === months;
                return (
                  <button
                    key={months}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => void choose(row.carrier, months)}
                    className={cn("v2-tap whitespace-nowrap rounded-full border px-1.5 py-1 text-center text-[11px] font-medium transition-colors sm:px-2.5", on ? "border-teal bg-teal/15 text-teal shadow-[0_0_14px_-6px_var(--g2)]" : "border-line text-muted hover:border-teal/40 hover:text-ink")}
                    data-testid={on ? "term-on" : undefined}
                  >
                    {LABEL[months]}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-2">
              <span className="v2-term-meter" aria-hidden><i style={{ width: `${row.advance.percent}%` }} /></span>
              <span className="shrink-0 text-[11px] tabular-nums text-muted">{row.advance.percent}% up front{row.advance.source === "carrier" ? "" : " · standard"}</span>
            </div>
          </li>
        ))}
      </ul>
      {!searching && rows.length > 8 ? (
        <button type="button" className="v2-tap mt-3 w-full rounded-xl border border-line py-2 text-sm text-muted transition-colors hover:border-teal/40 hover:text-ink" onClick={() => setAll((value) => !value)} data-testid="terms-toggle">
          {all ? "Show fewer" : `Show all ${rows.length} carriers`}
        </button>
      ) : null}
    </section>
  );
}
