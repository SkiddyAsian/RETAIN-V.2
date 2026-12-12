import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { Bot, Check, Plus, Send, X } from "lucide-react";
import { Button } from "../components/ui/button";
import { ApiError, api } from "../lib/api";
import { cn } from "../lib/cn";
import { PageHead, Pill } from "./ui";

type ActionCard = { id: string; tool: string; summary: string; status: string; result: string };
type ChatMessage = { id: string; role: string; body: string; createdAt: string; actions: ActionCard[] };
type State = { configured: boolean; threads: { id: string; title: string }[]; activeThreadId: string | null; messages: ChatMessage[] };

const TOOL_LABEL: Record<string, string> = {
  draft_follow_up: "Retention text draft",
  draft_text: "Text draft",
  prepare_packet: "Policy packet text",
  create_task: "Follow-up task",
  create_policy: "Add policy",
  update_policy: "Update policy",
};

export function CoachPage({ embedded = false, onClose }: { embedded?: boolean; onClose?: () => void } = {}) {
  const [params, setParams] = useSearchParams();
  const [state, setState] = useState<State | null>(null);
  const [prompts, setPrompts] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [pendingId, setPendingId] = useState("");
  const [error, setError] = useState("");
  const scroller = useRef<HTMLDivElement>(null);
  const asked = useRef(false);

  useEffect(() => {
    api<State>("/api/assistant").then(setState).catch(() => setState({ configured: false, threads: [], activeThreadId: null, messages: [] }));
    api<{ prompts: string[] }>("/api/v2/coach/prompts").then((result) => setPrompts(result.prompts)).catch(() => undefined);
  }, []);
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [state?.messages.length, sending]);
  useEffect(() => {
    const q = params.get("q");
    if (q && state && !asked.current) {
      asked.current = true;
      setParams({}, { replace: true });
      void send(q);
    }
  }, [params, state]);

  async function send(text: string) {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setError("");
    setDraft("");
    setState((current) => current ? { ...current, messages: [...current.messages, { id: `local-${Date.now()}`, role: "user", body, createdAt: new Date().toISOString(), actions: [] }] } : current);
    try {
      const result = await api<{ threadId: string; messages: ChatMessage[]; configured: boolean }>("/api/assistant/messages", { method: "POST", body: JSON.stringify({ threadId: state?.activeThreadId, text: body }) });
      setState((current) => ({ configured: result.configured, threads: current?.threads ?? [], activeThreadId: result.threadId, messages: result.messages }));
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Coach could not answer.");
    } finally {
      setSending(false);
    }
  }

  async function settle(action: ActionCard, verb: "confirm" | "cancel") {
    setPendingId(action.id);
    try {
      const result = await api<{ threadId: string; messages: ChatMessage[] }>(`/api/assistant/actions/${action.id}/${verb}`, { method: "POST" });
      setState((current) => current ? { ...current, activeThreadId: result.threadId, messages: result.messages } : current);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "That did not work.");
    } finally {
      setPendingId("");
    }
  }

  async function fresh() {
    const result = await api<{ thread: { id: string; title: string } }>("/api/assistant/threads", { method: "POST" });
    setState((current) => ({ configured: current?.configured ?? false, threads: [result.thread, ...(current?.threads ?? [])], activeThreadId: result.thread.id, messages: [] }));
  }

  const messages = state?.messages ?? [];
  return (
    <div className={cn("flex flex-col", embedded ? "h-full min-h-0 bg-paper p-3" : "h-[calc(100dvh-11rem)] min-h-[520px] md:h-[calc(100dvh-6rem)]")}>
      {embedded ? (
        <header className="mb-2 flex items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-teal">AI agent</p>
            <h2 className="font-display text-2xl text-ink">Palace Coach</h2>
          </div>
          <div className="flex items-center gap-1">
            <Button size="sm" variant="outline" onClick={() => void fresh()}><Plus className="h-4 w-4" /> New</Button>
            <button type="button" aria-label="Close Palace Coach" className="v2-tap rounded-lg p-2 text-muted hover:text-ink" onClick={onClose}><X className="h-4 w-4" /></button>
          </div>
        </header>
      ) : (
      <PageHead
        eyebrow="AI agent"
        title={<>Palace <span className="v2-gold-text">Coach</span></>}
        right={<div className="flex items-center gap-2"><Pill tone={state?.configured ? "green" : "muted"}>{state?.configured ? "AI model on" : "Rules engine"}</Pill><Button size="sm" variant="outline" onClick={() => void fresh()}><Plus className="h-4 w-4" /> New chat</Button></div>}
      />
      )}
      <div ref={scroller} className="v2-card flex-1 space-y-4 overflow-y-auto p-4" data-testid="coach-thread">
        {!messages.length ? (
          <div className="grid h-full place-items-center text-center">
            <div className="max-w-md">
              <span className="v2-glow mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-teal text-[color:var(--color-on-accent,#0a0a0a)]"><Bot className="h-7 w-7" /></span>
              <p className="mt-4 font-display text-2xl text-ink">What are we closing today?</p>
              <p className="mt-1 text-sm text-muted">I work from your own book. I draft, you approve. Nothing is sent or changed without your tap.</p>
            </div>
          </div>
        ) : null}
        {messages.map((message) => (
          <div key={message.id} className={cn("v2-rise flex gap-2", message.role === "user" ? "justify-end" : "justify-start")}>
            {message.role !== "user" ? <span className="mt-1 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-teal/15 text-teal"><Bot className="h-4 w-4" /></span> : null}
            <div className={cn("max-w-[85%] rounded-2xl px-4 py-3 text-sm", message.role === "user" ? "bg-teal text-[color:var(--color-on-accent,#0a0a0a)]" : "border border-line bg-paper/60 text-ink")}>
              <p className="whitespace-pre-wrap leading-relaxed">{message.body}</p>
              {message.actions.length ? (
                <div className="mt-3 space-y-2">
                  {message.actions.map((action) => (
                    <div key={action.id} className="rounded-xl border border-teal/40 bg-card p-3">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-teal">{TOOL_LABEL[action.tool] ?? action.tool}</p>
                      <p className="mt-1 text-sm text-ink">{action.summary}</p>
                      {action.status === "pending" ? (
                        <div className="mt-2 flex gap-2">
                          <Button size="sm" disabled={pendingId === action.id} onClick={() => void settle(action, "confirm")}><Check className="h-3.5 w-3.5" /> Approve</Button>
                          <Button size="sm" variant="outline" disabled={pendingId === action.id} onClick={() => void settle(action, "cancel")}><X className="h-3.5 w-3.5" /> Skip</Button>
                        </div>
                      ) : (
                        <p className={cn("mt-2 text-xs", action.status === "confirmed" ? "text-[#5fbf8a]" : action.status === "failed" ? "text-danger" : "text-muted")}>{action.status === "confirmed" ? "Approved" : action.status === "cancelled" ? "Skipped" : "Failed"}{action.result ? `: ${action.result}` : ""}</p>
                      )}
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        ))}
        {sending ? <div className="flex gap-1 pl-9">{[0, 1, 2].map((dot) => <span key={dot} className="h-2 w-2 animate-bounce rounded-full bg-teal" style={{ animationDelay: `${dot * 120}ms` }} />)}</div> : null}
      </div>
      <div className="v2-scroll-x mt-3 flex gap-2 overflow-x-auto">
        {prompts.map((prompt) => (
          <button key={prompt} type="button" onClick={() => void send(prompt)} className="v2-tap shrink-0 rounded-full border border-line bg-card px-3 py-1.5 text-xs text-ink hover:border-teal/60">{prompt}</button>
        ))}
      </div>
      {error ? <p className="mt-2 text-sm text-danger">{error}</p> : null}
      <form className="mt-2 flex gap-2" onSubmit={(event) => { event.preventDefault(); void send(draft); }}>
        <input aria-label="Message Palace Coach" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Ask about a client, a payout, a surrender..." className="h-12 flex-1 rounded-2xl border border-line bg-card px-4 text-sm text-ink outline-none focus:border-teal" />
        <Button type="submit" size="lg" disabled={sending || !draft.trim()} aria-label="Send"><Send className="h-4 w-4" /></Button>
      </form>
    </div>
  );
}
