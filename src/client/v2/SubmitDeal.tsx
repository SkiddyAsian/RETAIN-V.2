import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { ArrowRight, CalendarClock, Check, Crown, Flame, Sparkles, Trophy } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../components/ui/dialog";
import { Input } from "../components/ui/input";
import { Button } from "../components/ui/button";
import { ApiError, api } from "../lib/api";
import { cn } from "../lib/cn";
import type { Celebration, Projection } from "./types";
import { Confetti, Pill, day, money, refreshAll } from "./ui";
import { CustomFieldInputs, saveCustomValues, useCustomFields } from "./CustomFields";
import { CompPicker } from "./comp";

type Catalog = { carriers: { carrier: string; products: string[] }[] };

function localToday() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

const blank = () => ({
  clientName: "",
  phone: "",
  annualPremium: "",
  policyNumber: "",
  carrier: "",
  product: "",
  soldDate: localToday(),
  effectiveDate: localToday(),
  needsCancel: false,
  pipeline: "Underwriting" as "Underwriting" | "Approved",
});

export function SubmitDealSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const navigate = useNavigate();
  const [catalog, setCatalog] = useState<Catalog>({ carriers: [] });
  const [form, setForm] = useState(blank);
  const [projection, setProjection] = useState<Projection | null>(null);
  const [rateDraft, setRateDraft] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState<Celebration | null>(null);
  const [rateNonce, setRateNonce] = useState(0);
  const timer = useRef<number | undefined>(undefined);
  const fields = useCustomFields(open);
  const [custom, setCustom] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    api<Catalog>("/api/catalog").then(setCatalog).catch(() => setCatalog({ carriers: [] }));
  }, [open]);

  useEffect(() => {
    if (!open || !form.carrier) {
      setProjection(null);
      return;
    }
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      api<{ projection: Projection }>("/api/v2/projection", {
        method: "POST",
        body: JSON.stringify({ carrier: form.carrier, product: form.product, annualPremium: form.annualPremium, soldDate: form.soldDate, effectiveDate: form.effectiveDate }),
      })
        .then((result) => setProjection(result.projection))
        .catch(() => setProjection(null));
    }, 250);
    return () => window.clearTimeout(timer.current);
  }, [open, form.carrier, form.product, form.annualPremium, form.soldDate, form.effectiveDate, rateNonce]);

  useEffect(() => {
    if (!open) return;
    const bump = () => setRateNonce((value) => value + 1);
    window.addEventListener("retain:refresh", bump);
    return () => window.removeEventListener("retain:refresh", bump);
  }, [open]);

  const products = catalog.carriers.find((item) => item.carrier === form.carrier)?.products ?? [];

  function close(next: boolean) {
    onOpenChange(next);
    if (!next) {
      window.setTimeout(() => {
        setDone(null);
        setForm(blank());
        setCustom({});
        setProjection(null);
        setError("");
      }, 200);
    }
  }

  async function saveRate() {
    const rate = Number(rateDraft);
    if (!form.carrier || !Number.isFinite(rate) || rate <= 0) return;
    try {
      await api("/api/v2/rates", { method: "POST", body: JSON.stringify({ carrier: form.carrier, rate }) });
      setRateDraft("");
      setRateNonce((value) => value + 1);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not save the rate.");
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      const result = await api<{ deal: { id: string } | null; celebration: Celebration | null }>("/api/deals", {
        method: "POST",
        body: JSON.stringify({ ...form, annualPremium: Number(form.annualPremium) }),
      });
      if (result.deal?.id && fields.length) {
        const filled = Object.fromEntries(Object.entries(custom).filter(([, value]) => value.trim() !== ""));
        await saveCustomValues(result.deal.id, filled).catch(() => setError("Deal saved. A custom field value could not be saved; open Details on the Production page to fix it."));
      }
      setDone(result.celebration ?? { projection: null, xpGained: 0, level: { level: 1, rank: "Rookie", xp: 0, floor: 0, next: 500, progress: 0 }, leveledUp: false, newBadges: [], streak: { current: 0, best: 0, activeToday: true }, monthPremium: 0 });
      refreshAll();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not save the deal.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="w-[min(640px,calc(100%-1rem))] border-teal/30 p-0 sm:p-0">
        {done ? (
          <Celebrate result={done} onAgain={() => { setDone(null); setForm(blank()); setCustom({}); }} onPayouts={() => { close(false); navigate("/payouts"); }} />
        ) : (
          <form onSubmit={(event) => void submit(event)} className="p-5 sm:p-6">
            <DialogTitle className="flex items-center gap-2"><Sparkles className="h-5 w-5 text-teal" /> Submit Deal</DialogTitle>
            <DialogDescription>Thirty seconds. Your projected pay updates as you type.</DialogDescription>
            <div className="mt-5 rounded-2xl border border-teal/30 bg-teal/5 p-4">
              <label className="text-[11px] font-semibold uppercase tracking-[0.2em] text-teal" htmlFor="deal-ap">Annual premium</label>
              <div className="mt-1 flex items-center gap-1">
                <span className="font-display text-3xl text-teal">$</span>
                <input
                  id="deal-ap"
                  required
                  inputMode="decimal"
                  placeholder="0"
                  value={form.annualPremium}
                  onChange={(event) => setForm({ ...form, annualPremium: event.target.value.replace(/[^0-9.]/g, "") })}
                  className="w-full bg-transparent font-display text-ink outline-none placeholder:text-muted/50"
                  style={{ fontSize: "2.25rem", lineHeight: 1.1 }}
                />
              </div>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <Field label="Client name"><Input required value={form.clientName} onChange={(event) => setForm({ ...form, clientName: event.target.value })} placeholder="First and last" /></Field>
              <Field label="Client phone"><Input required inputMode="tel" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></Field>
              <Field label="Carrier">
                <Select value={form.carrier} onChange={(value) => setForm({ ...form, carrier: value, product: "" })}>
                  <option value="">Choose a carrier</option>
                  {catalog.carriers.map((item) => <option key={item.carrier}>{item.carrier}</option>)}
                </Select>
              </Field>
              <Field label="Product">
                <Select value={form.product} disabled={!form.carrier} onChange={(value) => setForm({ ...form, product: value })}>
                  <option value="">{form.carrier ? "Choose a product" : "Pick a carrier first"}</option>
                  {products.map((product) => <option key={product}>{product}</option>)}
                </Select>
              </Field>
              <Field label="Policy number"><Input required value={form.policyNumber} onChange={(event) => setForm({ ...form, policyNumber: event.target.value })} /></Field>
              <div className="grid min-w-0 grid-cols-2 gap-2">
                <Field label="Sold"><Input required type="date" className="min-w-0 px-2" value={form.soldDate} onChange={(event) => setForm({ ...form, soldDate: event.target.value })} /></Field>
                <Field label="Effective"><Input required type="date" className="min-w-0 px-2" value={form.effectiveDate} onChange={(event) => setForm({ ...form, effectiveDate: event.target.value })} /></Field>
              </div>
            </div>
            <CustomFieldInputs fields={fields} values={custom} onChange={setCustom} idPrefix="deal" />
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {(["Underwriting", "Approved"] as const).map((status) => (
                <button key={status} type="button" onClick={() => setForm({ ...form, pipeline: status })} className={cn("v2-tap rounded-full border px-3 py-1.5 text-xs font-medium", form.pipeline === status ? "border-teal bg-teal text-[color:var(--color-on-accent,#0a0a0a)]" : "border-line text-muted")}>
                  {status}
                </button>
              ))}
              <button type="button" onClick={() => setForm({ ...form, needsCancel: !form.needsCancel })} className={cn("v2-tap rounded-full border px-3 py-1.5 text-xs font-medium", form.needsCancel ? "border-teal bg-teal/15 text-teal" : "border-line text-muted")}>
                {form.needsCancel ? <Check className="mr-1 inline h-3 w-3" /> : null}Replacing an old policy
              </button>
            </div>
            <ProjectionCard projection={projection} carrier={form.carrier} rateDraft={rateDraft} setRateDraft={setRateDraft} saveRate={() => void saveRate()} />
            {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}
            <Button type="submit" size="lg" disabled={pending} className="v2-tap mt-4 w-full text-base font-semibold">
              {pending ? "Submitting..." : "Submit Deal"} <ArrowRight className="h-4 w-4" />
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function earnedRange(months: number): string {
  if (months >= 12) return "nothing left after the advance";
  if (months <= 0) return "monthly, months 1 to 12";
  return `months ${months + 1} to 12`;
}

function ProjectionCard({ projection, carrier, rateDraft, setRateDraft, saveRate }: { projection: Projection | null; carrier: string; rateDraft: string; setRateDraft: (value: string) => void; saveRate: () => void }) {
  if (!carrier) return <p className="mt-4 rounded-xl border border-dashed border-line p-3 text-xs text-muted">Pick a carrier to see what this deal pays you.</p>;
  if (!projection) return null;
  if (!projection.ready) {
    return (
      <div className="mt-4 rounded-xl border border-line p-3 text-sm">
        <p className="text-muted">{projection.message}</p>
        <div className="mt-2 flex flex-wrap items-center gap-2"><span className="text-xs text-muted">Comp level</span><CompPicker compact testId="deal-comp-picker" /></div>
        {projection.reason === "no_rate" ? (
          <div className="mt-2 flex items-center gap-2">
            <Input aria-label="Commission rate percent" className="h-9 w-28" inputMode="decimal" placeholder="Rate %" value={rateDraft} onChange={(event) => setRateDraft(event.target.value)} />
            <span className="text-xs text-muted">% of AP for {carrier}</span>
            <Button type="button" size="sm" variant="outline" onClick={saveRate}>Save rate</Button>
          </div>
        ) : null}
      </div>
    );
  }
  return (
    <div className="v2-pop mt-4 rounded-2xl border border-teal/40 bg-gradient-to-br from-teal/15 via-transparent to-transparent p-4" data-testid="projection">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-teal">Projected commission</p>
          <p className="v2-gold-text font-display text-3xl">{money(projection.commission, true)}</p>
        </div>
        {projection.rateExample ? <Pill tone="muted">Example rate</Pill> : null}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2" data-testid="projection-comp">
        <span className="text-xs text-muted">Comp level</span>
        <CompPicker compact testId="deal-comp-picker" />
        {projection.thrive ? <span className="text-xs text-muted">{projection.thrive.percent != null ? `${projection.thrive.percent}% of AP` : ""}{projection.thrive.boardProduct ? ` · ${projection.thrive.boardProduct}` : ""}</span> : null}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2" data-testid="projection-term">
        <span className="inline-flex items-center rounded-full border border-teal/40 bg-teal/10 px-2.5 py-0.5 text-xs font-semibold text-teal">{projection.thrive?.advanceLabel ?? projection.advanceLabel ?? "9-month advance"}</span>
        <span className="text-[11px] text-muted">{projection.thrive?.advanceDetail ?? ""}{projection.thrive?.advanceSource === "carrier" ? " · your setting for this carrier" : " · Thrive standard, change it under Carriers"}</span>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 text-sm">
        <div className="rounded-xl bg-paper/50 p-2">
          <p className="text-[11px] uppercase tracking-wider text-muted">Advance {projection.advancePercent}%</p>
          <p className="font-semibold" data-testid="proj-advance">{money(projection.advance, true)}</p>
          <p className="text-[11px] text-muted">around {day(projection.advanceDate, true)}</p>
        </div>
        <div className="rounded-xl bg-paper/50 p-2">
          <p className="text-[11px] uppercase tracking-wider text-muted">Back ends {Math.round((100 - projection.advancePercent) * 100) / 100}%</p>
          <p className="font-semibold" data-testid="proj-remaining">{money(projection.backend, true)}</p>
          <p className="text-[11px] text-muted">{earnedRange(projection.advanceMonths ?? 9)}</p>
        </div>
        <div className="rounded-xl bg-paper/50 p-2">
          <p className="text-[11px] uppercase tracking-wider text-muted">Total</p>
          <p className="font-semibold text-teal" data-testid="proj-total">{money(projection.commission, true)}</p>
          <p className="text-[11px] text-muted">locks at submit</p>
        </div>
      </div>
      <p className="mt-2 text-[11px] text-muted">{projection.thrive ? `AP x ${projection.productRate}% (${projection.thrive.compLabel} rate)` : `AP x ${projection.productRate}%`}. The comp level is saved on this deal when you submit, so changing it later never moves this commission. Issue projected {day(projection.issueDate)}.</p>
    </div>
  );
}

function Celebrate({ result, onAgain, onPayouts }: { result: Celebration; onAgain: () => void; onPayouts: () => void }) {
  const projection = result.projection;
  const advance = projection && projection.ready ? projection.lines.find((line) => line.kind === "advance") : null;
  return (
    <div className="relative overflow-hidden p-6 text-center sm:p-8" data-testid="celebration">
      <Confetti />
      <div className="v2-pop mx-auto grid h-16 w-16 place-items-center rounded-full bg-teal text-[color:var(--color-on-accent,#0a0a0a)] shadow-[0_0_40px_var(--g2)]">
        <Trophy className="h-8 w-8" />
      </div>
      <DialogTitle className="mt-4 text-3xl">Deal submitted</DialogTitle>
      {projection && projection.ready ? (
        <DialogDescription className="mx-auto mt-3 max-w-md text-base text-ink">
          You're projected to earn <span className="v2-gold-text font-semibold">{money(projection.commission, true)}</span>
          {advance ? <>, <span className="font-semibold text-teal">{money(advance.amount, true)}</span> advance expected around <span className="font-semibold">{day(advance.expectedDate, true)}</span></> : null}.
        </DialogDescription>
      ) : (
        <DialogDescription className="mx-auto mt-3 max-w-md">{projection && !projection.ready ? projection.message : "Add your commission rate to see projected pay."}</DialogDescription>
      )}
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <Pill className="px-3 py-1 text-sm"><Sparkles className="h-3.5 w-3.5" /> +{result.xpGained} XP</Pill>
        <Pill className="px-3 py-1 text-sm"><Crown className="h-3.5 w-3.5" /> Level {result.level.level} {result.level.rank}</Pill>
        <Pill className="px-3 py-1 text-sm"><Flame className="h-3.5 w-3.5" /> {result.streak.current} day streak</Pill>
      </div>
      {result.leveledUp ? <p className="v2-pop mt-4 font-display text-2xl text-teal">Level up!</p> : null}
      {result.newBadges.length ? (
        <div className="mt-4">
          <p className="text-[11px] uppercase tracking-[0.2em] text-muted">New badge</p>
          <div className="mt-2 flex flex-wrap justify-center gap-2">
            {result.newBadges.map((badge) => <Pill key={badge.id} className="px-3 py-1 text-sm">{badge.name}</Pill>)}
          </div>
        </div>
      ) : null}
      <p className="mt-4 text-sm text-muted">Month to date: {money(result.monthPremium)} AP</p>
      <div className="mt-6 grid gap-2 sm:grid-cols-2">
        <Button type="button" variant="outline" onClick={onPayouts}><CalendarClock className="h-4 w-4" /> Payout calendar</Button>
        <Button type="button" onClick={onAgain}>Submit another</Button>
      </div>
    </div>
  );
}

export function QuickLogSheet({ open, onOpenChange, start }: { open: boolean; onOpenChange: (open: boolean) => void; start: { dials: number; answers: number; presentations: number; appointments: number; leadSpend: number; deposits: number } | null }) {
  const [values, setValues] = useState(start ?? { dials: 0, answers: 0, presentations: 0, appointments: 0, leadSpend: 0, deposits: 0 });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (open && start) setValues(start);
  }, [open, start]);
  const rows: { key: keyof typeof values; label: string; steps: number[] }[] = [
    { key: "dials", label: "Dials", steps: [1, 10] },
    { key: "answers", label: "Contacts", steps: [1, 5] },
    { key: "appointments", label: "Appointments", steps: [1] },
    { key: "presentations", label: "Presentations", steps: [1] },
    { key: "leadSpend", label: "Lead spend $", steps: [10, 50] },
  ];
  async function save() {
    setPending(true);
    setError("");
    try {
      await api("/api/kpis", { method: "POST", body: JSON.stringify({ day: localToday(), ...values }) });
      refreshAll();
      onOpenChange(false);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not save.");
    } finally {
      setPending(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[min(480px,calc(100%-1rem))]">
        <DialogTitle>Log today</DialogTitle>
        <DialogDescription>Tap to add. Every activity earns XP and keeps your streak alive.</DialogDescription>
        <div className="mt-4 grid gap-2">
          {rows.map((row) => (
            <div key={row.key} className="flex items-center justify-between gap-2 rounded-xl border border-line p-2 pl-3">
              <span className="text-sm font-medium">{row.label}</span>
              <div className="flex items-center gap-1">
                <button type="button" aria-label={`Less ${row.label}`} className="v2-tap h-9 w-9 rounded-lg border border-line text-muted" onClick={() => setValues({ ...values, [row.key]: Math.max(0, values[row.key] - row.steps[0]) })}>-</button>
                <input aria-label={row.label} inputMode="numeric" className="h-9 w-16 rounded-lg border border-line bg-card text-center text-base font-semibold" value={values[row.key]} onChange={(event) => setValues({ ...values, [row.key]: Number(event.target.value.replace(/[^0-9.]/g, "")) || 0 })} />
                {row.steps.map((step) => (
                  <button key={step} type="button" className="v2-tap h-9 min-w-9 rounded-lg bg-teal/15 px-2 text-sm font-semibold text-teal" onClick={() => setValues({ ...values, [row.key]: values[row.key] + step })}>+{step}</button>
                ))}
              </div>
            </div>
          ))}
        </div>
        {error ? <p className="mt-2 text-sm text-danger">{error}</p> : null}
        <Button className="mt-4 w-full" size="lg" disabled={pending} onClick={() => void save()}>{pending ? "Saving..." : "Save today"}</Button>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="grid min-w-0 gap-1 text-sm"><span className="text-xs font-medium text-muted">{label}</span>{children}</label>;
}

function Select({ value, onChange, disabled, children }: { value: string; onChange: (value: string) => void; disabled?: boolean; children: React.ReactNode }) {
  return <select className="h-10 rounded-lg border border-line bg-card px-3 text-sm text-ink disabled:opacity-50" value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)}>{children}</select>;
}
