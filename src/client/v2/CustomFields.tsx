import { useEffect, useState } from "react";
import { withoutLeadSource } from "../../domain/disposition";
import type { CustomField } from "../../domain/prefs";
import { Button } from "../components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../components/ui/dialog";
import { ApiError, api } from "../lib/api";
import { snapshotLabel, type DealSnapshot } from "./comp";
import { money } from "./ui";

export type { CustomField };

export function useCustomFields(enabled = true) {
  const [fields, setFields] = useState<CustomField[]>([]);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const load = () => api<{ fields: CustomField[] }>("/api/v2/custom-fields").then((result) => !cancelled && setFields(result.fields)).catch(() => undefined);
    void load();
    window.addEventListener("retain:fields", load);
    return () => {
      cancelled = true;
      window.removeEventListener("retain:fields", load);
    };
  }, [enabled]);
  return fields;
}

export function CustomFieldInputs({ fields, values, onChange, idPrefix = "cf" }: { fields: CustomField[]; values: Record<string, string>; onChange: (next: Record<string, string>) => void; idPrefix?: string }) {
  const shown = withoutLeadSource(fields);
  if (!shown.length) return null;
  const set = (id: string, value: string) => onChange({ ...values, [id]: value });
  return (
    <div className="mt-3 grid gap-3 sm:grid-cols-2" data-testid="custom-field-inputs">
      {shown.map((field) => {
        const id = `${idPrefix}-${field.id}`;
        return (
          <div key={field.id} className="min-w-0">
            <label htmlFor={id} className="mb-1 block text-xs font-medium text-muted">
              {field.label} <span className="text-[10px] uppercase tracking-wider opacity-70">{field.entity}</span>
            </label>
            {field.type === "dropdown" ? (
              <select id={id} className="v2-field" value={values[field.id] ?? ""} onChange={(event) => set(field.id, event.target.value)}>
                <option value="">None</option>
                {field.options.map((option) => <option key={option}>{option}</option>)}
              </select>
            ) : (
              <input id={id} className="v2-field" type={field.type === "date" ? "date" : "text"} inputMode={field.type === "number" ? "decimal" : undefined} value={values[field.id] ?? ""} onChange={(event) => set(field.id, event.target.value)} />
            )}
          </div>
        );
      })}
    </div>
  );
}

export async function saveCustomValues(entityId: string, values: Record<string, string>) {
  const entries = Object.entries(values);
  if (!entries.length) return;
  await api(`/api/v2/custom-values/${entityId}`, { method: "PUT", body: JSON.stringify({ values }) });
}

/** "Details" dialog for one deal: shows every custom field and lets the owner edit them. */
export function DealDetailsDialog({ deal, fields, values, editable, onClose, onSaved }: { deal: { id: string; clientName: string; carrier: string; soldDate: string; annualPremium?: number | null; snapshot?: DealSnapshot | null } | null; fields: CustomField[]; values: Record<string, string>; editable: boolean; onClose: () => void; onSaved: (id: string, values: Record<string, string>) => void }) {
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  useEffect(() => {
    setDraft(values);
    setError("");
  }, [deal?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  async function save() {
    if (!deal) return;
    setPending(true);
    try {
      const payload: Record<string, string> = {};
      for (const field of fields) payload[field.id] = draft[field.id] ?? "";
      await saveCustomValues(deal.id, payload);
      onSaved(deal.id, payload);
      onClose();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not save.");
    } finally {
      setPending(false);
    }
  }
  return (
    <Dialog open={Boolean(deal)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="w-[min(520px,calc(100%-1rem))]">
        <DialogTitle>Deal details</DialogTitle>
        <DialogDescription>{deal ? `${deal.clientName} · ${deal.carrier || "No carrier"} · sold ${deal.soldDate}` : ""}</DialogDescription>
        {deal?.snapshot ? <CommissionBlock snap={deal.snapshot} /> : null}
        {withoutLeadSource(fields).length === 0 ? (
          deal?.snapshot ? null : <p className="mt-4 text-sm text-muted">No custom fields yet. Add some in Customize and they show up here.</p>
        ) : editable ? (
          <CustomFieldInputs fields={fields} values={draft} onChange={setDraft} idPrefix="detail" />
        ) : (
          <dl className="mt-4 grid gap-2 text-sm">
            {withoutLeadSource(fields).map((field) => <div key={field.id} className="flex justify-between gap-3 border-b border-line/60 pb-1"><dt className="text-muted">{field.label}</dt><dd className="text-ink">{values[field.id] || "Not set"}</dd></div>)}
          </dl>
        )}
        {error ? <p className="mt-2 text-sm text-danger">{error}</p> : null}
        {editable && withoutLeadSource(fields).length ? <Button className="mt-4 w-full" disabled={pending} onClick={() => void save()}>{pending ? "Saving..." : "Save details"}</Button> : null}
      </DialogContent>
    </Dialog>
  );
}

function termPercent(months: number | null | undefined): number {
  const m = months == null ? 9 : months;
  return Math.round((m / 12) * 1000) / 10;
}

function CommissionBlock({ snap }: { snap: DealSnapshot }) {
  const rows: [string, string][] = [
    ["Comp level when submitted", snapshotLabel(snap)],
    ["Board product", snap.boardProduct ?? "Your own rate"],
    ["Rate on annual premium", snap.rate != null ? `${snap.rate}%` : "No rate"],
    ["Advance term", snap.advanceLabel ?? "9-month advance"],
    [snap.advanceMonths === 0 ? "Advance" : `Advance (${termPercent(snap.advanceMonths)}%)`, snap.advance != null ? money(snap.advance, true) : "Not set"],
    [`Paid as earned (${100 - termPercent(snap.advanceMonths)}%)`, snap.backend != null ? money(snap.backend, true) : "Not set"],
    ["Total expected commission", snap.commission != null ? money(snap.commission, true) : "Not set"],
  ];
  return (
    <div className="mt-4 rounded-xl border border-teal/40 bg-teal/5 p-3" data-testid="deal-commission">
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-teal">Commission, locked when submitted</p>
      <dl className="mt-2 grid gap-1 text-sm">
        {rows.map(([label, value]) => <div key={label} className="flex justify-between gap-3"><dt className="text-muted">{label}</dt><dd className="text-right font-medium text-ink">{value}</dd></div>)}
      </dl>
    </div>
  );
}
