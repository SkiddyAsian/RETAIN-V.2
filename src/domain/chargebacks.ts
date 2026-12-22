import { round2 } from "./production";

export const CHARGEBACK_REASONS = [
  "Lapsed, non-payment",
  "Cancelled by client",
  "Free-look cancel",
  "Initial premium never paid",
  "Carrier declined or rescinded",
  "Replaced by another policy",
  "Other",
] as const;

export const PIPELINE_CHARGEBACK_SOURCE = "pipeline";
export const PIPELINE_CHARGEBACK_NOTE = "Auto-logged from the pipeline when this deal was cancelled.";
export const PAYOUT_CHARGEBACK_SOURCE = "payout";
export const PAYOUT_CHARGEBACK_NOTE = "Auto-logged from payouts when this client was marked charged back.";

export type ChargebackRow = {
  id: string;
  clientName: string;
  policyNumber: string;
  product: string;
  carrier: string;
  amount: number;
  reason: string;
  chargedOn: string;
  notes: string;
  source?: string;
  policyId?: string;
};

export type ChargebackFilters = { from?: string; to?: string; carrier?: string; reason?: string; q?: string };

export function filterChargebacks(rows: ChargebackRow[], filters: ChargebackFilters): ChargebackRow[] {
  const q = (filters.q ?? "").trim().toLowerCase();
  return rows.filter((row) => {
    if (filters.from && row.chargedOn < filters.from) return false;
    if (filters.to && row.chargedOn > filters.to) return false;
    if (filters.carrier && row.carrier.toLowerCase() !== filters.carrier.toLowerCase()) return false;
    if (filters.reason && row.reason.toLowerCase() !== filters.reason.toLowerCase()) return false;
    if (q && !`${row.clientName} ${row.policyNumber} ${row.product} ${row.carrier} ${row.reason} ${row.notes}`.toLowerCase().includes(q)) return false;
    return true;
  });
}

export type ChargebackTotals = {
  count: number;
  allTime: number;
  thisMonth: number;
  thisMonthCount: number;
  ytd: number;
  byCarrier: { carrier: string; amount: number; count: number }[];
  byReason: { reason: string; amount: number; count: number }[];
};

function groupBy<K extends "carrier" | "reason">(rows: ChargebackRow[], key: K, blank: string) {
  const map = new Map<string, { amount: number; count: number }>();
  for (const row of rows) {
    const name = row[key].trim() || blank;
    const item = map.get(name) ?? { amount: 0, count: 0 };
    item.amount = round2(item.amount + row.amount);
    item.count += 1;
    map.set(name, item);
  }
  return [...map.entries()].map(([name, item]) => ({ name, ...item })).sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
}

/** Totals for the rows given. "This month" and "YTD" are measured against today, not the filter. */
export function chargebackTotals(rows: ChargebackRow[], today: string): ChargebackTotals {
  const month = today.slice(0, 7);
  const year = today.slice(0, 4);
  const sum = (list: ChargebackRow[]) => round2(list.reduce((total, row) => total + row.amount, 0));
  const thisMonth = rows.filter((row) => row.chargedOn.startsWith(month));
  return {
    count: rows.length,
    allTime: sum(rows),
    thisMonth: sum(thisMonth),
    thisMonthCount: thisMonth.length,
    ytd: sum(rows.filter((row) => row.chargedOn.startsWith(year))),
    byCarrier: groupBy(rows, "carrier", "No carrier").map((item) => ({ carrier: item.name, amount: item.amount, count: item.count })),
    byReason: groupBy(rows, "reason", "No reason").map((item) => ({ reason: item.name, amount: item.amount, count: item.count })),
  };
}

function cell(value: string | number): string {
  const text = String(value ?? "");
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function chargebacksCsv(rows: ChargebackRow[]): string {
  const head = "Date,Client,Policy number,Product,Carrier,Amount charged back,Reason,Notes";
  const lines = [...rows]
    .sort((a, b) => b.chargedOn.localeCompare(a.chargedOn) || a.clientName.localeCompare(b.clientName))
    .map((row) => [row.chargedOn, cell(row.clientName), cell(row.policyNumber), cell(row.product), cell(row.carrier), row.amount, cell(row.reason), cell(row.notes)].join(","));
  const total = round2(rows.reduce((sum, row) => sum + row.amount, 0));
  return `${[head, ...lines, `Total,,,,,${total},,`].join("\n")}\n`;
}
