import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ChevronDown, Maximize2, Minimize2, Minus, Plus, Search, X } from "lucide-react";
import { ApiError, api } from "../lib/api";
import { cn } from "../lib/cn";
import {
  AGENT_PIPELINE_STAGES,
  agentStageLabel,
  daysPill,
  isStalled,
  locationLabel,
  onboardingPill,
  placeOnStage,
  teamScope,
  type AgentStage,
  type BoardCard,
  type TeamScope,
} from "../../domain/agentPipeline";
import { formatBoardMoney, initials } from "../../domain/pipelineBoard";
import {
  HIERARCHY_CARD,
  fitView,
  flattenHierarchy,
  hierarchyIndicator,
  hierarchySearch,
  layoutHierarchy,
  nextZoom,
  resetView,
  roleLine,
  zoomLabel,
  type HierarchyNode,
} from "../../domain/teamGraph";
import { Dialog, DialogContent, DialogTitle } from "../components/ui/dialog";
import { Empty } from "./ui";

type HierarchyPayload = {
  scope: TeamScope;
  roots: HierarchyNode[];
  stats: { agents: number; levels: number; totalApYtd: number; totalDeals: number };
};

type PipelinePayload = {
  scope: TeamScope;
  stages: { stage: AgentStage; label: string; count: number }[];
  cards: BoardCard[];
};

type Draft = {
  name: string;
  city: string;
  state: string;
  stage: AgentStage;
  onboarding: string;
  notes: string;
  sponsor: string;
};

const blankDraft = (): Draft => ({ name: "", city: "", state: "", stage: "Outreach", onboarding: "", notes: "", sponsor: "" });

function draftFrom(card: BoardCard): Draft {
  return {
    name: card.name,
    city: card.city,
    state: card.state,
    stage: card.stage,
    onboarding: card.onboardingPercent == null ? "" : String(card.onboardingPercent),
    notes: card.notes,
    sponsor: card.sponsor,
  };
}

