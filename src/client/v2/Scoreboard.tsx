import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import type { DailyPoint } from "../../domain/production";
import { rangeWindow, type RangeKey } from "./DailyChart";
import { useMotion } from "./motion";
import { runningTotal } from "./TotalApChart";
import { money } from "./ui";

export type ScoreboardDeal = {
  id: string;
  soldDate: string;
  clientName: string;
  agentName?: string | null;
  carrier: string;
  ap: number;
};

type Particle = { x: number; y: number; vx: number; vy: number; life: number; color: string };

function shortDay(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year!, month! - 1, day)));
}

function forceCrush() {
  try {
    return new URLSearchParams(window.location.search).get("crush") === "1";
  } catch {
    return false;
  }
}

export function Scoreboard({
  points,
  today,
  range,
  totalAp,
  dealCount,
  chargebackCount,
  chargebackAmount,
  goal,
  monthAp,
  feed,
  teamMode,
  replayKey,
}: {
  points: DailyPoint[];
  today: string;
  range: RangeKey;
  totalAp: number;
  dealCount: number;
  chargebackCount: number;
  chargebackAmount: number;
  goal: number | null;
  monthAp: number;
  feed: ScoreboardDeal[];
  teamMode: boolean;
  replayKey: string;
}) {
  const motion = useMotion();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [playId, setPlayId] = useState(0);
  const [celebrating, setCelebrating] = useState(false);
  const over = Boolean(goal && goal > 0 && monthAp > goal) || forceCrush();
  const overPct = goal && goal > 0 ? Math.round(((monthAp - goal) / goal) * 100) : 0;
  const goalPct = goal && goal > 0 ? monthAp / goal : 0;

  const series = useMemo(() => {
    const [start, end] = rangeWindow(points, range, today);
    return runningTotal(points).slice(start, end + 1);
  }, [points, range, today]);

  useEffect(() => {
    if (!over) {
      setCelebrating(false);
      return;
    }
    setCelebrating(true);
    if (!motion) return;
    const timer = window.setTimeout(() => setCelebrating(false), 5200);
    return () => window.clearTimeout(timer);
  }, [over, motion, playId, replayKey]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let frame = 0;
    let running = true;
    let visible = true;
    let start = performance.now();
    const particles: Particle[] = [];
    const reduced = !motion;

    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const width = Math.max(1, wrap.clientWidth);
      const height = Math.max(1, wrap.clientHeight);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const burst = (x: number, y: number) => {
      for (let i = 0; i < 28; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 40 + Math.random() * 160;
        particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 40,
          life: 1,
          color: Math.random() > 0.5 ? "#D4AF37" : "#ffb81c",
        });
      }
    };

    let bursted = false;
    const draw = (now: number) => {
      if (!running) return;
      if (!visible) {
        frame = requestAnimationFrame(draw);
        return;
      }
      const width = wrap.clientWidth;
      const height = wrap.clientHeight;
      const elapsed = reduced ? 4 : (now - start) / 1000;
      const progress = reduced ? 1 : Math.min(1, elapsed / 1.6);
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = "#070604";
      ctx.fillRect(0, 0, width, height);

      const padX = 10;
      const padTop = 12;
      const padBottom = 22;
      const plotW = Math.max(1, width - padX * 2);
      const plotH = Math.max(1, height - padTop - padBottom);
      const maxTotal = Math.max(goal ?? 0, series[series.length - 1]?.total ?? 0, 1);
      const cols = Math.max(1, series.length);
      const gap = Math.max(1, Math.min(4, plotW / cols / 4));
      const colW = Math.max(2, (plotW - gap * (cols - 1)) / cols);
      const rows = Math.max(8, Math.floor(plotH / 7));
      const pitch = plotH / rows;

      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < Math.ceil(plotW / 7); col++) {
          ctx.fillStyle = "#1c1812";
          ctx.beginPath();
          ctx.arc(padX + col * 7 + 3, padTop + row * pitch + pitch / 2, 1.3, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      series.forEach((point, index) => {
        const shown = point.total * progress;
        const lit = Math.max(point.total > 0 ? 1 : 0, Math.round((shown / maxTotal) * rows));
        const x = padX + index * (colW + gap);
        for (let row = 0; row < lit; row++) {
          const y = padTop + plotH - (row + 0.5) * pitch;
          const hot = hover === index;
          ctx.fillStyle = hot ? "#fff6d2" : point.day_ap > 0 ? "#ffb81c" : "#8a5608";
          ctx.shadowColor = hot ? "#ffe08a" : "#ffb81c";
          ctx.shadowBlur = hot ? 8 : 4;
          ctx.fillRect(x, y - pitch * 0.28, Math.max(2, colW), Math.max(2, pitch * 0.56));
        }
      });
      ctx.shadowBlur = 0;

      if (goal && goal > 0) {
        const y = padTop + plotH - (goal / maxTotal) * plotH;
        ctx.strokeStyle = over ? "#D4AF37" : "#00f0ff";
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(padX, y);
        ctx.lineTo(width - padX, y);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      if (celebrating && !reduced && !bursted && progress > 0.85) {
        bursted = true;
        const last = series.length - 1;
        const x = padX + last * (colW + gap) + colW / 2;
        const y = padTop + plotH * 0.35;
        burst(x, y);
        burst(width * 0.35, padTop + 20);
      }

      for (const particle of particles) {
        particle.x += particle.vx / 60;
        particle.y += particle.vy / 60;
        particle.vy += 180 / 60;
        particle.life -= 0.018;
        if (particle.life <= 0) continue;
        ctx.globalAlpha = Math.max(0, particle.life);
        ctx.fillStyle = particle.color;
        ctx.fillRect(particle.x, particle.y, 3, 3);
      }
      ctx.globalAlpha = 1;
      for (let i = particles.length - 1; i >= 0; i--) if (particles[i]!.life <= 0) particles.splice(i, 1);

      ctx.fillStyle = "#8f897b";
      ctx.font = "500 11px 'Saira Condensed', sans-serif";
      if (series[0]) ctx.fillText(shortDay(series[0].day), padX, height - 6);
      if (series.length > 1) {
        const label = shortDay(series[series.length - 1]!.day);
        ctx.fillText(label, width - padX - ctx.measureText(label).width, height - 6);
      }

      if (!reduced || particles.length) frame = requestAnimationFrame(draw);
    };

    const observer = new IntersectionObserver((entries) => {
      visible = entries.some((entry) => entry.isIntersecting);
    }, { threshold: 0.05 });
    observer.observe(wrap);
    const resizeObserver = new ResizeObserver(() => resize());
    resizeObserver.observe(wrap);
    resize();
    start = performance.now();
    frame = requestAnimationFrame(draw);
    return () => {
      running = false;
      cancelAnimationFrame(frame);
      observer.disconnect();
      resizeObserver.disconnect();
    };
  }, [series, goal, hover, motion, celebrating, over, replayKey, playId]);

  function onPointer(event: PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas || series.length === 0) return;
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const index = Math.max(0, Math.min(series.length - 1, Math.floor((x / rect.width) * series.length)));
    setHover(index);
  }

  const tip = hover != null ? series[hover] : null;
  const shownTotal = money(totalAp);

  return (
    <section className={`sb-board ${celebrating ? "sb-crush" : ""} ${over ? "sb-over" : ""}`} data-testid="scoreboard">
      <div className="sb-scan" aria-hidden="true" />
      {celebrating ? (
        <div className="sb-marquee" data-testid="goal-crushed" aria-live="polite">
          <span>GOAL CRUSHED</span>
          <span>GOAL CRUSHED</span>
          <span>GOAL CRUSHED</span>
        </div>
      ) : null}
      <div className="sb-main">
        <div className="sb-head">
          <div>
            <p className="sb-kicker">Total AP</p>
            <p className="sb-num" data-t={shownTotal} data-testid="scoreboard-ap">{shownTotal}</p>
            <p className="sb-sub">{dealCount} {dealCount === 1 ? "deal" : "deals"}{teamMode ? " on the team" : ""}</p>
          </div>
          <div className={`sb-ring ${over ? "sb-ring-gold" : ""}`} data-testid="scoreboard-ring">
            <svg viewBox="0 0 84 84" aria-hidden="true">
              <circle cx="42" cy="42" r="34" className="sb-ring-track" />
              <circle cx="42" cy="42" r="34" className="sb-ring-fill" style={{ strokeDasharray: `${Math.min(1, goalPct) * 213.6} 213.6` }} />
            </svg>
            <div>
              <b>{goal ? `${Math.round(goalPct * 100)}%` : "No goal"}</b>
              <span>{goal && monthAp > goal ? `+${overPct}% over goal` : "of goal"}</span>
            </div>
          </div>
          {over ? (
            <button type="button" className="sb-replay" onClick={() => setPlayId((value) => value + 1)}>Replay</button>
          ) : null}
        </div>
        <div className="sb-plot" ref={wrapRef}>
          <canvas ref={canvasRef} data-testid="scoreboard-canvas" onPointerMove={onPointer} onPointerLeave={() => setHover(null)} />
          {tip ? (
            <p className="sb-tip">{shortDay(tip.day)} · {money(tip.total)} running · {money(tip.day_ap)} that day</p>
          ) : null}
        </div>
        <ul className="sb-chips">
          <li>{goal ? `${Math.round(goalPct * 100)}% of goal` : "No goal set"}</li>
          <li>{dealCount} {dealCount === 1 ? "deal" : "deals"}</li>
          <li className={chargebackCount ? "sb-chip-bad" : ""}>{chargebackCount} chargeback{chargebackCount === 1 ? "" : "s"}{chargebackAmount ? `, ${money(chargebackAmount)}` : ""}</li>
        </ul>
      </div>
      <aside className="sb-feed" data-testid="scoreboard-feed">
        <p className="sb-feed-title">Deal feed</p>
        <ul>
          {feed.length ? feed.map((deal, index) => (
            <li key={deal.id} style={{ animationDelay: `${Math.min(index, 12) * 40}ms` }}>
              <span className="sb-feed-date">{shortDay(deal.soldDate)}</span>
              <span className="sb-feed-who">{teamMode ? deal.agentName || "Agent" : deal.clientName}</span>
              <span className="sb-feed-carrier">{deal.carrier || "Carrier"}</span>
              <span className="sb-feed-ap">{money(deal.ap)}</span>
            </li>
          )) : <li className="sb-feed-empty">No deals in this period.</li>}
        </ul>
      </aside>
    </section>
  );
}
