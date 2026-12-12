import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { DailyPoint } from "../../domain/production";
import { cn } from "../lib/cn";
import { rangeWindow, type RangeKey } from "./DailyChart";
import { useMotion } from "./motion";
import { compact, money } from "./ui";

/** Running Total AP as a smooth glowing area line. Reads the same daily series as the daily chart. */
export type ApPoint = { day: string; deals: number; day_ap: number; total: number };

export function runningTotal(points: DailyPoint[]): ApPoint[] {
  let total = 0;
  return points.map((point) => {
    total = Math.round((total + point.premium) * 100) / 100;
    return { day: point.day, deals: point.deals, day_ap: point.premium, total };
  });
}

/** Monotone cubic path through the points, so a running total never dips or overshoots between days. */
export function smoothPath(xs: number[], ys: number[]): string {
  const n = xs.length;
  if (n === 0) return "";
  if (n === 1) return `M${xs[0]!.toFixed(1)},${ys[0]!.toFixed(1)}`;
  const dx: number[] = [];
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(xs[i + 1]! - xs[i]!);
    slope.push((ys[i + 1]! - ys[i]!) / (dx[i] || 1));
  }
  const tangent: number[] = [slope[0]!];
  for (let i = 1; i < n - 1; i++) {
    tangent.push(slope[i - 1]! * slope[i]! <= 0 ? 0 : (slope[i - 1]! + slope[i]!) / 2);
  }
  tangent.push(slope[n - 2]!);
  for (let i = 0; i < n - 1; i++) {
    if (slope[i] === 0) {
      tangent[i] = 0;
      tangent[i + 1] = 0;
      continue;
    }
    const a = tangent[i]! / slope[i]!;
    const b = tangent[i + 1]! / slope[i]!;
    const h = Math.hypot(a, b);
    if (h > 3) {
      tangent[i] = (3 * a * slope[i]!) / h;
      tangent[i + 1] = (3 * b * slope[i]!) / h;
    }
  }
  let d = `M${xs[0]!.toFixed(1)},${ys[0]!.toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const step = dx[i]! / 3;
    d += ` C${(xs[i]! + step).toFixed(1)},${(ys[i]! + tangent[i]! * step).toFixed(1)} ${(xs[i + 1]! - step).toFixed(1)},${(ys[i + 1]! - tangent[i + 1]! * step).toFixed(1)} ${xs[i + 1]!.toFixed(1)},${ys[i + 1]!.toFixed(1)}`;
  }
  return d;
}

function longDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y!, m! - 1, d)));
}
function shortDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y!, m! - 1, d)));
}
function niceMax(value: number): number {
  if (value <= 0) return 1000;
  const pow = 10 ** Math.floor(Math.log10(value));
  const norm = value / pow;
  return (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * pow;
}

export function TotalApChart({ points, today, range, replayKey, goal }: { points: DailyPoint[]; today: string; range: RangeKey; replayKey: string; goal?: number | null }) {
  const motion = useMotion();
  const uid = useId().replace(/:/g, "");
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [hover, setHover] = useState<number | null>(null);

  const series = useMemo(() => {
    const [a, b] = rangeWindow(points, range, today);
    return runningTotal(points.slice(a, b + 1));
  }, [points, range, today]);
  const n = series.length;

  useEffect(() => setHover(null), [range, replayKey]);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setWidth(Math.max(240, el.clientWidth)));
    observer.observe(el);
    setWidth(Math.max(240, el.clientWidth));
    return () => observer.disconnect();
  }, []);

  const small = width < 520;
  const height = small ? 190 : 250;
  const padL = 6;
  const padR = small ? 40 : 52;
  const padT = 16;
  const padB = 28;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;
  const peak = series[n - 1]?.total ?? 0;
  // The goal line only joins the chart once the running total is a fair share of it, so early-month lines never flatten.
  const goalShown = goal && range === "month" && peak >= goal * 0.3 ? goal : null;
  const maxAp = niceMax(Math.max(peak, goalShown ?? 0) * 1.08);
  const xOf = (i: number) => padL + (n <= 1 ? innerW : (i / (n - 1)) * innerW);
  const yOf = (v: number) => padT + innerH - (v / maxAp) * innerH;
  const xs = series.map((_, i) => xOf(i));
  const ys = series.map((p) => yOf(p.total));
  const line = smoothPath(xs, ys);
  const area = n ? `${line} L${xs[n - 1]!.toFixed(1)},${yOf(0)} L${xs[0]!.toFixed(1)},${yOf(0)} Z` : "";
  const ticks = [0, 0.5, 1].map((t) => t * maxAp);
  const tickCount = small ? 3 : 5;
  const xTicks = n ? Array.from(new Set(Array.from({ length: Math.min(tickCount, n) }, (_, i) => Math.round((i / Math.max(1, Math.min(tickCount, n) - 1)) * (n - 1))))) : [];

  const indexFromX = (clientX: number) => {
    const box = wrap.current?.getBoundingClientRect();
    if (!box || n === 0) return null;
    const ratio = (clientX - box.left - padL) / innerW;
    return Math.max(0, Math.min(n - 1, Math.round(ratio * (n - 1))));
  };
  const onMove = (event: PointerEvent<HTMLDivElement>) => {
    const next = indexFromX(event.clientX);
    if (next != null) setHover(next);
  };
  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const current = hover ?? n - 1;
    if (event.key === "ArrowLeft") setHover(Math.max(0, current - 1));
    else if (event.key === "ArrowRight") setHover(Math.min(n - 1, current + 1));
    else if (event.key === "Home") setHover(0);
    else if (event.key === "End") setHover(n - 1);
    else if (event.key === "Escape") setHover(null);
    else return;
    event.preventDefault();
  };

  const active = hover != null ? series[hover] : null;
  const activeX = hover != null ? xOf(hover) : 0;
  const tipLeft = Math.max(84, Math.min(width - padR - 20, activeX));
  const last = series[n - 1];
  const dealsTotal = series.reduce((sum, p) => sum + p.deals, 0);

  if (n === 0) return null;
  return (
    <div data-testid="total-ap-chart" className="mt-5">
      <div className="mb-1 flex items-center justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-muted">Total AP, running</p>
        <p className="text-[11px] text-muted">{shortDate(series[0]!.day)} to {shortDate(series[n - 1]!.day)}</p>
      </div>
      <div
        ref={wrap}
        className="relative select-none rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-[var(--g2)]"
        style={{ height, touchAction: "pan-y" }}
        tabIndex={0}
        role="application"
        aria-roledescription="total AP chart"
        aria-label={`Running total AP over ${n} days, ${money(peak)} so far. Use left and right arrow keys to read each day.`}
        onPointerMove={onMove}
        onPointerDown={onMove}
        onPointerLeave={(event) => { if (event.pointerType !== "touch") setHover(null); }}
        onKeyDown={onKey}
        onBlur={() => setHover(null)}
      >
        <svg width={width} height={height} className="absolute inset-0 overflow-visible" aria-hidden>
          <defs>
            <linearGradient id={`${uid}-area`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" style={{ stopColor: "var(--g2)" }} stopOpacity="0.55" />
              <stop offset="60%" style={{ stopColor: "var(--g2)" }} stopOpacity="0.14" />
              <stop offset="100%" style={{ stopColor: "var(--g2)" }} stopOpacity="0" />
            </linearGradient>
            <linearGradient id={`${uid}-line`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" style={{ stopColor: "var(--g1, var(--g2))" }} />
              <stop offset="55%" style={{ stopColor: "var(--g2)" }} />
              <stop offset="100%" style={{ stopColor: "var(--g3)" }} />
            </linearGradient>
            <filter id={`${uid}-glow`} x="-10%" y="-40%" width="120%" height="180%">
              <feGaussianBlur stdDeviation="5" />
            </filter>
          </defs>
          {ticks.map((tick) => (
            <g key={tick}>
              <line x1={padL} x2={width - padR} y1={yOf(tick)} y2={yOf(tick)} stroke="var(--color-line)" strokeDasharray={tick === 0 ? undefined : "2 6"} opacity={tick === 0 ? 0.9 : 0.55} />
              <text x={width - padR + 8} y={yOf(tick) + 3.5} fontSize="10" fill="var(--color-muted)">{tick === 0 ? "$0" : `$${compact(tick)}`}</text>
            </g>
          ))}
          {goalShown ? (
            <g>
              <line x1={padL} x2={width - padR} y1={yOf(goalShown)} y2={yOf(goalShown)} stroke="var(--g3)" strokeDasharray="6 5" opacity="0.8" />
              <text x={padL + 4} y={yOf(goalShown) - 5} fontSize="10" fill="var(--g3)">Goal {money(goalShown)}</text>
            </g>
          ) : null}
          {xTicks.map((i) => (
            <text key={i} x={xOf(i)} y={height - 8} fontSize="10" textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"} fill="var(--color-muted)">{shortDate(series[i]!.day)}</text>
          ))}
          <g key={`${replayKey}-${range}`}>
            <path d={area} fill={`url(#${uid}-area)`} className={cn(motion && "v2-fadein")} />
            <path d={line} fill="none" stroke="var(--g2)" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" opacity="0.55" filter={`url(#${uid}-glow)`} pathLength={1} className={cn(motion && "v2-stroke")} />
            <path d={line} fill="none" stroke={`url(#${uid}-line)`} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" pathLength={1} className={cn(motion && "v2-stroke")} data-testid="total-ap-line" />
          </g>
          {n > 1 && peak > 0 ? (
            <g className={cn(motion && "v2-fadein")}>
              {motion ? <circle cx={xs[n - 1]} cy={ys[n - 1]} r="9" fill="var(--g2)" opacity="0.25"><animate attributeName="r" values="5;13;5" dur="2.4s" repeatCount="indefinite" /><animate attributeName="opacity" values="0.45;0;0.45" dur="2.4s" repeatCount="indefinite" /></circle> : null}
              <circle cx={xs[n - 1]} cy={ys[n - 1]} r="4.2" fill="#fff" stroke="var(--g2)" strokeWidth="2.2" />
            </g>
          ) : null}
          {active ? (
            <g>
              <line x1={activeX} x2={activeX} y1={padT} y2={padT + innerH} stroke="var(--g3)" strokeDasharray="4 4" opacity="0.9" />
              <circle cx={activeX} cy={yOf(active.total)} r="7" fill="var(--g2)" opacity="0.35" />
              <circle cx={activeX} cy={yOf(active.total)} r="4" fill="#fff" stroke="var(--g2)" strokeWidth="2" />
            </g>
          ) : null}
        </svg>
        {active ? (
          <div
            key={active.day}
            data-testid="total-ap-tooltip"
            role="status"
            className={cn("pointer-events-none absolute z-10 w-[11.5rem] -translate-x-1/2 rounded-xl border border-[var(--g2)]/50 bg-[var(--color-card)] p-3 shadow-[0_12px_40px_-8px_#000]", motion && "v2-tip")}
            style={{ left: tipLeft, top: Math.max(0, Math.min(padT + innerH - 100, yOf(active.total) - 108)) }}
          >
            <p className="text-[11px] font-medium text-muted">{longDate(active.day)}</p>
            <p className="mt-1.5 flex items-baseline justify-between text-sm text-ink"><span className="text-muted">Total AP</span><span className="font-semibold tabular-nums text-teal">{money(active.total)}</span></p>
            <p className="flex items-baseline justify-between text-sm text-ink"><span className="text-muted">That day</span><span className="font-semibold tabular-nums">{money(active.day_ap)}</span></p>
            <p className="flex items-baseline justify-between text-sm text-ink"><span className="text-muted">Deals posted</span><span className="font-semibold tabular-nums">{active.deals}</span></p>
          </div>
        ) : null}
      </div>
      <p className="mt-1 text-xs text-muted" aria-live="polite">{money(last?.total ?? 0)} AP on {dealsTotal} {dealsTotal === 1 ? "deal" : "deals"}. Hover or tap the line to read any day.</p>
    </div>
  );
}