export function HierarchyView() {
  const [scope, setScope] = useState<TeamScope>("team");
  const [data, setData] = useState<HierarchyPayload | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"chart" | "list">("chart");
  const [full, setFull] = useState(false);
  const [zoom, setZoom] = useState(0.7);
  const [pan, setPan] = useState({ x: 24, y: 24 });
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState("");
  const viewRef = useRef<HTMLDivElement>(null);
  const fitted = useRef("");

  useEffect(() => {
    let cancelled = false;
    setError("");
    void api<HierarchyPayload>(`/api/team/hierarchy?scope=${scope}`)
      .then((result) => { if (!cancelled) setData(result); })
      .catch((caught) => { if (!cancelled) setError(caught instanceof ApiError ? caught.message : "Could not load the hierarchy."); });
    return () => { cancelled = true; };
  }, [scope]);

  const roots = data?.roots ?? [];
  const found = useMemo(() => hierarchySearch(roots, query), [roots, query]);
  const openCollapsed = useMemo(() => {
    if (!query.trim()) return collapsed;
    const next = new Set(collapsed);
    for (const id of found.ancestorIds) next.delete(id);
    return next;
  }, [collapsed, found.ancestorIds, query]);
  const layout = useMemo(() => layoutHierarchy(roots, openCollapsed), [roots, openCollapsed]);
  const selectedNode = flattenHierarchy(roots).find((node) => node.id === selected) ?? null;

  useEffect(() => {
    if (!data || mode !== "chart") return;
    const key = `${scope}:${layout.width}x${layout.height}`;
    if (fitted.current === key) return;
    const view = viewRef.current;
    if (!view || view.clientWidth < 40) return;
    fitted.current = key;
    const next = fitView(layout.width, layout.height, view.clientWidth, view.clientHeight);
    setZoom(next.zoom);
    setPan({ x: next.panX, y: next.panY });
  }, [data, layout.width, layout.height, mode, scope]);

  useEffect(() => {
    if (!full) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setFull(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [full]);

  useEffect(() => {
    const node = viewRef.current;
    if (!node || mode !== "chart") return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      setZoom((current) => nextZoom(current, event.deltaY < 0 ? "in" : "out"));
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, [mode, data]);

  function toggle(id: string) {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function fit() {
    const view = viewRef.current;
    if (!view) return;
    const next = fitView(layout.width, layout.height, view.clientWidth, view.clientHeight);
    setZoom(next.zoom);
    setPan({ x: next.panX, y: next.panY });
  }

  function reset() {
    const next = resetView();
    setZoom(next.zoom);
    setPan({ x: next.panX, y: next.panY });
    setCollapsed(new Set());
  }

  const panStart = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);

  if (error) return <Empty>{error}</Empty>;
  if (!data) return <div className="tm-loading" />;

  const listRows = flattenHierarchy(roots).filter((node) => {
    if (query.trim() && !found.visibleIds.includes(node.id)) return false;
    return !ancestorCollapsed(roots, node.id, openCollapsed);
  });

  return (
    <section className={cn("tm-panel", full && "is-full")} data-testid="agent-hierarchy">
      <header className="tm-head">
        <div>
          <h2>Agent Hierarchy</h2>
          <p className="tm-kicker">{hierarchyIndicator(data.scope)}</p>
        </div>
        <div className="tm-kpis" aria-label="Hierarchy summary">
          <Stat label="Agents" value={String(data.stats.agents)} />
          <Stat label="Levels" value={String(data.stats.levels)} />
          <Stat label="Total AP YTD" value={formatBoardMoney(data.stats.totalApYtd)} />
          <Stat label="Total deals" value={String(data.stats.totalDeals)} />
        </div>
      </header>
      <div className="tm-toolbar">
        <label className="pp-search">
          <Search className="h-4 w-4 shrink-0" />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search agents..." aria-label="Search agents" />
        </label>
        <div className="tm-tools">
          <ScopeToggle scope={scope} onChange={(next) => { setScope(next); setSelected(""); fitted.current = ""; }} />
          <div className="pp-seg" role="group" aria-label="Hierarchy view">
            <button type="button" aria-pressed={mode === "chart"} onClick={() => setMode("chart")}>Chart</button>
            <button type="button" aria-pressed={mode === "list"} onClick={() => setMode("list")}>List</button>
          </div>
          {mode === "chart" ? (
            <>
              <button type="button" className="tm-btn" onClick={() => setFull((value) => !value)}>{full ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />} {full ? "Exit full screen" : "Full screen"}</button>
              <button type="button" className="tm-btn" onClick={fit}>Fit</button>
              <button type="button" className="tm-btn" onClick={reset}>Reset layout</button>
              <div className="tm-zoom" aria-label="Zoom">
                <button type="button" aria-label="Zoom out" onClick={() => setZoom((current) => nextZoom(current, "out"))}><Minus className="h-3.5 w-3.5" /></button>
                <span>{zoomLabel(zoom)}</span>
                <button type="button" aria-label="Zoom in" onClick={() => setZoom((current) => nextZoom(current, "in"))}><Plus className="h-3.5 w-3.5" /></button>
              </div>
            </>
          ) : null}
        </div>
      </div>
      {selectedNode ? <AgentDetail node={selectedNode} onClose={() => setSelected("")} /> : null}
      {mode === "list" ? (
        <div className="tm-list" data-testid="hierarchy-list">
          {listRows.length === 0 ? <p className="tm-empty">No agents match that search.</p> : null}
          {listRows.map((node) => (
            <div key={node.id} role="button" tabIndex={0} className={cn("tm-list-row", selected === node.id && "on", query.trim() && found.matchIds.includes(node.id) && "hit")} style={{ paddingLeft: 12 + node.depth * 22 }} onClick={() => setSelected(node.id)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelected(node.id); } }}>
              <Avatar name={node.name} you={node.you} />
              <span className="tm-who"><b>{node.name}{node.you ? " (you)" : ""}</b><span>{roleLine(node.role, node.compLevel)}</span></span>
              <Metric label="Team AP YTD" value={formatBoardMoney(node.teamApYtd)} />
              <Metric label="Team deals" value={String(node.teamDeals)} />
              <Metric label="Team" value={String(node.teamSize)} />
              {node.teamSize > 0 ? (
                <button type="button" className="tm-badge" aria-label={openCollapsed.has(node.id) ? "Expand downline" : "Collapse downline"} onClick={(event) => { event.stopPropagation(); toggle(node.id); }}>{openCollapsed.has(node.id) ? node.teamSize : <ChevronDown className="h-3.5 w-3.5" />}</button>
              ) : <span />}
            </div>
          ))}
        </div>
      ) : (
        <div
          ref={viewRef}
          className={cn("tm-canvas", panStart.current && "is-panning")}
          data-testid="hierarchy-chart"
          onPointerDown={(event) => {
            const target = event.target as HTMLElement;
            if (target.closest("button, a, input, .tm-node")) return;
            panStart.current = { x: event.clientX, y: event.clientY, panX: pan.x, panY: pan.y };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            const start = panStart.current;
            if (!start) return;
            setPan({ x: start.panX + event.clientX - start.x, y: start.panY + event.clientY - start.y });
          }}
          onPointerUp={() => { panStart.current = null; }}
          onPointerCancel={() => { panStart.current = null; }}
        >
          <div className="tm-world" style={{ width: layout.width, height: layout.height, transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}>
            <svg className="tm-wires" width={layout.width} height={layout.height} aria-hidden="true">
              {layout.edges.map((edge) => <path key={`${edge.from}-${edge.to}`} d={edge.d} className={selected && (edge.from === selected || edge.to === selected) ? "hot" : undefined} />)}
            </svg>
            {layout.nodes.map((node) => (
              <div
                key={node.id}
                role="button"
                tabIndex={0}
                className={cn("tm-node", selected === node.id && "on", query.trim() && !found.matchIds.includes(node.id) && "dim", query.trim() && found.matchIds.includes(node.id) && "hit")}
                style={{ left: node.x, top: node.y, width: HIERARCHY_CARD.width, height: HIERARCHY_CARD.height }}
                onClick={() => setSelected(node.id)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    setSelected(node.id);
                  }
                }}
              >
                <span className="tm-node-top">
                  <Avatar name={node.name} you={node.you} />
                  <span className="tm-who"><b>{node.name}{node.you ? " (you)" : ""}</b><span>{roleLine(node.role, node.compLevel)}</span></span>
                </span>
                <span className="tm-metrics">
                  <Metric label="Team AP YTD" value={formatBoardMoney(node.teamApYtd)} />
                  <Metric label="Team deals" value={String(node.teamDeals)} />
                  <Metric label="Team" value={String(node.teamSize)} />
                </span>
                {node.teamSize > 0 ? (
                  <button
                    type="button"
                    className="tm-badge"
                    aria-label={openCollapsed.has(node.id) ? "Expand downline" : "Collapse downline"}
                    onClick={(event) => { event.stopPropagation(); toggle(node.id); }}
                  >{openCollapsed.has(node.id) ? node.teamSize : <ChevronDown className="h-3 w-3" />}</button>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

export function BuildingView() {
  const [scope, setScope] = useState<TeamScope>("team");
  const [data, setData] = useState<PipelinePayload | null>(null);
  const [cards, setCards] = useState<BoardCard[]>([]);
  const [error, setError] = useState("");
  const [over, setOver] = useState("");
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<BoardCard | null>(null);
  const [draft, setDraft] = useState<Draft>(blankDraft());
  const [saving, setSaving] = useState(false);
  const dragId = useRef("");

  async function load(next = scope) {
    const result = await api<PipelinePayload>(`/api/team/pipeline?scope=${next}`);
    setData(result);
    setCards(result.cards);
    setError("");
    return result;
  }

  useEffect(() => {
    let cancelled = false;
    void load(scope).catch((caught) => {
      if (!cancelled) setError(caught instanceof ApiError ? caught.message : "Could not load Building.");
    });
    return () => { cancelled = true; };
  }, [scope]);

  async function move(id: string, stage: AgentStage) {
    const previous = cards;
    const card = cards.find((item) => item.id === id);
    if (!card || card.viewOnly || card.stage === stage) return;
    try {
      setCards(placeOnStage(cards, id, stage));
      await api(`/api/team/pipeline/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ stage }) });
      const result = await load();
      setOpen((current) => current && current.id === id ? result.cards.find((item) => item.name === card.name && item.stage === stage) ?? null : current);
    } catch (caught) {
      setCards(previous);
      setError(caught instanceof ApiError ? caught.message : "Could not move that card.");
    }
  }

  async function save(event: FormEvent, id?: string) {
    event.preventDefault();
    setSaving(true);
    setError("");
    const body = {
      name: draft.name,
      city: draft.city,
      state: draft.state,
      stage: draft.stage,
      onboardingPercent: draft.onboarding.trim() === "" ? null : Number(draft.onboarding),
      notes: draft.notes,
      sponsor: draft.sponsor,
    };
    try {
      if (id) await api(`/api/team/pipeline/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(body) });
      else await api("/api/team/pipeline", { method: "POST", body: JSON.stringify(body) });
      await load();
      setAdding(false);
      setOpen(null);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not save that agent.");
    } finally {
      setSaving(false);
    }
  }

  if (error && !data) return <Empty>{error}</Empty>;
  if (!data) return <div className="tm-loading" />;

  return (
    <section className="tm-panel" data-testid="agent-pipeline">
      <header className="tm-head">
        <div>
          <h2>Building</h2>
          <p>Drag a card between stages, or click to open the recruit.</p>
        </div>
        <div className="tm-tools">
          <ScopeToggle scope={scope} onChange={(next) => { setScope(teamScope(next)); setOpen(null); }} />
          <button type="button" className="pp-add" onClick={() => { setDraft(blankDraft()); setAdding(true); }}><Plus className="h-3.5 w-3.5" /> Add agent</button>
        </div>
      </header>
      {error ? <p className="tm-error">{error}</p> : null}
      <div className="tm-board">
        {AGENT_PIPELINE_STAGES.map((column) => {
          const columnCards = cards.filter((card) => card.stage === column.id);
          return (
            <section
              key={column.id}
              className={cn("tm-col", over === column.id && "over")}
              data-tint={column.tint}
              data-testid={`column-${column.id}`}
              onDragOver={(event) => { if (!dragId.current) return; event.preventDefault(); setOver(column.id); }}
              onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setOver(""); }}
              onDrop={(event) => {
                event.preventDefault();
                const id = dragId.current || event.dataTransfer.getData("text/plain");
                setOver("");
                dragId.current = "";
                if (id) void move(id, column.id);
              }}
            >
              <header>
                <i />
                <b>{column.label}</b>
                <em>{columnCards.length}</em>
              </header>
              <div className="tm-cards">
                {columnCards.map((card) => (
                  <article
                    key={card.id}
                    className={cn("tm-recruit", isStalled(card.daysInStage, card.stage) && "stalled", card.viewOnly && "locked")}
                    draggable={!card.viewOnly}
                    data-testid="recruit-card"
                    onDragStart={(event) => {
                      dragId.current = card.id;
                      event.dataTransfer.setData("text/plain", card.id);
                      event.dataTransfer.effectAllowed = "move";
                    }}
                    onDragEnd={() => { dragId.current = ""; setOver(""); }}
                    onClick={() => { setDraft(draftFrom(card)); setOpen(card); }}
                  >
                    <b>{card.name}</b>
                    {locationLabel(card.city, card.state) ? <span className="tm-where">{locationLabel(card.city, card.state)}</span> : null}
                    <span className="tm-pills">
                      <span className={cn("tm-pill", isStalled(card.daysInStage, card.stage) && "stalled")}>{daysPill(card.daysInStage)}</span>
                      {onboardingPill(card.onboardingPercent) ? <span className="tm-pill gold">{onboardingPill(card.onboardingPercent)}</span> : null}
                    </span>
                  </article>
                ))}
              </div>
            </section>
          );
        })}
      </div>
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="tm-modal" aria-describedby={undefined}>
          <DialogTitle>Add agent</DialogTitle>
          <CardForm draft={draft} setDraft={setDraft} saving={saving} submitLabel="Add agent" onSubmit={(event) => void save(event)} />
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(open)} onOpenChange={(value) => { if (!value) setOpen(null); }}>
        <DialogContent className="tm-modal" aria-describedby={undefined}>
          <DialogTitle>{open?.name || "Recruit"}</DialogTitle>
          {open?.viewOnly ? <p className="tm-note">View only. Stage changes stay with the sponsor.</p> : null}
          <CardForm
            draft={draft}
            setDraft={setDraft}
            saving={saving}
            locked={open?.viewOnly}
            submitLabel="Save"
            onSubmit={(event) => { if (open) void save(event, open.id); }}
          />
        </DialogContent>
      </Dialog>
    </section>
  );
}

function CardForm({ draft, setDraft, saving, locked, submitLabel, onSubmit }: {
  draft: Draft;
  setDraft: (draft: Draft) => void;
  saving: boolean;
  locked?: boolean;
  submitLabel: string;
  onSubmit: (event: FormEvent) => void;
}) {
  const set = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });
  return (
    <form className="tm-form" onSubmit={onSubmit}>
      <label>Name<input value={draft.name} disabled={locked} onChange={(event) => set({ name: event.target.value })} required /></label>
      <div className="tm-split">
        <label>City<input value={draft.city} disabled={locked} onChange={(event) => set({ city: event.target.value })} /></label>
        <label>State<input value={draft.state} disabled={locked} onChange={(event) => set({ state: event.target.value })} /></label>
      </div>
      <label>Stage
        <select aria-label="Stage" value={draft.stage} disabled={locked} onChange={(event) => set({ stage: event.target.value as AgentStage })}>
          {AGENT_PIPELINE_STAGES.map((stage) => <option key={stage.id} value={stage.id}>{agentStageLabel(stage.id)}</option>)}
        </select>
      </label>
      <label>Onboarding %<input inputMode="decimal" value={draft.onboarding} disabled={locked} onChange={(event) => set({ onboarding: event.target.value })} placeholder="0 to 100" /></label>
      <label>Sponsor<input value={draft.sponsor} disabled={locked} onChange={(event) => set({ sponsor: event.target.value })} /></label>
      <label>Notes<textarea value={draft.notes} disabled={locked} onChange={(event) => set({ notes: event.target.value })} rows={4} /></label>
      {locked ? null : <button type="submit" className="pp-add" disabled={saving}>{saving ? "Saving..." : submitLabel}</button>}
    </form>
  );
}

function ScopeToggle({ scope, onChange }: { scope: TeamScope; onChange: (scope: TeamScope) => void }) {
  return (
    <div className="pp-seg" role="group" aria-label="Team scope">
      <button type="button" aria-pressed={scope === "team"} onClick={() => onChange("team")}>Team</button>
      <button type="button" aria-pressed={scope === "agency"} onClick={() => onChange("agency")}>Whole Agency</button>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return <article className="tm-stat"><small>{label}</small><b>{value}</b></article>;
}

function Metric({ label, value }: { label: string; value: string }) {
  return <span className="tm-metric"><small>{label}</small><b>{value}</b></span>;
}

function Avatar({ name, you }: { name: string; you?: boolean }) {
  return <span className={cn("tm-avatar", you && "you")}>{initials(name)}</span>;
}

function AgentDetail({ node, onClose }: { node: HierarchyNode; onClose: () => void }) {
  const reports = node.children.map((child) => child.name);
  return (
    <div className="tm-detail" data-testid="agent-detail">
      <Avatar name={node.name} you={node.you} />
      <div>
        <b>{node.name}{node.you ? " (you)" : ""}</b>
        <span>{roleLine(node.role, node.compLevel)}</span>
        <p>{reports.length ? `Direct reports: ${reports.join(", ")}` : "No direct reports."}</p>
      </div>
      <Metric label="Team AP YTD" value={formatBoardMoney(node.teamApYtd)} />
      <Metric label="Team deals" value={String(node.teamDeals)} />
      <Metric label="Team" value={String(node.teamSize)} />
      <button type="button" className="tm-icon" aria-label="Close detail" onClick={onClose}><X className="h-4 w-4" /></button>
    </div>
  );
}

function ancestorCollapsed(roots: HierarchyNode[], id: string, collapsed: Set<string>): boolean {
  const walk = (node: HierarchyNode, blocked: boolean): boolean | null => {
    if (node.id === id) return blocked;
    const next = blocked || collapsed.has(node.id);
    for (const child of node.children) {
      const found = walk(child, next);
      if (found != null) return found;
    }
    return null;
  };
  for (const root of roots) {
    const found = walk(root, false);
    if (found != null) return found;
  }
  return false;
}
