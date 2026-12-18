/** Org-chart geometry and hierarchy math for the Team tab. */

export const HIERARCHY_CARD = { width: 248, height: 126, gapX: 36, gapY: 72, pad: 32 } as const;

export const ZOOM_MIN = 0.4;
export const ZOOM_MAX = 1.6;
export const ZOOM_STEP = 0.1;

export type HierarchyInput = {
  id: string;
  name: string;
  role: string;
  compLevel: number;
  you: boolean;
  teamId: string;
  parentTeamId: string | null;
  ownApYtd: number;
  ownDeals: number;
};

export type HierarchyNode = {
  id: string;
  name: string;
  role: string;
  compLevel: number;
  you: boolean;
  depth: number;
  teamApYtd: number;
  teamDeals: number;
  teamSize: number;
  children: HierarchyNode[];
};

export type PlacedNode = {
  id: string;
  name: string;
  role: string;
  compLevel: number;
  you: boolean;
  depth: number;
  teamApYtd: number;
  teamDeals: number;
  teamSize: number;
  x: number;
  y: number;
};

export type LayoutEdge = { from: string; to: string; d: string };

export type HierarchyStats = { agents: number; levels: number; totalApYtd: number; totalDeals: number };

type RawNode = {
  id: string;
  name: string;
  role: string;
  compLevel: number;
  you: boolean;
  ownApYtd: number;
  ownDeals: number;
  children: RawNode[];
};

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function roleRank(role: string): number {
  return role === "manager" ? 0 : 1;
}

function byPerson(a: { role: string; name: string; id: string }, b: { role: string; name: string; id: string }): number {
  return roleRank(a.role) - roleRank(b.role) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
}

function managersOf(people: HierarchyInput[], teamId: string): HierarchyInput[] {
  return people
    .filter((person) => person.teamId === teamId && person.role === "manager")
    .sort(byPerson);
}

/** Direct upline inside this set. Null when the person is a root of the visible tree. */
export function reportsTo(people: HierarchyInput[]): Map<string, string | null> {
  const map = new Map<string, string | null>();
  for (const person of people) {
    if (!person.teamId) {
      map.set(person.id, null);
      continue;
    }
    if (person.role === "manager") {
      const bosses = person.parentTeamId ? managersOf(people, person.parentTeamId) : [];
      map.set(person.id, bosses.find((boss) => boss.id !== person.id)?.id ?? null);
      continue;
    }
    const bosses = managersOf(people, person.teamId).filter((boss) => boss.id !== person.id);
    map.set(person.id, bosses[0]?.id ?? null);
  }
  return map;
}

function decorate(node: RawNode, depth: number): HierarchyNode {
  const children = node.children.map((child) => decorate(child, depth + 1));
  return {
    id: node.id,
    name: node.name,
    role: node.role,
    compLevel: node.compLevel,
    you: node.you,
    depth,
    teamSize: children.reduce((sum, child) => sum + 1 + child.teamSize, 0),
    teamApYtd: round2(node.ownApYtd + children.reduce((sum, child) => sum + child.teamApYtd, 0)),
    teamDeals: node.ownDeals + children.reduce((sum, child) => sum + child.teamDeals, 0),
    children,
  };
}

/**
 * Tree of the visible people. Agents report to a manager on their team.
 * A child-team manager reports to a manager of the parent team.
 * When anchorId is a root, every other root hangs under that person so the chart has one top.
 */
