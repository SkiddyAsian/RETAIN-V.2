import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Link } from "react-router";
import { ArrowRight, CalendarClock, ChevronDown, Crown, Flame, HeartHandshake, LifeBuoy, PartyPopper, PhoneCall, ShieldAlert, ThumbsUp, Users, Wallet, Sprout } from "lucide-react";
import { cn } from "../lib/cn";
import type { Mood, Todo } from "../../domain/agencyHq";
import { Particles, firstTimeThisSession, useMotion } from "./motion";
import { pipelineDispositionOptions } from "../../domain/disposition";
import { isPipelineStatus } from "../../domain/pipeline";
import { ApiError, api } from "../lib/api";
import { InlineDisposition } from "./InlineDisposition";
import { Confetti, Empty, Eyebrow, money, refreshAll, useApi } from "./ui";

type ClientDeal = {
  id: string;
  agentName: string;
  viewOnly: boolean;
  clientName: string;
  carrier: string;
  pipeline: string;
  soldDate: string;
};

type Person = {
  id: string;
  name: string;
  role: string;
  mood: Mood;
  moodWord: string;
  percent: number;
  hasGoal: boolean;
  premium: number;
  monthDeals: number;
  weekDeals: number;
  streak: number;
  lastActive: string | null;
  lastActiveDays: number | null;
  helpReason: string | null;
};

type Data = {
  today: string;
  me: { name: string; firstName: string; mood: Mood; moodWord: string; percent: number; hasGoal: boolean; sentence: string; dealsToGo: number | null; premium: number; goal: number; monthDeals: number; streak: number; level: number; rank: string };
  group: { percent: number; hasGoal: boolean; premium: number; size: number };
  hasTeam: boolean;
  people: Person[];
  top: { id: string; name: string; premium: number; monthDeals: number; streak: number } | null;
  needHelp: { id: string; name: string; reason: string | null }[];
  todos: Todo[];
};

const MOOD: Record<Mood, { color: string; icon: typeof Flame; soft: string }> = {
  fire: { color: "#4fd08a", icon: Flame, soft: "On track or ahead" },
  keep: { color: "#f5b942", icon: Sprout, soft: "Getting there" },
  help: { color: "#ff6b81", icon: LifeBuoy, soft: "Could use a hand" },
  new: { color: "#8aa0b8", icon: Sprout, soft: "Just getting started" },
};

const TODO_ICON = { money: Wallet, phone: PhoneCall, people: Users, shield: ShieldAlert, check: ThumbsUp, clock: CalendarClock } as const;
const TODO_COLOR = { red: "#ff6b81", gold: "var(--g2)", green: "#4fd08a" } as const;

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "?";
}

function MoodChip({ mood, word, big = false }: { mood: Mood; word: string; big?: boolean }) {
  const { color, icon: Icon } = MOOD[mood];
  return (
    <span
      className={cn("inline-flex items-center gap-1.5 rounded-full border font-semibold", big ? "px-4 py-1.5 text-base" : "px-3 py-1 text-sm", mood === "fire" && "hq-pulse")}
      style={{ "--hq": color, color, borderColor: `color-mix(in srgb, ${color} 55%, transparent)`, background: `color-mix(in srgb, ${color} 14%, transparent)` } as CSSProperties}
      data-mood={mood}
    >
      <Icon className={cn(big ? "h-5 w-5" : "h-4 w-4", mood === "fire" && "v2-flame")} aria-hidden /> {word}
    </span>
  );
}

function BigRing({ value, className }: { value: number; className?: string }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const timer = window.setTimeout(() => setShown(Math.max(0, Math.min(1, value))), 120);
    return () => window.clearTimeout(timer);
  }, [value]);
  const stroke = 8;
  const radius = (100 - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  return (
    <svg viewBox="0 0 100 100" className={cn("hq-breathe -rotate-90", className)} aria-hidden>
      <defs>
        <linearGradient id="hq-ring" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" style={{ stopColor: "var(--g4)" }} />
          <stop offset="55%" style={{ stopColor: "var(--g2)" }} />
          <stop offset="100%" style={{ stopColor: "var(--g1)" }} />
        </linearGradient>
      </defs>
      <circle cx="50" cy="50" r={radius} fill="none" strokeWidth={stroke} className="v2-ring-track" />
      <circle cx="50" cy="50" r={radius} fill="none" stroke="url(#hq-ring)" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={circumference * (1 - shown)} style={{ transition: "stroke-dashoffset 1.4s cubic-bezier(0.2,0.8,0.2,1)" }} />
    </svg>
  );
}

