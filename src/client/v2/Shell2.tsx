import { useEffect, useMemo, useRef, useState } from "react";
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from "react-router";
import { Bell, Bot, Plus, Search, SlidersHorizontal, Zap } from "lucide-react";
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

export function Shell2() {
  const { agent, va, loading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const brand = agent?.brand ?? defaultBrand();
  const onAdmin = location.pathname.startsWith("/admin");
  const { prefs } = usePrefs();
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
    const load = () => api<{ payouts: number; retention: number; chargebacks: number }>("/api/v2/nav-counts").then(setCounts as never).catch(() => undefined);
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

  const canManage = agent.teamRole === "manager" || agent.platformOwner;
  const role = agent.platformOwner ? "Owner" : agent.teamRole === "manager" ? "Manager" : "Agent";
  const hidden = new Set<NavId>(prefs.nav.hidden);
  const allowed = (id: NavId) => (id !== "team" && id !== "agency") || canManage;
  const ordered = prefs.nav.order.filter((id) => allowed(id) && !hidden.has(id));
  const groups = NAV_GROUPS.map((group) => ({ label: group.label.replace(" and ", " & "), ids: ordered.filter((id) => group.ids.includes(id)) })).filter((group) => group.ids.length);
  const flat = ordered.filter((id) => id !== "more" && id !== "home");
  const mobile: NavItem[] = [NAV_META.home, ...(flat[0] ? [NAV_META[flat[0]]] : []), ...(flat[1] ? [NAV_META[flat[1]]] : []), { ...NAV_META.more, label: "More" }];
  const leftSlots = mobile.slice(0, 2);
  const rightSlots = mobile.slice(2);
  const badge = (id: NavId) => (id === "payouts" ? counts.payouts : id === "retention" ? counts.retention : id === "chargebacks" ? counts.chargebacks : 0) || 0;

  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    navigate("/login");
    window.location.reload();
  }

  const logoBox = brand.logoUrl ? (
    <img src={brand.logoUrl} alt="" className="h-10 w-10 rounded-xl object-cover" />
  ) : (
    <span className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-[var(--g3)] to-[var(--g1)] font-display text-lg text-[color:var(--color-on-accent,#0a0a0a)] shadow-[0_0_18px_-4px_var(--g2)]">{brand.agencyLabel.slice(0, 1)}</span>
  );

  return (
    <div className="min-h-screen md:grid md:grid-cols-[248px_1fr]">
      <aside className="v2-aside hidden flex-col text-ink md:sticky md:top-0 md:flex md:h-screen md:overflow-y-auto">
        <Link to="/" className="flex items-center gap-3 px-5 pb-4 pt-6">
          {logoBox}
          <span>
            <span className="block font-display text-lg leading-tight">{brand.appName || "Palace Desk"}</span>
            <span className="block text-[10px] uppercase tracking-[0.22em] text-teal">Retain 2.0</span>
          </span>
        </Link>
        <div className="px-4">
          <button type="button" onClick={() => setDealOpen(true)} className="v2-glow v2-tap flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[var(--g1)] via-[var(--g2)] to-[var(--g3)] text-sm font-semibold text-[color:var(--color-on-accent)]">
            <Plus className="h-5 w-5" /> Submit Deal
          </button>
          <button type="button" onClick={() => window.dispatchEvent(new Event("retain:log"))} className="v2-tap mt-2 flex h-9 w-full items-center justify-center gap-2 rounded-xl border border-line text-sm text-muted hover:border-teal/50 hover:text-ink">
            <Zap className="h-4 w-4 text-teal" /> Log today
          </button>
        </div>
        <nav className="mt-2 flex flex-col px-3 pb-4" aria-label="Main">
          {groups.map((group) => (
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
        <div className="mt-auto border-t border-line p-4">
          <Link to="/account" className="block rounded-xl bg-white/[0.04] px-3 py-2 hover:bg-white/[0.07]">
            <p className="truncate text-sm font-medium">{agent.name}</p>
            <p className="text-[11px] text-muted">{role}</p>
          </Link>
          <button type="button" className="mt-2 w-full text-left text-xs text-muted hover:text-ink" onClick={() => void logout()}>Sign out</button>
        </div>
      </aside>

      <div className="min-w-0 pb-28 md:pb-10">
        <TopBar name={agent.name} role={role} canManage={canManage} platformOwner={Boolean(agent.platformOwner)} alerts={counts.payouts || 0} />
        <header className="v2-topbar sticky top-0 z-30 flex items-center justify-between px-4 py-3 md:hidden">
          <Link to="/" className="flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-teal font-display text-[color:var(--color-on-accent,#0a0a0a)]">{brand.agencyLabel.slice(0, 1)}</span>
            <span className="font-display text-lg text-ink">{brand.appName || "Palace Desk"}</span>
          </Link>
          <div className="flex items-center gap-1.5">
            <CarriersMenu />
            <ThemePopover />
            <button type="button" onClick={() => window.dispatchEvent(new Event("retain:log"))} className="v2-tap flex h-9 items-center gap-1 rounded-full border border-line px-3 text-xs text-ink">
              <Zap className="h-3.5 w-3.5 text-teal" /> Log
            </button>
          </div>
        </header>
        <main key={location.pathname} className="v2-page mx-auto w-full max-w-7xl px-4 py-5 sm:px-6 sm:py-7">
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

      <SubmitDealSheet open={dealOpen} onOpenChange={setDealOpen} />
      <QuickLogSheet open={logOpen} onOpenChange={setLogOpen} start={todayKpi} />
      <KpiModal open={kpiOpen} onOpenChange={setKpiOpen} day={kpiDay} onSaved={() => window.dispatchEvent(new Event("retain:refresh"))} />

      {location.pathname.startsWith("/coach") ? null : (
        <>
          {coachOpen ? (
            <div className="fixed bottom-24 right-3 z-50 flex h-[min(720px,calc(100dvh-8rem))] w-[min(420px,calc(100%-1.5rem))] flex-col overflow-hidden rounded-3xl border border-teal/40 bg-paper shadow-2xl md:bottom-6 md:right-6" data-testid="coach-dock" role="dialog" aria-label="Palace Coach">
              <CoachPage embedded onClose={() => setCoachOpen(false)} />
            </div>
          ) : (
            <button
              type="button"
              aria-label="Palace Coach"
              data-testid="coach-fab"
              onClick={() => setCoachOpen(true)}
              className="v2-glow v2-tap fixed bottom-24 right-4 z-50 grid h-14 w-14 place-items-center rounded-full bg-gradient-to-br from-[var(--g3)] via-[var(--g2)] to-[var(--g0)] text-[color:var(--color-on-accent)] md:bottom-6 md:right-6"
            >
              <Bot className="h-6 w-6" />
            </button>
          )}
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
        <CarriersMenu />
        <ThemePopover />
        <Link to="/alerts" className="v2-icon-btn" aria-label="Alerts">
          <Bell className="h-4 w-4" />
          {alerts > 0 ? <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-[var(--g2)] px-1 text-[9px] font-bold text-[color:var(--color-on-accent)]">{alerts}</span> : null}
        </Link>
        <Link to="/customize" className="v2-icon-btn" aria-label="Customize" title="Customize"><SlidersHorizontal className="h-4 w-4" /></Link>
        <Link to="/account" className="ml-1 flex items-center gap-2.5 rounded-xl py-1 pl-1 pr-3 hover:bg-white/[0.05]">
          <span className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-[var(--g3)] to-[var(--g1)] text-sm font-semibold text-[color:var(--color-on-accent)]">{name.slice(0, 1).toUpperCase()}</span>
          <span className="leading-tight"><span className="block text-sm font-medium text-ink">{name}</span><span className="block text-[10px] text-muted">{role}</span></span>
        </Link>
      </div>
    </div>
  );
}
