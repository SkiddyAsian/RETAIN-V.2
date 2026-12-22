import { useEffect, useRef, useState } from "react";
import { Building2, Check, ExternalLink, Info, Pencil, Search, X } from "lucide-react";
import { api } from "../lib/api";
import { cn } from "../lib/cn";
import { CompPicker } from "./comp";

type AdvanceTerm = { months: number; percent: number; label: string; detail: string; source: "carrier" | "standard" | "agent" };
type CarrierRow = { carrier: string; level: number; isExample: boolean; source: "thrive" | "custom" | "example"; boardProduct: string | null; portalUrl: string; appointment: string; website: string; advance?: AdvanceTerm };

const TERM_SHORT: Record<number, string> = { 12: "12-month", 9: "9-month", 6: "6-month", 0: "As-earned" };
type Board = { baseLevel: number; note: string; comp: { division: string; level: string; label: string }; carriers: CarrierRow[] };

function sourceLabel(row: CarrierRow): string {
  if (row.isExample) return "Example";
  if (row.source === "custom") return "Yours";
  return "Thrive";
}

/** Small carriers dropdown: carrier on the left, commission level on the right, link to the agent portal. */
export function CarriersMenu({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [infoOpen, setInfoOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open || board) return;
    api<Board>("/api/v2/carrier-levels").then(setBoard).catch(() => setError("Could not load carriers."));
  }, [open, board]);
  useEffect(() => {
    const reload = () => api<Board>("/api/v2/carrier-levels").then(setBoard).catch(() => undefined);
    window.addEventListener("retain:refresh", reload);
    return () => window.removeEventListener("retain:refresh", reload);
  }, []);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const key = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  async function saveTerm(carrier: string, months: number) {
    try {
      setBoard(await api<Board>("/api/v2/carrier-levels", { method: "PUT", body: JSON.stringify({ carrier, advanceMonths: months }) }));
      setError("");
      window.dispatchEvent(new Event("retain:advance"));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save.");
    }
  }

  async function save(carrier: string, level: number | null) {
    try {
      setBoard(await api<Board>("/api/v2/carrier-levels", { method: "PUT", body: JSON.stringify({ carrier, level }) }));
      setEditing(null);
      setError("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save.");
    }
  }

  const rows = (board?.carriers ?? []).filter((row) => row.carrier.toLowerCase().includes(filter.trim().toLowerCase()));
  return (
    <div ref={box} className={cn("md:relative", className)}>
      <button type="button" className="v2-icon-btn md:!inline-flex md:!w-auto md:items-center md:gap-2 md:px-3" aria-label="Carriers" aria-expanded={open} data-testid="carriers-menu" onClick={() => setOpen((value) => !value)}>
        <Building2 className="h-4 w-4" />
        <span className="hidden text-xs font-medium md:inline">Carriers</span>
      </button>
      {open ? (
        <div className="v2-pop-menu left-3 right-3 top-14 flex max-h-[min(34rem,calc(100dvh-7.5rem))] flex-col overflow-hidden md:left-auto md:right-0 md:top-11 md:w-[26rem]" role="dialog" aria-label="Carriers" data-testid="carriers-popover">
          <div className="flex items-center gap-2 border-b border-line px-3 py-2.5">
            <Search className="h-4 w-4 shrink-0 text-muted" />
            <input className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none" placeholder="Find a carrier" value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Find a carrier" />
            <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="shrink-0 text-muted hover:text-ink"><X className="h-4 w-4" /></button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2.5" data-testid="carriers-comp">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Your comp level</span>
            <CompPicker compact testId="carriers-comp-picker" />
          </div>
          <div className="flex items-center justify-between gap-3 px-3 pt-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
            <span className="min-w-0 truncate">Carrier</span>
            <span className="shrink-0">Rate</span>
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto px-2 py-1" data-testid="carriers-list">
            {rows.map((row) => (
              <li key={row.carrier} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1 rounded-lg px-2 py-2 hover:bg-white/[0.05]" data-testid="carrier-row">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink" title={row.carrier}>{row.carrier}</p>
                  {row.advance ? (
                    <select
                      className={cn("carriers-term mt-1 max-w-full", row.advance.months === 9 ? "text-muted" : "text-[#D4AF37]")}
                      value={row.advance.months}
                      onChange={(event) => void saveTerm(row.carrier, Number(event.target.value))}
                      aria-label={`${row.carrier} advance term`}
                      title={row.advance.detail}
                      data-testid="carrier-advance"
                    >
                      {[12, 9, 6, 0].map((months) => <option key={months} value={months}>{TERM_SHORT[months]}{months === 9 ? " standard" : ""}</option>)}
                    </select>
                  ) : null}
                </div>
                <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
                  {editing === row.carrier ? (
                    <form className="flex items-center gap-1" onSubmit={(event) => { event.preventDefault(); void save(row.carrier, draft.trim() === "" ? null : Number(draft)); }}>
                      <input autoFocus inputMode="decimal" className="v2-field !w-14 !py-1 text-right" value={draft} onChange={(event) => setDraft(event.target.value)} aria-label={`${row.carrier} level`} />
                      <span className="text-xs text-muted">%</span>
                      <button type="submit" aria-label="Save level" className="text-teal"><Check className="h-4 w-4" /></button>
                    </form>
                  ) : (
                    <button type="button" title={row.boardProduct ? `Board rate for ${row.boardProduct}. Tap to override.` : "Edit your level"} onClick={() => { setEditing(row.carrier); setDraft(String(row.level)); }} className="group flex items-center gap-1.5">
                      <span className="text-sm font-semibold tabular-nums text-[#D4AF37]">{row.level}%</span>
                      <span className={cn("rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider", row.isExample ? "bg-white/10 text-muted" : "bg-[#D4AF37]/15 text-[#D4AF37]")} title={row.boardProduct ?? undefined}>{sourceLabel(row)}</span>
                      <Pencil className="h-3 w-3 text-muted opacity-0 group-hover:opacity-100" />
                    </button>
                  )}
                  {row.portalUrl ? (
                    <a href={row.portalUrl} target="_blank" rel="noopener noreferrer" aria-label={`${row.carrier} agent portal`} title="Open agent portal" className="text-muted hover:text-teal"><ExternalLink className="h-4 w-4" /></a>
                  ) : (
                    <span className="w-4" />
                  )}
                </div>
              </li>
            ))}
            {board && rows.length === 0 ? <li className="px-2 py-4 text-center text-sm text-muted">No carrier matches.</li> : null}
            {!board && !error ? <li className="px-2 py-4 text-center text-sm text-muted">Loading...</li> : null}
          </ul>
          {error ? <p className="px-3 pb-2 text-xs text-danger">{error}</p> : null}
          {board ? (
            <div className="border-t border-line px-3 py-2">
              <div className="flex items-start gap-2">
                <p className="min-w-0 flex-1 text-[11px] leading-snug text-muted">Thrive rates at your comp level. Example means the board has no rate.</p>
                <button type="button" className="shrink-0 text-muted hover:text-[#D4AF37]" aria-expanded={infoOpen} aria-label="How rates and advance terms work" onClick={() => setInfoOpen((value) => !value)}>
                  <Info className="h-3.5 w-3.5" />
                </button>
              </div>
              {infoOpen ? <p className="mt-1.5 text-[11px] leading-snug text-muted">Tap a rate to override it for one carrier. 9-month advance is the Thrive standard, with 75% paid up front. Switch a carrier to 12-month, 6-month, or as-earned if its contract says so.</p> : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
