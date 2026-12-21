import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { ApiError, api } from "../lib/api";
import { cn } from "../lib/cn";
import { CountText } from "./motion";

export function money(value: number | null | undefined, cents = false): string {
  if (value == null || !Number.isFinite(value)) return "$0";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: cents ? 2 : 0 }).format(value);
}

export function compact(value: number): string {
  if (Math.abs(value) >= 1000) return `${(value / 1000).toFixed(value >= 10000 ? 0 : 1)}k`;
  return String(Math.round(value));
}

export function pct(value: number | null | undefined): string {
  return value == null || !Number.isFinite(value) ? "Not set" : `${Math.round(value * 100)}%`;
}

export function day(iso: string | null | undefined, withYear = false): string {
  if (!iso) return "";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", ...(withYear ? { year: "numeric" } : {}), timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d)));
}

export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(Boolean(path));
  const load = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    try {
      setData(await api<T>(path));
      setError("");
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not load.");
    } finally {
      setLoading(false);
    }
  }, [path]);
  useEffect(() => {
    void load();
    const refresh = () => void load();
    window.addEventListener("retain:refresh", refresh);
    return () => window.removeEventListener("retain:refresh", refresh);
  }, [load]);
  return { data, error, loading, reload: load };
}

export function Card({ className, children, delay = 0 }: { className?: string; children: ReactNode; delay?: number }) {
  return (
    <section className={cn("v2-card v2-rise p-4 sm:p-5", className)} style={{ animationDelay: `${delay}ms` }}>
      {children}
    </section>
  );
}

export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("v2-eyebrow text-[11px] font-semibold uppercase tracking-[0.2em] text-teal", className)}>{children}</p>;
}

export function PageHead({ eyebrow, title, right }: { eyebrow: string; title: ReactNode; right?: ReactNode }) {
  return (
    <header className="v2-rise mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <Eyebrow>{eyebrow}</Eyebrow>
        <h1 className="mt-1 font-display text-3xl leading-tight text-ink sm:text-4xl">{title}</h1>
      </div>
      {right}
    </header>
  );
}

export function Ring({ value, size = 112, stroke = 10, label, sub, tone = "gold" }: { value: number; size?: number; stroke?: number; label: ReactNode; sub?: ReactNode; tone?: "gold" | "green" | "red" }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const timer = window.setTimeout(() => setShown(Math.max(0, Math.min(1, value))), 60);
    return () => window.clearTimeout(timer);
  }, [value]);
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const color = tone === "green" ? "#5fbf8a" : tone === "red" ? "#e07a7a" : "url(#v2gold)";
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <defs>
          <linearGradient id="v2gold" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" style={{ stopColor: "var(--g4)" }} />
            <stop offset="55%" style={{ stopColor: "var(--g2)" }} />
            <stop offset="100%" style={{ stopColor: "var(--g0)" }} />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={stroke} className="v2-ring-track" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - shown)}
          className="v2-ring-fill"
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          <div className="text-lg font-semibold leading-none text-ink">{label}</div>
          {sub ? <div className="mt-1 text-[10px] uppercase tracking-wider text-muted">{sub}</div> : null}
        </div>
      </div>
    </div>
  );
}

export function Bar({ value, tone = "gold", className }: { value: number; tone?: "gold" | "green" | "red" | "muted"; className?: string }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const timer = window.setTimeout(() => setShown(Math.max(0, Math.min(1, value))), 60);
    return () => window.clearTimeout(timer);
  }, [value]);
  const fill = tone === "green" ? "bg-[#5fbf8a]" : tone === "red" ? "bg-danger" : tone === "muted" ? "bg-muted" : "bg-gradient-to-r from-[var(--g0)] via-[var(--g2)] to-[var(--g4)]";
  return (
    <div className={cn("h-2 w-full overflow-hidden rounded-full bg-line", className)}>
      <div className={cn("v2-bar-fill h-full rounded-full", fill)} style={{ width: `${shown * 100}%` }} />
    </div>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: "good" | "bad" }) {
  return (
    <div className="rounded-2xl border border-line bg-paper/40 p-3">
      <p className="text-[11px] uppercase tracking-wider text-muted">{label}</p>
      <p className={cn("mt-1 text-xl font-semibold text-ink", tone === "good" && "text-[#5fbf8a]", tone === "bad" && "text-danger")}>{typeof value === "string" ? <CountText text={value} /> : value}</p>
      {hint ? <p className="mt-0.5 text-[11px] text-muted">{hint}</p> : null}
    </div>
  );
}

export function Pill({ children, tone = "gold", className }: { children: ReactNode; tone?: "gold" | "green" | "red" | "muted"; className?: string }) {
  const tones = {
    gold: "border-teal/40 bg-teal/10 text-teal",
    green: "border-[#5fbf8a]/40 bg-[#5fbf8a]/10 text-[#5fbf8a]",
    red: "border-danger/40 bg-danger/10 text-danger",
    muted: "border-line bg-paper/40 text-muted",
  };
  return <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium", tones[tone], className)}>{children}</span>;
}

function confettiColors(): string[] {
  if (typeof document === "undefined") return ["#d4af37", "#f5e6a8", "#b8962e", "#ffffff", "#9c7a1f"];
  const style = getComputedStyle(document.documentElement);
  const read = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
  return [read("--g2", "#d4af37"), read("--g4", "#f5e6a8"), read("--g1", "#b8962e"), "#ffffff", read("--g0", "#9c7a1f")];
}

export function Confetti({ pieces = 120 }: { pieces?: number }) {
  const bits = useMemo(
    () =>
      Array.from({ length: pieces }, (_, index) => ({
        left: Math.random() * 100,
        delay: Math.random() * 0.6,
        dur: 2.2 + Math.random() * 1.6,
        drift: (Math.random() - 0.5) * 240,
        color: confettiColors()[index % 5],
        rotate: Math.random() * 360,
      })),
    [pieces],
  );
  return (
    <div className="v2-confetti" aria-hidden>
      {bits.map((bit, index) => (
        <i
          key={index}
          style={{
            left: `${bit.left}%`,
            background: bit.color,
            transform: `rotate(${bit.rotate}deg)`,
            ["--delay" as string]: `${bit.delay}s`,
            ["--dur" as string]: `${bit.dur}s`,
            ["--drift" as string]: `${bit.drift}px`,
          }}
        />
      ))}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed border-line p-4 text-center text-sm text-muted">{children}</p>;
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (value: T) => void }) {
  return (
    <div className="inline-flex rounded-full border border-line bg-paper/40 p-1">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          className={cn("v2-tap rounded-full px-3 py-1 text-xs font-medium", value === option.value ? "bg-teal text-[color:var(--color-on-accent,#0a0a0a)]" : "text-muted hover:text-ink")}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function refreshAll() {
  window.dispatchEvent(new Event("retain:refresh"));
}

export const METRIC_LABEL: Record<string, string> = {
  premium: "Premium",
  policies: "Policies",
  dials: "Dials",
  contacts: "Contacts",
  appointments: "Appointments",
  presentations: "Presentations",
  closes: "Closes",
};

export function goalValue(metric: string, value: number): string {
  return metric === "premium" ? money(value) : String(Math.round(value));
}
