import { PRODUCTION_PERIODS, type ProductionPeriod } from "./production";

export const THEMES = [
  { id: 6, name: "Obsidian Desk", tagline: "Slate canvas and champagne gold (default)" },
  { id: 1, name: "Gold Luxe", tagline: "Quiet, minimal, soft gold on black" },
  { id: 2, name: "Neon Scoreboard", tagline: "Glowing broadcast scoreboard" },
  { id: 3, name: "Trading Card", tagline: "Sports card frames and foil" },
  { id: 4, name: "Stat Poster", tagline: "Editorial type, huge numbers, hard edges" },
  { id: 5, name: "Marble Championship", tagline: "Dark marble, gold rings, trophy room" },
] as const;
export type ThemeId = 1 | 2 | 3 | 4 | 5 | 6;
export const DEFAULT_THEME: ThemeId = 6;

export const THEME_ACCENTS: Record<ThemeId, string> = {
  1: "#d4af37",
  2: "#ffcc33",
  3: "#e6b422",
  4: "#d4af37",
  5: "#c9a24b",
  6: "#d4af37",
};

export const ACCENT_PRESETS = [
  { name: "Gold", value: "#d4af37" },
  { name: "Champagne", value: "#e8cf73" },
  { name: "Amber", value: "#f5a524" },
  { name: "Rose gold", value: "#e0a98f" },
  { name: "Emerald", value: "#3ecf8e" },
  { name: "Ice", value: "#6cc8ff" },
  { name: "Violet", value: "#b794f6" },
  { name: "Coral", value: "#ff7a7a" },
] as const;

export const INTENSITIES = ["pitch", "deep", "soft", "dusk"] as const;
export type Intensity = (typeof INTENSITIES)[number];
export const DENSITIES = ["comfortable", "compact"] as const;
export type Density = (typeof DENSITIES)[number];

export const WIDGETS = [
  { id: "nudges", label: "Alerts and nudges" },
  { id: "goals", label: "My goals" },
  { id: "money", label: "Money coming" },
  { id: "level", label: "Level and challenges" },
  { id: "numbers", label: "This month by the numbers" },
  { id: "team", label: "Team" },
  { id: "coach", label: "Ask Palace Coach" },
] as const;
const DEFAULT_HIDDEN_WIDGETS: WidgetId[] = ["nudges", "level"];
export type WidgetId = (typeof WIDGETS)[number]["id"];

/** Tabs the user can reorder or hide. Home and More are always kept. */
export const NAV_TABS = [
  { id: "home", label: "Home", locked: true },
  { id: "pipeline", label: "Pipeline" },
  { id: "retention", label: "Retention" },
  { id: "chargebacks", label: "Chargebacks" },
  { id: "va", label: "VA Desk" },
  { id: "payouts", label: "Payouts" },
  { id: "schedule", label: "Commission Schedule" },
  { id: "music", label: "Music" },
  { id: "production", label: "Production" },
  { id: "agency", label: "Agency HQ" },
  { id: "leaderboard", label: "Leaderboard" },
  { id: "team", label: "Team" },
  { id: "arena", label: "Arena" },
  { id: "progress", label: "My Progress" },
  { id: "more", label: "More", locked: true },
] as const;
export const NAV_GROUPS: { label: string; ids: NavId[] }[] = [
  { label: "Today", ids: ["home"] },
  { label: "Sales", ids: ["pipeline", "production"] },
  { label: "Retention", ids: ["retention", "chargebacks", "va"] },
  { label: "Money", ids: ["payouts", "schedule", "music"] },
  { label: "Team", ids: ["agency", "leaderboard", "team", "arena", "progress"] },
  { label: "More", ids: ["more"] },
];
const DEFAULT_HIDDEN_NAV: NavId[] = ["arena", "progress"];
/** Last default sidebar, before daily work moved ahead of Agency HQ and Production. */
export const PREVIOUS_DEFAULT_NAV = ["home", "agency", "production", "pipeline", "leaderboard", "payouts", "retention", "va", "chargebacks", "arena", "progress", "team", "more"] as const;
export type NavId = (typeof NAV_TABS)[number]["id"];

export type Prefs = {
  theme: ThemeId;
  accent: string | null;
  intensity: Intensity;
  density: Density;
  widgets: { order: WidgetId[]; hidden: WidgetId[] };
  nav: { order: NavId[]; hidden: NavId[] };
  productionPeriod: ProductionPeriod;
  animations: boolean;
  portal: "hub" | "loa";
  homeProductionScope: "personal" | "team";
  spotifyUrl: string;
  spotifyPlayer: boolean;
};

export function defaultPrefs(): Prefs {
  return {
    theme: DEFAULT_THEME,
    accent: null,
    intensity: "deep",
    density: "comfortable",
    widgets: { order: WIDGETS.map((item) => item.id), hidden: [...DEFAULT_HIDDEN_WIDGETS] },
    nav: { order: NAV_TABS.map((item) => item.id), hidden: [...DEFAULT_HIDDEN_NAV] },
    productionPeriod: "month",
    animations: true,
    portal: "hub",
    homeProductionScope: "personal",
    spotifyUrl: "",
    spotifyPlayer: true,
  };
}