function Hero({ me }: { me: Data["me"] }) {
  const whole = Math.round(me.percent * 100);
  const [boom, setBoom] = useState(false);
  useEffect(() => {
    if (me.hasGoal && me.percent >= 1 && firstTimeThisSession("agency-goal-hit")) {
      setBoom(true);
      const timer = window.setTimeout(() => setBoom(false), 4200);
      return () => window.clearTimeout(timer);
    }
  }, [me.hasGoal, me.percent]);
  return (
    <section className="v2-card hq-hero v2-rise p-5 sm:p-8" data-testid="agency-hero" aria-label="Your month">
      <Particles className="pointer-events-none absolute inset-0 h-full w-full opacity-60" count={30} />
      {boom ? <Confetti pieces={140} /> : null}
      <div className="relative flex flex-col items-center gap-6 text-center md:flex-row md:gap-10 md:text-left">
        <div className="relative">
          <BigRing value={me.percent} className="h-52 w-52 sm:h-64 sm:w-64" />
          <div className="absolute inset-0 grid place-items-center">
            <div>
              <div className="font-display text-6xl leading-none text-ink sm:text-7xl" data-testid="agency-percent">{me.hasGoal ? `${whole}%` : "Hi!"}</div>
              <div className="mt-2 text-sm text-muted sm:text-base">{me.hasGoal ? "of your goal" : "set a goal"}</div>
            </div>
          </div>
        </div>
        <div className="min-w-0 flex-1 space-y-4">
          <Eyebrow>Your month</Eyebrow>
          <p className="font-display text-2xl leading-snug text-ink sm:text-4xl" data-testid="agency-sentence">{me.sentence}</p>
          <div className="flex flex-wrap items-center justify-center gap-3 md:justify-start">
            <MoodChip mood={me.mood} word={me.moodWord} big />
            {me.streak >= 2 ? (
              <span className="inline-flex items-center gap-1.5 text-base text-muted"><Flame className="v2-flame h-5 w-5 text-teal" aria-hidden /> {me.streak} days in a row</span>
            ) : null}
          </div>
          <p className="text-base text-muted">
            {me.hasGoal ? <>You have sold <span className="font-semibold text-ink">{money(me.premium)}</span> so far this month.</> : "Add a monthly goal in Production and the ring will fill up as you sell."}
          </p>
        </div>
      </div>
    </section>
  );
}

function TeamTogether({ group }: { group: Data["group"] }) {
  if (!group.hasGoal) return null;
  const whole = Math.round(group.percent * 100);
  const color = group.percent >= 1 ? MOOD.fire.color : "var(--g2)";
  return (
    <section className="v2-card v2-rise p-5 sm:p-6" style={{ animationDelay: "60ms" }} aria-label="Team together">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-2xl text-ink">All of us together</h2>
        <span className="text-base text-muted">{whole}% of the way to the team goal</span>
      </div>
      <div className="mt-4 h-5 w-full overflow-hidden rounded-full bg-line">
        <div className="hq-fill h-full rounded-full" style={{ width: `${Math.max(2, Math.min(100, whole))}%`, background: `linear-gradient(90deg, var(--g0), ${color})` }} />
      </div>
    </section>
  );
}

