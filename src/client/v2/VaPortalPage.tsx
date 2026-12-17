import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router";
import { VA_CATEGORIES, VA_STATUSES } from "../../domain/va";
import { useAuth } from "../auth";
import { FullPage, Notice } from "../components/Shell";
import { Button } from "../components/ui/button";
import { api, ApiError } from "../lib/api";

type Comment = { id: string; authorName: string; authorRole: string; body: string; createdAt: string };
type Order = {
  id: string;
  clientName: string;
  carrier: string;
  policyNumber: string;
  phone: string;
  category: string;
  priority: string;
  status: string;
  dueDate: string | null;
  instructions: string;
  assigneeName: string | null;
  comments?: Comment[];
};
type Summary = { open: number; inProgress: number; waiting: number; completed: number };

export function VaPortalPage() {
  const { agent, va, loading } = useAuth();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [status, setStatus] = useState("");
  const [category, setCategory] = useState("");
  const [selected, setSelected] = useState<Order | null>(null);
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function load(nextStatus = status, nextCategory = category) {
    const params = new URLSearchParams();
    if (nextStatus) params.set("status", nextStatus);
    if (nextCategory) params.set("category", nextCategory);
    const [board, queue] = await Promise.all([
      api<{ summary: Summary }>("/api/va/summary"),
      api<{ orders: Order[] }>(`/api/va/orders?${params.toString()}`),
    ]);
    setSummary(board.summary);
    setOrders(queue.orders);
  }

  useEffect(() => {
    if (!va) return;
    void load().catch((caught) => setError(caught instanceof ApiError ? caught.message : "Could not open the portal."));
  }, [va?.id]);

  if (loading) return <FullPage label="Opening..." />;
  if (agent && !va) return <Navigate to="/va-desk" replace />;
  if (!va) return <Navigate to="/login" replace />;

  async function openOrder(id: string) {
    const result = await api<{ order: Order }>(`/api/va/orders/${id}`);
    setSelected(result.order);
  }

  async function act(action: "start" | "waiting" | "complete") {
    if (!selected) return;
    setPending(true);
    setError("");
    try {
      const result = await api<{ order: Order }>(`/api/va/orders/${selected.id}/status`, {
        method: "POST",
        body: JSON.stringify({ action, comment }),
      });
      setComment("");
      setSelected(result.order);
      await load();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not update that work order.");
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
      const result = await api<{ order: Order }>(`/api/va/orders/${selected.id}/comments`, {
        method: "POST",
        body: JSON.stringify({ body: comment }),
      });
      setComment("");
      setSelected(result.order);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not send that comment.");
    } finally {
      setPending(false);
    }
  }

  const cards: [string, number][] = summary
    ? [["Open", summary.open], ["In Progress", summary.inProgress], ["Waiting on Agent", summary.waiting], ["Completed", summary.completed]]
    : [];

  return (
    <main className="min-h-screen bg-[#0a0a0a] px-4 py-8 text-[#f5f5f5] sm:px-8">
      <div className="mx-auto max-w-5xl">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-[#d4af37]">Premium Palace</p>
            <h1 className="font-display text-4xl">VA Portal</h1>
            <p className="mt-1 text-sm text-[#c8c2b4]">{va.name} · desk for {va.sponsorName}</p>
          </div>
          <Link to="/login" className="text-sm text-[#d4af37] underline">Sign out from the desk after you finish</Link>
        </header>
        {error ? <div className="mt-4"><Notice>{error}</Notice></div> : null}
        <section className="mt-6 grid gap-3 sm:grid-cols-4">
          {cards.map(([label, value]) => (
            <article key={label} className="rounded-2xl border border-[#d4af37]/40 bg-[#141414] p-4">
              <p className="text-xs uppercase tracking-[0.16em] text-[#d4af37]">{label}</p>
              <p className="mt-2 font-display text-4xl">{value}</p>
            </article>
          ))}
        </section>
        <div className="mt-6 flex flex-wrap gap-2">
          <Filter label="All" active={status === ""} onClick={() => { setStatus(""); void load("", category); }} />
          {VA_STATUSES.map((item) => <Filter key={item} label={item} active={status === item} onClick={() => { setStatus(item); void load(item, category); }} />)}
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          <Filter label="All categories" active={category === ""} onClick={() => { setCategory(""); void load(status, ""); }} />
          {VA_CATEGORIES.map((item) => <Filter key={item} label={item} active={category === item} onClick={() => { setCategory(item); void load(status, item); }} />)}
        </div>
        <ul className="mt-4 space-y-2">
          {orders.map((order) => (
            <li key={order.id}>
              <button type="button" className="grid w-full gap-1 rounded-xl border border-[#d4af37]/30 bg-[#141414] px-4 py-3 text-left" onClick={() => void openOrder(order.id)}>
                <span className="text-[#d4af37]">{order.priority} · {order.category} · {order.status}</span>
                <span>{order.clientName || "No client"} · {order.carrier} {order.policyNumber}</span>
                <span className="text-sm text-[#c8c2b4]">{order.dueDate ? `Due ${order.dueDate}` : "No due date"} · {order.phone}</span>
              </button>
            </li>
          ))}
        </ul>
        {selected ? (
          <section className="mt-6 rounded-2xl border border-[#d4af37] bg-[#141414] p-5">
            <p className="text-xs uppercase tracking-[0.16em] text-[#d4af37]">{selected.priority} · {selected.status}</p>
            <h2 className="font-display text-3xl">{selected.category}</h2>
            <p className="mt-2 text-sm text-[#c8c2b4]">{selected.clientName} · {selected.carrier} · {selected.policyNumber} · {selected.phone}</p>
            <p className="mt-4 whitespace-pre-wrap">{selected.instructions}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button type="button" disabled={pending} onClick={() => void act("start")}>Claim / Start Working</Button>
              <Button type="button" variant="outline" disabled={pending} onClick={() => void act("waiting")}>Waiting on Agent</Button>
              <Button type="button" variant="outline" disabled={pending} onClick={() => void act("complete")}>Mark Complete</Button>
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
              <textarea className="min-h-24 rounded-lg border border-[#d4af37]/40 bg-[#0a0a0a] px-3 py-2" placeholder="Confirmation number, note, or question" value={comment} onChange={(event) => setComment(event.target.value)} />
              <Button type="submit" disabled={pending}>Send update</Button>
            </form>
          </section>
        ) : null}
      </div>
    </main>
  );
}

function Filter({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button type="button" className={`rounded-full px-3 py-1 text-xs ${active ? "bg-[#d4af37] text-[#0a0a0a]" : "border border-[#d4af37]/40"}`} onClick={onClick}>
      {label}
    </button>
  );
}