function hexToRgb(hex: string): [number, number, number] {
  const raw = hex.replace("#", "");
  return [0, 2, 4].map((start) => Number.parseInt(raw.slice(start, start + 2), 16)) as [number, number, number];
}

function rgbToHex(rgb: [number, number, number]): string {
  return `#${rgb.map((value) => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, "0")).join("")}`;
}

export function luminance(hex: string): number {
  const channel = (value: number) => {
    const scaled = value / 255;
    return scaled <= 0.03928 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4;
  };
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

export function isHexColor(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
}

export const APP_PAPER = "#0a0a0a";

/**
 * Accent safeguard: the accent is used as text and as a button fill on near-black surfaces.
 * It must read at 4.5:1 against the app background, so dark picks are lightened until they do.
 */
export function safeAccent(hex: string): { value: string; adjusted: boolean } {
  let value = hex.toLowerCase();
  let adjusted = false;
  for (let step = 0; step < 40 && contrast(value, APP_PAPER) < 4.5; step += 1) {
    const [r, g, b] = hexToRgb(value);
    value = rgbToHex([r + (255 - r) * 0.08, g + (255 - g) * 0.08, b + (255 - b) * 0.08]);
    adjusted = true;
  }
  return { value, adjusted };
}

/** Text color placed on top of an accent fill. */
export function onAccentFor(accent: string): string {
  return contrast("#0a0a0a", accent) >= contrast("#ffffff", accent) ? "#0a0a0a" : "#ffffff";
}

export function mixHex(a: string, b: string, weightB: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  return rgbToHex([ar + (br - ar) * weightB, ag + (bg - ag) * weightB, ab + (bb - ab) * weightB]);
}

function pickOrder<T extends string>(input: unknown, all: readonly T[]): T[] {
  const seen = new Set<T>();
  const out: T[] = [];
  if (Array.isArray(input)) {
    for (const value of input) {
      if (typeof value === "string" && (all as readonly string[]).includes(value) && !seen.has(value as T)) {
        seen.add(value as T);
        out.push(value as T);
      }
    }
  }
  for (const value of all) if (!seen.has(value)) out.push(value);
  return out;
}

/** Saved tab orders from before Agency HQ existed get it placed right after Home, not at the very end. */
function withVaDesk(raw: unknown, order: NavId[]): NavId[] {
  if (Array.isArray(raw) && raw.includes("va")) return order;
  const rest: NavId[] = order.filter((id) => id !== "va");
  const at = rest.indexOf("retention");
  rest.splice(at < 0 ? Math.max(rest.length - 1, 0) : at + 1, 0, "va");
  return rest;
}

const PREVIOUS_NAV = ["home", "agency", "production", "leaderboard", "payouts", "retention", "va", "chargebacks", "arena", "progress", "team", "more"] as const;

/** The previous default sidebar gets Pipeline after Production. Custom orders are left as saved. */
function withPipelineAfterProduction(raw: unknown, order: NavId[]): NavId[] {
  if (Array.isArray(raw) && raw.includes("pipeline")) return order;
  const current = order.filter((id) => id !== "pipeline" && id !== "schedule" && id !== "music");
  const previousDefault = current.length === PREVIOUS_NAV.length && current.every((id, index) => id === PREVIOUS_NAV[index]);
  if (!previousDefault) return order;
  const rest: NavId[] = [...current];
  const at = rest.indexOf("production");
  rest.splice(at + 1, 0, "pipeline");
  const payout = rest.indexOf("payouts");
  rest.splice(payout < 0 ? rest.length : payout + 1, 0, "schedule");
  const schedule = rest.indexOf("schedule");
  rest.splice(schedule < 0 ? rest.length : schedule + 1, 0, "music");
  return rest;
}

function withAgencyAfterHome(raw: unknown, order: NavId[]): NavId[] {
  if (Array.isArray(raw) && raw.includes("agency")) return order;
  const rest: NavId[] = order.filter((id): id is NavId => id !== "agency");
  const at = rest.indexOf("home");
  rest.splice(at < 0 ? 0 : at + 1, 0, "agency");
  return rest;
}

function pickSet<T extends string>(input: unknown, all: readonly T[]): T[] {
  if (!Array.isArray(input)) return [];
  return [...new Set(input.filter((value): value is T => typeof value === "string" && (all as readonly string[]).includes(value)))];
}

/** Saved layouts that still match the last default get the shorter daily sidebar. Custom orders stay as saved. */
function withSimplerDefaultNav(rawOrder: unknown, rawHidden: unknown, order: NavId[], hidden: NavId[]): { order: NavId[]; hidden: NavId[] } {
  if (!Array.isArray(rawOrder) || rawOrder.length !== PREVIOUS_DEFAULT_NAV.length) return { order, hidden };
  if (!rawOrder.every((id, index) => id === PREVIOUS_DEFAULT_NAV[index])) return { order, hidden };
  if (Array.isArray(rawHidden) && rawHidden.length) return { order, hidden };
  return { order: defaultPrefs().nav.order, hidden: defaultPrefs().nav.hidden };
}

/** Always returns a complete, valid Prefs. Unknown keys are dropped and bad values fall back to defaults. */
export function sanitizePrefs(input: unknown): Prefs {
  const base = defaultPrefs();
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const theme = Number(raw.theme);
  const widgets = (raw.widgets ?? {}) as Record<string, unknown>;
  const nav = (raw.nav ?? {}) as Record<string, unknown>;
  const lockedNav = NAV_TABS.filter((tab) => "locked" in tab && tab.locked).map((tab) => tab.id) as NavId[];
  const hiddenNav = (nav.hidden == null && nav.order == null ? [...DEFAULT_HIDDEN_NAV] : pickSet(nav.hidden, NAV_TABS.map((tab) => tab.id) as NavId[])).filter((id) => !lockedNav.includes(id));
  return {
    theme: ([1, 2, 3, 4, 5, 6] as number[]).includes(theme) ? (theme as ThemeId) : base.theme,
    accent: isHexColor(raw.accent) ? safeAccent(raw.accent).value : null,
    intensity: (INTENSITIES as readonly unknown[]).includes(raw.intensity) ? (raw.intensity as Intensity) : base.intensity,
    density: (DENSITIES as readonly unknown[]).includes(raw.density) ? (raw.density as Density) : base.density,
    widgets: {
      order: pickOrder(widgets.order, WIDGETS.map((item) => item.id) as WidgetId[]),
      hidden: raw.widgets == null ? [...DEFAULT_HIDDEN_WIDGETS] : pickSet(widgets.hidden, WIDGETS.map((item) => item.id) as WidgetId[]),
    },
    nav: (() => {
      const order = withPipelineAfterProduction(nav.order, withVaDesk(nav.order, withAgencyAfterHome(nav.order, pickOrder(nav.order, NAV_TABS.map((tab) => tab.id) as NavId[]))));
      return withSimplerDefaultNav(nav.order, nav.hidden, order, hiddenNav);
    })(),
    productionPeriod: (PRODUCTION_PERIODS as readonly unknown[]).includes(raw.productionPeriod) ? (raw.productionPeriod as ProductionPeriod) : base.productionPeriod,
    animations: typeof raw.animations === "boolean" ? raw.animations : base.animations,
    portal: raw.portal === "loa" ? "loa" : "hub",
    homeProductionScope: raw.homeProductionScope === "team" ? "team" : "personal",
    spotifyUrl: typeof raw.spotifyUrl === "string" ? raw.spotifyUrl.slice(0, 300) : "",
    spotifyPlayer: typeof raw.spotifyPlayer === "boolean" ? raw.spotifyPlayer : base.spotifyPlayer,
  };
}

// ---------- Custom fields ----------

export const CUSTOM_ENTITIES = ["deal", "client"] as const;
export type CustomEntity = (typeof CUSTOM_ENTITIES)[number];
export const CUSTOM_TYPES = ["text", "number", "date", "dropdown"] as const;
export type CustomType = (typeof CUSTOM_TYPES)[number];
export const MAX_CUSTOM_FIELDS = 20;

export type CustomField = {
  id: string;
  entity: CustomEntity;
  label: string;
  type: CustomType;
  options: string[];
  position: number;
};

export function cleanOptions(input: unknown): string[] {
  const list = Array.isArray(input) ? input : typeof input === "string" ? input.split(/[,\n]/) : [];
  const out: string[] = [];
  for (const item of list) {
    const text = String(item ?? "").trim().slice(0, 60);
    if (text && !out.includes(text)) out.push(text);
  }
  return out.slice(0, 25);
}

/** Returns the stored string for a value, "" to clear it, or an error message. */
export function checkCustomValue(field: Pick<CustomField, "type" | "options" | "label">, raw: unknown): { ok: true; value: string } | { ok: false; error: string } {
  const text = raw == null ? "" : String(raw).trim();
  if (!text) return { ok: true, value: "" };
  if (field.type === "number") {
    const parsed = Number(text.replace(/[$,\s]/g, ""));
    if (!Number.isFinite(parsed)) return { ok: false, error: `${field.label} needs a number.` };
    return { ok: true, value: String(parsed) };
  }
  if (field.type === "date") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || Number.isNaN(Date.parse(`${text}T00:00:00Z`))) return { ok: false, error: `${field.label} needs a date.` };
    return { ok: true, value: text };
  }
  if (field.type === "dropdown") {
    if (!field.options.includes(text)) return { ok: false, error: `Pick one of the ${field.label} options.` };
    return { ok: true, value: text };
  }
  return { ok: true, value: text.slice(0, 300) };
}
