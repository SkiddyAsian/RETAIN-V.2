import { useEffect, useState } from "react";
import { VA_CATEGORIES, VA_PRIORITIES, VA_STATUSES } from "../../domain/va";
import { Notice } from "../components/Shell";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { ApiError, api } from "../lib/api";
import { PageHead } from "./ui";

type VaAccount = { id: string; name: string; email: string; active: boolean; createdAt: string };
type PolicyHit = { id: string; clientName: string; carrier: string; policyNumber: string; phone: string };
type Comment = { id: string; authorName: string; authorRole: string; body: string; createdAt: string };
type Order = {
  id: string;
  policyId: string | null;
  clientName: string;
  carrier: string;
  policyNumber: string;
  phone: string;
  category: string;
  priority: string;
  status: string;
  dueDate: string | null;
  instructions: string;
  assignedVaId: string | null;
  assigneeName: string | null;
  createdAt: string;
  updatedAt: string;
  comments?: Comment[];
};

const emptyForm = {
  category: VA_CATEGORIES[0],
  priority: "Normal",
  dueDate: "",
  instructions: "",
  policyId: "",
  clientName: "",
  carrier: "",
  policyNumber: "",
  phone: "",
  assignedVaId: "",
};

export function VaDeskPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [vas, setVas] = useState<VaAccount[]>([]);
  const [portalUrl, setPortalUrl] = useState("");
  const [status, setStatus] = useState("");
  const [category, setCategory] = useState("");
  const [form, setForm] = useState(emptyForm);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<PolicyHit[]>([]);
  const [vaForm, setVaForm] = useState({ name: "", email: "", password: "" });
  const [createdPassword, setCreatedPassword] = useState("");
  const [selected, setSelected] = useState<Order | null>(null);
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);

  async function loadOrders(nextStatus = status, nextCategory = category) {
    const params = new URLSearchParams();
    if (nextStatus) params.set("status", nextStatus);
    if (nextCategory) params.set("category", nextCategory);
    const result = await api<{ orders: Order[] }>(`/api/va-desk/orders?${params.toString()}`);
    setOrders(result.orders);
  }

  async function loadVas() {
    const result = await api<{ vas: VaAccount[]; portalUrl: string }>("/api/va-desk/vas");
    setVas(result.vas);
    setPortalUrl(result.portalUrl);
  }

  useEffect(() => {
    void Promise.all([loadOrders(), loadVas()]).catch((caught) => setError(message(caught)));
  }, []);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      const params = new URLSearchParams();
      if (query.trim()) params.set("q", query.trim());
      void api<{ policies: PolicyHit[] }>(`/api/va-desk/policies?${params.toString()}`)
        .then((result) => setHits(result.policies))
        .catch(() => setHits([]));
    }, 200);
    return () => window.clearTimeout(handle);
  }, [query]);

  async function createOrder(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    setNotice("");
    try {
      const result = await api<{ order: Order; emailSent: boolean }>("/api/va-desk/orders", {
        method: "POST",
        body: JSON.stringify({ ...form, policyId: form.policyId || null, assignedVaId: form.assignedVaId || null, dueDate: form.dueDate || null }),
      });
      setForm(emptyForm);
      setQuery("");
      setNotice(result.emailSent ? "Work order created and the VA was emailed." : "Work order created.");
      await loadOrders();
      setSelected(result.order);
    } catch (caught) {
      setError(message(caught));
    } finally {
      setPending(false);
    }
  }

  async function createVa(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      const result = await api<{ temporaryPassword: string }>("/api/va-desk/vas", { method: "POST", body: JSON.stringify(vaForm) });
      setCreatedPassword(result.temporaryPassword);
      setVaForm({ name: "", email: "", password: "" });
      await loadVas();
    } catch (caught) {
      setError(message(caught));
    } finally {
      setPending(false);
    }
  }

  async function revoke(id: string) {
    setError("");
    try {
      await api(`/api/va-desk/vas/${id}/revoke`, { method: "POST" });
      await loadVas();
    } catch (caught) {
      setError(message(caught));
    }
  }

  async function openOrder(id: string) {
    setError("");
    try {
      const result = await api<{ order: Order }>(`/api/va-desk/orders/${id}`);
      setSelected(result.order);
    } catch (caught) {
      setError(message(caught));
    }
  }

  async function act(action: "reopen" | "cancel" | "complete") {
    if (!selected) return;
    setPending(true);
    setError("");
    try {
      const result = await api<{ order: Order }>(`/api/va-desk/orders/${selected.id}/status`, {
        method: "POST",
        body: JSON.stringify({ action, comment }),
      });
      setComment("");
      setSelected(result.order);
      await loadOrders();
    } catch (caught) {
      setError(message(caught));
    } finally {
      setPending(false);
    }
  }

  async function sendComment(event: React.FormEvent) {
    event.preventDefault();
    if (!selected) return;
    setPending(true);
    setError("");
    try {
      const result = await api<{ order: Order }>(`/api/va-desk/orders/${selected.id}/comments`, {
        method: "POST",
        body: JSON.stringify({ body: comment }),
      });
      setComment("");
      setSelected(result.order);
    } catch (caught) {
      setError(message(caught));
    } finally {
      setPending(false);
    }
  }

  async function copyPortal() {
    try {
      await navigator.clipboard.writeText(portalUrl);
      setNotice("VA portal link copied.");
    } catch {
      setNotice(portalUrl);
    }
  }

  return (
    <div className="space-y-6 text-[#f5f5f5]">
      <PageHead eyebrow="Premium Palace" title="VA Desk" right={<Button type="button" variant="outline" onClick={() => void copyPortal()}>Copy VA portal link</Button>} />
      {error ? <Notice>{error}</Notice> : null}
      {notice ? <Notice tone="ok">{notice}</Notice> : null}
      <section className="rounded-2xl border border-[#d4af37]/40 bg-[#0a0a0a] p-5">
        <h2 className="font-display text-2xl text-[#d4af37]">New work order</h2>
        <form className="mt-4 grid gap-4 md:grid-cols-2" onSubmit={(event) => void createOrder(event)}>
          <Field label="Category">
            <select className="h-10 rounded-lg border border-[#d4af37]/40 bg-[#141414] px-3" value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value as typeof form.category })}>
              {VA_CATEGORIES.map((item) => <option key={item}>{item}</option>)}
            </select>
          </Field>
          <Field label="Priority">
            <select className="h-10 rounded-lg border border-[#d4af37]/40 bg-[#141414] px-3" value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })}>
              {VA_PRIORITIES.map((item) => <option key={item}>{item}</option>)}
            </select>
          </Field>
          <Field label="Linked policy">
            <Input value={query} placeholder="Search client, carrier, or policy #" onChange={(event) => setQuery(event.target.value)} />
            {hits.length ? (
              <ul className="mt-2 max-h-40 overflow-auto rounded-lg border border-[#d4af37]/30">
                {hits.map((hit) => (
                  <li key={hit.id}>
                    <button type="button" className="block w-full px-3 py-2 text-left text-sm hover:bg-[#d4af37]/10" onClick={() => {
                      setForm({ ...form, policyId: hit.id, clientName: hit.clientName, carrier: hit.carrier, policyNumber: hit.policyNumber, phone: hit.phone });
                      setQuery(`${hit.clientName} · ${hit.policyNumber}`);
                      setHits([]);
                    }}>
                      {hit.clientName} · {hit.carrier} · {hit.policyNumber}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </Field>
          <Field label="Due date">
            <Input type="date" value={form.dueDate} onChange={(event) => setForm({ ...form, dueDate: event.target.value })} />
          </Field>
          <Field label="Client name">
            <Input value={form.clientName} onChange={(event) => setForm({ ...form, policyId: "", clientName: event.target.value })} required={!form.policyId} />
          </Field>
          <Field label="Phone">
            <Input value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} />
          </Field>
          <Field label="Carrier">
            <Input value={form.carrier} onChange={(event) => setForm({ ...form, carrier: event.target.value })} />
          </Field>
          <Field label="Policy number">
            <Input value={form.policyNumber} onChange={(event) => setForm({ ...form, policyNumber: event.target.value })} />
          </Field>
          <Field label="Assigned VA">
            <select className="h-10 rounded-lg border border-[#d4af37]/40 bg-[#141414] px-3" value={form.assignedVaId} onChange={(event) => setForm({ ...form, assignedVaId: event.target.value })}>
              <option value="">Unassigned</option>
              {vas.filter((va) => va.active).map((va) => <option key={va.id} value={va.id}>{va.name}</option>)}
            </select>
          </Field>
          <div className="md:col-span-2">
            <Field label="Instructions / details">
              <textarea className="min-h-28 rounded-lg border border-[#d4af37]/40 bg-[#141414] px-3 py-2" value={form.instructions} onChange={(event) => setForm({ ...form, instructions: event.target.value })} required />
            </Field>
          </div>
          <div>
            <Button type="submit" disabled={pending}>Create work order</Button>
          </div>
        </form>
      </section>

      <section className="rounded-2xl border border-[#d4af37]/40 bg-[#0a0a0a] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-2xl text-[#d4af37]">Manage VAs</h2>
          <p className="text-sm text-[#c8c2b4]">{portalUrl}</p>
        </div>
        <form className="mt-4 grid gap-3 md:grid-cols-4" onSubmit={(event) => void createVa(event)}>
          <Input placeholder="Name" value={vaForm.name} onChange={(event) => setVaForm({ ...vaForm, name: event.target.value })} required />
          <Input type="email" placeholder="Email" value={vaForm.email} onChange={(event) => setVaForm({ ...vaForm, email: event.target.value })} required />
          <Input type="text" placeholder="Temporary password" minLength={10} value={vaForm.password} onChange={(event) => setVaForm({ ...vaForm, password: event.target.value })} required />
          <Button type="submit" disabled={pending}>Add VA</Button>
        </form>
        {createdPassword ? <p className="mt-3 text-sm">Temporary password, shown once: {createdPassword}</p> : null}
        <ul className="mt-4 space-y-2">
          {vas.length === 0 ? <li className="text-sm text-[#c8c2b4]">No virtual assistants yet.</li> : vas.map((va) => (
            <li key={va.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#d4af37]/20 px-3 py-2 text-sm">
              <span>{va.name} · {va.email} · {va.active ? "Active" : "Revoked"}</span>
              {va.active ? <Button type="button" variant="outline" onClick={() => void revoke(va.id)}>Revoke</Button> : null}
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-2xl border border-[#d4af37]/40 bg-[#0a0a0a] p-5">
        <h2 className="font-display text-2xl text-[#d4af37]">Queue</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          <Filter label="All statuses" active={status === ""} onClick={() => { setStatus(""); void loadOrders("", category); }} />
          {VA_STATUSES.map((item) => <Filter key={item} label={item} active={status === item} onClick={() => { setStatus(item); void loadOrders(item, category); }} />)}
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          <Filter label="All categories" active={category === ""} onClick={() => { setCategory(""); void loadOrders(status, ""); }} />
          {VA_CATEGORIES.map((item) => <Filter key={item} label={item} active={category === item} onClick={() => { setCategory(item); void loadOrders(status, item); }} />)}
        </div>
        <ul className="mt-4 space-y-2">
          {orders.length === 0 ? <li className="text-sm text-[#c8c2b4]">No work orders in this view.</li> : orders.map((order) => (
            <li key={order.id}>
              <button type="button" className="grid w-full gap-1 rounded-xl border border-[#d4af37]/20 px-3 py-3 text-left hover:border-[#d4af37]" onClick={() => void openOrder(order.id)}>
                <span className="text-[#d4af37]">{order.priority} · {order.category}</span>
                <span>{order.clientName || "No client"} · {order.status}</span>
                <span className="text-sm text-[#c8c2b4]">{order.assigneeName || "Unassigned"}{order.dueDate ? ` · Due ${order.dueDate}` : ""}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      {selected ? (
        <aside className="rounded-2xl border border-[#d4af37] bg-[#141414] p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs uppercase tracking-[0.16em] text-[#d4af37]">{selected.status}</p>
              <h2 className="font-display text-3xl">{selected.category}</h2>
              <p className="mt-1 text-sm text-[#c8c2b4]">{selected.clientName} · {selected.carrier} · {selected.policyNumber} · {selected.phone}</p>
            </div>
            <Button type="button" variant="ghost" onClick={() => setSelected(null)}>Close</Button>
          </div>
          <p className="mt-4 whitespace-pre-wrap">{selected.instructions}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={pending} onClick={() => void act("reopen")}>Reopen</Button>
            <Button type="button" variant="outline" disabled={pending} onClick={() => void act("complete")}>Complete</Button>
            <Button type="button" variant="danger" disabled={pending} onClick={() => void act("cancel")}>Cancel</Button>
          </div>
          <ul className="mt-4 space-y-2">
            {(selected.comments ?? []).map((item) => (
              <li key={item.id} className="rounded-xl border border-[#d4af37]/20 px-3 py-2 text-sm">
                <p className="text-[#d4af37]">{item.authorName} · {item.authorRole === "va" ? "VA" : "Agent"}</p>
                <p className="whitespace-pre-wrap">{item.body}</p>
              </li>
            ))}
          </ul>
          <form className="mt-3 grid gap-2" onSubmit={(event) => void sendComment(event)}>
            <textarea className="min-h-20 rounded-lg border border-[#d4af37]/40 bg-[#0a0a0a] px-3 py-2" placeholder="Reply to the VA" value={comment} onChange={(event) => setComment(event.target.value)} />
            <Button type="submit" disabled={pending}>Send comment</Button>
          </form>
        </aside>
      ) : null}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5 text-sm">
      <Label>{label}</Label>
      {children}
    </div>
  );
}

function Filter({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button type="button" className={`rounded-full px-3 py-1 text-xs ${active ? "bg-[#d4af37] text-[#0a0a0a]" : "border border-[#d4af37]/40 text-[#f5f5f5]"}`} onClick={onClick}>
      {label}
    </button>
  );
}

function message(caught: unknown): string {
  return caught instanceof ApiError ? caught.message : "Something went wrong.";
}
