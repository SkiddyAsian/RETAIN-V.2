import { useEffect, useMemo, useRef, useState } from "react";
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from "react-router";
import { Bell, Bot, Plus, Search, SlidersHorizontal, Star, Zap } from "lucide-react";
import { defaultBrand } from "../../domain/brand";
import { useAuth } from "../auth";
import { useDocumentBrand } from "../lib/brand";
import { api } from "../lib/api";
import { cn } from "../lib/cn";
import { FullPage } from "../components/Shell";
import { KpiModal } from "../components/DealModal";
import { QuickLogSheet, SubmitDealSheet } from "./SubmitDeal";
import type { Home as HomeData } from "./types";
import { CoachPage } from "./CoachPage";
import { NAV_GROUPS, type NavId } from "../../domain/prefs";
import { NAV_META, moreGroups, type NavItem } from "./nav";
import { usePrefs } from "./prefs";
import { ThemePopover } from "./ThemeQuick";
import { CarriersMenu } from "./CarriersMenu";
import { SpotifyPlayer } from "./SpotifyPlayer";

export function Shell2() {
  const { agent, va, loading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const brand = agent?.brand ?? defaultBrand();
  const onAdmin = location.pathname.startsWith("/admin");
  const { prefs, update } = usePrefs();
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [dealOpen, setDealOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [kpiOpen, setKpiOpen] = useState(false);
  const [kpiDay, setKpiDay] = useState("");
  const [todayKpi, setTodayKpi] = useState<HomeData["todayKpi"] | null>(null);
  const [coachOpen, setCoachOpen] = useState(false);
  useDocumentBrand(agent ? brand : null);
  useEffect(() => {
    document.documentElement.dataset.theme = "dark";
  }, []);
  useEffect(() => {
    if (!agent) return;
    const load = () => api<{ payouts: number; retention: number; chargebacks: number; pipeline?: number; pipelineStuck?: number }>("/api/v2/nav-counts").then(setCounts as never).catch(() => undefined);
    void load();
    window.addEventListener("retain:refresh", load);
    return () => window.removeEventListener("retain:refresh", load);
  }, [agent?.id]);
  useEffect(() => {
    const openDeal = () => setDealOpen(true);
    const openLog = () => {
      api<HomeData>("/api/v2/home").then((home) => setTodayKpi(home.todayKpi)).catch(() => setTodayKpi(null)).finally(() => setLogOpen(true));
    };
    const openCoach = () => setCoachOpen(true);
    window.addEventListener("retain:deal", openDeal);
    window.addEventListener("retain:log", openLog);
    window.addEventListener("retain:coach", openCoach);
    return () => {
      window.removeEventListener("retain:deal", openDeal);
      window.removeEventListener("retain:log", openLog);
      window.removeEventListener("retain:coach", openCoach);
    };
  }, []);

  if (loading) return <FullPage label="Opening..." />;
  if (va && !agent) return <Navigate to="/va" replace />;
  if (!agent) return <Navigate to="/login" replace />;
  if (onAdmin && !agent.platformOwner) return <Navigate to="/" replace />;

  const canManage = Boolean(agent.managerPortal || agent.teamRole === "manager" || agent.platformOwner);
  const loaMode = canManage && prefs.portal === "loa";
  if (loaMode && location.pathname === "/") return <Navigate to="/loa" replace />;
  if (!canManage && location.pathname.startsWith("/loa")) return <Navigate to="/" replace />;
  const role = agent.platformOwner ? "Owner" : agent.teamRole === "manager" ? "Manager" : "Agent";
  const hidden = new Set<NavId>(prefs.nav.hidden);
  const allowed = (id: NavId) => (id !== "team" && id !== "agency" && id !== "leaderboard" && id !== "arena") || canManage;
  if (!canManage && ["/agency", "/team", "/leaderboard", "/hq", "/loa", "/arena", "/branding"].some((path) => location.pathname === path || location.pathname.startsWith(`${path}/`))) return <Navigate to="/" replace />;
  if (!canManage && (location.pathname.startsWith("/production/") || location.pathname.startsWith("/progress/"))) return <Navigate to="/" replace />;
  const ordered = prefs.nav.order.filter((id) => allowed(id) && !hidden.has(id));
  const groups = NAV_GROUPS.map((group) => ({ label: group.label.replace(" and ", " & "), ids: ordered.filter((id) => group.ids.includes(id)) })).filter((group) => group.ids.length);
  const flat = ordered.filter((id) => id !== "more" && id !== "home");
  const preferred = (["pipeline", ...flat] as NavId[]).filter((id, index, list) => ordered.includes(id) && list.indexOf(id) === index);
  const mobile: NavItem[] = [NAV_META.home, ...(preferred[0] ? [NAV_META[preferred[0]]] : []), ...(preferred[1] ? [NAV_META[preferred[1]]] : []), { ...NAV_META.more, label: "More" }];
  const leftSlots = mobile.slice(0, 2);
  const rightSlots = mobile.slice(2);
  const badge = (id: NavId) => (id === "payouts" ? counts.payouts : id === "retention" ? counts.retention : id === "chargebacks" ? counts.chargebacks : id === "pipeline" ? counts.pipeline : 0) || 0;
  const stuck = counts.pipelineStuck || 0;
  const board = location.pathname === "/pipeline" || location.pathname === "/admin/pipeline" || location.pathname === "/team";

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    navigate("/login");
    window.location.reload();
  }

  const logoBox = brand.logoUrl ? (
    <img src={brand.logoUrl} alt="" className="h-[30px] w-[30px] rounded-lg object-cover" />
  ) : (
    <span className="grid h-[30px] w-[30px] place-items-center rounded-lg bg-gradient-to-br from-[#E8C85A] to-[#B8942A] text-sm font-bold text-[#14110A]">{(brand.agencyLabel || brand.appName || "P").slice(0, 1)}</span>
  );

  return (
    <div className="min-h-screen md:grid md:grid-cols-[208px_1fr]">
      <aside className="v2-aside hidden flex-col text-ink md:sticky md:top-0 md:flex md:h-screen md:overflow-hidden">
        <Link to="/" className="flex items-center gap-2.5 px-3.5 pb-3 pt-[18px]">
          {logoBox}
          <span className="min-w-0">
            <span className="block truncate text-[13px] font-semibold leading-tight tracking-[0.2px]">{brand.agencyLabel || brand.appName || "Palace Desk"}</span>
            <span className="block truncate text-[10.5px] text-[#7C8499]">{canManage ? "Manager portal" : "Agent portal"}</span>
          </span>
        </Link>
        <nav className="mt-1 flex min-h-0 flex-1 flex-col overflow-y-auto px-3 pb-3" aria-label="Main">
          {canManage ? (
            <button type="button" className="mb-2 w-full rounded-lg border border-[#D4AF37]/60 px-2 py-1.5 text-left text-xs font-semibold text-[#D4AF37]" data-testid="loa-switch" onClick={() => { const next = loaMode ? "hub" : "loa"; update({ portal: next }); navigate(next === "loa" ? "/loa" : "/"); }}>
              {loaMode ? "Back to agent hub" : "Switch to LOA portal"}
            </button>
          ) : null}
          {loaMode ? (
            <div className="flex flex-col gap-0.5">
              {([["/loa", "LOA home"], ["/loa/agents", "LOA agents"], ["/loa/pipeline", "LOA pipeline"], ["/loa/commissions", "LOA commissions"], ["/loa/rates", "LOA rates"]] as const).map(([to, label]) => (
                <NavLink key={to} to={to} end={to === "/loa"} className="v2-navlink v2-tap"><span className="truncate">{label}</span></NavLink>
              ))}
            </div>
          ) : groups.map((group) => (
            <div key={group.label}>
              <p className="v2-group-label">{group.label}</p>
              <div className="flex flex-col gap-0.5">
                {group.ids.map((id) => {
                  const item = NAV_META[id];
                  const count = badge(id);
                  return (
                    <NavLink key={id} to={item.to} end={item.end} className="v2-navlink v2-tap" data-nav={id}>
                      <item.icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                      {count > 0 ? <span className="v2-badge">{count}</span> : null}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
        {prefs.spotifyPlayer && location.pathname !== "/music" ? <div id="spotify-dock" className="mx-3 mb-2 shrink-0" data-testid="spotify-dock" /> : null}
        <div className="mt-auto px-3 pb-3">
          <div className="rounded-xl border border-[#2C3042] bg-gradient-to-b from-[#1C1F2C] to-[#161922] p-3">
            <div className="mb-1.5 flex items-center gap-2 text-[12.5px] font-semibold text-ink">
              <Star className="h-4 w-4 fill-[#D4AF37] text-[#D4AF37]" />
              Palace Coach
            </div>
            <p className="text-[11.5px] leading-snug text-[#98A1B5]">
              {stuck > 0 ? `${stuck} ${stuck === 1 ? "deal is" : "deals are"} past 14 days. Ask what to do next.` : "Ask what to do next on a life insurance deal that needs a call."}
            </p>
            <button type="button" onClick={() => setCoachOpen(true)} className="mt-2.5 block w-full rounded-lg border border-[#4A3F1B] py-1.5 text-center text-[11.5px] font-semibold text-[#D4AF37] hover:bg-[#2A2512]">
              Open coach
            </button>
          </div>
          <Link to="/account" className="mt-3 block rounded-xl px-1 py-1.5 hover:bg-white/[0.04]">
            <p className="truncate text-sm font-medium">{agent.name}</p>
            <p className="text-[11px] text-[#7C8499]">{role}</p>
          </Link>
          <button type="button" className="mt-1 w-full text-left text-xs text-[#7C8499] hover:text-ink" onClick={() => void logout()}>Sign out</button>
        </div>
      </aside>

      <div className="min-w-0 pb-28 md:pb-10">
        <TopBar name={agent.name} role={role} canManage={canManage} platformOwner={Boolean(agent.platformOwner)} alerts={counts.payouts || 0} />
        <header className="v2-topbar sticky top-0 z-30 flex items-center justify-between gap-2 px-3 py-3 md:hidden">
          <Link to="/" className="flex min-w-0 items-center gap-2">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-teal font-display text-[color:var(--color-on-accent,#0a0a0a)]">{brand.agencyLabel.slice(0, 1)}</span>
            <span className="truncate font-display text-lg text-ink max-[430px]:hidden">{brand.appName || "Palace Desk"}</span>
          </Link>
          <div className="flex shrink-0 items-center gap-1">
            {canManage ? (
              <button type="button" className="v2-tap rounded-full border border-[#D4AF37]/60 px-2 py-1 text-[10px] font-semibold text-[#D4AF37]" data-testid="loa-switch-mobile" onClick={() => { const next = loaMode ? "hub" : "loa"; update({ portal: next }); navigate(next === "loa" ? "/loa" : "/"); }}>
                {loaMode ? "Hub" : "LOA"}
              </button>
            ) : null}
            <button type="button" aria-label="Palace Coach" data-testid="coach-header" onClick={() => setCoachOpen(true)} className="v2-tap grid h-9 w-9 place-items-center rounded-full border border-line text-teal">
              <Bot className="h-4 w-4" />
            </button>
            <CarriersMenu />
            <ThemePopover />
            <button type="button" aria-label="Log" onClick={() => window.dispatchEvent(new Event("retain:log"))} className="v2-tap flex h-9 items-center gap-1 rounded-full border border-line px-2 text-xs text-ink min-[431px]:px-3">
              <Zap className="h-3.5 w-3.5 text-teal" /> <span className="max-[430px]:hidden">Log</span>
            </button>
            {prefs.spotifyPlayer && location.pathname !== "/music" ? <div id="spotify-mobile-launch" className="grid h-9 w-9 place-items-center" /> : null}
          </div>
        </header>
        {prefs.spotifyPlayer && location.pathname !== "/music" ? <div id="spotify-mobile-dock" className="md:hidden" data-testid="spotify-mobile-dock" /> : null}
        <main key={location.pathname} className={cn("v2-page mx-auto w-full", board ? "max-w-[1480px] px-3 py-3 sm:px-5 sm:py-4" : "max-w-7xl px-4 py-5 sm:px-6 sm:py-7", "pb-8 md:pb-0")}>
          <Outlet context={{ openKpi: (day: string) => { setKpiDay(day); setKpiOpen(true); } }} />
        </main>
      </div>

      <nav className="v2-tabbar fixed inset-x-0 bottom-0 z-40 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden" aria-label="Primary">
        <div className="relative mx-auto grid max-w-md grid-cols-5 items-end px-2 pt-2">
          {leftSlots.map((item) => <MobileLink key={item.to} item={item} />)}
          <div className="grid place-items-center">
            <button type="button" aria-label="Submit Deal" onClick={() => setDealOpen(true)} className="v2-glow v2-tap -mt-7 grid h-16 w-16 place-items-center rounded-full bg-gradient-to-br from-[var(--g3)] via-[var(--g2)] to-[var(--g0)] text-[color:var(--color-on-accent)] ring-4 ring-[var(--color-paper)]">
              <Plus className="h-7 w-7" />
            </button>
            <span className="mt-0.5 pb-2 text-[10px] font-semibold text-teal">Submit Deal</span>
          </div>
          {rightSlots.map((item) => <MobileLink key={item.to} item={item} />)}
        </div>
      </nav>

      <SpotifyPlayer />
      <SubmitDealSheet open={dealOpen} onOpenChange={setDealOpen} />
      <QuickLogSheet open={logOpen} onOpenChange={setLogOpen} start={todayKpi} />
      <KpiModal open={kpiOpen} onOpenChange={setKpiOpen} day={kpiDay} onSaved={() => window.dispatchEvent(new Event("retain:refresh"))} />

      {location.pathname.startsWith("/coach") ? null : (
        <>
          {coachOpen ? (
            <div className="fixed bottom-24 right-3 z-50 flex h-[min(720px,calc(100dvh-8rem))] w-[min(420px,calc(100%-1.5rem))] flex-col overflow-hidden rounded-3xl border border-teal/40 bg-paper shadow-2xl md:bottom-6 md:right-6" data-testid="coach-dock" role="dialog" aria-label="Palace Coach">
              <CoachPage embedded onClose={() => setCoachOpen(false)} />
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

function MobileLink({ item }: { item: NavItem }) {
  return (
    <NavLink to={item.to} end={item.end} className={({ isActive }) => cn("v2-tap flex flex-col items-center gap-1 pb-2 text-[10px]", isActive ? "text-teal" : "text-muted")}>
      <item.icon className="h-5 w-5" />
      {item.label}
    </NavLink>
  );
}

function TopBar({ name, role, canManage, platformOwner, alerts }: { name: string; role: string; canManage: boolean; platformOwner: boolean; alerts: number }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [focus, setFocus] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const pages = useMemo(() => moreGroups(canManage, platformOwner).flatMap((group) => group.items.map((item) => ({ ...item, group: group.title }))), [canManage, platformOwner]);
  const hits = query.trim() ? pages.filter((page) => `${page.label} ${page.hint ?? ""}`.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 7) : [];
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === "/" && !(event.target instanceof HTMLInputElement) && !(event.target instanceof HTMLTextAreaElement)) {
        event.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  function go(to: string) {
    navigate(to);
    setQuery("");
    input.current?.blur();
  }
  return (
    <div className="v2-topbar sticky top-0 z-30 hidden items-center gap-3 px-6 py-2.5 md:flex" data-testid="topbar">
      <div className="relative w-full max-w-md">
        <label className="v2-search">
          <Search className="h-4 w-4 shrink-0" />
          <input
            ref={input}
            value={query}
            placeholder="Jump to a page, tool or report"
            aria-label="Search"
            onChange={(event) => setQuery(event.target.value)}
            onFocus={() => setFocus(true)}
            onBlur={() => window.setTimeout(() => setFocus(false), 120)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && hits[0]) go(hits[0].to);
              if (event.key === "Escape") input.current?.blur();
            }}
          />
          <span className="v2-kbd">/</span>
        </label>
        {focus && query.trim() ? (
          <div className="v2-pop-menu left-0 right-0 top-11 p-1.5" role="listbox">
            {hits.length ? hits.map((hit) => (
              <button key={hit.to + hit.label} type="button" role="option" aria-selected="false" onMouseDown={(event) => { event.preventDefault(); go(hit.to); }} className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm text-ink hover:bg-white/[0.06]">
                <hit.icon className="h-4 w-4 text-teal" />
                <span className="flex-1">{hit.label}</span>
                <span className="text-[10px] uppercase tracking-wider text-muted">{hit.group}</span>
              </button>
            )) : <p className="px-3 py-3 text-sm text-muted">Nothing matches "{query}".</p>}
          </div>
        ) : null}
      </div>
      <div className="ml-auto flex items-center gap-2">
        <button type="button" onClick={() => window.dispatchEvent(new Event("retain:log"))} className="v2-tap hidden h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-line px-3 text-xs font-semibold text-muted hover:text-ink xl:flex">
          <Zap className="h-3.5 w-3.5 text-teal" /> Log today
        </button>
        <button type="button" onClick={() => window.dispatchEvent(new Event("retain:deal"))} className="v2-tap hidden h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-teal px-3.5 text-[13px] font-bold text-[color:var(--color-on-accent)] lg:flex">
          <Plus className="h-3.5 w-3.5" /> Add deal
        </button>
        <CarriersMenu />
        <ThemePopover />
        <Link to="/alerts" className="v2-icon-btn" aria-label="Alerts">
          <Bell className="h-4 w-4" />
          {alerts > 0 ? <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-[var(--g2)] px-1 text-[9px] font-bold text-[color:var(--color-on-accent)]">{alerts}</span> : null}
        </Link>
        <Link to="/customize" className="v2-icon-btn" aria-label="Customize" title="Customize"><SlidersHorizontal className="h-4 w-4" /></Link>
        <Link to="/account" className="ml-1 flex items-center gap-2.5 rounded-xl py-1 pl-1 pr-3 hover:bg-white/[0.05]">
          <span className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-[var(--g3)] to-[var(--g1)] text-sm font-semibold text-[color:var(--color-on-accent)]">{name.slice(0, 1).toUpperCase()}</span>
          <span className="hidden min-w-0 leading-tight lg:block"><span className="block truncate text-sm font-medium text-ink">{name}</span><span className="block truncate text-[10px] text-muted">{role}</span></span>
        </Link>
      </div>
    </div>
  );
}
