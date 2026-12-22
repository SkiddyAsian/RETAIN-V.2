import { CountText } from "./motion";
import { useEffect, useMemo, useState } from "react";
import { Download, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { CHARGEBACK_REASONS, type ChargebackRow, type ChargebackTotals } from "../../domain/chargebacks";
import { Button } from "../components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../components/ui/dialog";
import { ApiError, api } from "../lib/api";
import { cn } from "../lib/cn";
import { Bar, Card, Empty, PageHead, day, money, refreshAll } from "./ui";

type Board = { today: string; rows: ChargebackRow[]; totals: ChargebackTotals; overall: ChargebackTotals; carriers: string[]; reasons: string[] };
type Draft = { clientName: string; policyNumber: string; product: string; carrier: string; amount: string; reason: string; chargedOn: string; notes: string };
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const blank = (): Draft => ({ clientName: "", policyNumber: "", product: "", carrier: "", amount: "", reason: "", chargedOn: today(), notes: "" });
const toDraft = (row: ChargebackRow): Draft => ({ clientName: row.clientName, policyNumber: row.policyNumber, product: row.product, carrier: row.carrier, amount: String(row.amount), reason: row.reason, chargedOn: row.chargedOn, notes: row.notes });

export function ChargebacksPage() {
  const [q, setQ] = useState("");
  const [carrier, setCarrier] = useState("");
  const [reason, setReason] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<{ id: string | null; draft: Draft } | null>(null);
  const [formError, setFormError] = useState("");
  const [pending, setPending] = useState(false);
  const [confirm, setConfirm] = useState<ChargebackRow | null>(null);
  const [carrierNames, setCarrierNames] = useState<string[]>([]);

  const query = useMemo(() => {
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (carrier) params.set("carrier", carrier);
    if (reason) params.set("reason", reason);
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    return params.toString();
  }, [q, carrier, reason, from, to]);

  const load = () => api<Board>(`/api/v2/chargebacks${query ? `?${query}` : ""}`).then(setBoard).catch(() => setError("Could not load chargebacks."));
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 160);
    return () => window.clearTimeout(timer);
  }, [query]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    api<{ carriers: { carrier: string }[] }>("/api/v2/carrier-levels").then((result) => setCarrierNames(result.carriers.map((item) => item.carrier))).catch(() => undefined);
  }, []);

  async function save() {
    if (!editing) return;
    setPending(true);
    setFormError("");
    try {
      await api(editing.id ? `/api/v2/chargebacks/${editing.id}` : "/api/v2/chargebacks", { method: editing.id ? "PUT" : "POST", body: JSON.stringify(editing.draft) });
      setEditing(null);
      await load();
      refreshAll();
    } catch (caught) {
      setFormError(caught instanceof ApiError ? caught.message : "Could not save.");
    } finally {
      setPending(false);
    }
  }

  async function remove(row: ChargebackRow) {
    await api(`/api/v2/chargebacks/${row.id}`, { method: "DELETE" }).catch(() => undefined);
    setConfirm(null);
    await load();
    refreshAll();
  }

  async function exportCsv() {
    const response = await fetch(`/api/v2/chargebacks.csv${query ? `?${query}` : ""}`, { credentials: "same-origin" });
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "palace-chargebacks.csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  if (error) return <Empty>{error}</Empty>;
  const set = (patch: Partial<Draft>) => editing && setEditing({ ...editing, draft: { ...editing.draft, ...patch } });
  const totals = board?.totals;
  const overall = board?.overall;
  const filtered = Boolean(query);
  const maxCarrier = Math.max(1, ...(totals?.byCarrier ?? []).map((row) => row.amount));
  const maxReason = Math.max(1, ...(totals?.byReason ?? []).map((row) => row.amount));

  return (
    <div className="space-y-5" data-testid="chargebacks-page">
      <PageHead
        eyebrow="Chargebacks"
        title={<>Chargeback <span className="v2-gold-text">log</span></>}
        right={
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => void exportCsv()} data-testid="export-chargebacks"><Download className="h-4 w-4" /> Export CSV</Button>
            <Button size="sm" onClick={() => { setFormError(""); setEditing({ id: null, draft: blank() }); }} data-testid="add-chargeback"><Plus className="h-4 w-4" /> Log chargeback</Button>
          </div>
        }
      />

      <section className="v2-statrow v2-rise" data-testid="chargeback-totals">
        {[
          ["This month", money(overall?.thisMonth ?? 0, true), `${overall?.thisMonthCount ?? 0} logged`],
          ["Year to date", money(overall?.ytd ?? 0, true), "Reduces net paid on Payouts"],
          ["All time", money(overall?.allTime ?? 0, true), `${overall?.count ?? 0} chargebacks`],
          [filtered ? "Matching filters" : "Average each", filtered ? money(totals?.allTime ?? 0, true) : money(overall && overall.count ? overall.allTime / overall.count : 0, true), filtered ? `${totals?.count ?? 0} shown` : "Per chargeback"],
        ].map(([label, value, hint]) => (
          <div key={label} className="v2-stat"><p className="v2-stat-label">{label}</p><p className="v2-bignum mt-2"><CountText text={value} /></p><p className="mt-2 text-xs text-muted">{hint}</p></div>
        ))}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card delay={40}>
          <h2 className="font-semibold text-ink">By carrier</h2>
          {totals && totals.byCarrier.length ? (
            <ul className="mt-3 space-y-3">{totals.byCarrier.map((row) => { const name = row.carrier; return (
              <li key={name}><div className="flex justify-between gap-2 text-sm"><span className="truncate text-ink">{name}</span><span className="text-teal">{money(row.amount, true)} · {row.count}</span></div><Bar className="mt-1" tone="red" value={row.amount / maxCarrier} /></li>
            ); })}</ul>
          ) : <p className="mt-3 text-sm text-muted">Nothing logged{filtered ? " for these filters" : " yet"}.</p>}
        </Card>
        <Card delay={80}>
          <h2 className="font-semibold text-ink">By reason</h2>
          {totals && totals.byReason.length ? (
            <ul className="mt-3 space-y-3">{totals.byReason.map((row) => { const name = row.reason; return (
              <li key={name}><div className="flex justify-between gap-2 text-sm"><span className="truncate text-ink">{name}</span><span className="text-teal">{money(row.amount, true)} · {row.count}</span></div><Bar className="mt-1" tone="red" value={row.amount / maxReason} /></li>
            ); })}</ul>
          ) : <p className="mt-3 text-sm text-muted">Nothing logged{filtered ? " for these filters" : " yet"}.</p>}
        </Card>
      </div>

      <Card delay={120} className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="v2-search !w-full sm:!w-64"><Search className="h-4 w-4 shrink-0" /><input aria-label="Search chargebacks" placeholder="Search client, policy, notes" value={q} onChange={(event) => setQ(event.target.value)} /></label>
          <select className="v2-select !py-2 !text-sm" aria-label="Filter by carrier" value={carrier} onChange={(event) => setCarrier(event.target.value)}><option value="">All carriers</option>{board?.carriers.map((name) => <option key={name}>{name}</option>)}</select>
          <select className="v2-select !py-2 !text-sm" aria-label="Filter by reason" value={reason} onChange={(event) => setReason(event.target.value)}><option value="">All reasons</option>{board?.reasons.map((name) => <option key={name}>{name}</option>)}</select>
          <label className="flex items-center gap-1 text-xs text-muted">From <input type="date" className="v2-field !w-auto !py-1.5" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
          <label className="flex items-center gap-1 text-xs text-muted">To <input type="date" className="v2-field !w-auto !py-1.5" value={to} onChange={(event) => setTo(event.target.value)} /></label>
          {filtered ? <button type="button" className="text-xs text-teal hover:underline" onClick={() => { setQ(""); setCarrier(""); setReason(""); setFrom(""); setTo(""); }}>Clear</button> : null}
        </div>

        {!board ? <div className="h-32 animate-pulse rounded-2xl bg-line/40" /> : board.rows.length === 0 ? (
          <Empty>{filtered ? "No chargeback matches those filters." : "No chargebacks logged. Tap Log chargeback when a carrier takes money back."}</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="v2-table w-full min-w-[44rem] text-left text-sm" data-testid="chargeback-table">
              <thead className="v2-th"><tr><th className="py-2">Date</th><th className="py-2">Client</th><th className="py-2">Policy</th><th className="py-2">Carrier</th><th className="py-2">Reason</th><th className="py-2 text-right">Amount</th><th className="py-2" /></tr></thead>
              <tbody>
                {board.rows.map((row) => (
                  <tr key={row.id} className="border-t border-line/70" data-testid="chargeback-row">
                    <td className="py-2 text-muted">{day(row.chargedOn, true)}</td>
                    <td className="py-2 text-ink">{row.clientName}{row.source === "pipeline" ? <span className="ml-2 rounded-full border border-line px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-muted">From pipeline</span> : null}{row.source === "payout" ? <span className="ml-2 rounded-full border border-line px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-muted">From payouts</span> : null}{row.notes ? <span className="block text-[11px] text-muted">{row.notes}</span> : null}</td>
                    <td className="py-2 text-muted">{row.policyNumber || "-"}{row.product ? <span className="block text-[11px]">{row.product}</span> : null}</td>
                    <td className="py-2 text-muted">{row.carrier || "-"}</td>
                    <td className="py-2 text-muted">{row.reason || "-"}</td>
                    <td className="py-2 text-right font-semibold text-danger tabular-nums">{money(row.amount, true)}</td>
                    <td className="py-2 pl-2 text-right">
                      <button type="button" aria-label={`Edit ${row.clientName}`} className="v2-icon-btn !h-8 !w-8" onClick={() => { setFormError(""); setEditing({ id: row.id, draft: toDraft(row) }); }}><Pencil className="h-3.5 w-3.5" /></button>{" "}
                      <button type="button" aria-label={`Delete ${row.clientName}`} className="v2-icon-btn !h-8 !w-8 hover:!text-danger" onClick={() => setConfirm(row)}><Trash2 className="h-3.5 w-3.5" /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr className={cn("border-t border-line")}><td colSpan={5} className="py-2 text-xs uppercase tracking-wider text-muted">Total shown</td><td className="py-2 text-right font-semibold text-ink tabular-nums">{money(totals?.allTime ?? 0, true)}</td><td /></tr></tfoot>
            </table>
          </div>
        )}
      </Card>

      <Dialog open={Boolean(editing)} onOpenChange={(open) => { if (!open) setEditing(null); }}>
        <DialogContent className="max-h-[92vh] w-[min(600px,calc(100%-1rem))] overflow-y-auto">
          <DialogTitle>{editing?.id ? "Edit chargeback" : "Log chargeback"}</DialogTitle>
          <DialogDescription>Who it was, what was charged back, and why.</DialogDescription>
          {editing ? (
            <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); void save(); }}>
              <Fld label="Client name"><input className="v2-field" required autoFocus value={editing.draft.clientName} onChange={(event) => set({ clientName: event.target.value })} /></Fld>
              <Fld label="Total amount charged back"><input className="v2-field" required inputMode="decimal" placeholder="0.00" value={editing.draft.amount} onChange={(event) => set({ amount: event.target.value.replace(/[^0-9.]/g, "") })} /></Fld>
              <Fld label="Policy number"><input className="v2-field" value={editing.draft.policyNumber} onChange={(event) => set({ policyNumber: event.target.value })} /></Fld>
              <Fld label="Product"><input className="v2-field" value={editing.draft.product} onChange={(event) => set({ product: event.target.value })} /></Fld>
              <Fld label="Carrier"><input className="v2-field" list="chargeback-carriers" value={editing.draft.carrier} onChange={(event) => set({ carrier: event.target.value })} /><datalist id="chargeback-carriers">{carrierNames.map((name) => <option key={name} value={name} />)}</datalist></Fld>
              <Fld label="Date charged back"><input className="v2-field" type="date" required value={editing.draft.chargedOn} onChange={(event) => set({ chargedOn: event.target.value })} /></Fld>
              <div className="sm:col-span-2"><Fld label="Reason">
                <select className="v2-field" value={editing.draft.reason} onChange={(event) => set({ reason: event.target.value })}><option value="">Choose a reason</option>{CHARGEBACK_REASONS.map((item) => <option key={item}>{item}</option>)}</select>
              </Fld></div>
              <div className="sm:col-span-2"><Fld label="Notes"><textarea className="v2-field min-h-[4rem]" value={editing.draft.notes} onChange={(event) => set({ notes: event.target.value })} /></Fld></div>
              {formError ? <p className="text-sm text-danger sm:col-span-2" role="alert">{formError}</p> : null}
              <Button type="submit" className="sm:col-span-2" disabled={pending} data-testid="save-chargeback">{pending ? "Saving..." : editing.id ? "Save changes" : "Log chargeback"}</Button>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(confirm)} onOpenChange={(open) => { if (!open) setConfirm(null); }}>
        <DialogContent className="w-[min(420px,calc(100%-1rem))]">
          <DialogTitle>Delete this chargeback?</DialogTitle>
          <DialogDescription>{confirm ? `${confirm.clientName}, ${money(confirm.amount, true)}. Totals and net pay update right away.` : ""}</DialogDescription>
          <div className="mt-4 grid grid-cols-2 gap-2"><Button variant="outline" onClick={() => setConfirm(null)}>Keep</Button><Button onClick={() => confirm && void remove(confirm)} data-testid="confirm-delete">Delete</Button></div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Fld({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block min-w-0"><span className="mb-1 block text-xs font-medium text-muted">{label}</span>{children}</label>;
}