function TodayList({ todos }: { todos: Todo[] }) {
  return (
    <section className="v2-rise" style={{ animationDelay: "100ms" }} aria-label="What to do today" data-testid="agency-today">
      <h2 className="font-display text-3xl text-ink">What to do today</h2>
      <p className="mt-1 text-base text-muted">Start at the top. Tap one to go do it.</p>
      <ol className="mt-4 space-y-3">
        {todos.map((todo, index) => {
          const Icon = TODO_ICON[todo.icon];
          const color = TODO_COLOR[todo.tone];
          return (
            <li key={todo.id}>
              <Link to={todo.to} className="v2-card v2-tap group flex items-center gap-4 p-4 sm:p-5" data-testid="agency-todo">
                <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl" style={{ background: `color-mix(in srgb, ${color} 16%, transparent)`, color }}>
                  <Icon className="h-7 w-7" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-lg font-semibold leading-snug text-ink sm:text-xl"><span className="mr-2 text-muted">{index + 1}.</span>{todo.title}</span>
                  <span className="mt-0.5 block text-sm text-muted sm:text-base">{todo.detail}</span>
                </span>
                <ArrowRight className="h-6 w-6 shrink-0 text-muted transition group-hover:translate-x-1 group-hover:text-ink" aria-hidden />
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function TopDog({ top }: { top: Data["top"] }) {
  const motion = useMotion();
  const embers = Array.from({ length: 10 }, (_, index) => ({ left: 8 + index * 9, dx: (index % 2 ? 1 : -1) * (6 + index * 3), delay: index * 0.35, dur: 2.6 + (index % 3) * 0.6 }));
  return (
    <section className="v2-card hq-hero v2-rise relative flex min-h-[220px] flex-col justify-between p-5 sm:p-6" style={{ animationDelay: "140ms", "--hq": "var(--g2)" } as CSSProperties} aria-label="Top dog" data-testid="agency-top-dog">
      {top && motion ? embers.map((ember, index) => <i key={index} className="hq-ember" aria-hidden style={{ left: `${ember.left}%`, "--dx": `${ember.dx}px`, "--delay": `${ember.delay}s`, "--dur": `${ember.dur}s` } as CSSProperties} />) : null}
      <div className="relative">
        <Eyebrow>Top dog</Eyebrow>
        {top ? (
          <div className="mt-4 flex items-center gap-4">
            <span className="relative grid h-20 w-20 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[var(--g4)] via-[var(--g2)] to-[var(--g0)] font-display text-3xl text-[color:var(--color-on-accent,#0a0a0a)] shadow-[0_0_30px_-4px_var(--g2)]">
              {initials(top.name)}
              <Crown className="v2-flame absolute -top-5 left-1/2 h-8 w-8 -translate-x-1/2 text-[var(--g3)]" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="truncate font-display text-3xl leading-tight text-ink">{top.name}</p>
              <p className="text-base text-muted">is selling the most this month</p>
            </div>
          </div>
        ) : (
          <p className="mt-4 text-xl text-ink">Nobody has a sale yet this month. The first one gets the crown!</p>
        )}
      </div>
      {top ? (
        <div className="relative mt-5 flex flex-wrap items-center justify-between gap-2">
          <span className="text-2xl font-semibold text-teal">{money(top.premium)}</span>
          <Link to={`/progress/${top.id}`} className="inline-flex items-center gap-1 text-base text-teal hover:underline">See their month <ArrowRight className="h-4 w-4" aria-hidden /></Link>
        </div>
      ) : null}
    </section>
  );
}

function NeedHelp({ list }: { list: Data["needHelp"] }) {
  const none = list.length === 0;
  const color = none ? MOOD.fire.color : MOOD.help.color;
  return (
    <section className="v2-card v2-rise flex min-h-[220px] flex-col p-5 sm:p-6" style={{ animationDelay: "180ms", borderColor: `color-mix(in srgb, ${color} 40%, var(--color-line))` }} aria-label="Who needs help" data-testid="agency-need-help">
      <Eyebrow className="!text-[inherit]"><span style={{ color }}>Who needs help</span></Eyebrow>
      {none ? (
        <div className="mt-4 flex items-center gap-4">
          <span className="grid h-16 w-16 shrink-0 place-items-center rounded-full" style={{ background: `color-mix(in srgb, ${color} 16%, transparent)`, color }}><PartyPopper className="h-8 w-8" aria-hidden /></span>
          <p className="text-xl text-ink">Nobody needs help right now. Great job, team!</p>
        </div>
      ) : (
        <ul className="mt-3 space-y-3">
          {list.slice(0, 3).map((item) => (
            <li key={item.id}>
              <Link to={`/progress/${item.id}`} className="v2-tap flex items-center gap-3 rounded-2xl p-2 hover:bg-white/5">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full font-display text-lg" style={{ background: `color-mix(in srgb, ${color} 18%, transparent)`, color }}>{initials(item.name)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-lg font-semibold text-ink">{item.name}</span>
                  <span className="block text-sm text-muted">{item.reason} A quick call could help.</span>
                </span>
                <HeartHandshake className="h-6 w-6 shrink-0" style={{ color }} aria-hidden />
              </Link>
            </li>
          ))}
          {list.length > 3 ? <li className="pl-2 text-sm text-muted">And {list.length - 3} more below.</li> : null}
        </ul>
      )}
    </section>
  );
}

function lastSeen(person: Person): string {
  if (person.lastActiveDays == null) return "Has not logged anything yet";
  if (person.lastActiveDays === 0) return "Was active today";
  if (person.lastActiveDays === 1) return "Was active yesterday";
  return `Was last active ${person.lastActiveDays} days ago`;
}

function PersonCard({ person, index, crown }: { person: Person; index: number; crown: boolean }) {
  const [open, setOpen] = useState(false);
  const { color } = MOOD[person.mood];
  const pct = Math.round(person.percent * 100);
  const first = person.name.split(" ")[0];
  return (
    <article
      className="v2-card v2-rise relative overflow-hidden"
      style={{ animationDelay: `${index * 50}ms`, "--hq": color, borderColor: `color-mix(in srgb, ${color} ${person.mood === "fire" ? 45 : 22}%, var(--color-line))` } as CSSProperties}
      data-testid="agency-card"
      data-mood={person.mood}
    >
      <button type="button" className="v2-tap block w-full p-5 text-left" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <div className="flex items-center gap-4">
          <span className="relative grid h-16 w-16 shrink-0 place-items-center rounded-full font-display text-2xl" style={{ background: `color-mix(in srgb, ${color} 20%, transparent)`, color, boxShadow: `0 0 0 3px ${color}, 0 0 22px -4px ${color}` }}>
            {initials(person.name)}
            {crown ? <Crown className="absolute -right-2 -top-3 h-6 w-6 rotate-12 text-[var(--g3)]" aria-label="Top dog" /> : null}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-display text-2xl leading-tight text-ink">{person.name}</span>
            <span className="mt-1 inline-block"><MoodChip mood={person.mood} word={person.moodWord} /></span>
          </span>
          <ChevronDown className={cn("h-6 w-6 shrink-0 text-muted transition-transform", open && "rotate-180")} aria-hidden />
        </div>
        <div className="mt-5 flex items-baseline justify-between gap-2">
          <span className="text-3xl font-semibold text-ink">{money(person.premium)}</span>
          <span className="text-sm text-muted">sold this month</span>
        </div>
        <div className="mt-3 h-4 w-full overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={person.hasGoal ? pct : undefined} aria-valuemin={0} aria-valuemax={100} aria-label={`${person.name} progress toward goal`}>
          <CardFill value={person.hasGoal ? person.percent : 0} color={color} />
        </div>
        <p className="mt-2 text-sm text-muted">{person.hasGoal ? (pct >= 100 ? "Goal done!" : "Filling up toward the monthly goal") : "No goal set yet"}</p>
      </button>
      <div className="hq-expand" data-open={open}>
        <div>
          <div className="space-y-2 border-t border-line px-5 pb-5 pt-4 text-base text-ink">
            <p>{person.monthDeals === 0 ? "No deals closed yet this month." : person.monthDeals === 1 ? "Closed 1 deal this month." : `Closed ${person.monthDeals} deals this month.`}</p>
            <p>{person.weekDeals === 0 ? "No deals in the last 7 days." : person.weekDeals === 1 ? "Closed 1 deal in the last 7 days." : `Closed ${person.weekDeals} deals in the last 7 days.`}</p>
            <p>{lastSeen(person)}.</p>
            {person.streak >= 2 ? <p className="flex items-center gap-1.5"><Flame className="h-4 w-4 text-teal" aria-hidden /> {person.streak} working days in a row.</p> : null}
            <Link to={`/progress/${person.id}`} className="mt-2 inline-flex items-center gap-1 text-teal hover:underline">See everything about {first} <ArrowRight className="h-4 w-4" aria-hidden /></Link>
          </div>
        </div>
      </div>
    </article>
  );
}

function CardFill({ value, color }: { value: number; color: string }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const timer = window.setTimeout(() => setShown(Math.max(0, Math.min(1, value))), 150);
    return () => window.clearTimeout(timer);
  }, [value]);
  return <div className="hq-fill h-full rounded-full" style={{ width: `${shown * 100}%`, background: `linear-gradient(90deg, color-mix(in srgb, ${color} 55%, black), ${color})`, minWidth: value > 0 ? 8 : 0 }} />;
}

function Section({ children, id }: { children: ReactNode; id?: string }) {
  return <div className="space-y-4" id={id}>{children}</div>;
}

function ClientDeals() {
  const [rows, setRows] = useState<ClientDeal[] | null>(null);
  const [error, setError] = useState("");
  const load = () => api<{ policies: ClientDeal[] }>("/api/agency/policies?timeframe=all").then((result) => { setRows(result.policies.filter((row) => isPipelineStatus(row.pipeline))); setError(""); }).catch(() => setError("Could not load client deals."));
  useEffect(() => {
    void load();
    const bump = () => void load();
    window.addEventListener("retain:refresh", bump);
    return () => window.removeEventListener("retain:refresh", bump);
  }, []);
  return (
    <Section id="clients">
      <div data-testid="agency-clients">
        <h2 className="font-display text-3xl text-ink">Client deals</h2>
        <p className="mt-1 text-base text-muted">Hover or tap a disposition to edit it. Downline rows stay view only. Stage changes stay with the writing agent.</p>
        {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}
        {!rows ? <div className="mt-4 h-32 animate-pulse rounded-2xl bg-line/40" /> : rows.length === 0 ? <p className="mt-3 text-sm text-muted">No client deals in this book yet.</p> : (
          <div className="mt-4 overflow-x-auto rounded-2xl border border-line">
            <table className="v2-table w-full min-w-[36rem] text-left text-sm">
              <thead className="v2-th"><tr><th className="px-3 py-2">Client</th><th className="px-3 py-2">Agent</th><th className="px-3 py-2">Carrier</th><th className="px-3 py-2">Disposition</th></tr></thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="group border-t border-line/70" data-testid="agency-client-row">
                    <td className="px-3 py-2 text-ink">{row.clientName}<span className="block text-[11px] text-muted">{row.soldDate}</span></td>
                    <td className="px-3 py-2 text-muted">{row.agentName}{row.viewOnly ? " · view only" : ""}</td>
                    <td className="px-3 py-2 text-muted">{row.carrier || "No carrier"}</td>
                    <td className="px-3 py-2">
                      <InlineDisposition
                        value={row.pipeline}
                        options={pipelineDispositionOptions(row.pipeline)}
                        label={`Disposition for ${row.clientName}`}
                        disabled={row.viewOnly || !isPipelineStatus(row.pipeline) || row.pipeline === "Cancelled"}
                        onSave={async (next) => {
                          try {
                            await api(`/api/deals/${row.id}`, { method: "PATCH", body: JSON.stringify({ pipeline: next }) });
                            refreshAll();
                          } catch (caught) {
                            throw new Error(caught instanceof ApiError ? caught.message : "Could not update that deal.");
                          }
                        }}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Section>
  );
}

export function AgencyHqPage() {
  const { data, error } = useApi<Data>("/api/v2/agency-hq");
  if (error) return <Empty>{error}</Empty>;
  if (!data) return <div className="h-96 animate-pulse rounded-3xl border border-line bg-card" />;
  return (
    <div className="mx-auto max-w-5xl space-y-6 sm:space-y-8" data-testid="agency-hq">
      <header className="v2-rise">
        <Eyebrow>Agency HQ</Eyebrow>
        <h1 className="mt-1 font-display text-4xl leading-tight text-ink sm:text-5xl">Hi {data.me.firstName}, here is <span className="v2-gold-text">how we are doing</span></h1>
      </header>
      <Hero me={data.me} />
      <TodayList todos={data.todos} />
      <ClientDeals />
      {data.hasTeam ? (
        <>
          <TeamTogether group={data.group} />
          <div className="grid gap-4 md:grid-cols-2">
            <TopDog top={data.top} />
            <NeedHelp list={data.needHelp} />
          </div>
          <Section id="team">
            <div data-testid="agency-team">
              <h2 className="font-display text-3xl text-ink">Your team</h2>
              <p className="mt-1 text-base text-muted">Best at the top. Tap a person to see more.</p>
              <div className="mt-4 grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {data.people.map((person, index) => <PersonCard key={person.id} person={person} index={index} crown={data.top?.id === person.id} />)}
              </div>
            </div>
          </Section>
        </>
      ) : (
        <section className="v2-card v2-rise p-6 text-center" aria-label="Your team">
          <Users className="mx-auto h-10 w-10 text-teal" aria-hidden />
          <h2 className="mt-3 font-display text-2xl text-ink">Your team will show up here</h2>
          <p className="mt-1 text-base text-muted">When agents join your team, you will see how each one is doing.</p>
        </section>
      )}
      <p className="pb-2 text-center text-sm text-muted">Want every number? <Link to="/hq" className="text-teal hover:underline">Open the full details</Link>.</p>
    </div>
  );
}
