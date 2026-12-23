import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router";
import { Flame } from "lucide-react";
import { useAuth } from "../auth";
import { Card, useApi } from "./ui";

type Board = {
  today: string;
  month: string;
  days: { day: string; deals: number; hatTrick: boolean }[];
  periods: { today: number; week: number; month: number; quarter: number; half: number; year: number };
  monthCount: number;
  yearCount: number;
  allTime: number;
  bestStreak: number;
  todayDeals: number;
  nudge: string;
  roster: { id: string; name: string }[];
};

const PERIODS = [
  ["today", "Today"],
  ["week", "This week"],
  ["month", "This month"],
  ["quarter", "This quarter"],
  ["half", "This half"],
  ["year", "This year"],
] as const;

export function HatTrickChip({ scope = "personal" }: { scope?: "personal" | "team" }) {
  const { data } = useApi<Board>(`/api/v2/hat-tricks?scope=${scope}`);
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLSpanElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    const place = () => {
      const chip = buttonRef.current?.getBoundingClientRect();
      if (!chip) return;
      const width = popRef.current?.offsetWidth || 208;
      const height = popRef.current?.offsetHeight || 180;
      const gap = 8;
      const roomRight = window.innerWidth - chip.right - gap;
      let left = chip.right + gap;
      let top = chip.top;
      if (roomRight < width) {
        left = Math.max(gap, Math.min(chip.left, window.innerWidth - width - gap));
        top = chip.bottom + gap;
      }
      if (top + height > window.innerHeight - gap) top = Math.max(gap, Math.min(chip.bottom + gap, window.innerHeight - height - gap));
      setPos({ top, left });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, data]);

  if (!data) return null;
  return (
    <span className="relative inline-flex">
      <button ref={buttonRef} type="button" className="inline-flex items-center gap-1 rounded-full border border-[#D4AF37]/60 bg-[#D4AF37]/15 px-2 py-0.5 text-[11px] font-semibold text-[#D4AF37]" data-testid="hat-trick-chip" onClick={() => setOpen((value) => !value)}>
        <Flame className="h-3 w-3" /> Hat tricks: {data.periods.week} this week
      </button>
      {open ? createPortal(
        <span
          ref={popRef}
          className="fixed z-[80] w-52 rounded-xl border border-[#D4AF37]/40 bg-[#0a0a0a] p-2 text-left text-[11px] text-ink shadow-xl"
          style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999 }}
          data-testid="hat-trick-popover"
        >
          {PERIODS.map(([key, label]) => (
            <span key={key} className="flex justify-between gap-2 py-0.5"><span className="text-muted">{label}</span><span className="tabular-nums">{data.periods[key]}</span></span>
          ))}
          {scope === "personal" ? <span className="mt-1 block text-muted">{data.nudge}</span> : null}
        </span>,
        document.body,
      ) : null}
    </span>
  );
}

export function HatTrickHomeCard() {
  const { data } = useApi<Board>("/api/v2/hat-tricks?scope=personal");
  return (
    <Link to="/progress#hat-tricks" className="v2-card v2-rise flex items-center justify-between gap-3 p-4" data-testid="hat-trick-home">
      <span className="flex items-center gap-2 text-sm text-ink"><Flame className="h-4 w-4 text-[#D4AF37]" /> Hat tricks this month: {data?.monthCount ?? 0}</span>
      <span className="text-xs text-[#D4AF37]">Calendar</span>
    </Link>
  );
}

export function HatTrickCalendar() {
  const { agent } = useAuth();
  const canManage = Boolean(agent?.managerPortal || agent?.teamRole === "manager" || agent?.platformOwner);
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [agentId, setAgentId] = useState("");
  const query = `/api/v2/hat-tricks?month=${month}${agentId ? `&agentId=${agentId}` : ""}`;
  const { data, error } = useApi<Board>(query);
  const cells = useMemo(() => monthCells(month), [month]);
  const byDay = new Map((data?.days ?? []).map((row) => [row.day, row]));

  function shift(delta: number) {
    const [year, mon] = month.split("-").map(Number);
    const next = new Date(Date.UTC(year!, mon! - 1 + delta, 1));
    setMonth(next.toISOString().slice(0, 7));
  }

  return (
    <Card delay={80}>
      <div id="hat-tricks" className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold text-ink"><Flame className="h-4 w-4 text-[#D4AF37]" /> Hat tricks</h2>
        <div className="flex items-center gap-2">
          <button type="button" className="rounded-full border border-line px-2 py-1 text-xs text-muted" onClick={() => shift(-1)}>Prev</button>
          <span className="text-sm tabular-nums text-ink">{month}</span>
          <button type="button" className="rounded-full border border-line px-2 py-1 text-xs text-muted" onClick={() => shift(1)}>Next</button>
        </div>
      </div>
      {canManage && data?.roster.length ? (
        <label className="mt-3 block text-xs text-muted">Agent
          <select className="v2-select mt-1 block" value={agentId || agent?.id || ""} onChange={(event) => setAgentId(event.target.value === agent?.id ? "" : event.target.value)}>
            {data.roster.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select>
        </label>
      ) : null}
      {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}
      <div className="mt-3 grid grid-cols-7 gap-1 text-center text-[11px] text-muted">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((label) => <span key={label}>{label}</span>)}
        {cells.map((day, index) => {
          const row = day ? byDay.get(day) : undefined;
          const count = row?.deals ?? 0;
          return (
            <button key={day ?? `blank-${index}`} type="button" title={day ? `${count} ${count === 1 ? "deal" : "deals"}` : undefined} className={`min-h-12 rounded-lg border px-1 py-1 ${row?.hatTrick ? "border-[#D4AF37] bg-[#D4AF37]/20 text-[#D4AF37]" : "border-line/70 text-ink"}`}>
              {day ? <span className="block tabular-nums">{Number(day.slice(8))}</span> : null}
              {row?.hatTrick ? <Flame className="mx-auto h-3 w-3" /> : null}
              {day ? <span className="block tabular-nums text-[10px] text-muted">{count}</span> : null}
            </button>
          );
        })}
      </div>
      {data ? (
        <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-muted sm:grid-cols-4">
          <p>This month <b className="text-ink">{data.monthCount}</b></p>
          <p>This year <b className="text-ink">{data.yearCount}</b></p>
          <p>All time <b className="text-ink">{data.allTime}</b></p>
          <p>Best streak <b className="text-ink">{data.bestStreak}</b></p>
        </div>
      ) : null}
    </Card>
  );
}

function monthCells(month: string): (string | null)[] {
  const [year, mon] = month.split("-").map(Number);
  const first = new Date(Date.UTC(year!, mon! - 1, 1));
  const pad = (first.getUTCDay() + 6) % 7;
  const last = new Date(Date.UTC(year!, mon!, 0)).getUTCDate();
  const cells: (string | null)[] = Array.from({ length: pad }, () => null);
  for (let day = 1; day <= last; day += 1) cells.push(`${month}-${String(day).padStart(2, "0")}`);
  return cells;
}
