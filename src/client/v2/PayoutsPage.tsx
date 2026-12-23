import { useComp } from "./comp";
import { useEffect, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Percent, Trash2 } from "lucide-react";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { ApiError, api } from "../lib/api";
import { cn } from "../lib/cn";
import { PAYOUT_DISPOSITIONS, payoutDisposition, payoutPaidFromDisposition } from "../../domain/disposition";
import type { PayoutItem, PayoutTotals } from "./types";
import { InlineDisposition } from "./InlineDisposition";
import { PayoutDesk } from "./PayoutDesk";
import { Card, Empty, PageHead, Pill, Segmented, Stat, day, money, refreshAll, useApi } from "./ui";

type Board = { month: string; days: Record<string, { expected: number; paid: number; late: number; count: number }>; items: PayoutItem[]; late: PayoutItem[]; next: PayoutItem[]; totals: PayoutTotals };
type Rate = { id: string; carrier: string; product: string; rate: number; issueDays: number; payLagDays: number; example: boolean };

function shift(month: string, delta: number) {
  const [y, m] = month.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1 + delta, 1));
  return date.toISOString().slice(0, 7);
}

export function PayoutsPage() {
  const [month, setMonth] = useState("");
  const [tab, setTab] = useState<"calendar" | "rates">("calendar");
  const { data, error } = useApi<Board>(`/api/v2/payouts${month ? `?month=${month}` : ""}`);
  const [selected, setSelected] = useState<string | null>(null);
  const [deskId, setDeskId] = useState<string | null>(null);
  useEffect(() => setSelected(null), [month]);
  const current = data?.month ?? month;
  return (
    <div>
      <PageHead eyebrow="Payouts" title={<>Know exactly <span className="v2-gold-text">when you get paid</span></>} right={<Segmented value={tab} onChange={setTab} options={[{ value: "calendar", label: "Calendar" }, { value: "rates", label: "My rates" }]} />} />
      {error ? <Empty>{error}</Empty> : null}
      {tab === "rates" ? <RatesPanel /> : data ? (
        <div className="space-y-4">
          <div className="v2-rise grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            <Stat label="Next 30 days" value={<span className="text-teal">{money(data.totals.next30)}</span>} />
            <Stat label="Pipeline" value={money(data.totals.pipeline)} hint="all expected, unpaid" />
            <Stat label="Paid this year" value={money(data.totals.paidYtd)} tone="good" />
            <Stat label="Net after chargebacks" value={money(data.totals.netPaidYtd)} hint={data.totals.chargebackYtd ? `${money(data.totals.chargebackYtd)} charged back this year` : "no chargebacks this year"} tone={data.totals.chargebackYtd ? "bad" : undefined} />
            <Stat label="Late" value={money(data.totals.lateAmount)} hint={`${data.totals.lateCount} payment${data.totals.lateCount === 1 ? "" : "s"}`} tone={data.totals.lateCount ? "bad" : undefined} />
          </div>
          <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
            <Card>
              <div className="flex items-center justify-between">
                <button type="button" aria-label="Previous month" className="v2-tap rounded-lg p-2 text-muted hover:text-ink" onClick={() => setMonth(shift(current, -1))}><ChevronLeft className="h-4 w-4" /></button>
                <div className="text-center">
                  <p className="font-display text-xl text-ink">{new Date(`${current}-01T00:00:00Z`).toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" })}</p>
                  <p className="text-xs text-muted">{money(data.totals.monthExpected)} expected · {money(data.totals.monthPaid)} received</p>
                </div>
                <button type="button" aria-label="Next month" className="v2-tap rounded-lg p-2 text-muted hover:text-ink" onClick={() => setMonth(shift(current, 1))}><ChevronRight className="h-4 w-4" /></button>
              </div>
              <Calendar month={current} days={data.days} selected={selected} onSelect={setSelected} />
              <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-muted">
                <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-teal" /> Expected</span>
                <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-[#5fbf8a]" /> Received</span>
                <span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-danger" /> Late</span>
              </div>
            </Card>
            <Card delay={60}>
              <h2 className="font-semibold text-ink">{selected ? day(selected, true) : "This month"}</h2>
              <PayoutList items={data.items.filter((item) => !selected || item.expectedDate === selected)} onOpen={setDeskId} />
            </Card>
          </div>
          {data.late.length ? (
            <Card delay={100} className="border-danger/40">
              <h2 className="font-semibold text-danger">Late payments</h2>
              <p className="text-xs text-muted">Expected date passed and not marked received. Call carrier commissions, then mark it received.</p>
              <PayoutList items={data.late} onOpen={setDeskId} />
            </Card>
          ) : null}
        </div>
      ) : <div className="h-64 animate-pulse rounded-3xl border border-line bg-card" />}
      <PayoutDesk payoutId={deskId} onClose={() => setDeskId(null)} />
    </div>
  );
}

function Calendar({ month, days, selected, onSelect }: { month: string; days: Board["days"]; selected: string | null; onSelect: (day: string | null) => void }) {
  const [y, m] = month.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells = Array.from({ length: first + count }, (_, index) => (index < first ? null : `${month}-${String(index - first + 1).padStart(2, "0")}`));
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="mt-4">
      <div className="grid grid-cols-7 gap-1 text-center text-[10px] uppercase tracking-wider text-muted">{["S", "M", "T", "W", "T", "F", "S"].map((d, i) => <span key={i}>{d}</span>)}</div>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {cells.map((cell, index) => {
          if (!cell) return <span key={index} />;
          const info = days[cell];
          const late = info && info.late > 0;
          const paid = info && info.paid > 0 && !late;
          return (
            <button
              key={cell}
              type="button"
              onClick={() => onSelect(selected === cell ? null : cell)}
              className={cn(
                "v2-tap flex aspect-square flex-col items-center justify-start rounded-xl border p-1 text-xs",
                selected === cell ? "border-teal bg-teal/15" : info ? "border-line bg-paper/40" : "border-transparent",
                cell === today && "ring-1 ring-teal/60",
              )}
            >
              <span className={cn("text-[11px]", info ? "text-ink" : "text-muted")}>{Number(cell.slice(8))}</span>
              {info ? (
                <span className={cn("mt-auto w-full truncate rounded-md px-0.5 text-[9px] font-semibold sm:text-[10px]", late ? "bg-danger/20 text-danger" : paid ? "bg-[#5fbf8a]/20 text-[#5fbf8a]" : "bg-teal/20 text-teal")}>
                  {info.expected >= 1000 ? `$${(info.expected / 1000).toFixed(1)}k` : `$${Math.round(info.expected)}`}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function PayoutList({ items, onOpen }: { items: PayoutItem[]; onOpen: (id: string) => void }) {
  const [busy, setBusy] = useState("");
  async function mark(item: PayoutItem, paid: boolean) {
    setBusy(item.id);
    try {
      await api(`/api/v2/payouts/${item.id}`, { method: "POST", body: JSON.stringify({ paid }) });
      refreshAll();
    } finally {
      setBusy("");
    }
  }
  if (!items.length) return <p className="mt-3 text-sm text-muted">Nothing scheduled here.</p>;
  return (
    <ul className="mt-2 divide-y divide-line/70">
      {items.map((item) => (
        <li key={item.id} className="group flex items-center justify-between gap-2 py-2.5" data-testid="payout-row">
          <button type="button" className="min-w-0 flex-1 text-left" onClick={() => onOpen(item.id)}>
            <p className="truncate text-sm text-ink">{item.clientName}</p>
            <p className="text-[11px] text-muted">{item.carrier} · {item.kind === "advance" ? "Advance" : `Back ends ${item.installment}/3`} · {day(item.expectedDate)}</p>
          </button>
          <div className="flex shrink-0 items-center gap-2" onClick={(event) => event.stopPropagation()}>
            <div className="text-right">
              <p className="text-sm font-semibold text-ink">{money(item.paidAmount ?? item.expectedAmount, true)}</p>
              <InlineDisposition
                value={payoutDisposition(item.state)}
                display={item.chargedBack ? "Charged back" : item.state === "late" ? "Late" : payoutDisposition(item.state)}
                options={[...PAYOUT_DISPOSITIONS]}
                label={`Disposition for ${item.clientName}`}
                onSave={async (next) => {
                  await api(`/api/v2/payouts/${item.id}`, { method: "POST", body: JSON.stringify({ paid: payoutPaidFromDisposition(next) }) });
                  refreshAll();
                }}
              />
            </div>
            {item.state === "paid" ? (
              <button type="button" className="text-[11px] text-muted underline" disabled={busy === item.id} onClick={() => void mark(item, false)}>Undo</button>
            ) : (
              <Button size="sm" variant="outline" disabled={busy === item.id} onClick={() => void mark(item, true)} aria-label={`Mark ${item.clientName} received`}><Check className="h-3.5 w-3.5" /></Button>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

type Catalog = { carriers: { carrier: string; products: string[] }[] };

function RatesPanel() {

  const { data, reload } = useApi<{ rates: Rate[] }>("/api/v2/rates");
  const home = useApi<{ agent: { compLevel: number; advancePercent: number } }>("/api/v2/home");
  const comp = useComp();
  const [catalog, setCatalog] = useState<Catalog>({ carriers: [] });
  const [form, setForm] = useState({ carrier: "", product: "", rate: "", issueDays: "14", payLagDays: "7" });
  const [advance, setAdvance] = useState("");
  const [error, setError] = useState("");
  useEffect(() => { api<Catalog>("/api/catalog").then(setCatalog).catch(() => undefined); }, []);
  const products = catalog.carriers.find((item) => item.carrier === form.carrier)?.products ?? [];
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    try {
      await api("/api/v2/rates", { method: "POST", body: JSON.stringify({ ...form, rate: Number(form.rate), issueDays: Number(form.issueDays), payLagDays: Number(form.payLagDays) }) });
      setForm({ ...form, product: "", rate: "" });
      await reload();
      refreshAll();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not save.");
    }
  }
  async function remove(id: string) {
    await api(`/api/v2/rates/${id}`, { method: "DELETE" });
    await reload();
  }
  async function saveAdvance() {
    setError("");
    try {
      await api("/api/v2/me/advance", { method: "PATCH", body: JSON.stringify({ advancePercent: Number(advance) }) });
      setAdvance("");
      await home.reload();
      refreshAll();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not save.");
    }
  }
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
      <Card>
        <h2 className="flex items-center gap-2 font-semibold text-ink"><Percent className="h-4 w-4 text-teal" /> How your pay is figured</h2>
        <p className="mt-2 rounded-xl bg-paper/50 p-3 font-mono text-xs text-ink">AP x Thrive board rate at your comp level = commission. Each carrier pays on its advance term (9-month advance is the Thrive standard: 75% up front, back ends paid months 10 to 12). Set a carrier to 12-month, 6-month, or as-earned under Carriers.</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Stat label="Comp level" value={comp.comp?.label ?? "..."} hint="change it in Customize or the Carriers menu" />
          <Stat label="Advance" value={`${home.data?.agent.advancePercent ?? 75}%`} hint="default for carriers you have not set" />
        </div>
        <div className="mt-3 flex items-center gap-2">
          <Input className="h-9" inputMode="decimal" placeholder="Advance %" value={advance} onChange={(event) => setAdvance(event.target.value)} />
          <Button size="sm" variant="outline" onClick={() => void saveAdvance()} disabled={!advance}>Update</Button>
        </div>
        <p className="mt-3 text-xs text-muted">Advance date = projected issue date (sold + issue days, or the effective date if later) + carrier pay lag. When you mark a deal issue paid, the advance re-dates from the real issue date.</p>
      </Card>
      <Card delay={60}>
        <h2 className="font-semibold text-ink">Commission rates</h2>
        <p className="text-xs text-muted">Enter the rate from your own contract. Rates marked Example are placeholders for the demo, not real carrier numbers.</p>
        <form className="mt-3 grid gap-2 sm:grid-cols-6" onSubmit={(event) => void save(event)}>
          <select required aria-label="Carrier" className="h-10 rounded-lg border border-line bg-card px-2 text-sm text-ink sm:col-span-2" value={form.carrier} onChange={(event) => setForm({ ...form, carrier: event.target.value, product: "" })}>
            <option value="">Carrier</option>
            {catalog.carriers.map((item) => <option key={item.carrier}>{item.carrier}</option>)}
          </select>
          <select aria-label="Product" className="h-10 rounded-lg border border-line bg-card px-2 text-sm text-ink sm:col-span-2" value={form.product} onChange={(event) => setForm({ ...form, product: event.target.value })}>
            <option value="">All products</option>
            {products.map((product) => <option key={product}>{product}</option>)}
          </select>
          <Input required aria-label="Rate percent" inputMode="decimal" placeholder="Rate %" value={form.rate} onChange={(event) => setForm({ ...form, rate: event.target.value })} />
          <Button type="submit">Save</Button>
          <label className="flex items-center gap-2 text-xs text-muted sm:col-span-3">Issue days <Input className="h-8" inputMode="numeric" value={form.issueDays} onChange={(event) => setForm({ ...form, issueDays: event.target.value })} /></label>
          <label className="flex items-center gap-2 text-xs text-muted sm:col-span-3">Pay lag days <Input className="h-8" inputMode="numeric" value={form.payLagDays} onChange={(event) => setForm({ ...form, payLagDays: event.target.value })} /></label>
        </form>
        {error ? <p className="mt-2 text-sm text-danger">{error}</p> : null}
        <ul className="mt-3 divide-y divide-line/70">
          {(data?.rates ?? []).map((rate) => (
            <li key={rate.id} className="flex items-center justify-between gap-2 py-2 text-sm">
              <span className="min-w-0">
                <span className="block truncate text-ink">{rate.carrier}{rate.product ? ` · ${rate.product}` : ""}</span>
                <span className="text-[11px] text-muted">issue +{rate.issueDays}d · pay lag {rate.payLagDays}d</span>
              </span>
              <span className="flex items-center gap-2">
                {rate.example ? <Pill tone="muted">Example</Pill> : null}
                <span className="font-semibold text-teal">{rate.rate}%</span>
                <button type="button" aria-label={`Remove ${rate.carrier}`} className="text-muted hover:text-danger" onClick={() => void remove(rate.id)}><Trash2 className="h-4 w-4" /></button>
              </span>
            </li>
          ))}
          {data && !data.rates.length ? <li className="py-3 text-sm text-muted">No rates yet. Add one above.</li> : null}
        </ul>
      </Card>
    </div>
  );
}
