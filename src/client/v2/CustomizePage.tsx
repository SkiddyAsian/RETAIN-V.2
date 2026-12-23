import { useState } from "react";
import { Link } from "react-router";
import { BadgeDollarSign, ArrowDown, ArrowUp, Check, Eye, EyeOff, GripVertical, Lock, Palette, Plus, RotateCcw, Trash2 } from "lucide-react";
import { CompPicker } from "./comp";
import { ACCENT_PRESETS, CUSTOM_TYPES, DENSITIES, INTENSITIES, MAX_CUSTOM_FIELDS, NAV_TABS, THEMES, THEME_ACCENTS, WIDGETS, contrast, defaultPrefs, safeAccent, type CustomEntity, type CustomField, type CustomType, type NavId, type WidgetId } from "../../domain/prefs";
import { PRODUCTION_PERIODS } from "../../domain/production";
import { useAuth } from "../auth";
import { Button } from "../components/ui/button";
import { ApiError, api } from "../lib/api";
import { cn } from "../lib/cn";
import { useCustomFields } from "./CustomFields";
import { usePrefs } from "./prefs";
import { ThemeSwatch } from "./ThemeQuick";
import { Card, PageHead, Segmented } from "./ui";

const INTENSITY_NOTE: Record<string, string> = { pitch: "Deepest black", deep: "Default", soft: "A little lifted", dusk: "Lifted, easiest in daylight" };
const PERIOD_LABEL: Record<string, string> = { month: "This month", ytd: "Year to date", all: "All time" };

function move<T>(list: T[], index: number, delta: number): T[] {
  const target = index + delta;
  if (target < 0 || target >= list.length) return list;
  const next = [...list];
  const [item] = next.splice(index, 1);
  next.splice(target, 0, item!);
  return next;
}

