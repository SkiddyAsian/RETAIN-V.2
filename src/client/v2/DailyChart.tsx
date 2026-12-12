import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { BarChart3, LineChart as LineIcon, Maximize2, ZoomIn, ZoomOut } from "lucide-react";
import type { DailyPoint } from "../../domain/production";
import { cn } from "../lib/cn";
import { useMotion } from "./motion";
import { compact, money } from "./ui";

export type RangeKey = "7d" | "30d" | "month" | "90d" | "ytd" | "all";
const CHIPS: { key: RangeKey; label: string }[] = [
  { key: "7d", label: "7D" },
  { key: "30d", label: "30D" },
  { key: "month", label: "Month" },
  { key: "90d", label: "90D" },
  { key: "ytd", label: "YTD" },
  { key: "all", label: "All" },
];

export function rangeWindow(points: DailyPoint[], key: RangeKey, today: string): [number, number] {
  const n = points.length;
  if (n === 0) return [0, 0];
  const last = n - 1;
  const firstWhere = (prefix: string) => {
    const index = points.findIndex((point) => point.day.startsWith(prefix));
    return index < 0 ? 0 : index;
  };
  if (key === "7d") return [Math.max(0, n - 7), last];
  if (key === "30d") return [Math.max(0, n - 30), last];
  if (key === "90d") return [Math.max(0, n - 90), last];
  if (key === "month") return [firstWhere(today.slice(0, 7)), last];
  if (key === "ytd") return [firstWhere(today.slice(0, 4)), last];
  return [0, last];
}

function longDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d)));
}
function shortDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d)));
}

function niceMax(value: number): number {
  if (value <= 0) return 100;
  const pow = 10 ** Math.floor(Math.log10(value));
  const norm = value / pow;
  const step = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10;
  return step * pow;
}

