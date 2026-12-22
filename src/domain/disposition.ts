import { PIPELINE_STATUSES, type PipelineStatus } from "./pipeline";
import { RETENTION_STATUSES, type RetentionStatus } from "./retention";

export const PAYOUT_DISPOSITIONS = ["Expected", "Received"] as const;
export type PayoutDisposition = (typeof PAYOUT_DISPOSITIONS)[number];

/** Lead source stays in the database, but it is hidden from tables, filters, and CSV columns. */
export function isLeadSourceLabel(label: string): boolean {
  return label.trim().toLowerCase() === "lead source";
}

export function withoutLeadSource<T extends { label: string }>(fields: T[]): T[] {
  return fields.filter((field) => !isLeadSourceLabel(field.label));
}

/** Pipeline stages the writing agent can pick from the current stage. */
export function pipelineDispositionOptions(current: string): PipelineStatus[] {
  if (current === "Cancelled" || current === "Surrendered") return ["Underwriting", "Approved", "Issue Paid", "Cancelled", "Surrendered"];
  if (current === "Issue Paid") return ["Issue Paid", "Cancelled", "Surrendered"];
  if (current === "Approved") return ["Approved", "Issue Paid", "Cancelled", "Surrendered"];
  if (current === "Underwriting" || current === "") return ["Underwriting", "Approved", "Cancelled", "Surrendered"];
  return PIPELINE_STATUSES.filter((status) => status === current);
}

export function retentionDispositionOptions(): RetentionStatus[] {
  return [...RETENTION_STATUSES];
}

export function payoutDisposition(state: string): PayoutDisposition {
  return state === "paid" ? "Received" : "Expected";
}

export function payoutPaidFromDisposition(value: string): boolean {
  return value === "Received";
}
