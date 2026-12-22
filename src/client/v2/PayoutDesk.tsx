import { useEffect, useState } from "react";
import { Button } from "../components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../components/ui/dialog";
import { ApiError, api } from "../lib/api";
import { money, refreshAll } from "./ui";

const DISPOSITIONS = ["Expected", "Late", "Paid", "Charged back"] as const;

type Desk = {
  payoutId: string;
  clientName: string;
  carrier: string;
  product: string;
  disposition: string;
  totalAp: number;
  policies: { id: string; carrier: string; product: string; policyNumber: string; annualPremium: number; pipeline: string }[];
  notes: { id: string; body: string; createdAt: string }[];
  carriers: { carrier: string; products: string[] }[];
};

export function PayoutDesk({ payoutId, onClose }: { payoutId: string | null; onClose: () => void }) {
  const [desk, setDesk] = useState<Desk | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [carrier, setCarrier] = useState("");
  const [product, setProduct] = useState("");
  const [extraCarrier, setExtraCarrier] = useState("");
  const [extraProduct, setExtraProduct] = useState("");
  const [extraPremium, setExtraPremium] = useState("");
  const [pending, setPending] = useState(false);

  const load = () => {
    if (!payoutId) return;
    api<Desk>(`/api/v2/payouts/${payoutId}/desk`).then((result) => {
      setDesk(result);
      setCarrier(result.carrier);
      setProduct(result.product);
      setError("");
    }).catch(() => setError("Could not load this client."));
  };

  useEffect(() => {
    setDesk(null);
    setNote("");
    setExtraPremium("");
    if (payoutId) load();
  }, [payoutId]); // eslint-disable-line react-hooks/exhaustive-deps

  const products = desk?.carriers.find((item) => item.carrier === carrier)?.products ?? [];
  const extraProducts = desk?.carriers.find((item) => item.carrier === extraCarrier)?.products ?? [];

  async function run(action: () => Promise<void>) {
    setPending(true);
    setError("");
    try {
      await action();
      load();
      refreshAll();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not save.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={Boolean(payoutId)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[92vh] w-[min(560px,calc(100%-1rem))] overflow-y-auto" data-testid="payout-desk">
        <DialogTitle>{desk?.clientName ?? "Client disposition"}</DialogTitle>
        <DialogDescription>Notes, carrier, added policies, and whether this payout was paid or charged back.</DialogDescription>
        {!desk && !error ? <p className="mt-4 text-sm text-muted">Loading...</p> : null}
        {desk ? (
          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <p className="text-sm text-muted">Total AP</p>
              <p className="font-semibold tabular-nums text-[#D4AF37]" data-testid="payout-total-ap">{money(desk.totalAp, true)}</p>
            </div>
            <label className="block text-xs text-muted">Disposition
              <select className="v2-field mt-1" value={desk.disposition} disabled={pending} onChange={(event) => void run(async () => { await api(`/api/v2/payouts/${desk.payoutId}/desk`, { method: "PATCH", body: JSON.stringify({ disposition: event.target.value }) }); })}>
                {DISPOSITIONS.map((item) => <option key={item}>{item}</option>)}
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
            <Button type="button" variant="outline" disabled={pending || !carrier} onClick={() => void run(async () => { await api(`/api/v2/payouts/${desk.payoutId}/desk`, { method: "PATCH", body: JSON.stringify({ carrier, product }) }); })}>Save carrier</Button>
            <div className="rounded-xl border border-line p-3">
              <p className="text-sm font-medium text-ink">Policies</p>
              <ul className="mt-2 space-y-1 text-xs text-muted">
                {desk.policies.map((row) => (
                  <li key={row.id} className="flex justify-between gap-2"><span className="min-w-0 truncate">{row.carrier} · {row.product}</span><span className="shrink-0 tabular-nums text-ink">{money(row.annualPremium, true)}</span></li>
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
                await api(`/api/v2/payouts/${desk.payoutId}/policies`, { method: "POST", body: JSON.stringify({ carrier: extraCarrier, product: extraProduct, annualPremium: Number(extraPremium) }) });
                setExtraPremium("");
              })}>Add policy</Button>
            </div>
            <div>
              <label className="block text-xs text-muted">Note
                <textarea className="v2-field mt-1 min-h-[4.5rem]" value={note} onChange={(event) => setNote(event.target.value)} />
              </label>
              <Button type="button" className="mt-2" disabled={pending || !note.trim()} onClick={() => void run(async () => {
                await api(`/api/v2/payouts/${desk.payoutId}/notes`, { method: "POST", body: JSON.stringify({ body: note }) });
                setNote("");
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