/** Daily production chart: AP per day, deals per day, hover or arrow-key crosshair with a tooltip, range chips, zoom and a range strip. */
export function DailyChart({ points, today, initialRange, replayKey, height = 300 }: { points: DailyPoint[]; today: string; initialRange: RangeKey; replayKey: string; height?: number }) {
  const motion = useMotion();
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  const [win, setWin] = useState<[number, number]>(() => rangeWindow(points, initialRange, today));
  const [hover, setHover] = useState<number | null>(null);
  const [mode, setMode] = useState<"area" | "bars">("area");
  const n = points.length;

  useEffect(() => {
    setWin(rangeWindow(points, initialRange, today));
    setHover(null);
  }, [initialRange, replayKey, n, today]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setWidth(Math.max(260, el.clientWidth)));
    observer.observe(el);
    setWidth(Math.max(260, el.clientWidth));
    return () => observer.disconnect();
  }, []);

  const [a, b] = [Math.min(win[0], n - 1), Math.min(win[1], n - 1)];
  const slice = points.slice(Math.max(0, a), b + 1);
  const small = width < 520;
  const padL = 10;
  const padR = small ? 44 : 54;
  const padT = 14;
  const padB = 30;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;
  const maxAp = niceMax(Math.max(0, ...slice.map((p) => p.premium)) * 1.05);
  const span = Math.max(1, b - a);
  const xOf = (index: number) => padL + ((index - a) / span) * innerW;
  const yOf = (value: number) => padT + innerH - (value / maxAp) * innerH;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * maxAp);

  const line = slice.map((p, i) => `${i ? "L" : "M"}${xOf(a + i).toFixed(1)},${yOf(p.premium).toFixed(1)}`).join(" ");
  const area = slice.length ? `${line} L${xOf(b).toFixed(1)},${yOf(0)} L${xOf(a).toFixed(1)},${yOf(0)} Z` : "";
  const barW = Math.max(1.5, Math.min(26, (innerW / Math.max(1, slice.length)) * 0.62));
  const xTickCount = small ? 4 : 7;
  const xTicks = slice.length ? Array.from({ length: Math.min(xTickCount, slice.length) }, (_, i) => Math.round(a + (i / Math.max(1, Math.min(xTickCount, slice.length) - 1)) * (slice.length - 1))) : [];

  const indexFromX = useCallback(
    (clientX: number) => {
      const box = wrap.current?.getBoundingClientRect();
      if (!box || n === 0) return null;
      const x = clientX - box.left;
      const ratio = (x - padL) / innerW;
      return Math.max(a, Math.min(b, Math.round(a + ratio * span)));
    },
    [a, b, innerW, n, span], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const onMove = (event: PointerEvent<HTMLDivElement>) => {
    const next = indexFromX(event.clientX);
    if (next != null) setHover(next);
  };
  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const current = hover ?? b;
    if (event.key === "ArrowLeft") setHover(Math.max(a, current - 1));
    else if (event.key === "ArrowRight") setHover(Math.min(b, current + 1));
    else if (event.key === "Home") setHover(a);
    else if (event.key === "End") setHover(b);
    else if (event.key === "Escape") setHover(null);
    else return;
    event.preventDefault();
  };

  const active = hover != null ? points[hover] : null;
  const activeX = hover != null ? xOf(hover) : 0;
  const tipLeft = Math.max(96, Math.min(width - padR - 40, activeX));
  const pressed = CHIPS.find((chip) => {
    const w = rangeWindow(points, chip.key, today);
    return w[0] === a && w[1] === b;
  })?.key;
  const total = slice.reduce((sum, p) => sum + p.premium, 0);
  const deals = slice.reduce((sum, p) => sum + p.deals, 0);

  const zoom = (factor: number) => {
    const size = b - a + 1;
    const next = Math.max(5, Math.min(n, Math.round(size * factor)));
    setWin([Math.max(0, n - next), n - 1]);
  };

  return (
    <div data-testid="daily-chart">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="v2-range" role="group" aria-label="Chart range">
          {CHIPS.map((chip) => (
            <button key={chip.key} type="button" aria-pressed={pressed === chip.key} onClick={() => setWin(rangeWindow(points, chip.key, today))}>
              {chip.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5" role="toolbar" aria-label="Chart tools">
          <button type="button" className="v2-icon-btn !h-8 !w-8" aria-label="Zoom in" onClick={() => zoom(0.5)}><ZoomIn className="h-3.5 w-3.5" /></button>
          <button type="button" className="v2-icon-btn !h-8 !w-8" aria-label="Zoom out" onClick={() => zoom(2)}><ZoomOut className="h-3.5 w-3.5" /></button>
          <button type="button" className="v2-icon-btn !h-8 !w-8" aria-label="Reset range" onClick={() => setWin(rangeWindow(points, initialRange, today))}><Maximize2 className="h-3.5 w-3.5" /></button>
          <button type="button" className="v2-icon-btn !h-8 !w-8" aria-label={mode === "area" ? "Show bars" : "Show line"} onClick={() => setMode(mode === "area" ? "bars" : "area")}>
            {mode === "area" ? <BarChart3 className="h-3.5 w-3.5" /> : <LineIcon className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      <div
        ref={wrap}
        className="relative select-none rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-[var(--g2)]"
        style={{ height, touchAction: "pan-y" }}
        tabIndex={0}
        role="application"
        aria-roledescription="daily production chart"
        aria-label={`Daily production, ${slice.length} days. Use left and right arrow keys to read each day.`}
        onPointerMove={onMove}
        onPointerDown={onMove}
        onPointerLeave={(event) => { if (event.pointerType !== "touch") setHover(null); }}
        onKeyDown={onKey}
        onBlur={() => setHover(null)}
      >
        <svg width={width} height={height} className="absolute inset-0 overflow-visible" aria-hidden>
          <defs>
            <linearGradient id="dcArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" style={{ stopColor: "var(--g2)" }} stopOpacity="0.5" />
              <stop offset="100%" style={{ stopColor: "var(--g2)" }} stopOpacity="0.02" />
            </linearGradient>
            <linearGradient id="dcBar" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" style={{ stopColor: "var(--g3)" }} />
              <stop offset="100%" style={{ stopColor: "var(--g0)" }} />
            </linearGradient>
          </defs>
          {ticks.map((tick) => (
            <g key={tick}>
              <line x1={padL} x2={width - padR} y1={yOf(tick)} y2={yOf(tick)} stroke="var(--color-line)" strokeDasharray={tick === 0 ? undefined : "2 5"} opacity={tick === 0 ? 0.9 : 0.6} />
              <text x={width - padR + 8} y={yOf(tick) + 3.5} fontSize="10" fill="var(--color-muted)">{tick === 0 ? "$0" : `$${compact(tick)}`}</text>
            </g>
          ))}
          {xTicks.map((index) => (
            <text key={index} x={xOf(index)} y={height - 9} fontSize="10" textAnchor={index === a ? "start" : index === b ? "end" : "middle"} fill="var(--color-muted)">{shortDate(points[index]!.day)}</text>
          ))}
          {mode === "area" ? (
            <g key={`area-${replayKey}-${a}-${b}`}>
              <path d={area} fill="url(#dcArea)" className={cn(motion && "v2-fadein")} />
              <path d={line} fill="none" stroke="var(--g2)" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" pathLength={1} className={cn(motion && "v2-stroke")} style={{ filter: "drop-shadow(0 0 6px var(--g2))" }} />
            </g>
          ) : (
            <g key={`bars-${replayKey}-${a}-${b}`}>
              {slice.map((p, i) => {
                const h = Math.max(p.premium > 0 ? 2 : 0, innerH - (yOf(p.premium) - padT));
                return <rect key={p.day} x={xOf(a + i) - barW / 2} y={padT + innerH - h} width={barW} height={h} rx={Math.min(3, barW / 3)} fill="url(#dcBar)" className={cn(motion && "v2-rise-bar")} style={motion ? { animationDelay: `${Math.min(700, i * 14)}ms` } : undefined} />;
              })}
            </g>
          )}
          {slice.length <= 62 ? slice.map((p, i) => p.deals > 0 ? <circle key={p.day} cx={xOf(a + i)} cy={yOf(p.premium)} r={mode === "area" ? 3 : 0} fill="var(--color-paper)" stroke="var(--g2)" strokeWidth="1.6" /> : null) : null}
          {active ? (
            <g>
              <line x1={activeX} x2={activeX} y1={padT} y2={padT + innerH} stroke="var(--g3)" strokeDasharray="4 4" opacity="0.9" />
              <circle cx={activeX} cy={yOf(active.premium)} r="6" fill="var(--g2)" opacity="0.35" />
              <circle cx={activeX} cy={yOf(active.premium)} r="3.6" fill="#fff" stroke="var(--g2)" strokeWidth="2" />
            </g>
          ) : null}
        </svg>
        {active ? (
          <>
            <div className="v2-pill-date pointer-events-none absolute z-10 -translate-x-1/2 rounded-md bg-[var(--g2)] px-2 py-0.5 text-[10px] font-semibold text-[color:var(--color-on-accent)]" style={{ left: Math.max(30, Math.min(width - padR - 20, activeX)), top: height - 24 }}>
              {shortDate(active.day)}
            </div>
            <div
              key={active.day}
              data-testid="chart-tooltip"
              role="status"
              className={cn("pointer-events-none absolute z-10 w-[11.5rem] -translate-x-1/2 rounded-xl border border-[var(--g2)]/50 bg-[var(--color-card)] p-3 shadow-[0_12px_40px_-8px_#000]", motion && "v2-tip")}
              style={{ left: tipLeft, top: Math.max(0, Math.min(padT + innerH - 96, yOf(active.premium) - 104)) }}
            >
              <p className="text-[11px] font-medium text-muted">{longDate(active.day)}</p>
              <p className="mt-1.5 flex items-baseline justify-between text-sm text-ink">
                <span className="text-muted">Deals posted</span>
                <span className="font-semibold tabular-nums">{active.deals}</span>
              </p>
              <p className="flex items-baseline justify-between text-sm text-ink">
                <span className="text-muted">Total AP</span>
                <span className="font-semibold tabular-nums text-teal">{money(active.premium)}</span>
              </p>
            </div>
          </>
        ) : null}
      </div>

      <RangeStrip points={points} win={[a, b]} onChange={setWin} />
      <p className="mt-2 text-xs text-muted" aria-live="polite">
        {shortDate(points[a]?.day ?? today)} to {shortDate(points[b]?.day ?? today)}: {money(total)} AP on {deals} {deals === 1 ? "deal" : "deals"}
      </p>
    </div>
  );
}

function RangeStrip({ points, win, onChange }: { points: DailyPoint[]; win: [number, number]; onChange: (w: [number, number]) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<null | { kind: "left" | "right" | "move"; startX: number; win: [number, number] }>(null);
  const n = points.length;
  const H = 40;
  const [w, setW] = useState(600);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setW(Math.max(200, el.clientWidth)));
    observer.observe(el);
    setW(Math.max(200, el.clientWidth));
    return () => observer.disconnect();
  }, []);
  const max = Math.max(1, ...points.map((p) => p.premium));
  const x = (i: number) => (i / Math.max(1, n - 1)) * w;
  const path = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${(H - 4 - (p.premium / max) * (H - 10)).toFixed(1)}`).join(" ");
  const left = x(win[0]);
  const right = x(win[1]);
  const begin = (kind: "left" | "right" | "move") => (event: PointerEvent<HTMLElement>) => {
    event.stopPropagation();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    drag.current = { kind, startX: event.clientX, win };
  };
  const move = (event: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || n < 2) return;
    const delta = Math.round(((event.clientX - d.startX) / w) * (n - 1));
    let [s, e] = d.win;
    if (d.kind === "left") s = Math.max(0, Math.min(e - 4, s + delta));
    else if (d.kind === "right") e = Math.min(n - 1, Math.max(s + 4, e + delta));
    else {
      const size = e - s;
      s = Math.max(0, Math.min(n - 1 - size, s + delta));
      e = s + size;
    }
    onChange([s, e]);
  };
  const end = () => { drag.current = null; };
  if (n < 2) return null;
  return (
    <div ref={ref} className="relative mt-2 h-10 touch-none overflow-hidden rounded-lg border border-line bg-[color:var(--color-paper)]/50" data-testid="range-strip">
      <svg width={w} height={H} className="absolute inset-0" aria-hidden>
        <path d={path} fill="none" stroke="var(--color-muted)" strokeWidth="1.2" opacity="0.7" />
      </svg>
      <div className="absolute inset-y-0 left-0 bg-black/45" style={{ width: left }} />
      <div className="absolute inset-y-0 right-0 bg-black/45" style={{ width: w - right }} />
      <div className="absolute inset-y-0 cursor-grab border-y border-[var(--g2)] bg-[var(--g2)]/10" style={{ left, width: Math.max(8, right - left) }} onPointerDown={begin("move")} onPointerMove={move} onPointerUp={end} aria-label="Visible range">
        <span className="absolute inset-y-0 -left-1 w-2.5 cursor-ew-resize rounded-sm bg-[var(--g2)]" onPointerDown={begin("left")} onPointerMove={move} onPointerUp={end} role="slider" aria-label="Range start" aria-valuenow={win[0]} aria-valuemin={0} aria-valuemax={n - 1} />
        <span className="absolute inset-y-0 -right-1 w-2.5 cursor-ew-resize rounded-sm bg-[var(--g2)]" onPointerDown={begin("right")} onPointerMove={move} onPointerUp={end} role="slider" aria-label="Range end" aria-valuenow={win[1]} aria-valuemin={0} aria-valuemax={n - 1} />
      </div>
    </div>
  );
}

export function useChartPoints(points: DailyPoint[]) {
  return useMemo(() => points, [points]);
}
