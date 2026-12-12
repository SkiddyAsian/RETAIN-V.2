import { useEffect, useRef, useState } from "react";
import { Building2, Check, ExternalLink, Pencil, Search, X } from "lucide-react";
import { api } from "../lib/api";
import { cn } from "../lib/cn";
import { CompPicker } from "./comp";

type AdvanceTerm = { months: number; percent: number; label: string; detail: string; source: "carrier" | "standard" | "agent" };
type CarrierRow = { carrier: string; level: number; isExample: boolean; source: "thrive" | "custom" | "example"; boardProduct: string | null; portalUrl: string; appointment: string; website: string; advance?: AdvanceTerm };

const TERM_SHORT: Record<number, string> = { 12: "12-month advance", 9: "9-month advance", 6: "6-month advance", 0: "As-earned" };
type Board = { baseLevel: number; note: string; comp: { division: string; level: string; label: string }; carriers: CarrierRow[] };

/** Small carriers dropdown: carrier on the left, commission level on the right, link to the agent portal. */
export function CarriersMenu({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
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
        <div className="v2-pop-menu left-3 right-3 top-14 md:left-auto md:right-0 md:top-11 md:w-[26rem]" role="dialog" aria-label="Carriers">
          <div className="flex items-center gap-2 border-b border-line p-3">
            <Search className="h-4 w-4 text-muted" />
            <input className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none" placeholder="Find a carrier" value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Find a carrier" />
            <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="text-muted hover:text-ink"><X className="h-4 w-4" /></button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2" data-testid="carriers-comp">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Your comp level</span>
            <CompPicker compact testId="carriers-comp-picker" />
          </div>
          <div className="flex items-center justify-between px-4 pt-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">
            <span>Carrier</span>
            <span>{board?.comp.label ?? "Your level"} / Agent portal</span>
          </div>
          <ul className="max-h-[22rem] overflow-y-auto px-2 py-1">
            {rows.map((row) => (
              <li key={row.carrier} className="flex items-center gap-2 rounded-lg px-2 py-2 hover:bg-white/[0.05]">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-ink">{row.carrier}</span>
                  {row.advance ? (
                    <select
                      className="mt-0.5 cursor-pointer appearance-none rounded bg-transparent pr-1 text-[11px] text-muted outline-none hover:text-teal focus:text-teal"
                      value={row.advance.months}
                      onChange={(event) => void saveTerm(row.carrier, Number(event.target.value))}
                      aria-label={`${row.carrier} advance term`}
                      title={row.advance.detail}
                      data-testid="carrier-advance"
                    >
                      {[12, 9, 6, 0].map((months) => <option key={months} value={months}>{TERM_SHORT[months]}{months === 9 ? " (Thrive standard)" : ""}</option>)}
                    </select>
                  ) : null}
                </span>
                {editing === row.carrier ? (
                  <form className="flex items-center gap-1" onSubmit={(event) => { event.preventDefault(); void save(row.carrier, draft.trim() === "" ? null : Number(draft)); }}>
                    <input autoFocus inputMode="decimal" className="v2-field !w-16 !py-1 text-right" value={draft} onChange={(event) => setDraft(event.target.value)} aria-label={`${row.carrier} level`} />
                    <span className="text-xs text-muted">%</span>
                    <button type="submit" aria-label="Save level" className="text-teal"><Check className="h-4 w-4" /></button>
                  </form>
                ) : (
                  <button type="button" title={row.boardProduct ? `Board rate for ${row.boardProduct}. Tap to override.` : "Edit your level"} onClick={() => { setEditing(row.carrier); setDraft(String(row.level)); }} className="group flex items-center gap-1.5 text-sm">
                    <span className="font-semibold tabular-nums text-teal">{row.level}%</span>
                    {row.isExample ? <span className="rounded bg-white/10 px-1 text-[9px] uppercase tracking-wider text-muted">Example</span> : row.source === "custom" ? <span className="rounded bg-teal/15 px-1 text-[9px] uppercase tracking-wider text-teal">Yours</span> : <span className="rounded bg-teal/15 px-1 text-[9px] uppercase tracking-wider text-teal" title={row.boardProduct ?? undefined}>Thrive</span>}
                    <Pencil className="h-3 w-3 text-muted opacity-0 group-hover:opacity-100" />
                  </button>
                )}
                {row.portalUrl ? (
                  <a href={row.portalUrl} target="_blank" rel="noopener noreferrer" aria-label={`${row.carrier} agent portal`} title="Open agent portal" className="text-muted hover:text-teal"><ExternalLink className="h-4 w-4" /></a>
                ) : (
                  <span className="w-4" />
                )}
              </li>
            ))}
            {board && rows.length === 0 ? <li className="px-2 py-4 text-center text-sm text-muted">No carrier matches.</li> : null}
            {!board && !error ? <li className="px-2 py-4 text-center text-sm text-muted">Loading...</li> : null}
          </ul>
          {error ? <p className="px-4 pb-2 text-xs text-danger">{error}</p> : null}
          {board ? <p className="border-t border-line px-4 py-2 text-[11px] leading-snug text-muted">{board.note} Tap a rate to override it for one carrier. Under each carrier, pick its advance term: 9-month (75% up front) is the Thrive standard; switch a carrier to 12-month, 6-month or as-earned if its contract says so.</p> : null}
        </div>
      ) : null}
    </div>
  );
}
