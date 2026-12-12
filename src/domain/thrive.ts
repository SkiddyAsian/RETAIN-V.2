import { THRIVE_GRID, THRIVE_LEVELS, type ThriveCarrier, type ThriveDivision, type ThriveProduct } from "./thriveGrid";

export { THRIVE_GRID, THRIVE_LEVELS, type ThriveCarrier, type ThriveDivision, type ThriveProduct };

export type CompSelection = { division: ThriveDivision; level: string };

export const DEFAULT_COMP: CompSelection = { division: "brokerage", level: "80" };

export function isThriveDivision(value: unknown): value is ThriveDivision {
  return value === "brokerage" || value === "loa";
}

export function validLevel(division: ThriveDivision, level: unknown): boolean {
  return typeof level === "string" && THRIVE_LEVELS[division].includes(level);
}

export function compLabel(sel: CompSelection): string {
  return sel.division === "loa" ? `Thrive LOA ${sel.level}` : `Thrive ${sel.level}`;
}

/** Lowercase, strip punctuation, dashes and filler words so "Final Expense - iProvide" matches "Final Expense iProvide". */
export function normalizeName(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\u2010-\u2015-]/g, " ")
    .replace(/[^a-z0-9+&/ ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const CARRIER_ALIASES: Record<string, string> = {
  corebridge: "Corebridge Financial",
  "f&g": "F&G Life",
  foresters: "Foresters Financial",
  gerber: "Gerber Life",
  kcl: "Kansas City Life",
  lafayette: "Lafayette Life",
  liberty: "Liberty Bankers",
  "new bridge": "NewBridge",
  nlg: "National Life Group",
  trinity: "Trinity Life",
  // The app lists the Combined Insurance GL products under the carrier name Chubb.
  chubb: "Combined Insurance",
};

export function thriveCarrier(division: ThriveDivision, carrier: string): ThriveCarrier | null {
  const key = normalizeName(carrier);
  const alias = CARRIER_ALIASES[key];
  const wanted = normalizeName(alias ?? carrier);
  return THRIVE_GRID[division].find((item) => normalizeName(item.carrier) === wanted) ?? null;
}

function tokens(value: string): string[] {
  return normalizeName(value)
    .replace(/\//g, " ")
    .split(" ")
    .filter((word) => word && !["the", "and", "ages", "age", "year", "life"].includes(word));
}

function expand(word: string): string[] {
  const map: Record<string, string[]> = {
    std: ["standard"],
    pref: ["preferred"],
    si: ["simplified", "issue"],
    wl: ["whole"],
    fe: ["final", "expense"],
    fex: ["fex"],
  };
  return map[word] ?? [word];
}

function tokenSet(value: string): Set<string> {
  return new Set(tokens(value).flatMap(expand));
}

/**
 * Finds the board product for an app product name. Exact normalized match first, then the board
 * product whose words are all contained in the app name (or the reverse), preferring the closest size.
 */
export function thriveProduct(carrier: ThriveCarrier, product: string): ThriveProduct | null {
  const want = normalizeName(product);
  if (!want) return carrier.products.find((item) => item.lead) ?? carrier.products[0] ?? null;
  const exact = carrier.products.find((item) => normalizeName(item.name) === want);
  if (exact) return exact;
  const wantSet = tokenSet(product);
  let best: { product: ThriveProduct; score: number } | null = null;
  let tied = false;
  for (const item of carrier.products) {
    const have = tokenSet(item.name);
    let shared = 0;
    for (const word of have) if (wantSet.has(word)) shared += 1;
    if (shared === 0) continue;
    const contained = shared === have.size || shared === wantSet.size;
    const score = (contained ? 10 : 0) + shared;
    if (!best || score > best.score + 1e-9) {
      best = { product: item, score };
      tied = false;
    } else if (Math.abs(score - best.score) <= 1e-9 && best.product.rates.join() !== item.rates.join()) {
      // Two board products fit equally well and pay differently: do not guess a rate.
      tied = true;
    }
  }
  return best && best.score >= 1 && !tied ? best.product : null;
}

export type ThriveRate = {
  /** Commission percent of annual premium at the selected comp level, as printed on the board. */
  percent: number | null;
  carrier: string;
  product: string;
  lead: boolean;
};

export function thriveRate(sel: CompSelection, carrier: string, product: string): ThriveRate | null {
  const found = thriveCarrier(sel.division, carrier);
  if (!found) return null;
  const item = thriveProduct(found, product);
  if (!item) return null;
  const index = THRIVE_LEVELS[sel.division].indexOf(sel.level);
  if (index < 0) return null;
  return { percent: item.rates[index] ?? null, carrier: found.carrier, product: item.name, lead: item.lead };
}

/** The carrier's lead product rate at the selected level, for the carriers dropdown. */
export function thriveLeadRate(sel: CompSelection, carrier: string): ThriveRate | null {
  const found = thriveCarrier(sel.division, carrier);
  if (!found) return null;
  const lead = found.products.find((item) => item.lead) ?? found.products[0];
  return thriveRate(sel, carrier, lead.name);
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Commission for a deal. The board prints the agent's commission percent of annual premium for each
 * comp level, so commission = AP x board percent. It is not multiplied by the level again.
 */
export function commissionFromPercent(annualPremium: number, percent: number): number {
  return round2(annualPremium * (percent / 100));
}

export function splitAdvance(commission: number, advancePercent = 75): { advance: number; backend: number } {
  const advance = round2(commission * (advancePercent / 100));
  return { advance, backend: round2(commission - advance) };
}
