import { CountText } from "./motion";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { Bot, CalendarClock, MessageSquare, Pencil, Phone, Plus, Search, Trash2 } from "lucide-react";
import { RETENTION_REASONS, RETENTION_STATUSES, heldLabel, isFollowUpDue, monthsFrom, retentionSummary, type RetentionRow, type RetentionStatus } from "../../domain/retention";
import { Button } from "../components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../components/ui/dialog";
import { ApiError, api } from "../lib/api";
import { cn } from "../lib/cn";
import { Card, Empty, PageHead, day, money, refreshAll } from "./ui";

type Draft = {
  clientName: string; phone: string; carrier: string; monthlyPremium: string; totalCoverage: string; heldYears: string; heldMonths: string;
  reason: string; notes: string; generalNotes: string; status: RetentionStatus; followUpOn: string;
};
const blank = (): Draft => ({ clientName: "", phone: "", carrier: "", monthlyPremium: "", totalCoverage: "", heldYears: "", heldMonths: "", reason: "", notes: "", generalNotes: "", status: "New", followUpOn: "" });

const STATUS_TONE: Record<RetentionStatus, string> = {
  New: "border-line text-muted",
  Working: "border-[var(--g2)]/50 bg-[var(--g2)]/10 text-teal",
  "Follow-up due": "border-[#f5a524]/50 bg-[#f5a524]/10 text-[#f5a524]",
  Saved: "border-[#3ddc97]/50 bg-[#3ddc97]/10 text-[#3ddc97]",
  Lost: "border-danger/50 bg-danger/10 text-danger",
};

function toDraft(row: RetentionRow): Draft {
  const years = row.heldMonths == null ? "" : String(Math.floor(row.heldMonths / 12));
  const months = row.heldMonths == null ? "" : String(row.heldMonths % 12);
  return { clientName: row.clientName, phone: row.phone, carrier: row.carrier, monthlyPremium: row.monthlyPremium == null ? "" : String(row.monthlyPremium), totalCoverage: row.totalCoverage == null ? "" : String(row.totalCoverage), heldYears: years, heldMonths: months, reason: row.reason, notes: row.notes, generalNotes: row.generalNotes, status: row.status, followUpOn: row.followUpOn ?? "" };
}

function body(draft: Draft) {
  return { ...draft, heldMonths: monthsFrom(draft.heldYears, draft.heldMonths), followUpOn: draft.followUpOn || null };
}

export function coachLink(row: RetentionRow) {
  const prompt = `Help me keep ${row.clientName}${row.carrier ? ` with ${row.carrier}` : ""}. Reason for the call: ${row.reason || "not logged"}. They have had the policy ${heldLabel(row.heldMonths)}. Draft a short text about their life insurance and what to say on the phone.`;
  return `/coach?q=${encodeURIComponent(prompt)}`;
}

