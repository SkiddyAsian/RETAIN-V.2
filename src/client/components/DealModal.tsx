import { useEffect, useState } from "react";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogTitle } from "./ui/dialog";
import { Input } from "./ui/input";
import { ApiError, api } from "../lib/api";

export function KpiModal({ open, onOpenChange, day, onSaved }: { open: boolean; onOpenChange: (open: boolean) => void; day?: string; onSaved: () => void }) {
  const today = day || new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({ day: today, dials: "0", answers: "0", presentations: "0", appointments: "0", leadSpend: "0", deposits: "0" });
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  useEffect(() => { if (open) setForm((current) => ({ ...current, day: day || current.day || today })); }, [open, day, today]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      await api("/api/kpis", {
        method: "POST",
        body: JSON.stringify({
          day: form.day,
          dials: Number(form.dials),
          answers: Number(form.answers),
          presentations: Number(form.presentations),
          appointments: Number(form.appointments),
          leadSpend: Number(form.leadSpend),
          deposits: Number(form.deposits),
        }),
      });
      onSaved();
      onOpenChange(false);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not save KPIs.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>Daily KPIs</DialogTitle>
        <p className="mt-1 text-sm text-muted">Log your activity for the day. Type 0 if none.</p>
        <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={(event) => void submit(event)}>
          {error ? <p className="sm:col-span-2 text-sm text-danger">{error}</p> : null}
          <Field label="Date"><Input required type="date" value={form.day} onChange={(event) => setForm({ ...form, day: event.target.value })} /></Field>
          <Field label="Outbound dials"><Input inputMode="numeric" value={form.dials} onChange={(event) => setForm({ ...form, dials: event.target.value })} /></Field>
          <Field label="Answers / billable calls"><Input inputMode="numeric" value={form.answers} onChange={(event) => setForm({ ...form, answers: event.target.value })} /></Field>
          <Field label="Full presentations"><Input inputMode="numeric" value={form.presentations} onChange={(event) => setForm({ ...form, presentations: event.target.value })} /></Field>
          <Field label="Appointments booked"><Input inputMode="numeric" value={form.appointments} onChange={(event) => setForm({ ...form, appointments: event.target.value })} /></Field>
          <Field label="Lead spend"><Input inputMode="decimal" value={form.leadSpend} onChange={(event) => setForm({ ...form, leadSpend: event.target.value })} /></Field>
          <Field label="Deposits"><Input inputMode="decimal" value={form.deposits} onChange={(event) => setForm({ ...form, deposits: event.target.value })} /></Field>
          <div className="sm:col-span-2"><Button type="submit" disabled={pending}>{pending ? "Saving..." : "Save KPIs"}</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="grid gap-1 text-sm"><span className="font-medium">{label}</span>{children}</label>;
}