export function CustomizePage() {
  const { prefs, update } = usePrefs();
  const { agent } = useAuth();
  const canManage = Boolean(agent?.managerPortal || agent?.teamRole === "manager" || agent?.platformOwner);
  const [custom, setCustom] = useState(prefs.accent ?? "#d4af37");
  const [notice, setNotice] = useState("");
  const [dragWidget, setDragWidget] = useState<WidgetId | null>(null);

  function pickAccent(value: string) {
    const safe = safeAccent(value);
    update({ accent: safe.value });
    setCustom(safe.value);
    setNotice(safe.adjusted ? `That color was too dark to read on the dark background, so it was lightened to ${safe.value}.` : "");
  }

  const themeAccent = THEME_ACCENTS[prefs.theme];
  const widgets = prefs.widgets.order;
  const navOrder = prefs.nav.order;

  return (
    <div className="space-y-5" data-testid="customize-page">
      <PageHead
        eyebrow="Customize"
        title={<>Make it <span className="v2-gold-text">yours</span></>}
        right={<Button variant="outline" size="sm" onClick={() => { update(defaultPrefs()); setNotice(""); }} data-testid="reset-prefs"><RotateCcw className="h-4 w-4" /> Reset to defaults</Button>}
      />
      <p className="-mt-2 text-sm text-muted">Saved to your account, so it follows you to every device. Changes apply right away.</p>

      <Card delay={0} data-testid="comp-level-card">
        <h2 className="flex items-center gap-2 font-semibold text-ink"><BadgeDollarSign className="h-4 w-4 text-teal" /> Commission level</h2>
        <p className="mt-1 text-xs text-muted">Pick the Thrive comp level you are contracted at. The carriers list, the Submit Deal preview and every new deal use it. Deals you already submitted keep the level they were written at.</p>
        <CompPicker className="mt-4" />
      </Card>

      <Card delay={20}>
        <h2 className="flex items-center gap-2 font-semibold text-ink"><Palette className="h-4 w-4 text-teal" /> Theme</h2>
        <p className="mt-1 text-xs text-muted">Each theme restyles every page, the Submit Deal form, the Coach, the month card and the leaderboard.</p>
        <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-3" role="radiogroup" aria-label="Theme">
          {THEMES.map((theme) => (
            <button key={theme.id} type="button" role="radio" aria-checked={prefs.theme === theme.id} onClick={() => update({ theme: theme.id })} data-testid={`theme-${theme.id}`}
              className={cn("v2-tap group rounded-2xl border p-3 text-left transition", prefs.theme === theme.id ? "border-[var(--g2)] bg-[var(--g2)]/10 shadow-[0_0_24px_-8px_var(--g2)]" : "border-line hover:border-[var(--g2)]/50")}>
              <ThemePreview id={theme.id} />
              <div className="mt-2 flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-ink">{theme.name}</span>
                {prefs.theme === theme.id ? <Check className="h-4 w-4 text-teal" /> : null}
              </div>
              <p className="text-[11px] leading-snug text-muted">{theme.tagline}</p>
            </button>
          ))}
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card delay={40}>
          <h2 className="font-semibold text-ink">Accent color</h2>
          <p className="mt-1 text-xs text-muted">Your pick wins over your team's brand color, which wins over the theme's own color.</p>
          <div className="mt-3 flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Accent color">
            <button type="button" role="radio" aria-checked={prefs.accent == null} onClick={() => { update({ accent: null }); setNotice(""); }} className={cn("v2-tap flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs", prefs.accent == null ? "border-[var(--g2)] text-ink" : "border-line text-muted")}>
              <span className="h-4 w-4 rounded-full" style={{ background: themeAccent }} /> Theme default
            </button>
            {ACCENT_PRESETS.map((preset) => (
              <button key={preset.value} type="button" role="radio" aria-checked={prefs.accent === preset.value} aria-label={preset.name} title={preset.name} onClick={() => pickAccent(preset.value)}
                className={cn("v2-tap h-8 w-8 rounded-full ring-2 ring-offset-2 ring-offset-[var(--color-card)]", prefs.accent === preset.value ? "ring-white" : "ring-transparent")} style={{ background: preset.value }} />
            ))}
          </div>
          <div className="mt-4 flex items-center gap-3">
            <label className="flex items-center gap-2 text-xs text-muted">
              Custom
              <input type="color" aria-label="Custom accent color" value={custom} onChange={(event) => setCustom(event.target.value)} onBlur={(event) => pickAccent(event.target.value)} className="h-9 w-12 cursor-pointer rounded-lg border border-line bg-transparent" data-testid="custom-accent" />
            </label>
            <Button size="sm" variant="outline" onClick={() => pickAccent(custom)}>Use this color</Button>
            <span className="text-[11px] text-muted">Contrast on dark: {contrast(prefs.accent ?? themeAccent, "#0a0a0a").toFixed(1)}:1</span>
          </div>
          {notice ? <p className="mt-2 text-xs text-teal" role="status" data-testid="accent-notice">{notice}</p> : null}
          <p className="mt-3 text-[11px] text-muted">Colors that would be hard to read are lightened automatically (4.5:1 minimum).</p>
          {canManage ? <p className="mt-2 text-xs text-muted">Managers can also set a team brand name, logo and color in <Link to="/branding" className="text-teal hover:underline">Branding</Link>.</p> : null}
        </Card>

        <Card delay={80}>
          <h2 className="font-semibold text-ink">Dark intensity</h2>
          <p className="mt-1 text-xs text-muted">The app is dark by design. Pick how deep the dark goes. There is no light mode.</p>
          <div className="mt-3 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Dark intensity">
            {INTENSITIES.map((item) => (
              <button key={item} type="button" role="radio" aria-checked={prefs.intensity === item} onClick={() => update({ intensity: item })} data-testid={`intensity-${item}`}
                className={cn("v2-tap rounded-xl border px-3 py-2 text-left", prefs.intensity === item ? "border-[var(--g2)] bg-[var(--g2)]/10" : "border-line")}>
                <span className="block text-sm font-medium capitalize text-ink">{item}</span>
                <span className="text-[11px] text-muted">{INTENSITY_NOTE[item]}</span>
              </button>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-ink">Density</p>
              <p className="text-[11px] text-muted">Compact fits more on screen.</p>
            </div>
            <Segmented value={prefs.density} onChange={(value) => update({ density: value })} options={DENSITIES.map((item) => ({ value: item, label: item === "compact" ? "Compact" : "Comfortable" }))} />
          </div>
          <div className="mt-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-ink">Animations</p>
              <p className="text-[11px] text-muted">Odometers, glow borders, count-ups. Always off if your device asks for reduced motion.</p>
            </div>
            <Toggle checked={prefs.animations} onChange={(value) => update({ animations: value })} label="Animations" />
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-ink">Default Production period</p>
              <p className="text-[11px] text-muted">What the Production page opens to.</p>
            </div>
            <Segmented value={prefs.productionPeriod} onChange={(value) => update({ productionPeriod: value })} options={PRODUCTION_PERIODS.map((item) => ({ value: item, label: PERIOD_LABEL[item]! }))} />
          </div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card delay={120}>
          <h2 className="font-semibold text-ink">Home widgets</h2>
          <p className="mt-1 text-xs text-muted">Drag to reorder, or use the arrows. The eye hides a widget.</p>
          <ul className="mt-3 space-y-1.5" data-testid="widget-list">
            {widgets.map((id, index) => {
              const hidden = prefs.widgets.hidden.includes(id);
              const meta = WIDGETS.find((item) => item.id === id)!;
              return (
                <li key={id} draggable onDragStart={() => setDragWidget(id)} onDragOver={(event) => event.preventDefault()}
                  onDrop={() => { if (dragWidget && dragWidget !== id) { const from = widgets.indexOf(dragWidget); update((current) => ({ ...current, widgets: { ...current.widgets, order: move(widgets, from, index - from) } })); } setDragWidget(null); }}
                  className={cn("flex items-center gap-2 rounded-xl border border-line px-2 py-2", hidden && "opacity-50", dragWidget === id && "border-[var(--g2)]")} data-widget-item={id}>
                  <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-muted" aria-hidden />
                  <span className="min-w-0 flex-1 truncate text-sm text-ink">{meta.label}</span>
                  <button type="button" className="v2-icon-btn !h-8 !w-8" aria-label={`Move ${meta.label} up`} disabled={index === 0} onClick={() => update((current) => ({ ...current, widgets: { ...current.widgets, order: move(widgets, index, -1) } }))}><ArrowUp className="h-3.5 w-3.5" /></button>
                  <button type="button" className="v2-icon-btn !h-8 !w-8" aria-label={`Move ${meta.label} down`} disabled={index === widgets.length - 1} onClick={() => update((current) => ({ ...current, widgets: { ...current.widgets, order: move(widgets, index, 1) } }))}><ArrowDown className="h-3.5 w-3.5" /></button>
                  <button type="button" className="v2-icon-btn !h-8 !w-8" aria-label={`${hidden ? "Show" : "Hide"} ${meta.label}`} aria-pressed={!hidden} onClick={() => update((current) => ({ ...current, widgets: { ...current.widgets, hidden: hidden ? current.widgets.hidden.filter((item) => item !== id) : [...current.widgets.hidden, id] } }))}>{hidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}</button>
                </li>
              );
            })}
          </ul>
        </Card>

        <Card delay={160}>
          <h2 className="font-semibold text-ink">Navigation</h2>
          <p className="mt-1 text-xs text-muted">Reorder or hide tabs. Home and More always stay, so nothing gets lost.</p>
          <ul className="mt-3 space-y-1.5" data-testid="nav-list">
            {navOrder.map((id, index) => {
              const meta = NAV_TABS.find((item) => item.id === id)!;
              const locked = "locked" in meta && meta.locked;
              const hidden = prefs.nav.hidden.includes(id);
              const team = id === "team" && !canManage;
              if (team) return null;
              return (
                <li key={id} className={cn("flex items-center gap-2 rounded-xl border border-line px-2 py-2", hidden && "opacity-50")} data-nav-item={id}>
                  {locked ? <Lock className="h-4 w-4 shrink-0 text-muted" aria-label="Always shown" /> : <GripVertical className="h-4 w-4 shrink-0 text-muted" aria-hidden />}
                  <span className="min-w-0 flex-1 truncate text-sm text-ink">{meta.label}</span>
                  <button type="button" className="v2-icon-btn !h-8 !w-8" aria-label={`Move ${meta.label} up`} disabled={index === 0} onClick={() => update((current) => ({ ...current, nav: { ...current.nav, order: move(navOrder, index, -1) } }))}><ArrowUp className="h-3.5 w-3.5" /></button>
                  <button type="button" className="v2-icon-btn !h-8 !w-8" aria-label={`Move ${meta.label} down`} disabled={index === navOrder.length - 1} onClick={() => update((current) => ({ ...current, nav: { ...current.nav, order: move(navOrder, index, 1) } }))}><ArrowDown className="h-3.5 w-3.5" /></button>
                  <button type="button" className="v2-icon-btn !h-8 !w-8" disabled={locked} aria-label={`${hidden ? "Show" : "Hide"} ${meta.label}`} onClick={() => update((current) => ({ ...current, nav: { ...current.nav, hidden: hidden ? current.nav.hidden.filter((item) => item !== (id as NavId)) : [...current.nav.hidden, id as NavId] } }))}>{hidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}</button>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>

      <FieldsCard />
    </div>
  );
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (value: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} className={cn("relative h-7 w-12 shrink-0 rounded-full border transition", checked ? "border-[var(--g2)] bg-[var(--g2)]" : "border-line bg-transparent")} data-testid="toggle-animations">
      <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all", checked ? "left-[1.6rem]" : "left-0.5 bg-muted")} />
    </button>
  );
}

function ThemePreview({ id }: { id: (typeof THEMES)[number]["id"] }) {
  const paper = { 1: "#0a0a0a", 2: "#05060d", 3: "#0d0a05", 4: "#070707", 5: "#0c0b0a", 6: "#0d0b1e" }[id];
  const card = { 1: "#111", 2: "#0a0d19", 3: "#18120a", 4: "#0e0e0e", 5: "#15130f", 6: "#141230" }[id];
  const accent = THEME_ACCENTS[id];
  const radius = { 1: 8, 2: 6, 3: 4, 4: 0, 5: 3, 6: 8 }[id];
  return (
    <div className="flex h-20 gap-1.5 overflow-hidden rounded-lg border border-white/10 p-1.5" style={{ background: paper }} aria-hidden>
      <div className="w-1/4 space-y-1 rounded-sm p-1" style={{ background: card }}>
        <div className="h-1 rounded-full" style={{ background: accent }} /><div className="h-1 w-3/4 rounded-full bg-white/15" /><div className="h-1 w-2/3 rounded-full bg-white/15" />
      </div>
      <div className="flex-1 space-y-1.5">
        <div className="h-4" style={{ background: card, borderRadius: radius, boxShadow: id === 2 ? `0 0 8px ${accent}66` : id === 4 ? `inset 0 2px 0 ${accent}` : undefined, border: id === 3 ? `1px solid ${accent}` : id === 5 ? `1px solid ${accent}88` : "1px solid rgba(255,255,255,0.06)" }} />
        <div className="flex h-8 gap-1.5">
          <div className="flex-1" style={{ background: card, borderRadius: radius, border: "1px solid rgba(255,255,255,0.06)" }}><div className="m-1 h-1.5 w-1/2 rounded-full" style={{ background: accent }} /></div>
          <div className="flex-1" style={{ background: card, borderRadius: radius, border: "1px solid rgba(255,255,255,0.06)" }}><svg viewBox="0 0 40 16" className="h-full w-full"><polyline points="0,13 8,9 16,11 24,4 40,2" fill="none" stroke={accent} strokeWidth="1.5" /></svg></div>
        </div>
      </div>
    </div>
  );
}

function FieldsCard() {
  const fields = useCustomFields();
  const [entity, setEntity] = useState<CustomEntity>("deal");
  const [type, setType] = useState<CustomType>("text");
  const [label, setLabel] = useState("");
  const [options, setOptions] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [version, setVersion] = useState(0);
  const [local, setLocal] = useState<CustomField[] | null>(null);
  const list = local ?? fields;
  void version;

  const refresh = async () => {
    const result = await api<{ fields: CustomField[] }>("/api/v2/custom-fields");
    setLocal(result.fields);
    setVersion((value) => value + 1);
    window.dispatchEvent(new Event("retain:fields"));
  };

  async function add() {
    setPending(true);
    setError("");
    try {
      await api("/api/v2/custom-fields", { method: "POST", body: JSON.stringify({ entity, label, type, options }) });
      setLabel("");
      setOptions("");
      await refresh();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not add the field.");
    } finally {
      setPending(false);
    }
  }

  async function remove(field: CustomField) {
    await api(`/api/v2/custom-fields/${field.id}`, { method: "DELETE" }).catch(() => undefined);
    await refresh();
  }

  return (
    <Card delay={200} data-testid="custom-fields-card">
      <h2 className="font-semibold text-ink">Custom fields</h2>
      <p className="mt-1 text-xs text-muted">Add your own fields to deals and clients. They show in Submit Deal, the Production table, the CSV and each deal's Details. Up to {MAX_CUSTOM_FIELDS}.</p>
      {list.length ? (
        <ul className="mt-3 divide-y divide-line/70" data-testid="field-list">
          {list.map((field) => (
            <li key={field.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span className="min-w-0"><span className="block truncate text-ink">{field.label}</span><span className="text-[11px] text-muted">{field.entity} · {field.type}{field.type === "dropdown" ? ` · ${field.options.join(", ")}` : ""}</span></span>
              <button type="button" className="v2-icon-btn !h-8 !w-8 hover:!text-danger" aria-label={`Delete ${field.label}`} onClick={() => void remove(field)}><Trash2 className="h-3.5 w-3.5" /></button>
            </li>
          ))}
        </ul>
      ) : <p className="mt-3 text-sm text-muted">No custom fields yet.</p>}
      <form className="mt-4 grid gap-3 sm:grid-cols-[1fr_8rem_8rem_auto]" onSubmit={(event) => { event.preventDefault(); void add(); }}>
        <input className="v2-field" required placeholder="Field name, for example Lead source" aria-label="Field name" value={label} onChange={(event) => setLabel(event.target.value)} />
        <select className="v2-field" aria-label="Applies to" value={entity} onChange={(event) => setEntity(event.target.value as CustomEntity)}><option value="deal">Deal</option><option value="client">Client</option></select>
        <select className="v2-field" aria-label="Field type" value={type} onChange={(event) => setType(event.target.value as CustomType)}>{CUSTOM_TYPES.map((item) => <option key={item} value={item}>{item[0]!.toUpperCase() + item.slice(1)}</option>)}</select>
        <Button type="submit" disabled={pending || list.length >= MAX_CUSTOM_FIELDS} data-testid="add-field"><Plus className="h-4 w-4" /> Add</Button>
        {type === "dropdown" ? <input className="v2-field sm:col-span-4" placeholder="Options, separated by commas" aria-label="Dropdown options" value={options} onChange={(event) => setOptions(event.target.value)} /> : null}
      </form>
      {error ? <p className="mt-2 text-sm text-danger" role="alert">{error}</p> : null}
    </Card>
  );
}

export { ThemeSwatch };
