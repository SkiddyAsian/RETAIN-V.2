import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { useAuth } from "../auth";
import { Notice } from "../components/Shell";
import { Button } from "../components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "../components/ui/dialog";
import { Input } from "../components/ui/input";
import { ApiError, api } from "../lib/api";
import { refreshAll } from "../v2/ui";
import { formatPremium, hasPremium, missingPremiumLabel } from "../../domain/values";

type Deal = {
  id: string;
  clientName: string;
  phone: string;
  carrier: string;
  product: string;
  policyNumber: string;
  pipeline: string;
  soldDate: string;
  effectiveDate: string | null;
  annualPremium: number | null;
  needsCancel: boolean;
};

const frames = [
  ["ytd", "YTD"],
  ["today", "Today"],
  ["yesterday", "Yesterday"],
  ["wtd", "WTD"],
  ["mtd", "MTD"],
  ["last30", "Last 30"],
  ["lastWeek", "Last week"],
  ["lastMonth", "Last month"],
  ["all", "All time"],
  ["custom", "Custom"],
] as const;

export function BookDeskPage() {
  const { agent } = useAuth();
  const team = agent?.brand.agencyLabel || "Premium Palace";
  const [timeframe, setTimeframe] = useState<(typeof frames)[number][0]>("ytd");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [carrier, setCarrier] = useState("");
  const [pipeline, setPipeline] = useState("");
  const [q, setQ] = useState("");
  const [deals, setDeals] = useState<Deal[]>([]);
  const [error, setError] = useState("");
  const [pageSize, setPageSize] = useState(25);
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Deal | null>(null);

  async function load() {
    const params = new URLSearchParams({ timeframe, carrier, pipeline, q, from, to });
    const result = await api<{ deals: Deal[] }>(`/api/deals?${params}`);
    setDeals(result.deals);
  }

  useEffect(() => {
    void load().catch((caught) => setError(caught instanceof ApiError ? caught.message : "Could not load the book."));
    setPage(1);
  }, [timeframe, carrier, pipeline, q, from, to]);

  const carriers = useMemo(() => [...new Set(deals.map((deal) => deal.carrier))].sort(), [deals]);
  const counts = {
    underwriting: deals.filter((deal) => deal.pipeline === "Underwriting").length,
    approved: deals.filter((deal) => deal.pipeline === "Approved").length,
    issued: deals.filter((deal) => deal.pipeline === "Issue Paid").length,
  };
  const pages = Math.max(1, Math.ceil(deals.length / pageSize));
  const view = deals.slice((page - 1) * pageSize, page * pageSize);

  function exportCsv() {
    const header = ["Date sold", "Client", "Phone", "Annual premium", "Carrier", "Product", "Policy #", "Status", "Effective"];
    const lines = deals.map((deal) => [deal.soldDate, deal.clientName, deal.phone, hasPremium(deal.annualPremium) ? deal.annualPremium : "", deal.carrier, deal.product, deal.policyNumber, deal.pipeline, deal.effectiveDate || ""].join(","));
    const blob = new Blob([[header.join(","), ...lines].join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "book-of-business.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  async function issuePaid(id: string) {
    await api(`/api/deals/${id}/issue-paid`, { method: "POST" });
    await load();
    refreshAll();
  }

  return (
    <div className="space-y-5">
      <header>
        <h1 className="font-display text-4xl">Book of Business · {agent?.name.split(" ")[0]}</h1>
        <p className="mt-1 text-xs uppercase tracking-[0.16em] text-muted">{team} · Life insurance</p>
      </header>
      {error ? <Notice>{error}</Notice> : null}
      {missingPremiumLabel(deals.filter((deal) => !hasPremium(deal.annualPremium)).length) ? <p className="text-sm text-muted">{missingPremiumLabel(deals.filter((deal) => !hasPremium(deal.annualPremium)).length)}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Pill active={pipeline === ""} onClick={() => setPipeline("")}>All policies</Pill>
        <Pill active={pipeline === "underwriting"} onClick={() => setPipeline("underwriting")}>Underwriting</Pill>
        <Pill active={pipeline === "approved"} onClick={() => setPipeline("approved")}>Approved & pending <span className="ml-1 rounded-full bg-teal px-1.5 text-xs text-[color:var(--color-on-accent,#0a0a0a)]">{counts.approved}</span></Pill>
        <Pill active={pipeline === "issued"} onClick={() => setPipeline("issued")}>Fully issued</Pill>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-xs uppercase tracking-wide text-muted">Timeframe
          <select className="h-10 rounded-lg border border-line bg-card px-3 text-sm normal-case text-ink" value={timeframe} onChange={(event) => setTimeframe(event.target.value as typeof timeframe)}>
            {frames.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        {timeframe === "custom" ? (
          <>
            <Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
            <Input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
          </>
        ) : null}
        <label className="grid gap-1 text-xs uppercase tracking-wide text-muted">Carrier
          <select className="h-10 rounded-lg border border-line bg-card px-3 text-sm normal-case text-ink" value={carrier} onChange={(event) => setCarrier(event.target.value)}>
            <option value="">All carriers</option>
            {carriers.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
        <Input className="max-w-xs" placeholder="Search client, policy #, phone" value={q} onChange={(event) => setQ(event.target.value)} />
        <Button type="button" variant="outline" onClick={exportCsv}>Export CSV</Button>
        <Link className="inline-flex h-10 items-center rounded-lg border border-line px-4 text-sm" to="/import">Import CSV</Link>
      </div>
      <section className="v2-table-wrap overflow-x-auto rounded-2xl border border-line bg-card">
        <p className="px-4 pt-3 text-xs uppercase tracking-wide text-muted">Policies {view.length} of {deals.length}</p>
        <table className="v2-table min-w-[1060px] w-full text-left text-sm">
          <thead>
            <tr>
              {["Sold", "Client", "Annual premium", "Carrier", "Product", "Policy #", "Status", "Effective", ""].map((label) => (
                <th key={label || "actions"} className={label === "Annual premium" ? "text-right" : undefined}>{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {view.map((deal) => (
              <tr key={deal.id}>
                <td className="whitespace-nowrap text-muted tabular-nums">{deal.soldDate}</td>
                <td className="min-w-[170px]">
                  <p className="font-medium text-ink">{deal.clientName}</p>
                  {deal.phone ? <a className="text-xs text-muted hover:text-teal" href={`tel:${deal.phone}`}>{deal.phone}</a> : null}
                </td>
                <td className="whitespace-nowrap text-right tabular-nums">{hasPremium(deal.annualPremium) ? <span className="font-medium text-ink">{formatPremium(deal.annualPremium)}</span> : <span className="text-xs text-muted">Not set</span>}</td>
                <td className="whitespace-nowrap">{deal.carrier}</td>
                <td className="max-w-[220px] truncate" title={deal.product}>{deal.product}</td>
                <td className="whitespace-nowrap font-mono text-xs text-muted">{deal.policyNumber}</td>
                <td><StatusBadge status={deal.pipeline} /></td>
                <td className="whitespace-nowrap text-muted tabular-nums">{deal.effectiveDate || ""}</td>
                <td>
                  <div className="flex justify-end gap-1.5 whitespace-nowrap">
                    {deal.pipeline !== "Issue Paid" && deal.pipeline !== "Cancelled" && deal.pipeline !== "Surrendered" ? (
                      <button type="button" className="v2-tap rounded-full border border-teal/40 bg-teal/10 px-2.5 py-1 text-xs text-teal transition-colors hover:bg-teal/20" onClick={() => void issuePaid(deal.id)}>✓ Issue paid</button>
                    ) : null}
                    <button type="button" className="v2-tap rounded-full border border-line px-2.5 py-1 text-xs text-muted transition-colors hover:border-teal/40 hover:text-ink" onClick={() => setEditing(deal)}>Edit</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <select className="h-9 rounded-lg border border-line bg-card px-2" value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setPage(1); }}>
          {[25, 50, 100].map((size) => <option key={size} value={size}>{size}</option>)}
        </select>
        <Button type="button" variant="outline" size="sm" onClick={() => setPage(1)}>First</Button>
        <Button type="button" variant="outline" size="sm" onClick={() => setPage((value) => Math.max(1, value - 1))}>Prev</Button>
        <span>Page {page} of {pages}</span>
        <Button type="button" variant="outline" size="sm" onClick={() => setPage((value) => Math.min(pages, value + 1))}>Next</Button>
        <Button type="button" variant="outline" size="sm" onClick={() => setPage(pages)}>Last</Button>
      </div>
      <EditDeal deal={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void load(); refreshAll(); }} />
    </div>
  );
}

function EditDeal({ deal, onClose, onSaved }: { deal: Deal | null; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState<Deal | null>(deal);
  useEffect(() => setForm(deal), [deal]);
  if (!form) return null;
  return (
    <Dialog open={Boolean(deal)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent>
        <DialogTitle>Edit policy</DialogTitle>
        <form className="mt-4 grid gap-3" onSubmit={(event) => {
          event.preventDefault();
          void api(`/api/deals/${form.id}`, { method: "PATCH", body: JSON.stringify(form) }).then(onSaved);
        }}>
          <label className="grid gap-1 text-xs uppercase tracking-wide text-muted">Carrier
            <Input value={form.carrier} onChange={(event) => setForm({ ...form, carrier: event.target.value })} />
          </label>
          <label className="grid gap-1 text-xs uppercase tracking-wide text-muted">Product
            <Input value={form.product} onChange={(event) => setForm({ ...form, product: event.target.value })} />
          </label>
          <label className="grid gap-1 text-xs uppercase tracking-wide text-muted">Annual premium ($)
            <Input inputMode="decimal" placeholder="Premium not set" value={hasPremium(form.annualPremium) ? String(form.annualPremium) : ""} onChange={(event) => {
              const raw = event.target.value;
              setForm({ ...form, annualPremium: raw.trim() === "" ? null : Number(raw) });
            }} />
          </label>
          <select className="h-10 rounded-lg border border-line bg-card px-3" value={form.pipeline} onChange={(event) => setForm({ ...form, pipeline: event.target.value })}>
            {["Underwriting", "Approved", "Issue Paid", "Cancelled", "Surrendered"].map((status) => <option key={status}>{status}</option>)}
          </select>
          <Button type="submit">Save</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Pill({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" onClick={onClick} className={`rounded-full px-3 py-1.5 text-sm ${active ? "bg-teal text-[color:var(--color-on-accent,#0a0a0a)]" : "border border-line bg-card"}`}>{children}</button>;
}

function StatusBadge({ status }: { status: string }) {
  const tone = status === "Underwriting" ? "bg-amber-500/20 text-amber-200" : status === "Approved" ? "bg-purple-400/20 text-purple-200" : status === "Issue Paid" ? "bg-emerald-400/20 text-emerald-200" : "bg-slate-500/30 text-slate-300";
  return <span className={`rounded-full px-2 py-1 text-xs ${tone}`}>{status}</span>;
}
