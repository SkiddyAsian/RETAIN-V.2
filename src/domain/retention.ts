export const RETENTION_STATUSES = ["New", "Working", "Follow-up due", "Saved", "Lost"] as const;
export type RetentionStatus = (typeof RETENTION_STATUSES)[number];

export const RETENTION_REASONS = [
  "Wants to cancel",
  "Premium too high",
  "Missed a payment",
  "Wants to surrender",
  "Beneficiary or info change",
  "Billing or draft date",
  "Other",
] as const;

export type RetentionRow = {
  id: string;
  clientName: string;
  phone: string;
  carrier: string;
  monthlyPremium: number | null;
  totalCoverage: number | null;
  heldMonths: number | null;
  reason: string;
  notes: string;
  generalNotes: string;
  status: RetentionStatus;
  followUpOn: string | null;
  createdAt: string;
  updatedAt: string;
};

export function heldLabel(months: number | null | undefined): string {
  if (months == null || !Number.isFinite(months) || months < 0) return "Not set";
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const parts = [];
  if (years) parts.push(`${years} ${years === 1 ? "year" : "years"}`);
  if (rest || !years) parts.push(`${rest} ${rest === 1 ? "month" : "months"}`);
  return parts.join(" ");
}

export function monthsFrom(years: unknown, months: unknown): number | null {
  const y = years === "" || years == null ? null : Number(years);
  const m = months === "" || months == null ? null : Number(months);
  if (y == null && m == null) return null;
  const total = Math.round((y ?? 0) * 12 + (m ?? 0));
  return Number.isFinite(total) && total >= 0 && total <= 1200 ? total : null;
}

export function isFollowUpDue(row: Pick<RetentionRow, "status" | "followUpOn">, today: string): boolean {
  return Boolean(row.followUpOn) && row.followUpOn! <= today && row.status !== "Saved" && row.status !== "Lost";
}

export type RetentionFilters = { status?: string; carrier?: string; q?: string; due?: boolean };

export function filterRetention(rows: RetentionRow[], filters: RetentionFilters, today: string): RetentionRow[] {
  const q = (filters.q ?? "").trim().toLowerCase();
  return rows.filter((row) => {
    if (filters.status && row.status !== filters.status) return false;
    if (filters.carrier && row.carrier.toLowerCase() !== filters.carrier.toLowerCase()) return false;
    if (filters.due && !isFollowUpDue(row, today)) return false;
    if (q && !`${row.clientName} ${row.phone} ${row.carrier} ${row.reason} ${row.notes} ${row.generalNotes}`.toLowerCase().includes(q)) return false;
    return true;
  });
}

export function retentionSummary(rows: RetentionRow[], today: string) {
  const count = (status: RetentionStatus) => rows.filter((row) => row.status === status).length;
  const open = rows.filter((row) => row.status !== "Saved" && row.status !== "Lost");
  const resolved = count("Saved") + count("Lost");
  return {
    total: rows.length,
    open: open.length,
    saved: count("Saved"),
    lost: count("Lost"),
    due: rows.filter((row) => isFollowUpDue(row, today)).length,
    saveRate: resolved ? Math.round((count("Saved") / resolved) * 100) : null,
    monthlyAtStake: Math.round(open.reduce((sum, row) => sum + (row.monthlyPremium ?? 0), 0) * 100) / 100,
  };
}