export function buildHierarchy(people: HierarchyInput[], anchorId = ""): HierarchyNode[] {
  const byId = new Map(people.map((person) => [person.id, person]));
  const parents = reportsTo(people);
  const childIds = new Map<string, string[]>();
  const roots: string[] = [];
  for (const person of people) {
    const parent = parents.get(person.id) ?? null;
    if (parent && byId.has(parent) && parent !== person.id) {
      const list = childIds.get(parent) ?? [];
      list.push(person.id);
      childIds.set(parent, list);
    } else {
      roots.push(person.id);
    }
  }
  const make = (id: string, seen: Set<string>): RawNode | null => {
    if (seen.has(id)) return null;
    const person = byId.get(id);
    if (!person) return null;
    const next = new Set(seen);
    next.add(id);
    const children = (childIds.get(id) ?? [])
      .map((childId) => make(childId, next))
      .filter((child): child is RawNode => Boolean(child))
      .sort(byPerson);
    return {
      id: person.id,
      name: person.name,
      role: person.role === "manager" ? "manager" : "agent",
      compLevel: person.compLevel,
      you: person.you,
      ownApYtd: person.ownApYtd,
      ownDeals: person.ownDeals,
      children,
    };
  };
  let rawRoots = roots.map((id) => make(id, new Set())).filter((node): node is RawNode => Boolean(node)).sort(byPerson);
  if (anchorId) {
    const anchor = rawRoots.find((node) => node.id === anchorId);
    if (anchor) {
      const extras = rawRoots.filter((node) => node.id !== anchorId);
      anchor.children = [...anchor.children, ...extras].sort(byPerson);
      rawRoots = [anchor];
    }
  }
  return rawRoots.map((node) => decorate(node, 0));
}

export function flattenHierarchy(roots: HierarchyNode[]): HierarchyNode[] {
  const rows: HierarchyNode[] = [];
  const walk = (node: HierarchyNode) => {
    rows.push(node);
    for (const child of node.children) walk(child);
  };
  for (const root of roots) walk(root);
  return rows;
}

/** Headcount, depth, and production for the whole visible tree. Root totals are not added twice. */
export function hierarchyStats(roots: HierarchyNode[]): HierarchyStats {
  const rows = flattenHierarchy(roots);
  return {
    agents: rows.length,
    levels: rows.reduce((max, node) => Math.max(max, node.depth + 1), 0),
    totalApYtd: round2(roots.reduce((sum, node) => sum + node.teamApYtd, 0)),
    totalDeals: roots.reduce((sum, node) => sum + node.teamDeals, 0),
  };
}

export function roleLine(role: string, compLevel: number): string {
  const label = role === "manager" ? "MANAGER" : "AGENT";
  const shown = Number.isInteger(compLevel) ? String(compLevel) : String(Math.round(compLevel * 10) / 10);
  return `${label} · ${shown}%`;
}

export function hierarchyIndicator(scope: "team" | "agency"): string {
  return scope === "agency" ? "Whole agency" : "Your downline";
}

export function hierarchySearch(roots: HierarchyNode[], query: string): { matchIds: string[]; ancestorIds: string[]; visibleIds: string[] } {
  const needle = query.trim().toLowerCase();
  const all: string[] = [];
  const matches: string[] = [];
  const ancestors = new Set<string>();
  const walk = (node: HierarchyNode, path: string[]) => {
    all.push(node.id);
    if (needle && `${node.name} ${node.role}`.toLowerCase().includes(needle)) {
      matches.push(node.id);
      for (const id of path) ancestors.add(id);
    }
    for (const child of node.children) walk(child, [...path, node.id]);
  };
  for (const root of roots) walk(root, []);
  if (!needle) return { matchIds: [], ancestorIds: [], visibleIds: all };
  return { matchIds: matches, ancestorIds: [...ancestors], visibleIds: [...new Set([...matches, ...ancestors])] };
}

function curve(x1: number, y1: number, x2: number, y2: number): string {
  const mid = Math.round((y1 + y2) / 2);
  return `M ${Math.round(x1)} ${Math.round(y1)} C ${Math.round(x1)} ${mid}, ${Math.round(x2)} ${mid}, ${Math.round(x2)} ${Math.round(y2)}`;
}

function measure(node: HierarchyNode, collapsed: ReadonlySet<string>): number {
  if (collapsed.has(node.id) || node.children.length === 0) return HIERARCHY_CARD.width;
  const widths = node.children.map((child) => measure(child, collapsed));
  const total = widths.reduce((sum, width) => sum + width, 0) + HIERARCHY_CARD.gapX * (widths.length - 1);
  return Math.max(HIERARCHY_CARD.width, total);
}