export function RetentionDesk() {
  const [rows, setRows] = useState<RetentionRow[] | null>(null);
  const [today, setToday] = useState("");
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<string>("");
  const [carrier, setCarrier] = useState("");
  const [dueOnly, setDueOnly] = useState(false);
  const [editing, setEditing] = useState<{ id: string | null; draft: Draft } | null>(null);
  const [formError, setFormError] = useState("");
  const [pending, setPending] = useState(false);
  const [confirm, setConfirm] = useState<RetentionRow | null>(null);
  const [carrierNames, setCarrierNames] = useState<string[]>([]);

  const load = () => api<{ today: string; rows: RetentionRow[] }>("/api/v2/retention-desk").then((result) => { setRows(result.rows); setToday(result.today); }).catch(() => setError("Could not load clients."));
  useEffect(() => {
    void load();
    api<{ carriers: { carrier: string }[] }>("/api/v2/carrier-levels").then((result) => setCarrierNames(result.carriers.map((item) => item.carrier))).catch(() => undefined);
  }, []);

  const summary = useMemo(() => retentionSummary(rows ?? [], today), [rows, today]);
  const carriers = useMemo(() => [...new Set((rows ?? []).map((row) => row.carrier).filter(Boolean))].sort(), [rows]);
  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (rows ?? []).filter((row) => {
      if (status && row.status !== status) return false;
      if (carrier && row.carrier !== carrier) return false;
      if (dueOnly && !isFollowUpDue(row, today)) return false;
      if (term && !`${row.clientName} ${row.phone} ${row.carrier} ${row.reason} ${row.notes} ${row.generalNotes}`.toLowerCase().includes(term)) return false;
      return true;
    });
  }, [rows, q, status, carrier, dueOnly, today]);

  async function save() {
    if (!editing) return;
    setPending(true);
    setFormError("");
    try {
      await api(editing.id ? `/api/v2/retention-desk/${editing.id}` : "/api/v2/retention-desk", { method: editing.id ? "PUT" : "POST", body: JSON.stringify(body(editing.draft)) });
      setEditing(null);
      await load();
      refreshAll();
    } catch (caught) {
      setFormError(caught instanceof ApiError ? caught.message : "Could not save.");
    } finally {
      setPending(false);
    }
  }

  async function quickStatus(row: RetentionRow, next: RetentionStatus) {
    await api(`/api/v2/retention-desk/${row.id}`, { method: "PUT", body: JSON.stringify(body({ ...toDraft(row), status: next })) }).catch(() => undefined);
    await load();
    refreshAll();
  }

  async function remove(row: RetentionRow) {
    await api(`/api/v2/retention-desk/${row.id}`, { method: "DELETE" }).catch(() => undefined);
    setConfirm(null);
    await load();
    refreshAll();
  }

  if (error) return <Empty>{error}</Empty>;
  const set = (patch: Partial<Draft>) => editing && setEditing({ ...editing, draft: { ...editing.draft, ...patch } });

  return (
    <div className="space-y-5" data-testid="retention-desk">
      <PageHead
        eyebrow="Retention"
        title={<>Retention <span className="v2-gold-text">desk</span></>}
        right={
          <div className="flex flex-wrap gap-2">
            <Link to="/retention/overview" className="v2-tap inline-flex h-9 items-center rounded-xl border border-line px-3 text-sm text-muted hover:text-ink">Classic overview</Link>
            <Button size="sm" onClick={() => { setFormError(""); setEditing({ id: null, draft: blank() }); }} data-testid="add-client"><Plus className="h-4 w-4" /> Add client</Button>
          </div>
        }
      />

      <section className="v2-statrow v2-rise" data-testid="retention-summary">
        {[
          ["Open clients", String(summary.open), `${summary.total} total`],
          ["Follow-ups due", String(summary.due), summary.due ? "Reach out today" : "All caught up"],
          ["Saved", String(summary.saved), summary.saveRate == null ? "No finished cases yet" : `${summary.saveRate}% save rate`],
          ["Monthly premium at stake", money(summary.monthlyAtStake), "Open clients only"],
        ].map(([label, value, hint]) => (
          <div key={label} className="v2-stat"><p className="v2-stat-label">{label}</p><p className="v2-bignum mt-2"><CountText text={value} /></p><p className="mt-2 text-xs text-muted">{hint}</p></div>
        ))}
      </section>

      <Card className="space-y-3" delay={60}>
        <div className="flex flex-wrap items-center gap-2">
          <label className="v2-search !w-full sm:!w-72"><Search className="h-4 w-4 shrink-0" /><input aria-label="Search clients" placeholder="Search name, phone, carrier, notes" value={q} onChange={(event) => setQ(event.target.value)} /></label>
          <select className="v2-select !py-2 !text-sm" aria-label="Filter by carrier" value={carrier} onChange={(event) => setCarrier(event.target.value)}>
            <option value="">All carriers</option>
            {carriers.map((name) => <option key={name}>{name}</option>)}
          </select>
          <button type="button" aria-pressed={dueOnly} onClick={() => setDueOnly(!dueOnly)} className={cn("v2-tap inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium", dueOnly ? "border-[#f5a524] bg-[#f5a524]/15 text-[#f5a524]" : "border-line text-muted")}><CalendarClock className="h-3.5 w-3.5" /> Due now</button>
          <Link to="/follow-ups" className="ml-auto inline-flex items-center gap-1.5 text-xs text-teal hover:underline"><MessageSquare className="h-3.5 w-3.5" /> Follow-up texts</Link>
        </div>
        <div className="v2-range flex-wrap" role="group" aria-label="Status">
          <button type="button" aria-pressed={status === ""} onClick={() => setStatus("")}>All</button>
          {RETENTION_STATUSES.map((item) => <button key={item} type="button" aria-pressed={status === item} onClick={() => setStatus(status === item ? "" : item)}>{item}</button>)}
        </div>
      </Card>

      {!rows ? <div className="h-48 animate-pulse rounded-3xl border border-line bg-card" /> : null}
      {rows && rows.length === 0 ? <Empty>No clients yet. Tap Add client when someone calls to cancel, surrender, or change a policy.</Empty> : null}
      {rows && rows.length > 0 && shown.length === 0 ? <Empty>No client matches those filters.</Empty> : null}

      <ul className="grid gap-3 lg:grid-cols-2" data-testid="retention-list">
        {shown.map((row, index) => {
          const due = isFollowUpDue(row, today);
          return (
            <li key={row.id} className="v2-card v2-rise p-4" style={{ animationDelay: `${Math.min(index, 8) * 40}ms` }} data-testid="retention-row">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-base font-semibold text-ink">{row.clientName}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-muted">
                    {row.phone ? <a href={`tel:${row.phone}`} className="inline-flex items-center gap-1 text-teal"><Phone className="h-3 w-3" /> {row.phone}</a> : null}
                    <span>{row.carrier || "No carrier"}</span>
                  </p>
                </div>
                <select aria-label={`Status for ${row.clientName}`} value={row.status} onChange={(event) => void quickStatus(row, event.target.value as RetentionStatus)} className={cn("v2-select !py-1 font-semibold", STATUS_TONE[due && row.status !== "Saved" && row.status !== "Lost" ? "Follow-up due" : row.status])}>
                  {RETENTION_STATUSES.map((item) => <option key={item}>{item}</option>)}
                </select>
              </div>
              <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
                <div><dt className="text-muted">Monthly</dt><dd className="mt-0.5 font-semibold text-ink">{row.monthlyPremium == null ? "Not set" : money(row.monthlyPremium, true)}</dd></div>
                <div><dt className="text-muted">Coverage</dt><dd className="mt-0.5 font-semibold text-ink">{row.totalCoverage == null ? "Not set" : money(row.totalCoverage)}</dd></div>
                <div><dt className="text-muted">Had it for</dt><dd className="mt-0.5 font-semibold text-ink">{heldLabel(row.heldMonths)}</dd></div>
              </dl>
              {row.reason ? <p className="mt-3 text-sm text-ink"><span className="text-muted">Reason for calling:</span> {row.reason}</p> : null}
              {row.notes ? <p className="mt-1 text-sm text-muted">{row.notes}</p> : null}
              {row.generalNotes ? <p className="mt-1 rounded-lg bg-white/[0.04] p-2 text-xs text-muted">{row.generalNotes}</p> : null}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <p className={cn("text-xs", due ? "font-semibold text-[#f5a524]" : "text-muted")}>{row.followUpOn ? `${due ? "Follow-up due " : "Follow up "}${day(row.followUpOn, true)}` : "No follow-up set"}</p>
                <div className="flex items-center gap-1">
                  <Link to={coachLink(row)} className="v2-tap inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--g2)]/50 px-2.5 text-xs font-medium text-teal hover:bg-[var(--g2)]/10" data-testid="ask-coach"><Bot className="h-3.5 w-3.5" /> Ask Palace Coach</Link>
                  <button type="button" aria-label={`Edit ${row.clientName}`} className="v2-icon-btn !h-8 !w-8" onClick={() => { setFormError(""); setEditing({ id: row.id, draft: toDraft(row) }); }}><Pencil className="h-3.5 w-3.5" /></button>
                  <button type="button" aria-label={`Delete ${row.clientName}`} className="v2-icon-btn !h-8 !w-8 hover:!text-danger" onClick={() => setConfirm(row)}><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      <Dialog open={Boolean(editing)} onOpenChange={(open) => { if (!open) setEditing(null); }}>
        <DialogContent className="max-h-[92vh] w-[min(640px,calc(100%-1rem))] overflow-y-auto">
          <DialogTitle>{editing?.id ? "Edit client" : "Add client"}</DialogTitle>
          <DialogDescription>Everything from the call in one place.</DialogDescription>
          {editing ? (
            <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); void save(); }}>
              <F label="Client name"><input className="v2-field" required value={editing.draft.clientName} onChange={(event) => set({ clientName: event.target.value })} autoFocus /></F>
              <F label="Phone number"><input className="v2-field" inputMode="tel" value={editing.draft.phone} onChange={(event) => set({ phone: event.target.value })} /></F>
              <F label="Carrier they were with">
                <input className="v2-field" list="retention-carriers" value={editing.draft.carrier} onChange={(event) => set({ carrier: event.target.value })} />
                <datalist id="retention-carriers">{carrierNames.map((name) => <option key={name} value={name} />)}</datalist>
              </F>
              <F label="Monthly premium"><input className="v2-field" inputMode="decimal" value={editing.draft.monthlyPremium} onChange={(event) => set({ monthlyPremium: event.target.value })} placeholder="0" /></F>
              <F label="Total coverage"><input className="v2-field" inputMode="decimal" value={editing.draft.totalCoverage} onChange={(event) => set({ totalCoverage: event.target.value })} placeholder="0" /></F>
              <F label="How long they have had it">
                <div className="grid grid-cols-2 gap-2">
                  <input className="v2-field" inputMode="numeric" aria-label="Years" placeholder="Years" value={editing.draft.heldYears} onChange={(event) => set({ heldYears: event.target.value })} />
                  <input className="v2-field" inputMode="numeric" aria-label="Months" placeholder="Months" value={editing.draft.heldMonths} onChange={(event) => set({ heldMonths: event.target.value })} />
                </div>
              </F>
              <F label="Reason for calling">
                <select className="v2-field" value={editing.draft.reason} onChange={(event) => set({ reason: event.target.value })}>
                  <option value="">Choose a reason</option>
                  {RETENTION_REASONS.map((item) => <option key={item}>{item}</option>)}
                </select>
              </F>
              <F label="Status">
                <select className="v2-field" value={editing.draft.status} onChange={(event) => set({ status: event.target.value as RetentionStatus })}>
                  {RETENTION_STATUSES.map((item) => <option key={item}>{item}</option>)}
                </select>
              </F>
              <F label="Follow up on"><input className="v2-field" type="date" value={editing.draft.followUpOn} onChange={(event) => set({ followUpOn: event.target.value })} /></F>
              <div className="sm:col-span-2"><F label="Call notes"><textarea className="v2-field min-h-[4.5rem]" value={editing.draft.notes} onChange={(event) => set({ notes: event.target.value })} /></F></div>
              <div className="sm:col-span-2"><F label="General notes"><textarea className="v2-field min-h-[4.5rem]" value={editing.draft.generalNotes} onChange={(event) => set({ generalNotes: event.target.value })} /></F></div>
              {formError ? <p className="text-sm text-danger sm:col-span-2" role="alert">{formError}</p> : null}
              <Button type="submit" className="sm:col-span-2" disabled={pending} data-testid="save-client">{pending ? "Saving..." : editing.id ? "Save changes" : "Add client"}</Button>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(confirm)} onOpenChange={(open) => { if (!open) setConfirm(null); }}>
        <DialogContent className="w-[min(420px,calc(100%-1rem))]">
          <DialogTitle>Delete this client?</DialogTitle>
          <DialogDescription>{confirm?.clientName} will be removed from the retention desk. This cannot be undone.</DialogDescription>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Button variant="outline" onClick={() => setConfirm(null)}>Keep</Button>
            <Button onClick={() => confirm && void remove(confirm)} data-testid="confirm-delete">Delete</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function F({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block min-w-0"><span className="mb-1 block text-xs font-medium text-muted">{label}</span>{children}</label>;
}
