import { useEffect, useState } from "react";
import { pipelineDispositionOptions } from "../../domain/disposition";
import { Button } from "../components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../components/ui/dialog";
import { ApiError, api } from "../lib/api";
import { money, refreshAll } from "./ui";

type Editor = {
  id: string;
  clientName: string;
  carrier: string;
  product: string;
  annualPremium: number | null;
  soldDate: string;
  draftDate: string;
  pipeline: string;
  issuePaidDate: string;
  totalAp: number;
  policies: { id: string; carrier: string; product: string; policyNumber: string; annualPremium: number; pipeline: string }[];
  notes: { id: string; body: string; createdAt: string }[];
  carriers: { carrier: string; products: string[] }[];
};

export function PolicyEditor({ policyId, onClose }: { policyId: string | null; onClose: () => void }) {
  const [desk, setDesk] = useState<Editor | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [clientName, setClientName] = useState("");
  const [carrier, setCarrier] = useState("");
  const [product, setProduct] = useState("");
  const [premium, setPremium] = useState("");
  const [soldDate, setSoldDate] = useState("");
  const [draftDate, setDraftDate] = useState("");
  const [pipeline, setPipeline] = useState("");
  const [issuePaidDate, setIssuePaidDate] = useState("");
  const [note, setNote] = useState("");
  const [extraCarrier, setExtraCarrier] = useState("");
  const [extraProduct, setExtraProduct] = useState("");
  const [extraPremium, setExtraPremium] = useState("");

  const apply = (result: Editor) => {
    setDesk(result);
    setClientName(result.clientName);
    setCarrier(result.carrier);
    setProduct(result.product);
    setPremium(result.annualPremium == null ? "" : String(result.annualPremium));
    setSoldDate(result.soldDate);
    setDraftDate(result.draftDate);
    setPipeline(result.pipeline);
    setIssuePaidDate(result.issuePaidDate);
  };

  const load = (id: string) => {
    api<Editor>(`/api/deals/${id}/editor`).then(apply).catch((caught) => setError(caught instanceof ApiError ? caught.message : "Could not load this policy."));
  };

  useEffect(() => {
    setDesk(null);
    setError("");
    setNote("");
    setExtraPremium("");
    if (policyId) load(policyId);
  }, [policyId]); // eslint-disable-line react-hooks/exhaustive-deps

  const products = desk?.carriers.find((item) => item.carrier === carrier)?.products ?? [];
  const extraProducts = desk?.carriers.find((item) => item.carrier === extraCarrier)?.products ?? [];

  async function run(action: () => Promise<Editor | void>) {
    setPending(true);
    setError("");
    try {
      const next = await action();
      if (next) apply(next);
      refreshAll();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not save.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={Boolean(policyId)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[92vh] w-[min(560px,calc(100%-1rem))] overflow-y-auto" data-testid="period-policy-editor">
        <DialogTitle>{desk?.clientName ?? "Policy editor"}</DialogTitle>
        <DialogDescription>Edit the client, policy, dates, disposition, added policies, and notes.</DialogDescription>
        {!desk && !error ? <p className="mt-4 text-sm text-muted">Loading...</p> : null}
        {desk ? (
          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <p className="text-sm text-muted">Client AP</p>
              <p className="font-semibold tabular-nums text-[#D4AF37]" data-testid="policy-client-ap">{money(desk.totalAp, true)}</p>
            </div>
            <label className="block text-xs text-muted">Client name
              <input className="v2-field mt-1" value={clientName} onChange={(event) => setClientName(event.target.value)} />
            </label>
            <label className="block text-xs text-muted">Disposition
              <select className="v2-field mt-1" value={pipeline} onChange={(event) => setPipeline(event.target.value)}>
                {pipelineDispositionOptions(desk.pipeline).map((item) => <option key={item}>{item}</option>)}
              </select>
            </label>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="block text-xs text-muted">Carrier
                <select className="v2-field mt-1" value={carrier} onChange={(event) => { setCarrier(event.target.value); setProduct(""); }}>
                  {desk.carriers.map((item) => <option key={item.carrier}>{item.carrier}</option>)}
                </select>
              </label>
              <label className="block text-xs text-muted">Product
                <select className="v2-field mt-1" value={product} onChange={(event) => setProduct(event.target.value)}>
                  <option value="">Choose a product</option>
                  {products.map((item) => <option key={item}>{item}</option>)}
                </select>
              </label>
            </div>
            <label className="block text-xs text-muted">Annual premium
              <input className="v2-field mt-1" inputMode="decimal" value={premium} onChange={(event) => setPremium(event.target.value.replace(/[^0-9.]/g, ""))} />
            </label>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="block text-xs text-muted">Sold date
                <input className="v2-field mt-1" type="date" value={soldDate} onChange={(event) => setSoldDate(event.target.value)} />
              </label>
              <label className="block text-xs text-muted">Draft date
                <input className="v2-field mt-1" type="date" value={draftDate} onChange={(event) => setDraftDate(event.target.value)} />
              </label>
            </div>
            {pipeline === "Issue Paid" ? (
              <label className="block text-xs text-muted">Issue paid date
                <input className="v2-field mt-1" type="date" value={issuePaidDate} onChange={(event) => setIssuePaidDate(event.target.value)} />
              </label>
            ) : null}
            <Button type="button" disabled={pending} data-testid="save-policy" onClick={() => void run(async () => api<Editor>(`/api/deals/${desk.id}/editor`, {
              method: "PATCH",
              body: JSON.stringify({
                clientName,
                carrier,
                product,
                annualPremium: Number(premium),
                soldDate,
                draftDate,
                pipeline,
                issuePaidDate: pipeline === "Issue Paid" ? issuePaidDate : undefined,
              }),
            }))}>Save policy</Button>
            <p className="text-xs text-muted">Cancelled or Surrendered logs a chargeback. Moving the deal off either status reverses that chargeback.</p>

            <div className="rounded-xl border border-line p-3">
              <p className="text-sm font-medium text-ink">Policies for this client</p>
              <ul className="mt-2 space-y-2 text-xs text-muted">
                {desk.policies.map((row) => (
                  <li key={row.id} className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate">{row.carrier} · {row.product} · {row.pipeline}</span>
                    <span className="flex shrink-0 items-center gap-2">
                      <span className="tabular-nums text-ink">{money(row.annualPremium, true)}</span>
                      {desk.policies.length > 1 ? (
                        <button type="button" className="text-danger" disabled={pending} onClick={() => {
                          if (!window.confirm("Remove this policy from the client?")) return;
                          void run(async () => api<Editor>(`/api/deals/${desk.id}/policies/${row.id}`, { method: "DELETE" }));
                        }}>Remove</button>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <select className="v2-field" aria-label="New policy carrier" value={extraCarrier} onChange={(event) => { setExtraCarrier(event.target.value); setExtraProduct(""); }}>
                  <option value="">Carrier</option>
                  {desk.carriers.map((item) => <option key={item.carrier}>{item.carrier}</option>)}
                </select>
                <select className="v2-field" aria-label="New policy product" value={extraProduct} onChange={(event) => setExtraProduct(event.target.value)}>
                  <option value="">Product</option>
                  {extraProducts.map((item) => <option key={item}>{item}</option>)}
                </select>
                <input className="v2-field sm:col-span-2" inputMode="decimal" placeholder="Annual premium" aria-label="New policy annual premium" value={extraPremium} onChange={(event) => setExtraPremium(event.target.value.replace(/[^0-9.]/g, ""))} />
              </div>
              <Button type="button" className="mt-2" variant="outline" disabled={pending} onClick={() => void run(async () => {
                const next = await api<Editor>(`/api/deals/${desk.id}/policies`, { method: "POST", body: JSON.stringify({ carrier: extraCarrier, product: extraProduct, annualPremium: Number(extraPremium) }) });
                setExtraPremium("");
                return next;
              })}>Add policy</Button>
            </div>

            <div>
              <label className="block text-xs text-muted">Note
                <textarea className="v2-field mt-1 min-h-[4.5rem]" value={note} onChange={(event) => setNote(event.target.value)} />
              </label>
              <Button type="button" className="mt-2" disabled={pending || !note.trim()} onClick={() => void run(async () => {
                await api(`/api/deals/${desk.id}/notes`, { method: "POST", body: JSON.stringify({ body: note }) });
                setNote("");
                return api<Editor>(`/api/deals/${desk.id}/editor`);
              })}>Save note</Button>
              <ul className="mt-3 space-y-2">
                {desk.notes.map((item) => (
                  <li key={item.id} className="rounded-lg border border-line/70 px-3 py-2">
                    <p className="text-sm text-ink">{item.body}</p>
                    <p className="mt-1 text-[11px] text-muted">{new Date(item.createdAt).toLocaleString()}</p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : null}
        {error ? <p className="mt-3 text-sm text-danger" role="alert">{error}</p> : null}
      </DialogContent>
    </Dialog>
  );
}