/**
 * Top-down org chart. Parents sit centered over their direct reports.
 * Collapsed managers keep their card and drop the subtree.
 * Edges are smooth cubic Beziers from the bottom of a card to the top of the next.
 */
export function layoutHierarchy(roots: HierarchyNode[], collapsed: ReadonlySet<string>): { nodes: PlacedNode[]; edges: LayoutEdge[]; width: number; height: number } {
  const nodes: PlacedNode[] = [];
  const edges: LayoutEdge[] = [];
  const place = (node: HierarchyNode, left: number, top: number) => {
    const subtree = measure(node, collapsed);
    const x = left + (subtree - HIERARCHY_CARD.width) / 2;
    const y = top;
    nodes.push({
      id: node.id,
      name: node.name,
      role: node.role,
      compLevel: node.compLevel,
      you: node.you,
      depth: node.depth,
      teamApYtd: node.teamApYtd,
      teamDeals: node.teamDeals,
      teamSize: node.teamSize,
      x,
      y,
    });
    if (collapsed.has(node.id) || node.children.length === 0) return;
    const widths = node.children.map((child) => measure(child, collapsed));
    const childrenTotal = widths.reduce((sum, width) => sum + width, 0) + HIERARCHY_CARD.gapX * (node.children.length - 1);
    let cursor = left + (subtree - childrenTotal) / 2;
    node.children.forEach((child, index) => {
      place(child, cursor, top + HIERARCHY_CARD.height + HIERARCHY_CARD.gapY);
      const childX = cursor + ((widths[index] ?? HIERARCHY_CARD.width) - HIERARCHY_CARD.width) / 2;
      edges.push({
        from: node.id,
        to: child.id,
        d: curve(x + HIERARCHY_CARD.width / 2, y + HIERARCHY_CARD.height, childX + HIERARCHY_CARD.width / 2, top + HIERARCHY_CARD.height + HIERARCHY_CARD.gapY),
      });
      cursor += (widths[index] ?? 0) + HIERARCHY_CARD.gapX;
    });
  };
  let cursor = HIERARCHY_CARD.pad;
  for (const root of roots) {
    place(root, cursor, HIERARCHY_CARD.pad);
    cursor += measure(root, collapsed) + HIERARCHY_CARD.gapX;
  }
  let right: number = HIERARCHY_CARD.pad;
  let bottom: number = HIERARCHY_CARD.pad;
  for (const node of nodes) {
    right = Math.max(right, node.x + HIERARCHY_CARD.width);
    bottom = Math.max(bottom, node.y + HIERARCHY_CARD.height);
  }
  return {
    nodes,
    edges,
    width: Math.max(right + HIERARCHY_CARD.pad, HIERARCHY_CARD.pad * 2),
    height: Math.max(bottom + HIERARCHY_CARD.pad, HIERARCHY_CARD.pad * 2),
  };
}

export function clampZoom(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(value * 100) / 100));
}

export function nextZoom(current: number, direction: "in" | "out"): number {
  return clampZoom(current + (direction === "in" ? ZOOM_STEP : -ZOOM_STEP));
}

export function zoomLabel(zoom: number): string {
  return `${Math.round(clampZoom(zoom) * 100)}%`;
}

export function fitView(contentWidth: number, contentHeight: number, viewWidth: number, viewHeight: number): { zoom: number; panX: number; panY: number } {
  const pad = 24;
  const availW = Math.max(1, viewWidth - pad * 2);
  const availH = Math.max(1, viewHeight - pad * 2);
  const scale = Math.min(availW / Math.max(contentWidth, 1), availH / Math.max(contentHeight, 1));
  const zoom = clampZoom(scale);
  return {
    zoom,
    panX: Math.round((viewWidth - contentWidth * zoom) / 2),
    panY: pad,
  };
}

export function resetView(): { zoom: number; panX: number; panY: number } {
  return { zoom: 1, panX: 24, panY: 24 };
}
