import { useEffect, useMemo, useState } from "react";
import { THRIVE_LEVELS } from "../../domain/thrive";
import { scheduleQuote, scheduleRate } from "../../domain/commissionSchedule";
import { api } from "../lib/api";
import { Card, PageHead, money } from "./ui";

type Product = {
  id: string;
  division: string;
  carrier: string;
  mark: string;
  product: string;
  main: boolean;
  rates: { level: string; rate: number | null }[];
};
type Payload = {
  division: "brokerage" | "loa";
  level: string;
  products: Product[];
  advances: Record<string, { months: number; percent: number; label: string }>;
};

export function CommissionSchedulePage() {
  const [data, setData] = useState<Payload | null>(null);
  const [tab, setTab] = useState<"schedule" | "grid" | "calc">("schedule");
  const [division, setDivision] = useState<"brokerage" | "loa">("brokerage");
  const [level, setLevel] = useState("80");
  const [view, setView] = useState<"grid" | "level">("level");
  const [carrier, setCarrier] = useState("");
  const [query, setQuery] = useState("");
  const [mainOnly, setMainOnly] = useState(false);
  const [premium, setPremium] = useState("1200");
  const [premiumMode, setPremiumMode] = useState<"ap" | "monthly">("ap");
  const [calcCarrier, setCalcCarrier] = useState("");
  const [calcProduct, setCalcProduct] = useState("");
  const [calcLevel, setCalcLevel] = useState("80");

  const load = () => api<Payload>("/api/v2/commission-schedule").then((result) => {
    setData(result);
    setDivision(result.division);
    setLevel(result.level);
    setCalcLevel(result.level);
  }).catch(() => undefined);
  useEffect(() => { void load(); }, []);

  const levels = [...THRIVE_LEVELS[division]].reverse();
  const rows = useMemo(() => {
    if (!data) return [];
    const needle = query.trim().toLowerCase();
    return data.products.filter((row) => row.division === division)
      .filter((row) => !carrier || row.carrier === carrier)
      .filter((row) => !mainOnly || row.main)
      .filter((row) => !needle || `${row.carrier} ${row.product}`.toLowerCase().includes(needle));
  }, [data, division, carrier, mainOnly, query]);

  const carriers = useMemo(() => {
    const map = new Map<string, Product[]>();
    for (const row of rows) map.set(row.carrier, [...(map.get(row.carrier) ?? []), row]);
    return [...map.entries()];
  }, [rows]);

  async function saveLevel(next: string) {
    setLevel(next);
    setCalcLevel(next);
    await api("/api/v2/comp", { method: "PUT", body: JSON.stringify({ division, level: next }) });
    await load();
  }

  if (!data) return <div className="h-64 animate-pulse rounded-3xl border border-line bg-card" />;

  const calcRows = data.products.filter((row) => row.division === division && (!calcCarrier || row.carrier === calcCarrier));
  const calcRow = calcRows.find((row) => row.product === calcProduct) ?? calcRows[0];
  const annual = premiumMode === "monthly" ? Number(premium) * 12 : Number(premium);
  const term = calcRow ? data.advances[calcRow.carrier] : undefined;
  const quote = scheduleQuote({ annualPremium: annual, rate: calcRow ? scheduleRate(calcRow.rates, calcLevel) : null, advanceMonths: term?.months ?? 9 });

  return (
    <div className="min-w-0 space-y-4 overflow-x-hidden" data-testid="commission-schedule">
      <div className="flex flex-wrap gap-2">
        {([["schedule", "Commission Schedule"], ["grid", "Compensation Grid"], ["calc", "Pay Calculator"]] as const).map(([id, label]) => (
          <button key={id} type="button" className={`rounded-full border px-3 py-1.5 text-xs ${tab === id ? "border-[#D4AF37] text-[#D4AF37]" : "border-line text-muted"}`} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>

      {tab === "schedule" ? (
        <>
          <p className="inline-flex rounded-full border border-[#D4AF37]/50 px-3 py-1 text-xs text-[#D4AF37]">Contract levels {division === "loa" ? "30 - 50" : "80 - 150"}</p>
          <PageHead eyebrow="Commission schedule" title={<>Commission <span className="v2-gold-text">schedule</span></>} />
          <p className="text-sm text-muted">Commission percentage of target premium, by contract level and product. Set your level below, or click any row in the grid.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Card><p className="v2-stat-label">Your level</p><p className="mt-2 text-2xl font-bold tabular-nums text-ink">{data.division === "loa" ? "LOA " : ""}{data.level}</p></Card>
            <Card><p className="v2-stat-label">In view</p><p className="mt-2 text-2xl font-bold tabular-nums text-ink">{rows.length} products</p><p className="text-xs text-muted">{carriers.length} carriers</p></Card>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs text-muted">Division
              <select className="v2-select mt-1 block" value={division} onChange={(event) => { const next = event.target.value as "brokerage" | "loa"; setDivision(next); setLevel(next === "loa" ? "40" : "80"); }}>
                <option value="brokerage">Brokerage</option>
                <option value="loa">LOA</option>
              </select>
            </label>
            <label className="text-xs text-muted">My level
              <select className="v2-select mt-1 block" value={levels.includes(level) ? level : levels[levels.length - 1]} onChange={(event) => void saveLevel(event.target.value)}>
                {levels.map((item) => <option key={item}>{item}</option>)}
              </select>
            </label>
            <button type="button" className={`rounded-full border px-3 py-1.5 text-xs ${view === "grid" ? "border-[#D4AF37] text-[#D4AF37]" : "border-line text-muted"}`} onClick={() => setView("grid")}>Full grid</button>
            <button type="button" className={`rounded-full border px-3 py-1.5 text-xs ${view === "level" ? "border-[#D4AF37] text-[#D4AF37]" : "border-line text-muted"}`} onClick={() => setView("level")}>My level only</button>
            <select className="v2-select" aria-label="All carriers" value={carrier} onChange={(event) => setCarrier(event.target.value)}>
              <option value="">All carriers</option>
              {[...new Set(data.products.filter((row) => row.division === division).map((row) => row.carrier))].map((name) => <option key={name}>{name}</option>)}
            </select>
            <input className="v2-field min-w-0" placeholder="Search products" value={query} onChange={(event) => setQuery(event.target.value)} />
            <button type="button" className={`rounded-full border px-3 py-1.5 text-xs ${mainOnly ? "border-[#D4AF37] text-[#D4AF37]" : "border-line text-muted"}`} onClick={() => setMainOnly((value) => !value)}>Main products</button>
            <span className="text-xs tabular-nums text-muted">{carriers.length} · {rows.length} products</span>
          </div>
          <p className="inline-flex rounded-full border border-[#D4AF37]/40 px-3 py-1 text-xs text-[#D4AF37]">{level} your contract level</p>
          {view === "level" ? (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {carriers.map(([name, products]) => (
                <Card key={name}>
                  <div className="flex items-center gap-2">
                    <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#D4AF37]/15 text-xs font-semibold text-[#D4AF37]">{products[0]?.mark}</span>
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-ink">{name}</p>
                      <p className="text-xs text-muted">{products.length} products</p>
                    </div>
                  </div>
                  <ul className="mt-3 space-y-1.5">
                    {products.map((row) => {
                      const rate = scheduleRate(row.rates, level);
                      return (
                        <li key={row.id}>
                          <button type="button" className={`flex w-full items-start justify-between gap-2 rounded-lg px-2 py-1 text-left text-sm ${row.main ? "bg-[#D4AF37]/10 text-ink" : "text-muted"}`} onClick={() => void saveLevel(level)}>
                            <span className="min-w-0">{row.product}</span>
                            <span className="shrink-0 tabular-nums text-[#D4AF37]">{rate == null ? "None" : `${rate}%`}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </Card>
              ))}
            </div>
          ) : (
            <GridTable rows={rows} levels={levels} level={level} onPick={(next) => void saveLevel(next)} />
          )}
        </>
      ) : null}

      {tab === "grid" ? (
        <>
          <PageHead eyebrow="Compensation grid" title={<>Compensation <span className="v2-gold-text">grid</span></>} />
          <div className="flex flex-wrap gap-2">
            <select className="v2-select" aria-label="Grid carrier" value={carrier} onChange={(event) => setCarrier(event.target.value)}>
              <option value="">All carriers</option>
              {[...new Set(data.products.filter((row) => row.division === division).map((row) => row.carrier))].map((name) => <option key={name}>{name}</option>)}
            </select>
            <input className="v2-field min-w-0" placeholder="Search products" value={query} onChange={(event) => setQuery(event.target.value)} />
          </div>
          <GridTable rows={rows} levels={levels} level={level} onPick={(next) => void saveLevel(next)} />
        </>
      ) : null}

      {tab === "calc" ? (
        <>
          <PageHead eyebrow="Pay calculator" title={<>Pay <span className="v2-gold-text">calculator</span></>} />
          <Card>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs text-muted">Premium
                <input className="v2-field mt-1" inputMode="decimal" value={premium} onChange={(event) => setPremium(event.target.value.replace(/[^0-9.]/g, ""))} />
              </label>
              <label className="text-xs text-muted">Premium type
                <select className="v2-select mt-1 block w-full max-w-full" value={premiumMode} onChange={(event) => setPremiumMode(event.target.value as "ap" | "monthly")}>
                  <option value="ap">Annual premium</option>
                  <option value="monthly">Monthly premium</option>
                </select>
              </label>
              <label className="text-xs text-muted">Carrier
                <select className="v2-select mt-1 block w-full max-w-full" value={calcCarrier} onChange={(event) => { setCalcCarrier(event.target.value); setCalcProduct(""); }}>
                  <option value="">All carriers</option>
                  {[...new Set(data.products.filter((row) => row.division === division).map((row) => row.carrier))].map((name) => <option key={name}>{name}</option>)}
                </select>
              </label>
              <label className="text-xs text-muted">Product
                <select className="v2-select mt-1 block w-full max-w-full" value={calcRow?.product ?? ""} onChange={(event) => setCalcProduct(event.target.value)}>
                  {calcRows.map((row) => <option key={row.id}>{row.product}</option>)}
                </select>
              </label>
              <label className="text-xs text-muted">Level
                <select className="v2-select mt-1 block w-full max-w-full" value={calcLevel} onChange={(event) => setCalcLevel(event.target.value)}>
                  {levels.map((item) => <option key={item}>{item}</option>)}
                </select>
              </label>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div><p className="v2-stat-label">Commission</p><p className="mt-1 text-xl font-bold tabular-nums text-ink">{quote.commission == null ? "No rate" : money(quote.commission, true)}</p></div>
              <div><p className="v2-stat-label">Advance {quote.advancePercent}%</p><p className="mt-1 text-xl font-bold tabular-nums text-[#D4AF37]">{quote.advance == null ? "No rate" : money(quote.advance, true)}</p></div>
              <div><p className="v2-stat-label">Back ends</p><p className="mt-1 text-xl font-bold tabular-nums text-ink">{quote.remaining == null ? "No rate" : money(quote.remaining, true)}</p></div>
            </div>
            <p className="mt-3 text-xs text-muted">{term?.label ?? "9-month advance"}. Annual premium used: {money(annual, true)}.</p>
            {quote.months.length ? (
              <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {quote.months.map((row) => <li key={row.month} className="rounded-lg border border-line px-2 py-1 text-xs text-muted">Month {row.month}<span className="ml-2 tabular-nums text-ink">{money(row.amount, true)}</span></li>)}
              </ul>
            ) : <p className="mt-3 text-xs text-muted">The full commission is paid up front.</p>}
          </Card>
        </>
      ) : null}
    </div>
  );
}

function GridTable({ rows, levels, level, onPick }: { rows: Product[]; levels: string[]; level: string; onPick: (level: string) => void }) {
  return (
    <div className="max-h-[70vh] overflow-auto rounded-2xl border border-line">
      <table className="v2-table w-full min-w-[48rem] text-left text-sm">
        <thead className="v2-th sticky top-0 bg-[var(--color-card)]">
          <tr>
            <th className="px-2 py-2">Product</th>
            {levels.map((item) => <th key={item} className={`px-2 py-2 text-right ${item === level ? "text-[#D4AF37]" : ""}`}>{item}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-t border-line/70">
              <td className="px-2 py-2 text-ink">{row.carrier}<span className="block text-xs text-muted">{row.product}</span></td>
              {levels.map((item) => {
                const rate = scheduleRate(row.rates, item);
                return (
                  <td key={item} className={`px-2 py-2 text-right tabular-nums ${item === level ? "bg-[#D4AF37]/10 text-[#D4AF37]" : "text-muted"}`}>
                    <button type="button" onClick={() => onPick(item)}>{rate == null ? "None" : `${rate}%`}</button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
